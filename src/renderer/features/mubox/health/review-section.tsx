import { useQuery } from '@tanstack/react-query';
import { ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import {
    acceptAlbumReview,
    acceptReview,
    AlbumReviewItem,
    CleanupCover,
    CleanupOption,
    cleanupQueries,
    rejectReview,
    ReviewChoice,
    SongReviewItem,
    useInvalidateCleanup,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { MuboxCover } from '/@/renderer/features/mubox/components/mubox-cover';
import { MuboxStateMessage } from '/@/renderer/features/mubox/components/mubox-state-message';
import { fieldLabel, formatValue, sourceLabel } from '/@/renderer/features/mubox/health/format';
import { SAMPLE_ITEMS } from '/@/renderer/features/mubox/health/review-samples';
import { useMuboxCoverSrc } from '/@/renderer/features/mubox/hooks/use-mubox-cover';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Select } from '/@/shared/components/select/select';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Table } from '/@/shared/components/table/table';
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

type SongField = SongReviewItem['data']['fields'][string];

const pickKey = (pick: Pick) => (pick.kind === 'option' ? `option:${pick.index}` : pick.kind);

const pickOf = (value: string, entry: SongField): Pick => {
    if (value === 'keep') return { kind: 'keep' };
    if (value === 'own') {
        return { kind: 'own', value: entry.current === null ? '' : formatValue(entry.current) };
    }
    return { index: Number(value.split(':')[1]), kind: 'option' };
};

/** "MusicBrainz, 60 out of 100, a guess": where a suggestion comes from and how sure it is. */
const useOptionMeta = () => {
    const { t } = useTranslation();
    return (option: CleanupOption) => {
        const from = t('mubox.cleanup.card.from', {
            score: option.score,
            source: sourceLabel(option.source),
        });
        return option.guess ? `${from}, ${t('mubox.cleanup.card.guess')}` : from;
    };
};

/** What the card's buttons do. A sample card's buttons change nothing. */
const useActions = (preview: boolean | undefined) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [busy, setBusy] = useState(false);

    const act = async (task: () => Promise<unknown>) => {
        if (preview) {
            toast.info({ message: t('mubox.cleanup.card.sampleAction') });
            return;
        }
        setBusy(true);
        try {
            await task();
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
            setBusy(false);
        }
    };

    return { act, busy };
};

/** A long, thin arrow between what the song has now and what it would get. */
const LongArrow = () => (
    <svg
        aria-hidden
        className={styles.longArrow}
        fill="none"
        height="12"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        viewBox="0 0 48 12"
        width="48"
    >
        <path d="M1 6h45M40 1l6 5-6 5" />
    </svg>
);

interface ChangeRowProps {
    current: ReactNode;
    field: string;
    label?: string;
    suggestion: ReactNode;
}

/** One change on one line: the field, then what the song has now, an arrow and the suggestion. */
const ChangeRow = ({ current, field, label, suggestion }: ChangeRowProps) => (
    <Table.Tr>
        <Table.Td className={styles.fieldCell}>{label ?? fieldLabel(field)}</Table.Td>
        <Table.Td>
            <div className={styles.changeLine}>
                <span
                    className={styles.current}
                    title={typeof current === 'string' ? current : undefined}
                >
                    {current}
                </span>
                <LongArrow />
                {suggestion}
            </div>
        </Table.Td>
    </Table.Tr>
);

/** The rows of a card, in the same plain table as the hotkeys in Settings. */
const ChangeTable = ({ children }: { children: ReactNode }) => (
    <Table className={styles.changes} highlightOnHover={false} withColumnBorders withRowBorders>
        <Table.Tbody>{children}</Table.Tbody>
    </Table>
);

interface FieldRowProps {
    entry: SongField;
    field: string;
    onPick: (pick: Pick) => void;
    pick: Pick;
}

/**
 * A song field. Its suggestion is a list that holds every suggestion with where it comes from and
 * how sure it is, then Keep and Type my own. Type my own adds a box beside the list.
 */
const FieldRow = ({ entry, field, onPick, pick }: FieldRowProps) => {
    const { t } = useTranslation();
    const optionMeta = useOptionMeta();
    const byKey = new Map<string, CleanupOption>(
        entry.options.map((option, index) => [`option:${index}`, option]),
    );
    const data = [
        ...entry.options.map((option, index) => ({
            label: formatValue(option.value, field),
            value: `option:${index}`,
        })),
        { label: t('mubox.cleanup.keep'), value: 'keep' },
        { label: t('mubox.cleanup.own'), value: 'own' },
    ];

    return (
        <ChangeRow
            current={formatValue(entry.current, field)}
            field={field}
            suggestion={
                <>
                    <div className={styles.pick}>
                        <Select
                            aria-label={fieldLabel(field)}
                            data={data}
                            onChange={(value) => value && onPick(pickOf(value, entry))}
                            renderOption={({ option }) => {
                                const source = byKey.get(option.value);
                                return (
                                    <div className={styles.optionLine}>
                                        <span>{option.label}</span>
                                        {source && (
                                            <span className={styles.optionMeta}>
                                                {optionMeta(source)}
                                            </span>
                                        )}
                                    </div>
                                );
                            }}
                            value={pickKey(pick)}
                        />
                    </div>
                    {pick.kind === 'own' && (
                        <TextInput
                            aria-label={t('mubox.cleanup.ownPlaceholder')}
                            className={styles.own}
                            onChange={(event) =>
                                onPick({ kind: 'own', value: event.currentTarget.value })
                            }
                            placeholder={t('mubox.cleanup.ownPlaceholder')}
                            value={pick.value}
                        />
                    )}
                </>
            }
        />
    );
};

/** A suggestion with no other choice, in a box the size of a song row's list so the rows match. */
const FixedValue = ({ field, value }: { field: string; value: string }) => (
    <div className={styles.pick}>
        <TextInput aria-label={fieldLabel(field)} readOnly value={value} />
    </div>
);

const CurrentThumb = ({ cover, videoId }: { cover: CleanupCover | null; videoId: string }) => {
    const { t } = useTranslation();
    const { failed, src } = useMuboxCoverSrc(videoId);
    return (
        <span className={styles.thumb}>
            {cover && !failed && src ? (
                <img alt="" src={src} />
            ) : (
                <span className={styles.thumbEmpty}>
                    <Icon color="muted" icon="emptySongImage" size="lg" />
                </span>
            )}
            <span className={styles.thumbText}>
                {cover?.width
                    ? t('mubox.cleanup.cover.size', { height: cover.height, width: cover.width })
                    : t('mubox.cleanup.cover.none')}
            </span>
        </span>
    );
};

/** The cover, as a row like the others: the cover now, an arrow, the suggested one. */
const CoverRow = ({ entry, videoId }: { entry: SongField; videoId: string }) => {
    const { t } = useTranslation();
    const optionMeta = useOptionMeta();
    const option = entry.options[0];
    const value = option?.value as null | { size?: number; url: string };
    if (!option || !value?.url) return null;
    const size = value.size
        ? t('mubox.cleanup.cover.suggestedSize', { size: value.size })
        : t('mubox.cleanup.cover.suggested');
    return (
        <ChangeRow
            current={
                <CurrentThumb cover={entry.current as CleanupCover | null} videoId={videoId} />
            }
            field="cover"
            suggestion={
                <span className={styles.thumb}>
                    <img alt="" src={value.url} />
                    <span className={styles.thumbText}>{size}</span>
                    <span className={styles.optionMeta}>{optionMeta(option)}</span>
                </span>
            }
        />
    );
};

const NOTES = ['single', 'has genre', 'artist genre'] as const;

/**
 * A song card, in three groups with the same space between them: the song (cover, title, artist
 * and why it waits), the changes (a row each: now, an arrow, the suggestion), and the buttons.
 */
const SongCard = ({ item, preview }: { item: SongReviewItem; preview?: boolean }) => {
    const { t } = useTranslation();
    const { act, busy } = useActions(preview);
    const all = item.data.fields;
    const fields = Object.keys(all)
        .filter((f) => f !== 'cover')
        .sort(byOrder);
    const [picks, setPicks] = useState<Record<string, Pick>>(() =>
        Object.fromEntries(Object.keys(all).map((f) => [f, { index: 0, kind: 'option' } as Pick])),
    );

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
    const notes = NOTES.filter((why) => Object.values(all).some((f) => f.why === why));

    return (
        <li className={styles.card}>
            <section className={styles.group}>
                <div className={styles.cardHead}>
                    <MuboxCover videoId={item.video_id} />
                    <div className={styles.headText}>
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
                {notes.map((why) => (
                    <Text isMuted key={why} size="sm">
                        {t(`mubox.cleanup.whyNote.${why.replace(' ', '_')}`)}
                    </Text>
                ))}
            </section>

            <section className={styles.group}>
                <ChangeTable>
                    {all.cover && <CoverRow entry={all.cover} videoId={item.video_id} />}
                    {fields.map((field) => (
                        <FieldRow
                            entry={all[field]}
                            field={field}
                            key={field}
                            onPick={(pick) => setPicks((p) => ({ ...p, [field]: pick }))}
                            pick={picks[field]}
                        />
                    ))}
                </ChangeTable>
            </section>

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

/** The album fields a new release brings beside its name: one value, or "differs per song". */
const albumExtras = (values: AlbumReviewItem['data']['values'], mixed: string) => {
    const out: Record<string, string> = {};
    for (const perSong of Object.values(values ?? {})) {
        for (const [field, value] of Object.entries(perSong)) {
            if (field === 'album' || field === 'album_source') continue;
            const text = formatValue(value, field);
            out[field] = out[field] === undefined || out[field] === text ? text : mixed;
        }
    }
    return out;
};

/** An album card, in the same three groups as a song card. */
const AlbumCard = ({ item, preview }: { item: AlbumReviewItem; preview?: boolean }) => {
    const { t } = useTranslation();
    const { act, busy } = useActions(preview);
    const { blocked, current, proposed, songs, split, values } = item.data;
    const moving = Math.max(songs.length - blocked.length - split.length, 0);
    const mixed = t('mubox.cleanup.card.mixed');
    const extras = albumExtras(values, mixed);

    return (
        <li className={styles.card}>
            <section className={styles.group}>
                <div className={styles.cardHead}>
                    <MuboxCover videoId={item.video_id} />
                    <div className={styles.headText}>
                        <Text fw={500}>
                            {t('mubox.cleanup.album.title', { current: current ?? '', proposed })}
                        </Text>
                    </div>
                    <Badge variant="outline">{item.data.score}</Badge>
                </div>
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
            </section>

            <section className={styles.group}>
                <ChangeTable>
                    <ChangeRow
                        current={current ?? t('mubox.cleanup.noValue')}
                        field="album"
                        suggestion={<FixedValue field="album" value={proposed} />}
                    />
                    {Object.keys(extras)
                        .sort(byOrder)
                        .map((field) => (
                            <ChangeRow
                                current={mixed}
                                field={field}
                                key={field}
                                suggestion={<FixedValue field={field} value={extras[field]} />}
                            />
                        ))}
                    <ChangeRow
                        current={t('mubox.cleanup.card.songs', { count: songs.length })}
                        field="songs"
                        label={t('mubox.cleanup.card.songsLabel')}
                        suggestion={
                            <FixedValue
                                field={t('mubox.cleanup.card.songsLabel')}
                                value={t('mubox.cleanup.card.songs', { count: moving })}
                            />
                        }
                    />
                </ChangeTable>
            </section>

            <div className={styles.actions}>
                <Button
                    disabled={busy}
                    onClick={() => act(() => acceptAlbumReview(item.id, 'keep'))}
                    variant="default"
                >
                    {t('mubox.cleanup.album.keep')}
                </Button>
                {blocked.length > 0 && (
                    <Button
                        disabled={busy}
                        leftSection={<Icon icon="lockOpen" />}
                        onClick={() => act(() => acceptAlbumReview(item.id, 'unlock'))}
                        variant="default"
                    >
                        {t('mubox.cleanup.album.unlock')}
                    </Button>
                )}
                <Button
                    loading={busy}
                    onClick={() => act(() => acceptAlbumReview(item.id, 'apply'))}
                    variant="filled"
                >
                    {t('mubox.cleanup.album.apply')}
                </Button>
            </div>
        </li>
    );
};

/** Sample cards with made-up songs, so every kind of card and field can be seen without a run. */
const SampleCards = () => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    return (
        <div className={styles.samples}>
            <div>
                <Button
                    leftSection={<Icon icon={open ? 'arrowUpS' : 'arrowDownS'} />}
                    onClick={() => setOpen((o) => !o)}
                    size="compact-sm"
                    variant="subtle"
                >
                    {open ? t('mubox.cleanup.card.samplesHide') : t('mubox.cleanup.card.samples')}
                </Button>
            </div>
            {open && (
                <>
                    <Text isMuted size="sm">
                        {t('mubox.cleanup.card.samplesNote')}
                    </Text>
                    <ul className={styles.cardList}>
                        {SAMPLE_ITEMS.map((item) =>
                            item.kind === 'album' ? (
                                <AlbumCard item={item} key={item.id} preview />
                            ) : (
                                <SongCard item={item} key={item.id} preview />
                            ),
                        )}
                    </ul>
                </>
            )}
        </div>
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
    return (
        <div className={styles.page}>
            {items.length === 0 ? (
                <MuboxStateMessage
                    description={t('mubox.cleanup.empty.reviewHelp')}
                    icon="success"
                    title={t('mubox.cleanup.empty.review')}
                />
            ) : (
                <ul className={styles.cardList}>
                    {items.map((item) =>
                        item.kind === 'album' ? (
                            <AlbumCard item={item} key={item.id} />
                        ) : (
                            <SongCard item={item} key={item.id} />
                        ),
                    )}
                </ul>
            )}
            <SampleCards />
        </div>
    );
};
