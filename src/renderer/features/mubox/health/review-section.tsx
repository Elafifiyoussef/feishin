import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import {
    acceptAlbumReview,
    AcceptResult,
    acceptReview,
    cleanupQueries,
    ReviewItem,
    useInvalidateCleanup,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { MuboxStateMessage } from '/@/renderer/features/mubox/components/mubox-state-message';
import {
    AlbumCard,
    AlbumGroupCard,
    ReviewActions,
    ReviewContext,
    SongCard,
} from '/@/renderer/features/mubox/health/review-cards';
import {
    ChangeKind,
    countKinds,
    KINDS,
    reviewEntries,
    visibleFields,
} from '/@/renderer/features/mubox/health/review-kinds';
import { SAMPLE_ITEMS } from '/@/renderer/features/mubox/health/review-samples';
import { RunProgress } from '/@/renderer/features/mubox/health/run-progress';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

/** Cards are drawn this many at a time; the next ones come when the end of the list scrolls in. */
const PAGE = 20;

type Hidden = Record<number, string[] | true>;

/** The cards as the page shows them: what was settled here is gone before the backend answers. */
const withoutHidden = (items: ReviewItem[], hidden: Hidden): ReviewItem[] =>
    items.flatMap((item) => {
        const gone = hidden[item.id];
        if (!gone) return [item];
        if (gone === true || item.kind !== 'song') return [];
        const fields = Object.fromEntries(
            Object.entries(item.data.fields).filter(([field]) => !gone.includes(field)),
        );
        if (Object.keys(fields).length === 0) return [];
        return [{ ...item, data: { ...item.data, fields } }];
    });

/** The cards' buttons: each card leaves at once and its request queues behind the others. */
const useReviewActions = () => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const invalidateRef = useRef(invalidate);
    invalidateRef.current = invalidate;
    const queue = useRef<Promise<unknown>>(Promise.resolve());
    const pending = useRef(0);
    const [hidden, setHidden] = useState<Hidden>({});

    const hide = useCallback((id: number, fields: null | string[]) => {
        setHidden((h) => {
            const was = h[id];
            if (was === true || !fields) return { ...h, [id]: true };
            return { ...h, [id]: [...new Set([...(was ?? []), ...fields])] };
        });
    }, []);

    const show = useCallback((id: number, fields: null | string[]) => {
        setHidden((h) => {
            const was = h[id];
            if (!was) return h;
            const next = { ...h };
            const left = was === true || !fields ? [] : was.filter((f) => !fields.includes(f));
            if (left.length > 0) next[id] = left;
            else delete next[id];
            return next;
        });
    }, []);

    const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
        pending.current += 1;
        const next = queue.current.then(task);
        queue.current = next
            .catch(() => undefined)
            .finally(() => {
                pending.current -= 1;
                if (pending.current === 0) invalidateRef.current();
            });
        return next;
    }, []);

    const settle = useCallback(
        (id: number, fields: null | string[], task: () => Promise<unknown>) => {
            hide(id, fields);
            return enqueue(task).then(
                (result) => {
                    const failed = (result as AcceptResult | undefined)?.failed_fields;
                    if (failed?.length) {
                        show(id, failed);
                        toast.warn({ message: t('mubox.cleanup.cover.downloadFailed') });
                    }
                    return true;
                },
                (error) => {
                    show(id, fields);
                    toast.error({ message: getMuboxErrorMessage(error) });
                    return false;
                },
            );
        },
        [enqueue, hide, show, t],
    );

    const actions = useMemo<ReviewActions>(
        () => ({ enqueue, hide, settle: (id, fields, task) => void settle(id, fields, task) }),
        [enqueue, hide, settle],
    );
    return { actions, hidden, settle };
};

/** Calls onMore each time the end of the list comes near the view. */
const useMoreOnScroll = (onMore: () => void) => {
    const more = useRef(onMore);
    more.current = onMore;
    const [node, setNode] = useState<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!node) return undefined;
        const observer = new IntersectionObserver(
            (entries) => entries.some((entry) => entry.isIntersecting) && more.current(),
            { rootMargin: '600px 0px' },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [node]);
    return setNode;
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

/**
 * Review cards: what each source suggests next to what the song has now; pick, type your own or
 * keep. A filter shows one kind of change at a time, the songs of an album that get the same
 * change share a card, and the cards come in as the list scrolls.
 */
export const ReviewSection = () => {
    const { t } = useTranslation();
    const query = useQuery(cleanupQueries.review());
    const { actions, hidden, settle } = useReviewActions();
    const [kind, setKind] = useState<ChangeKind | null>(null);
    const [shownCount, setShownCount] = useState(PAGE);
    const [progress, setProgress] = useState<null | { done: number; total: number }>(null);

    const items = useMemo(
        () => withoutHidden(query.data?.items ?? [], hidden),
        [query.data, hidden],
    );
    const counts = useMemo(() => countKinds(items), [items]);
    const entries = useMemo(() => reviewEntries(items, kind), [items, kind]);
    const sentinel = useMoreOnScroll(() => setShownCount((n) => n + PAGE));

    // a kind with no card left goes back to every card
    useEffect(() => {
        if (kind && !counts[kind]) setKind(null);
    }, [counts, kind]);

    const pickKind = (value: string) => {
        setKind(value === 'all' ? null : (value as ChangeKind));
        setShownCount(PAGE);
    };

    /** Every card the filter shows takes its first suggestion for the fields shown, one after another. */
    const acceptShown = async () => {
        const targets = items.filter((item) =>
            item.kind === 'album' ? kind === 'albums' : visibleFields(item, kind).length > 0,
        );
        const total = targets.length;
        let done = 0;
        let failed = 0;
        setProgress({ done, total });
        await Promise.all(
            targets.map(async (item) => {
                const ok =
                    item.kind === 'album'
                        ? await settle(item.id, null, () => acceptAlbumReview(item.id, 'apply'))
                        : await settle(item.id, visibleFields(item, kind), () =>
                              acceptReview(item.id, undefined, visibleFields(item, kind)),
                          );
                done += 1;
                if (!ok) failed += 1;
                setProgress({ done, total });
            }),
        );
        setProgress(null);
        toast.info({
            message: failed
                ? t('mubox.cleanup.filter.failed', { count: failed, total })
                : t('mubox.cleanup.filter.done', { count: total }),
        });
    };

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

    const kinds = KINDS.filter((k) => counts[k]);
    return (
        <ReviewContext.Provider value={actions}>
            <div className={styles.page}>
                {kinds.length > 0 && (
                    <div className={styles.filterBar}>
                        <SegmentedControl
                            data={[
                                {
                                    label: `${t('mubox.cleanup.filter.all')} (${items.length})`,
                                    value: 'all',
                                },
                                ...kinds.map((k) => ({
                                    label: `${t(`mubox.cleanup.filter.${k}`)} (${counts[k]})`,
                                    value: k,
                                })),
                            ]}
                            onChange={pickKind}
                            size="md"
                            value={kind ?? 'all'}
                        />
                        {kind && (
                            <Button disabled={!!progress} onClick={acceptShown} variant="filled">
                                {t('mubox.cleanup.filter.acceptShown')}
                            </Button>
                        )}
                    </div>
                )}
                {progress && <RunProgress done={progress.done} total={progress.total} />}
                {entries.length === 0 ? (
                    <MuboxStateMessage
                        description={t('mubox.cleanup.empty.reviewHelp')}
                        icon="success"
                        title={t('mubox.cleanup.empty.review')}
                    />
                ) : (
                    <ul className={styles.cardList}>
                        {entries
                            .slice(0, shownCount)
                            .map((entry) =>
                                entry.type === 'group' ? (
                                    <AlbumGroupCard
                                        group={entry.group}
                                        key={`group-${entry.group.items[0].id}`}
                                        kind={kind}
                                    />
                                ) : entry.item.kind === 'album' ? (
                                    <AlbumCard item={entry.item} key={entry.item.id} />
                                ) : (
                                    <SongCard item={entry.item} key={entry.item.id} kind={kind} />
                                ),
                            )}
                    </ul>
                )}
                {entries.length > shownCount && <div key={shownCount} ref={sentinel} />}
                <SampleCards />
            </div>
        </ReviewContext.Provider>
    );
};
