import { useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet } from 'react-router';
import { shallow } from 'zustand/shallow';

import { normalizeServerUrl } from '/@/renderer/features/action-required/utils/server-lock';
import { isServerLock } from '/@/renderer/features/action-required/utils/window-properties';
import { isServerReachable } from '/@/renderer/features/offline/connectivity';
import {
    hasKeptSongs,
    isOfflineSupported,
    refreshOffline,
    setOffline,
    useOfflineStore,
} from '/@/renderer/features/offline/offline-store';
import { AppRoute } from '/@/renderer/router/routes';
import { useAuthStore, useAuthStoreActions } from '/@/renderer/store';
import { ServerType } from '/@/shared/types/domain-types';

export const AppOutlet = () => {
    const currentServer = useAuthStore(
        (state) =>
            state.currentServer
                ? {
                      credential: state.currentServer.credential,
                      id: state.currentServer.id,
                      ndCredential: state.currentServer.ndCredential,
                      type: state.currentServer.type,
                      url: state.currentServer.url,
                  }
                : null,
        shallow,
    );
    const { setCurrentServer, updateServer } = useAuthStoreActions();

    const hasServerLockMismatch = useMemo(() => {
        if (!isServerLock() || !currentServer || !window.SERVER_URL) {
            return false;
        }

        const configuredUrl = normalizeServerUrl(window.SERVER_URL);
        const persistedUrl = normalizeServerUrl(currentServer.url);

        return configuredUrl !== persistedUrl;
    }, [currentServer]);

    const hasMissingCredentials = Boolean(
        currentServer &&
        (!currentServer.credential ||
            (currentServer.type === ServerType.NAVIDROME && !currentServer.ndCredential)),
    );

    useEffect(() => {
        if (hasServerLockMismatch && currentServer && window.SERVER_URL) {
            updateServer(currentServer.id, {
                url: normalizeServerUrl(window.SERVER_URL),
            });
            setCurrentServer(null);
        }
    }, [currentServer, hasServerLockMismatch, setCurrentServer, updateServer]);

    const offline = useOfflineStore((state) => state.offline);
    // desktop: a server that cannot be reached, with downloads on this PC, is not a sign-in prompt
    const [probing, setProbing] = useState(hasMissingCredentials && isOfflineSupported);

    // Clear selection when credentials were wiped but currentServer was left set
    useEffect(() => {
        if (!hasMissingCredentials || !currentServer) return;
        let cancelled = false;
        (async () => {
            if (isOfflineSupported) {
                await refreshOffline();
                if (
                    hasKeptSongs(currentServer.id) &&
                    !(await isServerReachable(currentServer.url))
                ) {
                    if (!cancelled) {
                        setOffline(true);
                        setProbing(false);
                    }
                    return;
                }
            }
            if (cancelled) return;
            setProbing(false);
            setCurrentServer(null);
        })();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentServer?.id, currentServer?.type, currentServer?.url, hasMissingCredentials]);

    const skipGate = hasMissingCredentials && (probing || offline);
    const isActionsRequired =
        !currentServer || hasServerLockMismatch || (hasMissingCredentials && !skipGate);

    if (isActionsRequired) {
        return <Navigate replace to={AppRoute.ACTION_REQUIRED} />;
    }

    return <Outlet />;
};
