import { closeModal, openModal } from '@mantine/modals';
import i18n from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { useChooseSong, useFindAction } from '/@/renderer/features/mubox/api/mubox-api';
import { Find, FindCandidate } from '/@/renderer/features/mubox/api/types';
import { YoutubeCover } from '/@/renderer/features/mubox/components/mubox-cover';
import { formatDuration } from '/@/renderer/features/mubox/downloader/check-results';
import '/@/renderer/features/mubox/i18n/register';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

const trackUrl = (id: string) => `https://music.youtube.com/watch?v=${encodeURIComponent(id)}`;

/** One YouTube Music result, as a video row of the check results: cover, title, who and how long. */
const CandidateRow = ({
    busy,
    candidate,
    onDownload,
}: {
    busy: boolean;
    candidate: FindCandidate;
    onDownload: () => void;
}) => {
    const { t } = useTranslation();
    const who = candidate.artists?.length
        ? candidate.artists.join(', ')
        : candidate.channel?.replace(/ - Topic$/, '');
    const meta = [who, formatDuration(candidate.duration)].filter(Boolean).join(' · ');

    return (
        <li className={styles.row}>
            <YoutubeCover videoId={candidate.id} />
            <div className={styles.body}>
                <div className={styles.title}>
                    <a
                        className={`${styles.titleText} ${styles.titleLink}`}
                        href={trackUrl(candidate.id)}
                        rel="noopener noreferrer"
                        target="_blank"
                        title={candidate.title ?? candidate.id}
                    >
                        {candidate.title || candidate.id}
                    </a>
                </div>
                {meta && <div className={styles.meta}>{meta}</div>}
                {candidate.why && <div className={styles.meta}>{candidate.why}</div>}
            </div>
            <div className={styles.actions}>
                <Button loading={busy} onClick={onDownload} size="compact-sm" variant="default">
                    {t('mubox.downloader.choose.download')}
                </Button>
            </div>
        </li>
    );
};

const ChooseSongBody = ({ find, modalId }: { find: Find; modalId: string }) => {
    const { t } = useTranslation();
    const choose = useChooseSong();
    const skip = useFindAction();
    const [url, setUrl] = useState('');
    const [error, setError] = useState<string>();
    const [picked, setPicked] = useState<string>();

    const candidates = find.candidates ?? [];

    const run = (choice: { url?: string; videoId?: string }) => {
        setError(undefined);
        setPicked(choice.videoId ?? 'link');
        choose.mutate(
            { id: find.id, ...choice },
            {
                onError: (err) => {
                    // a bad link shows under the box; anything else as a toast, like the other actions
                    if (choice.url) {
                        setError(getMuboxErrorMessage(err));
                    } else {
                        toast.error({ message: getMuboxErrorMessage(err) });
                    }
                },
                onSuccess: () => {
                    toast.success({
                        message: t('mubox.downloader.choose.downloading', { title: find.title }),
                    });
                    closeModal(modalId);
                },
            },
        );
    };

    const onSkip = () =>
        skip.mutate(
            { action: 'cancel', id: find.id },
            {
                onError: (err) => toast.error({ message: getMuboxErrorMessage(err) }),
                onSuccess: () => closeModal(modalId),
            },
        );

    return (
        <Stack gap="md">
            <Text>
                {find.artists
                    ? t('mubox.downloader.choose.body', {
                          artists: find.artists,
                          title: find.title,
                      })
                    : t('mubox.downloader.choose.bodyNoArtists', { title: find.title })}
                {find.duration ? ` (${formatDuration(find.duration)})` : ''}
            </Text>
            {candidates.length > 0 ? (
                <ul className={`${styles.list} ${styles.scrollY}`} style={{ maxHeight: '20rem' }}>
                    {candidates.map((candidate) => (
                        <CandidateRow
                            busy={choose.isPending && picked === candidate.id}
                            candidate={candidate}
                            key={candidate.id}
                            onDownload={() => run({ videoId: candidate.id })}
                        />
                    ))}
                </ul>
            ) : (
                <Text isMuted size="sm">
                    {t('mubox.downloader.choose.noResults')}
                </Text>
            )}
            <Stack gap="xs">
                <Text size="sm">{t('mubox.downloader.choose.link')}</Text>
                <Group gap="sm" wrap="nowrap">
                    <TextInput
                        error={error}
                        onChange={(event) => setUrl(event.currentTarget.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && url.trim()) {
                                run({ url: url.trim() });
                            }
                        }}
                        placeholder="https://music.youtube.com/watch?v=..."
                        style={{ flex: 1 }}
                        value={url}
                    />
                    <Button
                        disabled={!url.trim()}
                        loading={choose.isPending && picked === 'link'}
                        onClick={() => run({ url: url.trim() })}
                        variant="filled"
                    >
                        {t('mubox.downloader.choose.useLink')}
                    </Button>
                </Group>
            </Stack>
            <Group justify="space-between">
                <Button
                    loading={skip.isPending}
                    onClick={onSkip}
                    tooltip={{ label: t('mubox.downloader.choose.skipHint') }}
                    variant="subtle"
                >
                    {t('mubox.downloader.choose.skip')}
                </Button>
            </Group>
        </Stack>
    );
};

let counter = 0;

/**
 * A Spotify song whose YouTube Music results don't clearly match it (or that was marked as the wrong song): the
 * user downloads one of the results, pastes a link to the right one, or skips it. Nothing downloads until then.
 */
export function openChooseSongDialog(find: Find) {
    const modalId = `mubox-choose-song-${(counter += 1)}`;
    openModal({
        children: <ChooseSongBody find={find} modalId={modalId} />,
        modalId,
        size: 'lg',
        title: i18n.t('mubox.downloader.choose.title'),
    });
}
