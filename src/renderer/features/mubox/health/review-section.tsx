import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import {
    acceptAlbumReview,
    acceptReview,
    AlbumReviewItem,
    CleanupCover,
    cleanupQueries,
    rejectReview,
    ReviewChoice,
    SongReviewItem,
    useInvalidateCleanup,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { MuboxCover } from '/@/renderer/features/mubox/components/mubox-cover';
import { MuboxStateMessage } from '/@/renderer/features/mubox/components/mubox-state-message';
import {
    fieldLabel,
    formatValue,
    sameValue,
    sourceLabel,
} from '/@/renderer/features/mubox/health/format';
import { useMuboxCoverSrc } from '/@/renderer/features/mubox/hooks/use-mubox-cover';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Select } from '/@/shared/components/select/select';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

/** The order fields are listed in: what people read first, the ids last. */
const ORDER = [
    'title',
    'artist',
    'artists',
    'album',
    'albumartist',
    'track',
    'disc',
    'date',
    'genre',
    'artist_sort',
    'albumartist_sort',
    'comp',
    'isrc',
    'acoustid_id',
    'mb_trackid',
    'mb_artistid',
    'mb_albumid',
    'mb_releasegroupid',
    'mb_albumartistid',
];

const byOrder = (a: string, b: string) => {
    const ia = ORDER.indexOf(a);
    const ib = ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
};

type Pick = { index: number; kind: 'option' } | { kind: 'keep' } | { kind: 'own'; value: string };

const pickKey = (pick: Pick) => (pick.kind === 'option' ? `option:${pick.index}` : pick.kind);

const CurrentCover = ({ cover, videoId }: { cover: CleanupCover | null; videoId: string }) => {
    const { t } = useTranslation();
    const { failed, src } = useMuboxCoverSrc(videoId);
    return (
        <div className={styles.coverBox}>
            {cover && !failed && src ? (
                <img alt="" src={src} />
            ) : (
                <Icon color="muted" icon="emptySongImage" size="4xl" />
            )}
            <span>
                {t('mubox.cleanup.cover.current')}
                {': '}
                {cover?.width
                    ? t('mubox.cleanup.cover.size', { height: cover.height, width: cover.width })
                    : t('mubox.cleanup.cover.none')}
            </span>
        </div>
    );
};

const SongCard = ({ item }: { item: SongReviewItem }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const fields = Object.keys(item.data.fields).sort(byOrder);
    const [picks, setPicks] = useState<Record<string, Pick>>(() =>
        Object.fromEntries(fields.map((f) => [f, { index: 0, kind: 'option' } as Pick])),
    );
    const [busy, setBusy] = useState(false);
    const coverField = item.data.fields.cover;
    const coverOption = coverField?.options[0]?.value as null | { size?: number; url: string };

    const act = async (task: () => Promise<unknown>) => {
        setBusy(true);
        try {
            await task();
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
            setBusy(false);
        }
    };

    const apply = () => {
        const choice: ReviewChoice = {};
        for (const [field, pick] of Object.entries(picks)) {
            if (pick.kind === 'keep') choice[field] = { skip: true };
            else if (pick.kind === 'own') choice[field] = { value: pick.value };
            else choice[field] = { option: pick.index };
        }
        return act(() => acceptReview(item.id, choice));
    };

    const via = item.data.match?.via;

    return (
        <li className={styles.card}>
            <div className={styles.cardHead}>
                <MuboxCover videoId={item.video_id} />
                <div style={{ minWidth: 0 }}>
                    <Text fw={500} truncate>
                        {item.song.title || item.video_id}
                    </Text>
                    <Text isMuted size="sm" truncate>
                        {[item.song.artist, item.song.album].filter(Boolean).join(' - ')}
                    </Text>
                </div>
                {via && (
                    <Badge variant="outline">
                        {t(`mubox.cleanup.why.${via}`)} {item.data.match?.score}
                    </Badge>
                )}
            </div>

            {(['single', 'has genre', 'artist genre'] as const).map(
                (why) =>
                    Object.values(item.data.fields).some((f) => f.why === why) && (
                        <Text isMuted key={why} size="sm">
                            {t(`mubox.cleanup.whyNote.${why.replace(' ', '_')}`)}
                        </Text>
                    ),
            )}

            {coverField && coverOption && (
                <div className={styles.covers}>
                    <CurrentCover
                        cover={coverField.current as CleanupCover | null}
                        videoId={item.video_id}
                    />
                    <div className={styles.coverBox}>
                        <img alt="" src={coverOption.url} />
                        <span>
                            {t('mubox.cleanup.cover.suggested')}
                            {coverOption.size
                                ? `: ${t('mubox.cleanup.cover.suggestedSize', { size: coverOption.size })}`
                                : ''}
                            {` (${sourceLabel(coverField.options[0].source)})`}
                        </span>
                    </div>
                </div>
            )}

            <div className={styles.fields}>
                {fields.map((field) => {
                    const entry = item.data.fields[field];
                    const pick = picks[field];
                    const chosen =
                        pick.kind === 'option' ? entry.options[pick.index]?.value : undefined;
                    const changes =
                        pick.kind === 'own' ||
                        (pick.kind === 'option' && !sameValue(chosen, entry.current));
                    const data = [
                        ...entry.options.map((option, index) => ({
                            label: `${field === 'cover' ? t('mubox.cleanup.cover.suggested') : formatValue(option.value)} (${sourceLabel(option.source)}, ${option.score}${option.guess ? `, ${t('mubox.cleanup.guess')}` : ''})`,
                            value: `option:${index}`,
                        })),
                        { label: t('mubox.cleanup.keep'), value: 'keep' },
                        ...(field === 'cover'
                            ? []
                            : [{ label: t('mubox.cleanup.own'), value: 'own' }]),
                    ];
                    return (
                        <div key={field} style={{ display: 'contents' }}>
                            <span className={styles.fieldLabel}>{fieldLabel(field)}</span>
                            <span
                                className={`${styles.current} ${changes ? styles.changed : ''}`}
                                title={formatValue(entry.current)}
                            >
                                {formatValue(entry.current)}
                            </span>
                            <div>
                                <Select
                                    aria-label={fieldLabel(field)}
                                    data={data}
                                    onChange={(value) => {
                                        if (!value) return;
                                        setPicks((all) => ({
                                            ...all,
                                            [field]:
                                                value === 'keep'
                                                    ? { kind: 'keep' }
                                                    : value === 'own'
                                                      ? {
                                                            kind: 'own',
                                                            value:
                                                                entry.current === null
                                                                    ? ''
                                                                    : formatValue(entry.current),
                                                        }
                                                      : {
                                                            index: Number(value.split(':')[1]),
                                                            kind: 'option',
                                                        },
                                        }));
                                    }}
                                    size="xs"
                                    value={pickKey(pick)}
                                />
                                {pick.kind === 'own' && (
                                    <TextInput
                                        aria-label={t('mubox.cleanup.ownPlaceholder')}
                                        mt="xs"
                                        onChange={(event) => {
                                            const value = event.currentTarget.value;
                                            setPicks((all) => ({
                                                ...all,
                                                [field]: { kind: 'own', value },
                                            }));
                                        }}
                                        placeholder={t('mubox.cleanup.ownPlaceholder')}
                                        size="xs"
                                        value={pick.value}
                                    />
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className={styles.actions}>
                <Button
                    disabled={busy}
                    leftSection={<Icon icon="lock" />}
                    onClick={() => act(() => rejectReview(item.id, true))}
                    variant="subtle"
                >
                    {t('mubox.cleanup.neverTouch')}
                </Button>
                <Button
                    disabled={busy}
                    onClick={() => act(() => rejectReview(item.id))}
                    variant="default"
                >
                    {t('mubox.cleanup.reject')}
                </Button>
                <Button loading={busy} onClick={apply} variant="filled">
                    {t('mubox.cleanup.apply')}
                </Button>
            </div>
        </li>
    );
};

const AlbumCard = ({ item }: { item: AlbumReviewItem }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [busy, setBusy] = useState(false);
    const { blocked, current, proposed, split } = item.data;

    const act = async (action: 'apply' | 'keep' | 'unlock') => {
        setBusy(true);
        try {
            await acceptAlbumReview(item.id, action);
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
            setBusy(false);
        }
    };

    return (
        <li className={styles.card}>
            <div className={styles.cardHead}>
                <MuboxCover videoId={item.video_id} />
                <div style={{ minWidth: 0 }}>
                    <Text fw={500}>
                        {t('mubox.cleanup.album.title', { current: current ?? '', proposed })}
                    </Text>
                    {blocked.length > 0 && (
                        <Text isMuted size="sm">
                            {t('mubox.cleanup.album.blocked', {
                                count: blocked.length,
                                current: current ?? '',
                            })}
                        </Text>
                    )}
                    {split.length > 0 && (
                        <Text isMuted size="sm">
                            {t('mubox.cleanup.album.split', { count: split.length })}
                        </Text>
                    )}
                    <Text isMuted size="sm">
                        {t('mubox.cleanup.album.applyHelp')}
                    </Text>
                </div>
                <Badge variant="outline">{item.data.score}</Badge>
            </div>
            <div className={styles.actions}>
                <Button disabled={busy} onClick={() => act('keep')} variant="default">
                    {t('mubox.cleanup.album.keep')}
                </Button>
                {blocked.length > 0 && (
                    <Button
                        disabled={busy}
                        leftSection={<Icon icon="lockOpen" />}
                        onClick={() => act('unlock')}
                        variant="default"
                    >
                        {t('mubox.cleanup.album.unlock')}
                    </Button>
                )}
                <Button loading={busy} onClick={() => act('apply')} variant="filled">
                    {t('mubox.cleanup.album.apply')}
                </Button>
            </div>
        </li>
    );
};

/** Review cards: what each source suggests next to what the song has now; pick, type your own or keep. */
export const ReviewSection = () => {
    const { t } = useTranslation();
    const query = useQuery(cleanupQueries.review());
    const items = query.data?.items ?? [];

    if (query.isLoading) return <Spinner container />;
    if (query.isError) {
        return (
            <MuboxStateMessage
                description={getMuboxErrorMessage(query.error)}
                icon="wifiOff"
                title={t('mubox.status.unreachable')}
            />
        );
    }
    if (items.length === 0) {
        return (
            <MuboxStateMessage
                description={t('mubox.cleanup.empty.reviewHelp')}
                icon="success"
                title={t('mubox.cleanup.empty.review')}
            />
        );
    }
    return (
        <ul className={styles.page} style={{ listStyle: 'none', margin: 0 }}>
            {items.map((item) =>
                item.kind === 'album' ? (
                    <AlbumCard item={item} key={item.id} />
                ) : (
                    <SongCard item={item} key={item.id} />
                ),
            )}
        </ul>
    );
};
