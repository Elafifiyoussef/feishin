import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import {
    disableLikedDownloads,
    downloadCollectionById,
    enableLikedDownloads,
    removeCollection,
    syncCollectionById,
} from '/@/renderer/features/offline/downloads';
import {
    collectionId,
    isOfflineSupported,
    useCollectionProgress,
    useCollectionState,
    useOfflineStore,
} from '/@/renderer/features/offline/offline-store';
import { useCurrentServerId } from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Spinner } from '/@/shared/components/spinner/spinner';

interface DownloadToggleProps {
    /** the album or playlist id; not used for the liked songs */
    itemId?: string;
    kind: 'album' | 'liked' | 'playlist';
}

/**
 * The Download toggle of a header, next to Play and Favorite: not downloaded, downloading (with its
 * progress) or downloaded. Turning it off removes the songs nothing else needs. On the Favorites page
 * it is the "download liked songs" switch, the same state as in Settings.
 */
export const DownloadToggle = ({ itemId, kind }: DownloadToggleProps) => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const id = collectionId(serverId, kind, itemId);
    const collectionState = useCollectionState(id);
    const progress = useCollectionProgress(id);
    const likedAuto = useOfflineStore((state) => state.likedAuto);
    const offline = useOfflineStore((state) => state.offline);

    // opening a downloaded album or playlist brings it up to date with the server
    const downloadedNow = collectionState === 'downloaded';
    useEffect(() => {
        if (kind !== 'liked' && downloadedNow && !offline) syncCollectionById(id).catch(() => {});
    }, [downloadedNow, id, kind, offline]);

    if (!isOfflineSupported || !serverId) return null;

    const state = kind === 'liked' && !likedAuto ? 'none' : collectionState;

    const onClick = async () => {
        if (kind === 'liked') {
            if (state === 'none') await enableLikedDownloads(serverId);
            else await disableLikedDownloads();
            return;
        }
        if (state === 'none') await downloadCollectionById(kind, serverId, itemId!);
        else await removeCollection(id);
    };

    const label =
        state === 'downloaded'
            ? t('mubox.offline.removeDownload')
            : state === 'downloading'
              ? t('mubox.offline.downloading', { percent: Math.round((progress ?? 0) * 100) })
              : t('mubox.offline.download');

    return (
        <ActionIcon
            disabled={offline && state === 'none'}
            icon={
                state === 'downloading'
                    ? undefined
                    : state === 'downloaded'
                      ? 'circleArrowDown'
                      : 'download'
            }
            iconProps={state === 'downloaded' ? { color: 'primary' } : undefined}
            onClick={onClick}
            size="lg"
            tooltip={{ label }}
            variant="transparent"
        >
            {state === 'downloading' ? <Spinner size="lg" /> : null}
        </ActionIcon>
    );
};
