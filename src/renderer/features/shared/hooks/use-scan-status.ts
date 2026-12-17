import type { QueryClient } from '@tanstack/react-query';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';

import { queryKeys } from '/@/renderer/api/query-keys';
import { eventEmitter } from '/@/renderer/events/event-emitter';
import {
    forgetEditedSongs,
    markSongsEdited,
    refreshEditedQueueSongs,
} from '/@/renderer/features/player/utils/refresh-edited-songs';
import { sharedQueries } from '/@/renderer/features/shared/api/shared-api';
import { useCurrentServerId } from '/@/renderer/store';

const SCAN_STATUS_POLL_INTERVAL_MS = 2000;
const SCAN_WATCH_TIMEOUT_MS = 30_000;

let isWatchingScan = false;
let hasSeenScanStart = false;
/** When the watch began, and the last scan the server reported first: a scan too short to be seen
 * running still shows as a newer last scan. */
let watchStartedAt = 0;
let firstLastScan: null | string | undefined;
/** Until when the watch waits for a scan to start; a later ask never makes it shorter. */
let watchDeadline = 0;
let watchTimeoutId: null | ReturnType<typeof setTimeout> = null;
const watchListeners = new Set<() => void>();

const subscribeWatchingScan = (listener: () => void) => {
    watchListeners.add(listener);
    return () => {
        watchListeners.delete(listener);
    };
};

const getIsWatchingScan = () => isWatchingScan;

const setIsWatchingScan = (value: boolean) => {
    if (isWatchingScan === value) {
        return;
    }

    isWatchingScan = value;
    for (const listener of watchListeners) {
        listener();
    }
};

const clearWatchTimeout = () => {
    if (watchTimeoutId !== null) {
        clearTimeout(watchTimeoutId);
        watchTimeoutId = null;
    }
};

const stopWatchingScan = () => {
    clearWatchTimeout();
    hasSeenScanStart = false;
    setIsWatchingScan(false);
    forgetEditedSongs();
};

/**
 * Watches for the server's next scan, and reads the library again once it is done. `timeoutMs`:
 * how long a scan may take to start (the mubox backend waits a quiet minute after tag edits).
 */
export const startScanWatch = (timeoutMs = SCAN_WATCH_TIMEOUT_MS) => {
    if (!isWatchingScan) {
        hasSeenScanStart = false;
        watchStartedAt = Date.now();
        firstLastScan = undefined;
        watchDeadline = 0;
    }
    setIsWatchingScan(true);
    const deadline = Date.now() + timeoutMs;
    if (deadline <= watchDeadline) return;
    watchDeadline = deadline;
    clearWatchTimeout();
    watchTimeoutId = setTimeout(() => {
        watchTimeoutId = null;
        if (isWatchingScan && !hasSeenScanStart) {
            stopWatchingScan();
        }
    }, timeoutMs);
};

/** The scan ended since the watch began: seen running, or the last scan is a newer one. */
const scanEnded = (lastScan: string | undefined) => {
    if (hasSeenScanStart) return true;
    if (firstLastScan === undefined) firstLastScan = lastScan ?? null;
    else if ((lastScan ?? null) !== firstLastScan) return true;
    const at = lastScan ? Date.parse(lastScan) : NaN;
    return !Number.isNaN(at) && at >= watchStartedAt;
};

const invalidateLibraryQueriesAfterScan = (queryClient: QueryClient, serverId: string) => {
    return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.songs.root(serverId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albums.root(serverId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.albumArtists.root(serverId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.artists.root(serverId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.genres.root(serverId) }),
        queryClient.invalidateQueries({ queryKey: [serverId, 'folders'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.musicFolders.list(serverId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.search.root(serverId) }),
        queryClient.invalidateQueries({ queryKey: [serverId, 'tags'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.roles.list(serverId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.playlists.root(serverId) }),
        queryClient.invalidateQueries({ queryKey: [serverId, 'home'] }),
        queryClient.invalidateQueries({ queryKey: ['home'] }),
    ]);
};

const finishScanWatch = (queryClient: QueryClient, serverId: string) => {
    // every place that shows the scan status runs this; the first one does the work
    if (!isWatchingScan) {
        return;
    }

    clearWatchTimeout();
    hasSeenScanStart = false;
    setIsWatchingScan(false);
    invalidateLibraryQueriesAfterScan(queryClient, serverId).then(() =>
        refreshEditedQueueSongs(queryClient, serverId),
    );
};

eventEmitter.on('TAG_EDITED', (payload) => {
    markSongsEdited({ ids: payload.id });
    startScanWatch();
});

export const useScanStatus = () => {
    const serverId = useCurrentServerId();
    const queryClient = useQueryClient();
    const isWatching = useSyncExternalStore(subscribeWatchingScan, getIsWatchingScan);

    const query = useQuery({
        ...sharedQueries.scanStatus({
            options: {
                enabled: isWatching && Boolean(serverId),
                refetchInterval: SCAN_STATUS_POLL_INTERVAL_MS,
                retry: false,
                staleTime: 0,
                throwOnError: false,
            },
            query: null,
            serverId,
        }),
    });

    useEffect(() => {
        if (!isWatching || !query.isFetched || query.isFetching || !query.data || !serverId) {
            return;
        }

        // an answer from before this watch began says nothing about its scan
        if (query.dataUpdatedAt < watchStartedAt) {
            return;
        }

        if (query.data.scanning) {
            hasSeenScanStart = true;
            clearWatchTimeout();
            return;
        }

        // Keep polling until the scan has actually started (or a newer one ended), then stop.
        if (scanEnded(query.data.lastScan)) {
            finishScanWatch(queryClient, serverId);
        }
    }, [
        isWatching,
        query.data,
        query.dataUpdatedAt,
        query.isFetched,
        query.isFetching,
        queryClient,
        serverId,
    ]);

    return {
        ...query,
        isScanning: query.data?.scanning === true,
        isWatching,
    };
};
