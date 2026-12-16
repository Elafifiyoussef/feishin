import { closeModal, openModal } from '@mantine/modals';
import { useQuery } from '@tanstack/react-query';
import i18n from 'i18next';
import { ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import listStyles from '../library/library.module.css';
import styles from './health.module.css';

import {
    CleanupCover,
    cleanupQueries,
    HistoryChange,
    HistoryRun,
    removeCleanupLock,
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
    query: { error: unknown; isError: boolean; isLoading: boolean };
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
    sub,
    title,
    videoId,
}: {
    after?: ReactNode;
    sub?: ReactNode;
    title: null | string;
    videoId: string;
}) => (
    <li className={styles.row}>
        <MuboxCover videoId={videoId} />
        <div style={{ minWidth: 0 }}>
            <div className={listStyles.titleText}>{title || videoId}</div>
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

export const DuplicatesSection = () => {
    const { t } = useTranslation();
    const query = useQuery(cleanupQueries.duplicates());
    const invalidate = useInvalidateCleanup();
    const groups = query.data?.groups ?? [];

    return (
        <ListState
            empty={groups.length === 0}
            emptyTitle="mubox.cleanup.duplicates.empty"
            query={query}
        >
            <div className={styles.page}>
                {groups.map((group) => {
                    const others = group.songs
                        .filter((s) => s.video_id !== group.keep && !s.locked)
                        .map((s) => s.video_id);
                    return (
                        <div
                            className={styles.card}
                            key={group.songs.map((s) => s.video_id).join()}
                        >
                            <Text isMuted size="sm">
                                {t(`mubox.cleanup.duplicates.${group.kind}`)}
                            </Text>
                            <ul className={listStyles.list}>
                                {group.songs.map((song) => (
                                    <SongLine
                                        after={
                                            <>
                                                {song.video_id === group.keep && (
                                                    <Badge>
                                                        {t('mubox.cleanup.duplicates.best')}
                                                    </Badge>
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
                            {others.length > 0 && (
                                <div className={styles.actions}>
                                    <Button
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
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </ListState>
    );
};

// --- missing info ----------------------------------------------------------------------------------------------------

export const MissingSection = () => {
    const { t } = useTranslation();
    const query = useQuery(cleanupQueries.missing());
    const items = query.data?.items ?? [];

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
                    <Text fw={500} truncate>
                        {song.title || song.video_id}
                    </Text>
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

const RunItem = ({ run }: { run: HistoryRun }) => {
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
                    {run.songs.map((song) => (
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
    const query = useQuery(cleanupQueries.history());
    const runs = (query.data?.runs ?? []).filter((run) => run.songs.length > 0);

    return (
        <ListState empty={runs.length === 0} emptyTitle="mubox.cleanup.history.empty" query={query}>
            <div className={styles.page}>
                <Accordion defaultValue={runs[0]?.id}>
                    {runs.map((run) => (
                        <RunItem key={run.id} run={run} />
                    ))}
                </Accordion>
            </div>
        </ListState>
    );
};

// --- locks -----------------------------------------------------------------------------------------------------------

export const LockedSection = () => {
    const { t } = useTranslation();
    const query = useQuery(cleanupQueries.locks());
    const invalidate = useInvalidateCleanup();
    const [scope, setScope] = useState('all');
    const locks = (query.data?.locks ?? []).filter((l) => scope === 'all' || l.scope === scope);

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
                        const name =
                            lock.scope === 'album' || lock.scope === 'artist'
                                ? lock.display || lock.name
                                : lock.song?.title || lock.video_id;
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
                                    <div className={listStyles.titleText}>{name}</div>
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
