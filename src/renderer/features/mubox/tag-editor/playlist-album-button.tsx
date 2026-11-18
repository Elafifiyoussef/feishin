import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { applyBatch, planBatch } from '/@/renderer/features/mubox/api/mubox-api';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import '/@/renderer/features/mubox/i18n/register';
import { resolveSongs } from '/@/renderer/features/mubox/lib/resolve-songs';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Popover } from '/@/shared/components/popover/popover';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

interface PlaylistAlbumButtonProps {
    /** Edits not saved yet would be lost by the reload afterwards, so the button waits for a save. */
    hasUnsavedChanges: boolean;
    /** Reloads the dialog's values from the files. */
    onApplied: () => void;
    songs: { path?: null | string }[];
}

/**
 * Edit Metadata, next to "Add field": set the album and track numbers of the songs in the dialog from a
 * YouTube playlist or album link (the playlist's title, each song's own position in it). mubox writes
 * them right away (with undo), then the dialog shows the new values.
 */
export const PlaylistAlbumButton = ({
    hasUnsavedChanges,
    onApplied,
    songs,
}: PlaylistAlbumButtonProps) => {
    const { t } = useTranslation();
    const { isSupported } = useMuboxAccess();
    const [opened, setOpened] = useState(false);
    const [url, setUrl] = useState('');
    const [error, setError] = useState<null | string>(null);
    const [busy, setBusy] = useState(false);

    if (!isSupported) return null;

    const apply = async () => {
        setBusy(true);
        setError(null);
        try {
            const { ids } = await resolveSongs(songs);
            if (!ids.length) throw new Error(t('mubox.menu.noTracks'));
            const plan = await planBatch(ids, { type: 'playlist', url: url.trim() });
            if (!plan.items.length) {
                throw new Error(plan.skipped[0]?.reason ?? t('mubox.playlistAlbum.nothing'));
            }
            const batch = crypto.randomUUID();
            const result = await applyBatch(
                plan.items.map(({ changes, video_id }) => ({ changes: changes ?? {}, video_id })),
                batch,
                t('mubox.playlistAlbum.label'),
            );
            toast.success({
                message: t('mubox.playlistAlbum.done', {
                    album: plan.playlist_title ?? '',
                    count: result.done,
                }),
            });
            setOpened(false);
            setUrl('');
            onApplied();
        } catch (err) {
            setError(getMuboxErrorMessage(err));
        }
        setBusy(false);
    };

    return (
        <Popover onChange={setOpened} opened={opened} position="bottom-end" width={360}>
            <Popover.Target>
                <ActionIcon
                    icon="playlist"
                    onClick={() => setOpened((value) => !value)}
                    tooltip={{ label: t('mubox.playlistAlbum.title') }}
                    variant="default"
                />
            </Popover.Target>
            <Popover.Dropdown>
                <Stack gap="sm">
                    <Text size="sm">{t('mubox.playlistAlbum.body')}</Text>
                    <TextInput
                        error={error}
                        onChange={(event) => setUrl(event.currentTarget.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && url.trim() && !hasUnsavedChanges) apply();
                        }}
                        placeholder="https://music.youtube.com/playlist?list=..."
                        value={url}
                    />
                    {hasUnsavedChanges && (
                        <Text isMuted size="sm">
                            {t('mubox.playlistAlbum.saveFirst')}
                        </Text>
                    )}
                    <Button
                        disabled={!url.trim() || hasUnsavedChanges}
                        loading={busy}
                        onClick={apply}
                        variant="filled"
                    >
                        {t('mubox.playlistAlbum.apply')}
                    </Button>
                </Stack>
            </Popover.Dropdown>
        </Popover>
    );
};
