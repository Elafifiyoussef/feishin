import { useTranslation } from 'react-i18next';

import {
    downloadCollectionById,
    downloadSongs,
    removeCollection,
    removeSongDownloads,
} from '/@/renderer/features/offline/downloads';
import {
    collectionId,
    isOfflineSupported,
    offlineKey,
    useOfflineStore,
} from '/@/renderer/features/offline/offline-store';
import { useCurrentServerId } from '/@/renderer/store';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Song } from '/@/shared/types/domain-types';

interface DownloadMenuActionProps {
    /** download these albums as collections */
    albumIds?: string[];
    /** download these playlists as collections */
    playlistIds?: string[];
    /** download these songs one by one */
    songs?: Song[];
}

/** "Download" / "Remove download" for songs, albums and playlists (desktop only). */
export const DownloadMenuAction = ({ albumIds, playlistIds, songs }: DownloadMenuActionProps) => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const collections = useOfflineStore((state) => state.collections);
    const entries = useOfflineStore((state) => state.entries);

    if (!isOfflineSupported) return null;

    const kind = albumIds ? 'album' : 'playlist';
    const ids = albumIds ?? playlistIds ?? [];
    const collectionIds = ids.map((id) => collectionId(serverId, kind, id));
    const downloaded = songs
        ? songs.some((song) =>
              entries[offlineKey(song._serverId, song.id)]?.reasons.includes('song'),
          )
        : collectionIds.length > 0 && collectionIds.every((id) => collections[id]);

    const onSelect = async () => {
        if (songs) {
            if (downloaded) await removeSongDownloads(songs);
            else await downloadSongs(songs);
            return;
        }
        if (downloaded) {
            for (const id of collectionIds) await removeCollection(id);
        } else {
            for (const id of ids) await downloadCollectionById(kind, serverId, id);
        }
    };

    return (
        <ContextMenu.Item leftIcon={downloaded ? 'delete' : 'cache'} onSelect={onSelect}>
            {downloaded ? t('mubox.offline.removeDownload') : t('mubox.offline.download')}
        </ContextMenu.Item>
    );
};
