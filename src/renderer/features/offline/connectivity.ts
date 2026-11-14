import i18n from 'i18next';
import { useEffect } from 'react';

import {
    hasKeptSongs,
    isOfflineSupported,
    setOffline,
    useOfflineStore,
} from '/@/renderer/features/offline/offline-store';
import { toast } from '/@/shared/components/toast/toast';

const PROBE_TIMEOUT_MS = 4000;
const ONLINE_CHECK_MS = 20000;
const OFFLINE_CHECK_MS = 8000;

/**
 * True when something answers at the server's address. A request in `no-cors` mode resolves on any
 * HTTP answer (even an error page) and only rejects when nothing could be reached, whatever the
 * server's CORS headers say.
 */
export const isServerReachable = async (url: string): Promise<boolean> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
        await fetch(url, { cache: 'no-store', mode: 'no-cors', signal: controller.signal });
        return true;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
};

/**
 * Offline happens by itself: while the current server answers nothing and it has downloads, the pages
 * show the downloads; when it answers again they switch back. Desktop only.
 */
export const useConnectivityWatch = (
    server: undefined | { id: string; url: string },
    onBackOnline: () => void,
) => {
    const offline = useOfflineStore((state) => state.offline);
    const serverId = server?.id;
    const serverUrl = server?.url;

    useEffect(() => {
        if (!isOfflineSupported || !serverId || !serverUrl) return;
        let stopped = false;
        let misses = 0;

        const check = async () => {
            const reachable = await isServerReachable(serverUrl);
            if (stopped) return;
            if (reachable) {
                misses = 0;
                if (useOfflineStore.getState().offline) {
                    setOffline(false);
                    toast.info({ message: i18n.t('mubox.offline.backOnline') as string });
                    onBackOnline();
                }
            } else if (!useOfflineStore.getState().offline && hasKeptSongs(serverId)) {
                // one failed probe can be a blip: two in a row switch to the downloads
                misses += 1;
                if (misses >= 2) setOffline(true);
            }
        };

        const timer = setInterval(check, offline ? OFFLINE_CHECK_MS : ONLINE_CHECK_MS);
        const onNetwork = () => check();
        window.addEventListener('online', onNetwork);
        window.addEventListener('offline', onNetwork);
        return () => {
            stopped = true;
            clearInterval(timer);
            window.removeEventListener('online', onNetwork);
            window.removeEventListener('offline', onNetwork);
        };
    }, [offline, onBackOnline, serverId, serverUrl]);
};
