import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { openBatchDialog } from '/@/renderer/features/mubox/batch/open-dialogs';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import '/@/renderer/features/mubox/i18n/register';
import { resolveSongs, useResolvedSongs } from '/@/renderer/features/mubox/lib/resolve-songs';
import { getAlbumSongsById } from '/@/renderer/features/player/utils';
import { useAuthStore } from '/@/renderer/store/auth.store';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { toast } from '/@/shared/components/toast/toast';

interface MuboxMenuGroupProps {
    /** Albums the menu was opened for: their songs are fetched when the action is picked. */
    albumIds?: string[];
    /** Kept for the callers; the album cover is edited in Edit Metadata now. */
    albumName?: string;
    /** The songs the menu was opened for (one, or the whole selection). */
    songs?: { path?: null | string }[];
}

/**
 * mubox's entry in Feishin's song and album context menus: "Move to trash..." (admin only), with a
 * preview and undo. Editing tags and covers is Feishin's own "Edit Metadata" (crop and "album from a
 * playlist link" were added there).
 */
export const MuboxMenuGroup = ({ albumIds, songs }: MuboxMenuGroupProps) => {
    const { t } = useTranslation();
    const { isAdmin, isSupported } = useMuboxAccess();
    const queryClient = useQueryClient();
    const { ids } = useResolvedSongs(songs, isSupported && isAdmin && !albumIds);

    if (!isSupported || !isAdmin) return null;

    const trash = async () => {
        let selectedIds = ids;
        if (albumIds) {
            try {
                const serverId = useAuthStore.getState().currentServer?.id ?? '';
                const res = await getAlbumSongsById({ id: albumIds, queryClient, serverId });
                selectedIds = (await resolveSongs(res?.items ?? [])).ids;
            } catch {
                selectedIds = [];
            }
        }
        if (!selectedIds.length) {
            toast.warn({ message: t('mubox.menu.noTracks') });
            return;
        }
        openBatchDialog({ actionKey: 'delete', selectedIds });
    };

    return (
        <ContextMenu.Item
            disabled={albumIds ? albumIds.length === 0 : ids.length === 0}
            leftIcon="delete"
            onSelect={trash}
        >
            {t('mubox.batch.actions.trash')}
        </ContextMenu.Item>
    );
};
