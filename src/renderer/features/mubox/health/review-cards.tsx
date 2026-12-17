import {
    createContext,
    memo,
    ReactNode,
    SetStateAction,
    useCallback,
    useContext,
    useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import {
    acceptAlbumReview,
    acceptReview,
    AcoustidAnswer,
    AlbumReviewItem,
    CleanupCover,
    CleanupOption,
    recheckReview,
    rejectReview,
    ReviewChoice,
    SongReviewItem,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { MuboxCover } from '/@/renderer/features/mubox/components/mubox-cover';
import {
    ChangeRow,
    ChangeTable,
    CollapseButton,
    CoverThumb,
} from '/@/renderer/features/mubox/health/change-table';
import { fieldLabel, formatValue, sourceLabel } from '/@/renderer/features/mubox/health/format';
import {
    AlbumGroup,
    ChangeKind,
    visibleFields,
} from '/@/renderer/features/mubox/health/review-kinds';
import { SongLink } from '/@/renderer/features/mubox/health/song-link';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Select } from '/@/shared/components/select/select';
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

/**
 * What the cards' buttons go through. A card leaves the list at once and its request waits its
 * turn behind the others, so the page never waits on the backend; a card whose request fails
 * comes back with a message.
 */
export interface ReviewActions {
    /** Runs one request after the ones before it; the lists are read again once none is left. */
    enqueue: <T>(task: () => Promise<T>) => Promise<T>;
    /** Takes the fields off the card (all of them: the card goes); null for a whole album card. */
    hide: (id: number, fields: null | string[]) => void;
    /** Each card's own choices (open, picks), kept while the card is out of view and not drawn. */
    kept: Map<string, unknown>;
    settle: (id: number, fields: null | string[], task: () => Promise<unknown>) => void;
}

export const ReviewContext = createContext<null | ReviewActions>(null);

const useReview = () => {
    const actions = useContext(ReviewContext);
    if (!actions) throw new Error('Review cards need the review section around them');
    return actions;
};

/** Like useState, but the value outlives the card: scrolled out of view and back, it is the same. */
const useKeptState = <T,>(key: string, initial: T) => {
    const { kept } = useReview();
    const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial));
    const set = useCallback(
        (next: SetStateAction<T>) =>
            setValue((previous) => {
                const value = typeof next === 'function' ? (next as (was: T) => T)(previous) : next;
                kept.set(key, value);
                return value;
            }),
        [key, kept],
    );
    return [value, set] as const;
};

type Pick = { index: number; kind: 'option' } | { kind: 'keep' } | { kind: 'own'; value: string };

type SongField = SongReviewItem['data']['fields'][string];

const FIRST: Pick = { index: 0, kind: 'option' };

const pickKey = (pick: Pick) => (pick.kind === 'option' ? `option:${pick.index}` : pick.kind);

const pickOf = (value: string, entry: SongField, field: string): Pick => {
    if (value === 'keep') return { kind: 'keep' };
    if (value === 'own') {
        const now = field === 'cover' || entry.current === null ? '' : formatValue(entry.current);
        return { kind: 'own', value: now };
    }
    return { index: Number(value.split(':')[1]), kind: 'option' };
};

const choiceOf = (picks: Record<string, Pick>, fields: string[]): ReviewChoice => {
    const choice: ReviewChoice = {};
    for (const field of fields) {
        const pick = picks[field] ?? FIRST;
        if (pick.kind === 'keep') choice[field] = { skip: true };
        else if (pick.kind === 'own') choice[field] = { value: pick.value };
        else choice[field] = { option: pick.index };
    }
    return choice;
};

/** How sure a suggestion is, as "88%" ("60%, a guess"). Where it comes from shows on hover. */
const OptionMeta = ({ option }: { option: CleanupOption }) => {
    const { t } = useTranslation();
    const score = t('mubox.cleanup.card.score', { score: option.score });
    return (
        <span className={styles.optionMeta} title={sourceLabel(option.source)}>
            {option.guess ? `${score}, ${t('mubox.cleanup.card.guess')}` : score}
        </span>
    );
};

interface PickListProps {
    data: { label: string; value: string }[];
    entry: SongField;
    field: string;
    onPick: (pick: Pick) => void;
    pick: Pick;
}

/** The list of choices of a row: every suggestion with how sure it is, then Keep and your own. */
const PickList = ({ data, entry, field, onPick, pick }: PickListProps) => {
    const byKey = new Map<string, CleanupOption>(
        entry.options.map((option, index) => [`option:${index}`, option]),
    );
    return (
        <Select
            aria-label={fieldLabel(field)}
            data={data}
            onChange={(value) => value && onPick(pickOf(value, entry, field))}
            renderOption={({ option }) => {
                const source = byKey.get(option.value);
                return (
                    <div className={styles.optionLine}>
                        <span>{option.label}</span>
                        {source && <OptionMeta option={source} />}
                    </div>
                );
            }}
            value={pickKey(pick)}
        />
    );
};

interface FieldRowProps {
    /** What the song has now, when it is not the entry's (an album group's "differs per song"). */
    current?: string;
    entry: SongField;
    field: string;
    onPick: (pick: Pick) => void;
    pick: Pick;
}

/**
 * A song field. Its suggestion is a list that holds every suggestion with where it comes from and
 * how sure it is, then Keep and Type my own. Type my own adds a box beside the list.
 */
const FieldRow = ({ current, entry, field, onPick, pick }: FieldRowProps) => {
    const { t } = useTranslation();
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
            current={current ?? formatValue(entry.current, field)}
            field={field}
            suggestion={
                <div className={styles.pick}>
                    <PickList data={data} entry={entry} field={field} onPick={onPick} pick={pick} />
                    {pick.kind === 'own' && (
                        <TextInput
                            aria-label={t('mubox.cleanup.ownPlaceholder')}
                            onChange={(event) =>
                                onPick({ kind: 'own', value: event.currentTarget.value })
                            }
                            placeholder={t('mubox.cleanup.ownPlaceholder')}
                            value={pick.value}
                        />
                    )}
                </div>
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

type CoverValue = null | { size?: null | number; url: string };

/**
 * The same picture at 250 px where the source offers one (Cover Art Archive, Deezer), for the small
 * preview box: a 1200 px picture per card is slow to load and to draw. Applying still uses `url`.
 */
const previewUrl = (url: string) =>
    url
        .replace(/^(https:\/\/[^/]*coverartarchive\.org\/.+)-(?:1200|500)\.jpg$/, '$1-250.jpg')
        .replace(/^(https:\/\/[^/]*dzcdn\.net\/images\/cover\/[0-9a-f]+\/)\d+x\d+-/, '$1250x250-');

/**
 * The picked cover, small, before its list. A picture that does not load says so, with Retry,
 * instead of the browser's broken image.
 */
const CoverPreview = ({ url }: { url: null | string }) => {
    const { t } = useTranslation();
    const [attempt, setAttempt] = useState(0);
    const [failed, setFailed] = useState(false);

    if (url && failed) {
        return (
            <span className={styles.coverPreview}>
                <span className={styles.previewBox}>
                    <Icon color="muted" icon="warn" />
                </span>
                <Text isMuted size="xs">
                    {t('mubox.cleanup.cover.failed')}
                </Text>
                <Button
                    onClick={() => {
                        setFailed(false);
                        setAttempt((n) => n + 1);
                    }}
                    size="compact-xs"
                    variant="subtle"
                >
                    {t('mubox.cleanup.cover.retry')}
                </Button>
            </span>
        );
    }
    return (
        <span className={styles.coverPreview}>
            <span className={styles.previewBox}>
                {url ? (
                    <img
                        alt=""
                        decoding="async"
                        key={attempt}
                        loading="lazy"
                        onError={() => setFailed(true)}
                        src={previewUrl(url)}
                    />
                ) : (
                    <Icon color="muted" icon="emptySongImage" />
                )}
            </span>
        </span>
    );
};

interface CoverRowProps {
    current?: string;
    entry: SongField;
    onPick: (pick: Pick) => void;
    pick: Pick;
    videoId: string;
}

/**
 * The cover, as a row like the others: the cover now, an arrow, then the picked one and its list:
 * each suggested cover, Keep, or a link to a picture of your own.
 */
const CoverRow = ({ current, entry, onPick, pick, videoId }: CoverRowProps) => {
    const { t } = useTranslation();
    const data = [
        ...entry.options.flatMap((option, index) => {
            const value = option.value as CoverValue;
            if (!value?.url) return [];
            const label = value.size
                ? t('mubox.cleanup.cover.suggestedSize', { size: value.size })
                : t('mubox.cleanup.cover.suggested');
            return [{ label, value: `option:${index}` }];
        }),
        { label: t('mubox.cleanup.keep'), value: 'keep' },
        { label: t('mubox.cleanup.cover.link'), value: 'own' },
    ];
    const url =
        pick.kind === 'option'
            ? ((entry.options[pick.index]?.value as CoverValue)?.url ?? null)
            : pick.kind === 'own'
              ? pick.value.trim() || null
              : null;

    return (
        <ChangeRow
            current={
                current ?? (
                    <CoverThumb cover={entry.current as CleanupCover | null} videoId={videoId} />
                )
            }
            field="cover"
            suggestion={
                <div className={styles.pick}>
                    {pick.kind !== 'keep' && <CoverPreview key={url ?? ''} url={url} />}
                    <PickList data={data} entry={entry} field="cover" onPick={onPick} pick={pick} />
                    {pick.kind === 'own' && (
                        <TextInput
                            aria-label={t('mubox.cleanup.cover.link')}
                            onChange={(event) =>
                                onPick({ kind: 'own', value: event.currentTarget.value })
                            }
                            placeholder={t('mubox.cleanup.cover.linkPlaceholder')}
                            value={pick.value}
                        />
                    )}
                </div>
            }
        />
    );
};

const ACOUSTID_STATES = [
    'bad_key',
    'error',
    'matched',
    'no_fpcalc',
    'no_key',
    'no_recording',
    'off',
    'unknown',
    'unreadable',
    'weak',
];

/** What fingerprinting answered for this song, so "matched by name" never hides why. */
const AcoustidNote = ({ answer }: { answer?: AcoustidAnswer | null }) => {
    const { t } = useTranslation();
    const state = answer && ACOUSTID_STATES.includes(answer.state) ? answer.state : 'notRecorded';
    return (
        <Text isMuted size="sm">
            {t(`mubox.cleanup.acoustid.${state}`, {
                detail: answer?.detail ?? '',
                score: answer?.score ?? 0,
            })}
        </Text>
    );
};

/** Look the card's songs up again; the new card (if any) takes this one's place. */
const useRecheck = (id: number, preview: boolean | undefined) => {
    const { t } = useTranslation();
    const { enqueue, hide } = useReview();
    const [checking, setChecking] = useState(false);

    const recheck = async () => {
        if (preview) {
            toast.info({ message: t('mubox.cleanup.card.sampleAction') });
            return;
        }
        setChecking(true);
        try {
            const result = await enqueue(() => recheckReview(id));
            hide(id, null);
            toast.success({
                message: result.reviewed
                    ? t('mubox.cleanup.recheck.done', { count: result.reviewed })
                    : t('mubox.cleanup.recheck.clean'),
            });
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setChecking(false);
        }
    };

    return { checking, recheck };
};

const RecheckButton = ({ checking, onClick }: { checking: boolean; onClick: () => void }) => {
    const { t } = useTranslation();
    return (
        <Button
            leftSection={<Icon icon="refresh" />}
            loading={checking}
            onClick={onClick}
            variant="subtle"
        >
            {t('mubox.cleanup.recheck.label')}
        </Button>
    );
};

const NOTES = ['single', 'has genre', 'artist genre'] as const;

interface SongCardProps {
    /** Fields an album group around the card already shows. */
    exclude?: string[];
    item: SongReviewItem;
    /** The kind of change the filter shows; the card shows only those fields. */
    kind?: ChangeKind | null;
    preview?: boolean;
}

/**
 * A song card, in three groups with the same space between them: the song (cover, title, artist
 * and why it waits), the changes (a row each: now, an arrow, the suggestion), and the buttons. The
 * arrow in its head hides everything but the head.
 */
export const SongCard = memo(({ exclude, item, kind = null, preview }: SongCardProps) => {
    const { t } = useTranslation();
    const { settle } = useReview();
    const { checking, recheck } = useRecheck(item.id, preview);
    const keyOf = `${preview ? 'sample' : 'song'}-${item.id}`;
    const [open, setOpen] = useKeptState(`${keyOf}-open`, true);
    const [picks, setPicks] = useKeptState<Record<string, Pick>>(`${keyOf}-picks`, {});
    const all = item.data.fields;
    const every = Object.keys(all);
    const shown = visibleFields(item, kind, exclude);
    if (shown.length === 0) return null;

    const fields = shown.filter((f) => f !== 'cover').sort(byOrder);
    const only = shown.length === every.length ? undefined : shown;
    const setPick = (field: string) => (pick: Pick) => setPicks((p) => ({ ...p, [field]: pick }));

    const act = (done: string[], task: () => Promise<unknown>) => {
        if (preview) toast.info({ message: t('mubox.cleanup.card.sampleAction') });
        else settle(item.id, done, task);
    };

    const via = item.data.match?.via;
    const notes = NOTES.filter((why) => Object.values(all).some((f) => f.why === why));

    return (
        <li className={styles.card}>
            <section className={styles.group}>
                <div className={styles.cardHead}>
                    <MuboxCover videoId={item.video_id} />
                    <div className={styles.headText}>
                        <SongLink
                            names={(item.data.fields.title?.options ?? []).map((o) =>
                                typeof o.value === 'string' ? o.value : null,
                            )}
                            preview={preview}
                            title={item.song.title || item.video_id}
                            videoId={item.video_id}
                        >
                            <Text component="span" fw={500} truncate>
                                {item.song.title || item.video_id}
                            </Text>
                        </SongLink>
                        <Text isMuted size="sm" truncate>
                            {[item.song.artist, item.song.album].filter(Boolean).join(' - ')}
                        </Text>
                    </div>
                    <div className={styles.headEnd}>
                        {via && (
                            <Badge variant="outline">
                                {t(`mubox.cleanup.why.${via}`)} {item.data.match?.score}
                            </Badge>
                        )}
                        <CollapseButton onToggle={() => setOpen((o) => !o)} open={open} />
                    </div>
                </div>
                {open && <AcoustidNote answer={item.data.acoustid} />}
                {open &&
                    notes.map((why) => (
                        <Text isMuted key={why} size="sm">
                            {t(`mubox.cleanup.whyNote.${why.replace(' ', '_')}`)}
                        </Text>
                    ))}
            </section>

            {open && (
                <section className={styles.group}>
                    <ChangeTable>
                        {shown.includes('cover') && (
                            <CoverRow
                                entry={all.cover}
                                onPick={setPick('cover')}
                                pick={picks.cover ?? FIRST}
                                videoId={item.video_id}
                            />
                        )}
                        {fields.map((field) => (
                            <FieldRow
                                entry={all[field]}
                                field={field}
                                key={field}
                                onPick={setPick(field)}
                                pick={picks[field] ?? FIRST}
                            />
                        ))}
                    </ChangeTable>
                </section>
            )}

            {open && (
                <div className={styles.actions}>
                    <RecheckButton checking={checking} onClick={recheck} />
                    <Button
                        leftSection={<Icon icon="lock" />}
                        onClick={() => act(every, () => rejectReview(item.id, true))}
                        variant="subtle"
                    >
                        {t('mubox.cleanup.neverTouch')}
                    </Button>
                    <Button
                        onClick={() => act(shown, () => rejectReview(item.id, false, only))}
                        variant="default"
                    >
                        {t('mubox.cleanup.reject')}
                    </Button>
                    <Button
                        onClick={() =>
                            act(shown, () => acceptReview(item.id, choiceOf(picks, shown), only))
                        }
                        variant="filled"
                    >
                        {t('mubox.cleanup.apply')}
                    </Button>
                </div>
            )}
        </li>
    );
});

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
export const AlbumCard = memo(({ item, preview }: { item: AlbumReviewItem; preview?: boolean }) => {
    const { t } = useTranslation();
    const { settle } = useReview();
    const { checking, recheck } = useRecheck(item.id, preview);
    const [open, setOpen] = useKeptState(`${preview ? 'sample' : 'album'}-${item.id}-open`, true);
    const { blocked, current, proposed, songs, split, values } = item.data;
    const moving = Math.max(songs.length - blocked.length - split.length, 0);
    const mixed = t('mubox.cleanup.card.mixed');
    const extras = albumExtras(values, mixed);

    const act = (action: 'apply' | 'keep' | 'unlock') => {
        if (preview) toast.info({ message: t('mubox.cleanup.card.sampleAction') });
        else settle(item.id, null, () => acceptAlbumReview(item.id, action));
    };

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
                    <div className={styles.headEnd}>
                        <Badge variant="outline">{item.data.score}</Badge>
                        <CollapseButton onToggle={() => setOpen((o) => !o)} open={open} />
                    </div>
                </div>
                {open && blocked.length > 0 && (
                    <Text isMuted size="sm">
                        {t('mubox.cleanup.album.blocked', {
                            count: blocked.length,
                            current: current ?? '',
                        })}
                    </Text>
                )}
                {open && split.length > 0 && (
                    <Text isMuted size="sm">
                        {t('mubox.cleanup.album.split', { count: split.length })}
                    </Text>
                )}
                {open && (
                    <Text isMuted size="sm">
                        {t('mubox.cleanup.album.applyHelp')}
                    </Text>
                )}
            </section>

            {open && (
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
            )}

            {open && (
                <div className={styles.actions}>
                    <RecheckButton checking={checking} onClick={recheck} />
                    <Button onClick={() => act('keep')} variant="default">
                        {t('mubox.cleanup.album.keep')}
                    </Button>
                    {blocked.length > 0 && (
                        <Button
                            leftSection={<Icon icon="lockOpen" />}
                            onClick={() => act('unlock')}
                            variant="default"
                        >
                            {t('mubox.cleanup.album.unlock')}
                        </Button>
                    )}
                    <Button onClick={() => act('apply')} variant="filled">
                        {t('mubox.cleanup.album.apply')}
                    </Button>
                </div>
            )}
        </li>
    );
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A group field as one entry: the suggestions every song of the group has, and what the songs
 * have now (null when it differs per song).
 */
const groupEntry = (group: AlbumGroup, field: string): { differs: boolean; entry: SongField } => {
    const entries = group.items.map((item) => item.data.fields[field]);
    const [first] = entries;
    return {
        differs: entries.some((entry) => !same(entry.current, first.current)),
        entry: {
            ...first,
            options: first.options.filter((option) =>
                entries.every((entry) => entry.options.some((o) => same(o.value, option.value))),
            ),
        },
    };
};

/** A group's choice for one of its songs: the same suggestion, at the place it has on that song. */
const choiceFor = (
    item: SongReviewItem,
    group: AlbumGroup,
    picks: Record<string, Pick>,
): ReviewChoice => {
    const choice: ReviewChoice = {};
    for (const field of group.fields) {
        const pick = picks[field] ?? FIRST;
        if (pick.kind === 'keep') choice[field] = { skip: true };
        else if (pick.kind === 'own') choice[field] = { value: pick.value };
        else {
            const value = groupEntry(group, field).entry.options[pick.index]?.value;
            const index = item.data.fields[field].options.findIndex((o) => same(o.value, value));
            choice[field] = { option: Math.max(index, 0) };
        }
    }
    return choice;
};

/**
 * The songs of one album that get the same changes, on one card: those changes once, with one
 * Apply for every song, then each song's own changes as its usual card.
 */
export const AlbumGroupCard = memo(
    ({
        group,
        kind,
        preview,
    }: {
        group: AlbumGroup;
        kind: ChangeKind | null;
        preview?: boolean;
    }) => {
        const { t } = useTranslation();
        const { settle } = useReview();
        const [first] = group.items;
        const keyOf = `${preview ? 'sample-group' : 'group'}-${first.id}`;
        const [open, setOpen] = useKeptState(`${keyOf}-open`, true);
        const [picks, setPicks] = useKeptState<Record<string, Pick>>(`${keyOf}-picks`, {});
        const count = group.items.length;
        const mixed = t('mubox.cleanup.card.mixed');
        const artists = [...new Set(group.items.map((item) => item.song.artist).filter(Boolean))];
        const setPick = (field: string) => (pick: Pick) =>
            setPicks((p) => ({ ...p, [field]: pick }));

        const applyAll = () => {
            if (preview) {
                toast.info({ message: t('mubox.cleanup.card.sampleAction') });
                return;
            }
            for (const item of group.items) {
                const choice = choiceFor(item, group, picks);
                settle(item.id, group.fields, () => acceptReview(item.id, choice, group.fields));
            }
        };
        const rejectAll = () => {
            if (preview) {
                toast.info({ message: t('mubox.cleanup.card.sampleAction') });
                return;
            }
            for (const item of group.items) {
                settle(item.id, group.fields, () => rejectReview(item.id, false, group.fields));
            }
        };

        const rows: ReactNode[] = group.fields
            .filter((field) => field !== 'cover')
            .sort(byOrder)
            .map((field) => {
                const { differs, entry } = groupEntry(group, field);
                return (
                    <FieldRow
                        current={differs ? mixed : undefined}
                        entry={entry}
                        field={field}
                        key={field}
                        onPick={setPick(field)}
                        pick={picks[field] ?? FIRST}
                    />
                );
            });
        const cover = group.fields.includes('cover') ? groupEntry(group, 'cover') : null;

        return (
            <li className={styles.card}>
                <section className={styles.group}>
                    <div className={styles.cardHead}>
                        <MuboxCover videoId={first.video_id} />
                        <div className={styles.headText}>
                            <Text fw={500} truncate>
                                {group.album}
                            </Text>
                            <Text isMuted size="sm" truncate>
                                {[t('mubox.cleanup.card.songs', { count }), ...artists].join(' - ')}
                            </Text>
                        </div>
                        <div className={styles.headEnd}>
                            <CollapseButton onToggle={() => setOpen((o) => !o)} open={open} />
                        </div>
                    </div>
                    {open && (
                        <Text isMuted size="sm">
                            {t('mubox.cleanup.group.help', { count })}
                        </Text>
                    )}
                </section>

                {open && (
                    <section className={styles.group}>
                        <ChangeTable>
                            {cover && (
                                <CoverRow
                                    current={cover.differs ? mixed : undefined}
                                    entry={cover.entry}
                                    onPick={setPick('cover')}
                                    pick={picks.cover ?? FIRST}
                                    videoId={first.video_id}
                                />
                            )}
                            {rows}
                        </ChangeTable>
                    </section>
                )}

                {open && (
                    <div className={styles.actions}>
                        <Button onClick={rejectAll} variant="default">
                            {t('mubox.cleanup.group.reject')}
                        </Button>
                        <Button onClick={applyAll} variant="filled">
                            {t('mubox.cleanup.group.apply', { count })}
                        </Button>
                    </div>
                )}

                {open && (
                    <ul className={styles.cardList}>
                        {group.items.map((item) => (
                            <SongCard
                                exclude={group.fields}
                                item={item}
                                key={item.id}
                                kind={kind}
                                preview={preview}
                            />
                        ))}
                    </ul>
                )}
            </li>
        );
    },
    // the list makes a new group each time it is read; the same songs and fields draw the same card
    (a, b) =>
        a.kind === b.kind &&
        a.preview === b.preview &&
        a.group.album === b.group.album &&
        a.group.fields.join() === b.group.fields.join() &&
        a.group.items.length === b.group.items.length &&
        a.group.items.every((item, index) => item === b.group.items[index]),
);
