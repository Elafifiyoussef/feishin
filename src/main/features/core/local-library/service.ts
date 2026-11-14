import { ChildProcess, execFile, execFileSync, spawn } from 'child_process';
import {
    closeSync,
    existsSync,
    mkdirSync,
    openSync,
    readFileSync,
    renameSync,
    writeFileSync,
} from 'fs';
import { createServer } from 'net';
import { join } from 'path';
import { promisify } from 'util';

import { dataPaths } from '/@/main/features/core/local-library/paths';
import log from '/@/main/logger';

/**
 * One background program of the local app (Navidrome, the mubox backend, the token helper): started on
 * a free port of 127.0.0.1, checked until it answers, restarted when it stops by itself, and stopped
 * with everything it started.
 *   <userData>/logs/<name>.log      its output (the previous run is kept as <name>.old.log)
 *   <userData>/logs/<name>.pid      the running process, to clean up after a crash of the app
 */

export interface ServiceSpec {
    args: (port: number) => string[];
    cwd: () => string;
    env: (port: number) => Record<string, string>;
    exe: () => string;
    /** the path that answers 200 once the program is ready */
    health: string;
    /** the file name of the program, to recognise a leftover process (for example `navidrome.exe`) */
    image: string;
    name: string;
    /** how long it may take to answer the first time */
    startTimeoutMs: number;
}

const RESTART_DELAYS_MS = [1000, 5000, 30000];
const STABLE_RUN_MS = 60000;

export const isPortFree = (port: number) =>
    new Promise<boolean>((done) => {
        const probe = createServer();
        probe.once('error', () => done(false));
        probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)));
    });

export const freePort = () =>
    new Promise<number>((done, fail) => {
        const probe = createServer();
        probe.once('error', fail);
        probe.listen(0, '127.0.0.1', () => {
            const address = probe.address();
            probe.close(() => done(typeof address === 'object' && address ? address.port : 0));
        });
    });

/** Stops a process and everything it started (yt-dlp runs ffmpeg and deno). */
const killTree = (pid: number) => {
    try {
        execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
            stdio: 'ignore',
            windowsHide: true,
        });
    } catch {
        // already gone
    }
};

export class Service {
    port = 0;
    get logPath() {
        return join(dataPaths.logs(), `${this.spec.name}.log`);
    }
    get running() {
        return this.child !== null;
    }
    get url() {
        return `http://127.0.0.1:${this.port}`;
    }
    private child: ChildProcess | null = null;

    private restarts = 0;

    private restartTimer: NodeJS.Timeout | null = null;

    private wanted = false;

    private get pidPath() {
        return join(dataPaths.logs(), `${this.spec.name}.pid`);
    }

    constructor(
        private readonly spec: ServiceSpec,
        /** called when the program stopped by itself and could not be brought back */
        private readonly onGaveUp: (name: string) => void,
        /** called after an automatic restart answered again */
        private readonly onRestarted: (name: string) => void,
    ) {}

    /** Starts the program and waits until it answers. Throws when it does not. */
    async start() {
        this.wanted = true;
        if (this.child) return;
        await this.spawn();
    }

    stop() {
        this.wanted = false;
        if (this.restartTimer) clearTimeout(this.restartTimer);
        this.restartTimer = null;
        this.restarts = 0;
        const running = this.child;
        this.child = null;
        if (running?.pid && running.exitCode === null) killTree(running.pid);
    }

    private async spawn() {
        const { spec } = this;
        if (!existsSync(spec.exe())) throw new Error(`${spec.name} is not included in this build`);
        mkdirSync(dataPaths.logs(), { recursive: true });
        await this.stopLeftover();
        // the same port again when it can be: the other programs were started with this address
        if (!this.port || !(await isPortFree(this.port))) this.port = await freePort();

        try {
            if (existsSync(this.logPath)) {
                renameSync(this.logPath, this.logPath.replace(/\.log$/, '.old.log'));
            }
        } catch {
            // the old log is still open somewhere: it is overwritten instead
        }
        const out = openSync(this.logPath, 'w');
        const running = spawn(spec.exe(), spec.args(this.port), {
            cwd: spec.cwd(),
            env: { ...process.env, ...spec.env(this.port) },
            stdio: ['ignore', out, out],
            windowsHide: true,
        });
        closeSync(out);
        this.child = running;
        const startedAt = Date.now();
        if (running.pid) writeFileSync(this.pidPath, String(running.pid));

        running.once('error', (error) =>
            log.error(`Local app: ${spec.name} could not start`, error),
        );
        running.once('exit', (code) => {
            if (this.child !== running) return; // stopped on purpose
            this.child = null;
            if (Date.now() - startedAt > STABLE_RUN_MS) this.restarts = 0;
            const delay = RESTART_DELAYS_MS[this.restarts];
            log.warn(`Local app: ${spec.name} stopped by itself`, {
                code,
                restarts: this.restarts,
            });
            if (!this.wanted) return;
            if (delay === undefined) return this.onGaveUp(spec.name);
            this.restarts += 1;
            this.restartTimer = setTimeout(() => {
                this.spawn().then(
                    () => this.onRestarted(spec.name),
                    (error) => log.error(`Local app: ${spec.name} did not come back`, error),
                );
            }, delay);
        });

        await this.waitUntilReady(running);
        log.info(`Local app: ${spec.name} is running`, { port: this.port });
    }

    /** A process left behind by a crash of the app would hold the port and the database. */
    private async stopLeftover() {
        try {
            const pid = Number(readFileSync(this.pidPath, 'utf8'));
            if (!pid) return;
            const { stdout } = await promisify(execFile)(
                'tasklist',
                ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
                { windowsHide: true },
            );
            if (!stdout.toLowerCase().includes(this.spec.image.toLowerCase())) return;
            log.warn(`Local app: stopping a ${this.spec.name} left from the last run`, { pid });
            killTree(pid);
        } catch {
            // no pid file, or the process is already gone
        }
    }

    private async waitUntilReady(running: ChildProcess) {
        const deadline = Date.now() + this.spec.startTimeoutMs;
        while (Date.now() < deadline) {
            if (running.exitCode !== null || this.child !== running) {
                throw new Error(`${this.spec.name} stopped while starting (see its log)`);
            }
            try {
                const response = await fetch(`${this.url}${this.spec.health}`, {
                    signal: AbortSignal.timeout(1500),
                });
                if (response.ok) return;
            } catch {
                // not listening yet
            }
            await new Promise((done) => setTimeout(done, 250));
        }
        throw new Error(`${this.spec.name} did not answer in time (see its log)`);
    }
}
