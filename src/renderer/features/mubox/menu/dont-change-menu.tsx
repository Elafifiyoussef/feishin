import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import {
    addCleanupLock,
    CleanupLock,
    cleanupKeys,
    cleanupQueries,
    removeCleanupLock,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { fieldLabel } from '/@/renderer/features/mubox/health/format';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import '/@/renderer/features/mubox/i18n/register';
import { useResolvedSongs } from '/@/renderer/features/mubox/lib/resolve-songs';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { toast } from '/@/shared/components/toast/toast';

/** The fields a song can be locked on one by one from the menu (the rest come with the whole song). */
const SONG_FIELDS = ['title', 'artist', 'album', 'track', 'date', 'genre', 'cover'] as const;

interface DontChangeMenuProps {
    /** Albums by name: one album lock each. */
    albumNames?: string[];
    /** Artists by name: one artist lock each. */
    artistNames?: string[];
    /** Songs the menu was opened for: a song lock, or a field lock on each. */
    songs?: { path?: null | string }[];
}

/**
 * The library cleanup's "Don't change" entry in the song, album and artist menus. A lock keeps the
 * cleanup away from what it covers until it is unlocked on the Library Health page.
 */
export const DontChangeMenu = ({ albumNames, artistNames, songs }: DontChangeMenuProps) => {
    const { t } = useTranslation();
    const { isAdmin, isSupported } = useMuboxAccess();
    const queryClient = useQueryClient();
    const { ids } = useResolvedSongs(songs, isSupported && isAdmin && !!songs?.length);
    const locks = useQuery({
        ...cleanupQueries.locks(),
        enabled: isSupported && isAdmin && !!songs?.length,
    });

    if (!isSupported || !isAdmin) return null;

    /** The locks on these songs, whole or on one field. Locked when every song has one. */
    const songLocks = (field?: string) => {
        const found = (locks.data?.locks ?? []).filter(
            (l: CleanupLock) =>
                l.video_id !== null &&
                ids.includes(l.video_id) &&
                (field ? l.scope === 'field' && l.field === field : l.scope === 'song'),
        );
        const covered = new Set(found.map((l) => l.video_id));
        return { found, locked: ids.length > 0 && ids.every((id) => covered.has(id)) };
    };

    const unlock = async (found: CleanupLock[]) => {
        try {
            await Promise.all(found.map((l) => removeCleanupLock(l.id)));
            toast.success({ message: t('mubox.cleanup.locks.unlocked') });
            queryClient.invalidateQueries({ queryKey: cleanupKeys.all() });
        } catch (error) {
            toast.error({ message: (error as Error).message });
        }
    };

    const lock = async (body: Parameters<typeof addCleanupLock>[0]) => {
        try {
            await addCleanupLock(body);
            toast.success({ message: t('mubox.cleanup.dontTouch.done') });
            queryClient.invalidateQueries({ queryKey: cleanupKeys.all() });
        } catch (error) {
            toast.error({ message: (error as Error).message });
        }
    };

    const names = (list?: string[]) => [
        ...new Set((list ?? []).map((n) => n.trim()).filter(Boolean)),
    ];

    if (songs) {
        const whole = songLocks();
        return (
            <ContextMenu.Submenu>
                <ContextMenu.SubmenuTarget>
                    <ContextMenu.Item
                        disabled={ids.length === 0}
                        leftIcon="lock"
                        onSelect={(event) => event.preventDefault()}
                        rightIcon="arrowRightS"
                    >
                        {t('mubox.cleanup.dontTouch.menu')}
                    </ContextMenu.Item>
                </ContextMenu.SubmenuTarget>
                <ContextMenu.SubmenuContent>
                    <ContextMenu.Item
                        leftIcon="lock"
                        onSelect={() =>
                            whole.locked
                                ? unlock(whole.found)
                                : lock({ scope: 'song', video_ids: ids })
                        }
                        rightIcon={whole.locked ? 'lock' : undefined}
                    >
                        {t('mubox.cleanup.dontTouch.song')}
                    </ContextMenu.Item>
                    <ContextMenu.Divider />
                    {SONG_FIELDS.map((field) => {
                        const held = songLocks(field);
                        return (
                            <ContextMenu.Item
                                key={field}
                                onSelect={() =>
                                    held.locked
                                        ? unlock(held.found)
                                        : lock({ field, scope: 'field', video_ids: ids })
                                }
                                rightIcon={held.locked ? 'lock' : undefined}
                            >
                                {fieldLabel(field)}
                            </ContextMenu.Item>
                        );
                    })}
                </ContextMenu.SubmenuContent>
            </ContextMenu.Submenu>
        );
    }

    const albums = names(albumNames);
    const artists = names(artistNames);
    if (!albums.length && !artists.length) return null;

    return (
        <>
            {albums.length > 0 && (
                <ContextMenu.Item
                    leftIcon="lock"
                    onSelect={() => albums.forEach((name) => void lock({ name, scope: 'album' }))}
                >
                    {t('mubox.cleanup.dontTouch.album')}
                </ContextMenu.Item>
            )}
            {artists.length > 0 && (
                <ContextMenu.Item
                    leftIcon="lock"
                    onSelect={() => artists.forEach((name) => void lock({ name, scope: 'artist' }))}
                >
                    {t('mubox.cleanup.dontTouch.artist')}
                </ContextMenu.Item>
            )}
        </>
    );
};
