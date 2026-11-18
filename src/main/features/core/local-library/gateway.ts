import { createReadStream, existsSync, statSync } from 'fs';
import { createServer, IncomingMessage, request, Server, ServerResponse } from 'http';
import { connect } from 'net';
import { extname, join, normalize, sep } from 'path';

import { rendererDir } from '/@/main/features/core/local-library/paths';
import { isPortFree } from '/@/main/features/core/local-library/service';
import { store } from '/@/main/features/core/settings';
import log from '/@/main/logger';

/**
 * The one address of the local app, on 127.0.0.1 only, laid out like the Docker gateway (mubox
 * ADR-0013):
 *   /            the app's own pages (the renderer build)
 *   /mubox/      the mubox backend
 *   /navidrome/  the library (Navidrome)
 * So the desktop app behaves like the web player: one origin, no CORS, covers and streams load.
 * The port is kept between runs (the pages' saved settings belong to the address).
 */

const DEFAULT_PORT = 45130;

const TYPES: Record<string, string> = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.otf': 'font/otf',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.wasm': 'application/wasm',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
};

export interface Upstreams {
    /** port of the mubox backend, 0 while it is not running */
    mubox: () => number;
    navidrome: () => number;
}

let server: null | Server = null;
let port = 0;

export const gatewayOrigin = () => (server ? `http://127.0.0.1:${port}` : null);

const unavailable = (res: ServerResponse, detail: string) => {
    if (!res.headersSent) res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ detail }));
};

const forward = (req: IncomingMessage, res: ServerResponse, target: number, path: string) => {
    if (!target) return unavailable(res, 'This part of mubox is still starting');
    const upstream = request(
        { headers: req.headers, host: '127.0.0.1', method: req.method, path, port: target },
        (answer) => {
            res.writeHead(answer.statusCode ?? 502, answer.headers);
            answer.pipe(res);
        },
    );
    upstream.on('error', () => unavailable(res, 'This part of mubox is not answering'));
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
};

const serveFile = (req: IncomingMessage, res: ServerResponse, urlPath: string) => {
    const root = rendererDir();
    const relative = normalize(decodeURIComponent(urlPath)).replace(/^[\\/]+/, '');
    let file = join(root, relative || 'index.html');
    if (!file.startsWith(root + sep) && file !== root) {
        res.writeHead(403).end();
        return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html');
    const isPage = file.endsWith('.html');
    res.writeHead(200, {
        // the page is always read again; its scripts carry a hash in their name
        'cache-control': isPage ? 'no-cache' : 'public, max-age=31536000, immutable',
        'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    });
    if (req.method === 'HEAD') {
        res.end();
        return;
    }
    createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res);
};

/**
 * `pnpm dev`: the pages come from the Vite dev server (hot reload) instead of the built files, still
 * through this address, so /mubox and /navidrome stay on the same origin.
 */
const devServer = () => {
    const url = process.env.ELECTRON_RENDERER_URL;
    return url ? new URL(url) : null;
};

const forwardToDev = (req: IncomingMessage, res: ServerResponse, dev: URL) => {
    const upstream = request(
        {
            headers: { ...req.headers, host: dev.host },
            host: dev.hostname,
            method: req.method,
            path: req.url,
            port: dev.port,
        },
        (answer) => {
            res.writeHead(answer.statusCode ?? 502, answer.headers);
            answer.pipe(res);
        },
    );
    upstream.on('error', () => unavailable(res, 'The dev server is not answering'));
    req.pipe(upstream);
};

/** Vite's hot reload talks over a websocket: pass it through to the dev server untouched. */
const forwardUpgrade = (
    req: IncomingMessage,
    socket: NodeJS.Socket & { destroy: () => void },
    head: Buffer,
) => {
    const dev = devServer();
    if (!dev) return socket.destroy();
    const target = connect(Number(dev.port), dev.hostname, () => {
        const headers = Object.entries({ ...req.headers, host: dev.host })
            .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : value}`)
            .join('\r\n');
        target.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
        target.write(head);
        socket.pipe(target).pipe(socket);
    });
    target.on('error', () => socket.destroy());
    socket.on('error', () => target.destroy());
};

const handle = (upstreams: Upstreams) => (req: IncomingMessage, res: ServerResponse) => {
    // only this app's own address: a web page that points another name at 127.0.0.1 gets nothing
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
        res.writeHead(403).end();
        return;
    }
    const url = req.url ?? '/';
    if (url.startsWith('/mubox/')) return forward(req, res, upstreams.mubox(), url.slice(6));
    if (url.startsWith('/navidrome/')) {
        return forward(req, res, upstreams.navidrome(), url.slice(10));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405).end();
        return;
    }
    const dev = devServer();
    if (dev) return forwardToDev(req, res, dev);
    serveFile(req, res, url.split('?')[0]);
};

/** Starts listening (once) and returns the address. */
export const startGateway = async (upstreams: Upstreams) => {
    if (server) return gatewayOrigin()!;
    const saved = Number(store.get('local_gateway_port')) || DEFAULT_PORT;
    const listen = (candidate: number) =>
        new Promise<Server>((done, fail) => {
            const next = createServer(handle(upstreams));
            next.on('upgrade', forwardUpgrade);
            next.once('error', fail);
            next.listen(candidate, '127.0.0.1', () => done(next));
        });

    if (await isPortFree(saved)) {
        server = await listen(saved);
    } else {
        // another program took the address: the pages start with default settings this time
        log.warn('Local app: the saved address is taken, using another port', { saved });
        server = await listen(0);
    }
    const address = server.address();
    port = typeof address === 'object' && address ? address.port : saved;
    if (port === saved) store.set('local_gateway_port', port);
    log.info('Local app: address ready', { port });
    return gatewayOrigin()!;
};

export const stopGateway = () => {
    server?.close();
    server?.closeAllConnections();
    server = null;
};
