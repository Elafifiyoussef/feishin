import { closeModal, openModal } from '@mantine/modals';
import { useQuery } from '@tanstack/react-query';
import i18n from 'i18next';
import { ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import listStyles from '../library/library.module.css';
import styles from './health.module.css';

import {
    AlbumSplit,
    CleanupCover,
    CleanupLock,
    cleanupQueries,
    DuplicateGroup,
    HistoryChange,
    HistoryRun,
    joinAlbum,
    MissingItem,
    removeCleanupLock,
    setNotDuplicate,
    setNotSameAlbum,
    undoCleanup,
    UndoResult,
    useInvalidateCleanup,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { openBatchDialog } from '/@/renderer/features/mubox/batch/open-dialogs';
import { MuboxCover } from '/@/renderer/features/mubox/components/mubox-cover';
import { MuboxStateMessage } from '/@/renderer/features/mubox/components/mubox-state-message';
import {
    ChangeRow,
    ChangeTable,
    CollapseButton,
    CoverThumb,
    ValueBox,
} from '/@/renderer/features/mubox/health/change-table';
import {
    fieldLabel,
    formatDate,
    formatValue,
    invisibleChange,
    sourceLabel,
} from '/@/renderer/features/mubox/health/format';
import { SongLink } from '/@/renderer/features/mubox/health/song-link';
import { searchHistory } from '/@/renderer/features/mubox/lib/history-search';
import { SearchInput } from '/@/renderer/features/shared/components/search-input';
import { Accordion } from '/@/shared/components/accordion/accordion';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { ConfirmModal } from '/@/shared/components/modal/modal';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

type QueryState = { error: unknown; isError: boolean; isLoading: boolean };

/** Loading, error and empty states, the same on every list. */
const ListState = ({
    children,
    empty,
    emptyIcon = 'success',
    emptyTitle,
    query,
}: {
    children: ReactNode;
    empty: boolean;
    emptyIcon?: 'lockOpen' | 'success';
    emptyTitle: string;
    query: QueryState;
}) => {
    const { t } = useTranslation();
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
    if (empty) return <MuboxStateMessage icon={emptyIcon} title={t(emptyTitle)} />;
    return <>{children}</>;
};

const SongLine = ({
    after,
    names,
    sub,
    title,
    videoId,
}: {
    after?: ReactNode;
    names?: (null | string)[];
    sub?: ReactNode;
    title: null | string;
    videoId: string;
}) => (
    <li className={styles.row}>
        <MuboxCover videoId={videoId} />
        <div style={{ minWidth: 0 }}>
            <SongLink names={names} title={title || videoId} videoId={videoId}>
                <span className={listStyles.titleText}>{title || videoId}</span>
            </SongLink>
            {sub && <div className={listStyles.sub}>{sub}</div>}
        </div>
        <div className={listStyles.badges}>{after}</div>
    </li>
);

// --- duplicates ------------------------------------------------------------------------------------------------------

const formatLength = (seconds: null | number) =>
    seconds
        ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
        : '';

/** One group of copies: its songs, best first, then Not a duplicate and Move the others to trash. */
const DuplicateCard = ({ group }: { group: DuplicateGroup }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [busy, setBusy] = useState(false);
    const ids = group.songs.map((s) => s.video_id);
    const others = group.songs
        .filter((s) => s.video_id !== group.keep && !s.locked)
        .map((s) => s.video_id);

    const notDuplicate = async () => {
        setBusy(true);
        try {
            await setNotDuplicate(ids);
            toast.success({ message: t('mubox.cleanup.duplicates.notDuplicateDone') });
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={styles.card}>
            <Text isMuted size="sm">
                {t(`mubox.cleanup.duplicates.${group.kind}`)}
            </Text>
            <ul className={listStyles.list}>
                {group.songs.map((song) => (
                    <SongLine
                        after={
                            <>
                                {song.video_id === group.keep && (
                                    <Badge>{t('mubox.cleanup.duplicates.best')}</Badge>
                                )}
                                {song.locked && <Icon color="muted" icon="lock" />}
                            </>
                        }
                        key={song.video_id}
                        sub={[
                            song.artist,
                            song.album,
                            song.codec,
                            song.bitrate ? `${song.bitrate} kbps` : null,
                            formatLength(song.duration),
                        ]
                            .filter(Boolean)
                            .join(' - ')}
                        title={song.title}
                        videoId={song.video_id}
                    />
                ))}
            </ul>
            <div className={styles.actions}>
                <Button
                    disabled={busy}
                    onClick={notDuplicate}
                    tooltip={{ label: t('mubox.cleanup.duplicates.notDuplicateHelp') }}
                    variant="default"
                >
                    {t('mubox.cleanup.duplicates.notDuplicate')}
                </Button>
                {others.length > 0 && (
                    <Button
                        disabled={busy}
                        leftSection={<Icon icon="delete" />}
                        onClick={() =>
                            openBatchDialog({
                                actionKey: 'delete',
                                onDone: invalidate,
                                selectedIds: others,
                            })
                        }
                        variant="default"
                    >
                        {t('mubox.cleanup.duplicates.trashOthers')}
                    </Button>
                )}
            </div>
        </div>
    );
};

/** A MusicBrainz id is long: its start is enough to see that two differ. */
const shortValue = (field: string, value: AlbumSplit['songs'][number]['values'][string]) =>
    field.startsWith('mb_') && typeof value === 'string' && value.length > 8
        ? `${value.slice(0, 8)}…`
        : formatValue(value, field);

/** An album Navidrome shows more than once: its songs by part, what differs, then Join and Not the same album. */
const AlbumSplitCard = ({ split }: { split: AlbumSplit }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [busy, setBusy] = useState(false);
    const ids = split.songs.map((s) => s.video_id);
    const album = split.album || t('mubox.cleanup.noValue');

    const act = async (action: () => Promise<void>) => {
        setBusy(true);
        try {
            await action();
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    };

    const join = () =>
        act(async () => {
            const result = await joinAlbum(ids);
            if (result.locked.length > 0) {
                toast.warn({
                    message: t('mubox.cleanup.albums.joinedLocked', {
                        album,
                        count: result.locked.length,
                    }),
                });
            } else {
                toast.success({ message: t('mubox.cleanup.albums.joined', { album }) });
            }
        });

    const notSame = () =>
        act(async () => {
            await setNotSameAlbum(ids);
            toast.success({ message: t('mubox.cleanup.albums.notSameDone') });
        });

    return (
        <div className={styles.card}>
            <Text isMuted size="sm">
                {t('mubox.cleanup.albums.split', { album, count: split.parts })}
                {!split.safe && ` ${t('mubox.cleanup.albums.unsure')}`}
            </Text>
            <ul className={listStyles.list}>
                {split.songs.map((song) => (
                    <SongLine
                        after={
                            <>
                                <Badge>{t('mubox.cleanup.albums.part', { part: song.part })}</Badge>
                                {song.locked && <Icon color="muted" icon="lock" />}
                            </>
                        }
                        key={song.video_id}
                        sub={[
                            song.artist,
                            ...split.differ.map(
                                (field) =>
                                    `${fieldLabel(field)}: ${shortValue(field, song.values[field])}`,
                            ),
                        ]
                            .filter(Boolean)
                            .join(' - ')}
                        title={song.title}
                        videoId={song.video_id}
                    />
                ))}
            </ul>
            <div className={styles.actions}>
                <Button
                    disabled={busy}
                    onClick={join}
                    tooltip={{ label: t('mubox.cleanup.albums.joinHelp') }}
                    variant="default"
                >
                    {t('mubox.cleanup.albums.join')}
                </Button>
                <Button
                    disabled={busy}
                    onClick={notSame}
                    tooltip={{ label: t('mubox.cleanup.albums.notSameHelp') }}
                    variant="default"
                >
                    {t('mubox.cleanup.albums.notSame')}
                </Button>
            </div>
        </div>
    );
};

const DuplicateList = ({
    albums,
    groups,
    query,
}: {
    albums: AlbumSplit[];
    groups: DuplicateGroup[];
    query: QueryState;
}) => (
    <ListState
        empty={groups.length === 0 && albums.length === 0}
        emptyTitle="mubox.cleanup.duplicates.empty"
        query={query}
    >
        <div className={styles.page}>
            {groups.map((group) => (
                <DuplicateCard group={group} key={group.songs.map((s) => s.video_id).join()} />
            ))}
            {albums.map((split) => (
                <AlbumSplitCard key={split.songs.map((s) => s.video_id).join()} split={split} />
            ))}
        </div>
    </ListState>
);

export const DuplicatesSection = () => {
    const query = useQuery(cleanupQueries.duplicates());
    return (
        <DuplicateList
            albums={query.data?.albums ?? []}
            groups={query.data?.groups ?? []}
            query={query}
        />
    );
};

// --- missing info ----------------------------------------------------------------------------------------------------

const MissingList = ({ items, query }: { items: MissingItem[]; query: QueryState }) => {
    const { t } = useTranslation();
    return (
        <ListState
            empty={items.length === 0}
            emptyTitle="mubox.cleanup.missing.empty"
            query={query}
        >
            <div className={styles.page}>
                <ul className={listStyles.list}>
                    {items.map((item) => (
                        <SongLine
                            after={item.missing.map((m) => (
                                <Badge key={m} variant="outline">
                                    {t(`mubox.cleanup.missing.${m}`)}
                                </Badge>
                            ))}
                            key={item.video_id}
                            sub={[item.artist, item.album].filter(Boolean).join(' - ')}
                            title={item.title}
                            videoId={item.video_id}
                        />
                    ))}
                </ul>
            </div>
        </ListState>
    );
};

export const MissingSection = () => {
    const query = useQuery(cleanupQueries.missing());
    return <MissingList items={query.data?.items ?? []} query={query} />;
};

// --- history and undo ------------------------------------------------------------------------------------------------

const UNDO_MODAL = 'mubox-cleanup-undo-result';

/** Tells what an undo did; fields changed again since the run are shown with their three values. */
export const showUndoResult = (result: UndoResult) => {
    const t = i18n.t.bind(i18n);
    if (result.done.length) {
        toast.success({ message: t('mubox.cleanup.undo.done', { count: result.done.length }) });
    }
    if (result.blocked.length) {
        toast.warn({ message: t('mubox.cleanup.undo.blocked', { count: result.blocked.length }) });
    }
    if (result.failed.length) {
        toast.error({ message: t('mubox.cleanup.undo.failed', { count: result.failed.length }) });
    }
    if (result.conflicts.length) {
        openModal({
            children: (
                <Stack gap="sm">
                    <Text>{t('mubox.cleanup.undo.conflicts')}</Text>
                    {result.conflicts.map((c) => (
                        <Text key={`${c.video_id}-${c.field}`} size="sm">
                            {t('mubox.cleanup.undo.table', {
                                before: formatValue(c.before),
                                field: fieldLabel(c.field),
                                now: formatValue(c.now),
                                written: formatValue(c.written),
                            })}
                        </Text>
                    ))}
                    <div className={styles.actions}>
                        <Button onClick={() => closeModal(UNDO_MODAL)} variant="filled">
                            {t('common.close')}
                        </Button>
                    </div>
                </Stack>
            ),
            modalId: UNDO_MODAL,
            title: t('mubox.cleanup.undo.conflictTitle'),
        });
    }
};

/**
 * One side of a change, in a box like the To review cards. A cover shows its thumbnail and size;
 * only the cover the song has now has a picture.
 */
const HistoryValue = ({
    change,
    note,
    side,
    videoId,
}: {
    change: HistoryChange;
    note?: string;
    side: 'new' | 'old';
    videoId: string;
}) => {
    const undone = !!change.undone;
    if (change.field === 'cover') {
        return (
            <CoverThumb
                cover={change[side] as CleanupCover | null}
                live={side === 'new' ? !undone : undone}
                note={note}
                undone={undone}
                videoId={videoId}
            />
        );
    }
    return <ValueBox note={note} undone={undone} value={formatValue(change[side], change.field)} />;
};

/**
 * The value after a change, with where it came from (and what changed, when it can't be seen) as a
 * small note in its box, then its Undo button.
 */
const HistoryResult = ({
    busy,
    change,
    onUndo,
    videoId,
}: {
    busy: boolean;
    change: HistoryChange;
    onUndo: () => void;
    videoId: string;
}) => {
    const { t } = useTranslation();
    const hidden = invisibleChange(change.old, change.new);
    const source = t('mubox.cleanup.history.source', { source: sourceLabel(change.source) });
    return (
        <div className={styles.result}>
            <HistoryValue
                change={change}
                note={hidden ? `${hidden}, ${source}` : source}
                side="new"
                videoId={videoId}
            />
            {change.undone ? (
                <Text isMuted size="xs">
                    {t('mubox.cleanup.history.undone')}
                </Text>
            ) : (
                <Button disabled={busy} onClick={onUndo} size="compact-xs" variant="subtle">
                    {t('mubox.cleanup.history.undo')}
                </Button>
            )}
        </div>
    );
};

type UndoTarget = Parameters<typeof undoCleanup>[0];

const songMessage = (song: HistoryRun['songs'][number]) =>
    i18n.t('mubox.cleanup.history.confirm.song', {
        count: song.changes.filter((c) => !c.undone).length,
        title: song.title || song.video_id,
    });

const UndoConfirmBody = ({
    message,
    modalId,
    onConfirm,
}: {
    message: string;
    modalId: string;
    onConfirm: () => Promise<void>;
}) => {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(false);

    const run = async () => {
        setLoading(true);
        await onConfirm();
        closeModal(modalId);
    };

    return (
        <ConfirmModal
            labels={{
                cancel: t('mubox.cleanup.history.confirm.cancel'),
                confirm: t('mubox.cleanup.history.undo'),
            }}
            loading={loading}
            onCancel={() => closeModal(modalId)}
            onConfirm={run}
        >
            <div
                style={{ display: 'flex', flexDirection: 'column', gap: 'var(--theme-spacing-sm)' }}
            >
                <Text>{message}</Text>
                <Text isMuted size="sm">
                    {t('mubox.cleanup.history.confirm.note')}
                </Text>
            </div>
        </ConfirmModal>
    );
};

let undoCounter = 0;

/** Asks before an undo writes anything; nothing changes until the user confirms. */
const confirmUndo = (message: string, onConfirm: () => Promise<void>) => {
    const modalId = `mubox-cleanup-undo-${(undoCounter += 1)}`;
    openModal({
        children: <UndoConfirmBody message={message} modalId={modalId} onConfirm={onConfirm} />,
        closeOnClickOutside: false,
        modalId,
        title: i18n.t('mubox.cleanup.history.confirm.title'),
    });
};

interface HistorySongCardProps {
    busy: boolean;
    onUndo: (target: UndoTarget, message: string) => void;
    runId: string;
    song: HistoryRun['songs'][number];
}

/** A song of a run: what changed on it, each with Undo, and Undo this song in its head. */
const HistorySongCard = ({ busy, onUndo, runId, song }: HistorySongCardProps) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    return (
        <div className={styles.card}>
            <div className={styles.cardHead}>
                <MuboxCover videoId={song.video_id} />
                <div style={{ minWidth: 0 }}>
                    <SongLink
                        names={song.changes
                            .filter((c) => c.field === 'title')
                            .flatMap((c) => [c.new, c.old])
                            .map((value) => (typeof value === 'string' ? value : null))}
                        title={song.title || song.video_id}
                        videoId={song.video_id}
                    >
                        <Text component="span" fw={500} truncate>
                            {song.title || song.video_id}
                        </Text>
                    </SongLink>
                    <Text isMuted size="sm" truncate>
                        {song.artist}
                    </Text>
                </div>
                <div className={styles.headEnd}>
                    {song.changes.some((c) => !c.undone) && (
                        <Button
                            disabled={busy}
                            onClick={() =>
                                onUndo(
                                    { run_id: runId, video_id: song.video_id },
                                    songMessage(song),
                                )
                            }
                            size="compact-sm"
                            variant="default"
                        >
                            {t('mubox.cleanup.history.undoSong')}
                        </Button>
                    )}
                    <CollapseButton onToggle={() => setOpen((o) => !o)} open={open} />
                </div>
            </div>
            {open && (
                <section className={styles.group}>
                    <ChangeTable>
                        {song.changes.map((change) => (
                            <ChangeRow
                                current={
                                    <HistoryValue
                                        change={change}
                                        side="old"
                                        videoId={song.video_id}
                                    />
                                }
                                field={change.field}
                                key={change.id}
                                suggestion={
                                    <HistoryResult
                                        busy={busy}
                                        change={change}
                                        onUndo={() =>
                                            onUndo(
                                                { field: change.field, video_id: song.video_id },
                                                i18n.t('mubox.cleanup.history.confirm.field', {
                                                    field: fieldLabel(change.field),
                                                    title: song.title || song.video_id,
                                                }),
                                            )
                                        }
                                        videoId={song.video_id}
                                    />
                                }
                            />
                        ))}
                    </ChangeTable>
                </section>
            )}
        </div>
    );
};

/** A run in History: all of it is undone together, while the search may show only some of its songs. */
const RunItem = ({ run, songs }: { run: HistoryRun; songs: HistoryRun['songs'] }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [busy, setBusy] = useState(false);
    const count = run.songs.reduce((n, s) => n + s.changes.length, 0);
    const open = run.songs.some((s) => s.changes.some((c) => !c.undone));

    const pending = run.songs.reduce((n, s) => n + s.changes.filter((c) => !c.undone).length, 0);

    const runUndo = async (target: UndoTarget) => {
        setBusy(true);
        try {
            showUndoResult(await undoCleanup(target));
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    };

    const undo = (target: UndoTarget, message: string) =>
        confirmUndo(message, () => runUndo(target));

    return (
        <Accordion.Item value={run.id}>
            <Accordion.Control>
                {t(
                    run.trigger === 'download'
                        ? 'mubox.cleanup.history.downloads'
                        : run.trigger === 'join'
                          ? 'mubox.cleanup.history.join'
                          : 'mubox.cleanup.history.run',
                    { count, date: formatDate(run.started) },
                )}
            </Accordion.Control>
            <Accordion.Panel>
                <Stack gap="md">
                    {open && (
                        <div className={styles.actions}>
                            <Button
                                disabled={busy}
                                leftSection={<Icon icon="undo" />}
                                onClick={() =>
                                    undo(
                                        { run_id: run.id },
                                        t('mubox.cleanup.history.confirm.run', { count: pending }),
                                    )
                                }
                                variant="default"
                            >
                                {t('mubox.cleanup.history.undoRun')}
                            </Button>
                        </div>
                    )}
                    {songs.map((song) => (
                        <HistorySongCard
                            busy={busy}
                            key={song.video_id}
                            onUndo={undo}
                            runId={run.id}
                            song={song}
                        />
                    ))}
                </Stack>
            </Accordion.Panel>
        </Accordion.Item>
    );
};

export const HistorySection = () => {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    // the latest runs to look through; a search looks through every run still kept
    const query = useQuery(cleanupQueries.history(search.trim() !== ''));
    const runs = useMemo(() => query.data?.runs ?? [], [query.data]);
    const shown = useMemo(() => searchHistory(runs, search, fieldLabel), [runs, search]);

    return (
        <ListState
            empty={runs.length === 0 && !search}
            emptyTitle="mubox.cleanup.history.empty"
            query={query}
        >
            <div className={styles.page}>
                <div className={styles.actions}>
                    <SearchInput
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('mubox.cleanup.history.search')}
                        value={search}
                    />
                </div>
                {shown.length === 0 ? (
                    <MuboxStateMessage
                        icon="search"
                        title={t('mubox.cleanup.history.noMatch', { search: search.trim() })}
                    />
                ) : (
                    // a new search opens its first run
                    <Accordion defaultValue={shown[0]?.run.id} key={search.trim()}>
                        {shown.map(({ run, songs }) => (
                            <RunItem key={run.id} run={run} songs={songs} />
                        ))}
                    </Accordion>
                )}
            </div>
        </ListState>
    );
};

// --- locks -----------------------------------------------------------------------------------------------------------

const LockList = ({ locks: all, query }: { locks: CleanupLock[]; query: QueryState }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [scope, setScope] = useState('all');
    const locks = all.filter((l) => scope === 'all' || l.scope === scope);

    const unlock = async (id: number) => {
        try {
            await removeCleanupLock(id);
            toast.success({ message: t('mubox.cleanup.locks.unlocked') });
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        }
    };

    return (
        <div className={styles.page}>
            <SegmentedControl
                data={[
                    { label: t('common.all', { defaultValue: 'All' }), value: 'all' },
                    ...(['song', 'field', 'album', 'artist'] as const).map((s) => ({
                        label: t(`mubox.cleanup.locks.scope.${s}`),
                        value: s,
                    })),
                ]}
                onChange={setScope}
                size="md"
                style={{ alignSelf: 'flex-start' }}
                value={scope}
            />
            <ListState
                empty={locks.length === 0}
                emptyIcon="lockOpen"
                emptyTitle="mubox.cleanup.locks.empty"
                query={query}
            >
                <ul className={listStyles.list}>
                    {locks.map((lock) => {
                        const song = lock.scope === 'song' || lock.scope === 'field';
                        const name = song
                            ? lock.song?.title || lock.video_id
                            : lock.display || lock.name;
                        const sub = [
                            t(`mubox.cleanup.locks.scope.${lock.scope}`) +
                                (lock.field ? `: ${fieldLabel(lock.field)}` : ''),
                            lock.song?.artist,
                            t(`mubox.cleanup.locks.reason.${lock.reason}`),
                        ]
                            .filter(Boolean)
                            .join(' - ');
                        return (
                            <li className={styles.row} key={lock.id}>
                                {lock.video_id ? (
                                    <MuboxCover videoId={lock.video_id} />
                                ) : (
                                    <Icon
                                        color="muted"
                                        icon={lock.scope === 'artist' ? 'artist' : 'album'}
                                        size="xl"
                                    />
                                )}
                                <div style={{ minWidth: 0 }}>
                                    {song && lock.video_id ? (
                                        <SongLink
                                            title={name || lock.video_id}
                                            videoId={lock.video_id}
                                        >
                                            <span className={listStyles.titleText}>{name}</span>
                                        </SongLink>
                                    ) : (
                                        <div className={listStyles.titleText}>{name}</div>
                                    )}
                                    <div className={listStyles.sub}>{sub}</div>
                                </div>
                                <Button
                                    leftSection={<Icon icon="lockOpen" />}
                                    onClick={() => unlock(lock.id)}
                                    size="compact-sm"
                                    variant="default"
                                >
                                    {t('mubox.cleanup.locks.unlock')}
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            </ListState>
        </div>
    );
};

export const LockedSection = () => {
    const query = useQuery(cleanupQueries.locks());
    return <LockList locks={query.data?.locks ?? []} query={query} />;
};
