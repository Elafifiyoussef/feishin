import isElectron from 'is-electron';
import { useEffect, useState } from 'react';

import { api } from '/@/renderer/api';
import { useAuthStore } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { ServerListItemWithCredential } from '/@/shared/types/domain-types';
import { LOCAL_LIBRARY_NAME, LocalAppStatus } from '/@/shared/types/local-library-types';
import { ServerType } from '/@/shared/types/types';

/**
 * mubox as a local app: the desktop app runs its own library and backend on this PC (main process:
 * features/core/local-library). The pages have exactly one server, "mubox", signed in by the app with
 * the local account. There is nothing to connect to and no sign-in screen.
 */

const bridge = isElectron() ? window.api.localLibrary : null;

/** True in the local app. Then the server features (connect, accounts, offline downloads) are hidden. */
export const isLocalApp = Boolean(bridge?.supported);

const LOCAL_SERVER_ID = 'local';

/**
 * Signs the pages in with the local account and makes "mubox" the one current server. Called once
 * everything runs; again after the password changed.
 */
export const signInLocalApp = async () => {
    if (!bridge) return false;
    const credentials = await bridge.credentials();
    if (!credentials) return false;

    const data = await api.controller.authenticate(
        credentials.url,
        { legacy: false, password: credentials.password, username: credentials.username },
        ServerType.NAVIDROME,
    );
    if (!data) throw new Error('The library did not accept the sign-in');

    const { addServer, deleteServer, setCurrentServer } = useAuthStore.getState().actions;
    const known = useAuthStore.getState().serverList[LOCAL_SERVER_ID];
    const server: ServerListItemWithCredential = {
        ...known,
        credential: data.credential,
        id: LOCAL_SERVER_ID,
        isAdmin: data.isAdmin,
        isLocal: true,
        muboxUrl: credentials.muboxUrl,
        name: LOCAL_LIBRARY_NAME,
        ndCredential: data.ndCredential,
        savePassword: true,
        type: ServerType.NAVIDROME,
        url: credentials.url,
        userId: data.userId,
        username: data.username,
    };
    // the local app has one library: servers saved by an older build do not belong here
    for (const id of Object.keys(useAuthStore.getState().serverList)) {
        if (id !== LOCAL_SERVER_ID) deleteServer(id);
    }
    addServer(server);
    setCurrentServer(server);
    await window.api.localSettings.passwordSet(credentials.password, LOCAL_SERVER_ID);
    logger.info('Local app: signed in');
    return true;
};

/** The state of the local app, kept up to date. Null before the first answer. */
export const useLocalAppStatus = () => {
    const [status, setStatus] = useState<LocalAppStatus | null>(null);
    useEffect(() => {
        if (!bridge) return;
        bridge.status().then(setStatus);
        return bridge.onChange(setStatus);
    }, []);
    return status;
};
