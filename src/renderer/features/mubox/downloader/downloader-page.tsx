import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FocusEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { isLocalApp } from '/@/renderer/features/local-library/is-local-app';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import {
    muboxKeys,
    muboxQueries,
    useAddFinds,
    useCheckLinks,
    useDownload,
} from '/@/renderer/features/mubox/api/mubox-api';
import { CheckPlaylistOptions } from '/@/renderer/features/mubox/api/types';
import {
    ActivityPanel,
    RecentDownloads,
} from '/@/renderer/features/mubox/downloader/activity-panel';
import { CheckResults, PlaylistActions } from '/@/renderer/features/mubox/downloader/check-results';
import {
    linksText,
    useDownloaderStore,
} from '/@/renderer/features/mubox/downloader/downloader-state.store';
import { useDownloaderViewStore } from '/@/renderer/features/mubox/downloader/downloader-view.store';
import { LinkComposer } from '/@/renderer/features/mubox/downloader/link-composer';
import { CheckedItem, toCheckedItem } from '/@/renderer/features/mubox/downloader/types';
import { useAddFiles } from '/@/renderer/features/mubox/downloader/use-add-files';
import { useEta } from '/@/renderer/features/mubox/downloader/use-eta';
import { parseLink } from '/@/renderer/features/mubox/lib/links';
import { appendEntries, reverseEntries } from '/@/renderer/features/mubox/lib/playlist-options';
import {
    batchCounts,
    buildFinds,
    buildSelection,
    countOf,
} from '/@/renderer/features/mubox/lib/queue';
import { Icon } from '/@/shared/components/icon/icon';
import { toast } from '/@/shared/components/toast/toast';

/**
 * How a check's results land: `new` replaces all results; `replace` puts them in one row's place (a video's
 * whole playlist, or a playlist read again with other options, which keeps that row's order and choices);
 * `append` adds the next part of a playlist to its row.
 */
type CheckMode =
    | { item: CheckedItem; kind: 'append' }
    | { item: CheckedItem; kind: 'replace' }
    | { kind: 'new'; quiet?: boolean };

/** The same row: the very item, or the same playlist (the row may have changed while it was read). */
const sameRow = (a: CheckedItem, b: CheckedItem) =>
    a === b || (a.kind === 'playlist' && b.kind === 'playlist' && a.playlist_id === b.playlist_id);

/** A playlist read again keeps the row open and in the person's order (picks start over). */
const keepRowOptions = (old: CheckedItem, next: CheckedItem): CheckedItem => {
    if (old.kind !== 'playlist' || next.kind !== 'playlist') return next;
    const entries = next.entries ?? [];
    return {
        ...next,
        entries: old.reversed ? reverseEntries(entries) : entries,
        open: true,
        reversed: old.reversed,
    };
};

/**
 * The Downloader: paste links, find their songs, choose, Download, and watch the queue. The links, the results and
 * the picks are kept in the Downloader's store, so they are still there after a visit to another page; a search
 * started before leaving still lands in it.
 *
 * With nothing going on (no results, nothing waiting, failed or to check), the link box waits in the middle of the
 * page. A search, or anything in the queue, moves it to the top: it glides up and shrinks to one line, and the
 * results and the activity take the page under it. A click on it grows it again, at the top.
 */
export const DownloaderPage = () => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const addFiles = useAddFiles();
    const { data: jobsData } = useQuery(muboxQueries.jobs());
    const { data: findsData } = useQuery(muboxQueries.finds());
    const { etaText } = useEta();

    const text = useDownloaderStore((state) => linksText(state.chips, state.rest));
    const checked = useDownloaderStore((state) => state.checked);
    const status = useDownloaderStore((state) => state.status);
    const checking = useDownloaderStore((state) => state.checking);
    const setChecked = useDownloaderStore((state) => state.setChecked);
    const setStatus = useDownloaderStore((state) => state.setStatus);
    const setChecking = useDownloaderStore((state) => state.setChecking);
    const clearDownloader = useDownloaderStore((state) => state.clear);
    const setSince = useDownloaderStore((state) => state.setSince);
    // the playlist being read again (Reload or Load more), for that button's spinner
    const [busy, setBusy] = useState<PlaylistActions['busy']>(null);

    const checkMutation = useCheckLinks();
    const downloadMutation = useDownload();
    const findsMutation = useAddFinds();

    const selection = useMemo(() => buildSelection(checked), [checked]);
    // Spotify songs have no YouTube id yet: they are found on YouTube Music first (ADR-0014)
    const finds = useMemo(() => buildFinds(checked), [checked]);
    const selectedCount = selection.length + finds.length;
    const waiting = jobsData ? countOf(jobsData.counts, 'queued', 'running') : 0;

    const downloadEta = etaText(selectedCount);
    const downloadHint =
        selectedCount > 0 && downloadEta && waiting
            ? t('mubox.downloader.results.downloadHint', {
                  allEta: etaText(waiting + selectedCount),
                  eta: downloadEta,
                  waiting,
              })
            : '';

    const refreshJobs = useCallback(
        () => queryClient.invalidateQueries({ queryKey: muboxKeys.jobs() }),
        [queryClient],
    );

    const runCheck = useCallback(
        (input: string, mode: CheckMode = { kind: 'new' }, playlist?: CheckPlaylistOptions) => {
            // text with no link in it is only told why (a toast): the box stays where it is, no spinner
            const quiet = mode.kind === 'new' && !!mode.quiet;
            if (!quiet) {
                setStatus(t('mubox.downloader.check.checking'));
                setChecking(true);
            }
            setBusy(
                mode.kind === 'new'
                    ? null
                    : {
                          id: mode.item.playlist_id,
                          kind: mode.kind === 'append' ? 'more' : 'reload',
                      },
            );
            // mutateAsync, not mutate: its answer still lands after the page was left
            void checkMutation
                .mutateAsync({ playlist, text: input })
                .then(
                    (data) => {
                        const all = data.items.map(toCheckedItem);
                        const items = all.filter((item) => item.status === 'ok');
                        const failed = all.filter((item) => item.status !== 'ok');

                        // a link that could not be checked is a toast, not a row in the results
                        if (failed.length === 1) {
                            toast.error({
                                message: failed[0].error ?? failed[0].status,
                                title: failed[0].raw,
                            });
                        } else if (failed.length > 1) {
                            toast.error({
                                message: [
                                    ...new Set(failed.map((item) => item.error ?? item.status)),
                                ].join(' · '),
                                title: t('mubox.downloader.check.failedMany', {
                                    count: failed.length,
                                }),
                            });
                        }

                        setChecked((current) => {
                            if (mode.kind === 'new') return items;
                            // a read that failed leaves the row it came from in place
                            if (items.length === 0) return current;
                            if (mode.kind === 'append') {
                                const [next] = items;
                                return current.map((i) => {
                                    if (!sameRow(i, mode.item)) return i;
                                    const entries = appendEntries(
                                        i.entries ?? [],
                                        next.entries ?? [],
                                        i,
                                    );
                                    return {
                                        ...i,
                                        count: entries.filter((e) => !e.skip).length,
                                        entries,
                                        more: next.more,
                                        total: next.total ?? i.total,
                                    };
                                });
                            }
                            return current.flatMap((i) =>
                                sameRow(i, mode.item)
                                    ? items.map((next) => keepRowOptions(i, next))
                                    : [i],
                            );
                        });

                        setStatus(
                            items.length === 0
                                ? ''
                                : items.length === all.length
                                  ? t('mubox.downloader.check.okAll', { count: items.length })
                                  : t('mubox.downloader.check.okSome', {
                                        ok: items.length,
                                        total: all.length,
                                    }),
                        );
                        refreshJobs();
                    },
                    (error) => setStatus(getMuboxErrorMessage(error)),
                )
                .finally(() => {
                    setBusy(null);
                    setChecking(false);
                });
        },
        [checkMutation, refreshJobs, setChecked, setChecking, setStatus, t],
    );

    // songs still waiting, failed or to check: the queue has something to show
    const open = useMemo(() => {
        const counts = batchCounts(jobsData?.jobs ?? [], findsData?.finds ?? []);
        return counts.waiting + counts.failed + counts.toCheck;
    }, [findsData, jobsData]);
    const recentOpen = useDownloaderViewStore((state) => state.recentOpen);
    const setRecentOpen = useDownloaderViewStore((state) => state.setRecentOpen);
    // Recently downloaded opens over the cards area, so the box goes to the top for it too
    const docked = checked.length > 0 || checking || open > 0 || recentOpen;
    // at the top, the box is one line until it is clicked
    const [expanded, setExpanded] = useState(false);
    const compact = docked && !expanded;

    // no gliding before the queue is known: a page opened with downloads going starts with the box at the top
    const known = jobsData !== undefined && findsData !== undefined;
    const [animate, setAnimate] = useState(false);
    useEffect(() => {
        if (!known) return undefined;
        const frame = window.requestAnimationFrame(() => setAnimate(true));
        return () => window.cancelAnimationFrame(frame);
    }, [known]);

    // the results and the activity start under the box, whatever its height while it moves
    const dock = useRef<HTMLDivElement>(null);
    const [dockHeight, setDockHeight] = useState(0);
    useEffect(() => {
        const node = dock.current;
        if (!node) return undefined;
        const observer = new ResizeObserver(() => setDockHeight(node.offsetHeight));
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    const collapse = (event: FocusEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(false);
    };

    const handleCheck = () => {
        if (!text.trim()) return;
        // the box moves up only for a search with at least one link mubox can read
        const hasLink = text.split(/\s+/).some((word) => parseLink(word) !== null);
        runCheck(text.trim(), { kind: 'new', quiet: !hasLink });
        if (!hasLink) return;
        // the box goes to the top as one line; a click grows it again
        setExpanded(false);
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };

    const handleWholePlaylist = (item: CheckedItem) => {
        if (item.playlist_url) runCheck(item.playlist_url, { item, kind: 'replace' });
    };

    const playlistActions: PlaylistActions = {
        busy,
        isChecking: checking,
        onLoadMore: (item) => {
            const last = Math.max(0, ...(item.entries ?? []).map((e) => e.position));
            if (item.canonical)
                runCheck(
                    item.canonical,
                    { item, kind: 'append' },
                    { limit: item.limit, start: last + 1 },
                );
        },
        onReload: (item, options) => {
            if (item.canonical) runCheck(item.canonical, { item, kind: 'replace' }, options);
        },
    };

    const handleDownload = async () => {
        if (!selectedCount) return;
        // a new batch starts here when nothing was going on: the ring counts from now
        if (open === 0) setSince(Date.now() / 1000);
        try {
            const [data, found] = await Promise.all([
                selection.length ? downloadMutation.mutateAsync(selection) : null,
                finds.length ? findsMutation.mutateAsync(finds) : null,
            ]);

            const counts: Record<string, number> = {};
            for (const job of [...(data?.jobs ?? []), ...(found?.jobs ?? [])])
                counts[job.state] = (counts[job.state] ?? 0) + 1;
            const toFind = (found?.added ?? 0) + (found?.already ?? 0);

            const parts = [
                toFind && t('mubox.downloader.toast.toFind', { count: toFind }),
                counts.queued && t('mubox.downloader.toast.queued', { count: counts.queued }),
                counts.skipped && t('mubox.downloader.toast.skipped', { count: counts.skipped }),
                counts['over the limit'] &&
                    t('mubox.downloader.toast.overLimit', {
                        count: counts['over the limit'],
                    }),
                counts['already queued'] &&
                    t('mubox.downloader.toast.alreadyQueued', {
                        count: counts['already queued'],
                    }),
            ].filter(Boolean);

            toast.success({
                message: parts.join(', '),
                title: t('mubox.downloader.toast.title'),
            });
            clearDownloader();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        }
    };

    const hasResults = checked.length > 0;

    return (
        <div
            className={styles.page}
            data-dragging={addFiles.isDragging || undefined}
            {...(isLocalApp ? addFiles.dropProps : {})}
        >
            <div className={styles.stage}>
                <div
                    className={styles.dock}
                    data-animate={animate || undefined}
                    data-checking={checking || undefined}
                    data-compact={compact || undefined}
                    data-docked={docked || undefined}
                    data-known={known || undefined}
                    onBlur={collapse}
                    onFocus={() => setExpanded(true)}
                    ref={dock}
                >
                    <LinkComposer
                        addFiles={
                            isLocalApp
                                ? { isAdding: addFiles.isAdding, onAdd: addFiles.choose }
                                : undefined
                        }
                        isChecking={checking}
                        onCheck={handleCheck}
                        status={status}
                    />
                </div>
                {docked ? (
                    <div
                        className={styles.content}
                        style={{ paddingTop: `calc(${dockHeight}px + var(--theme-spacing-xl))` }}
                    >
                        <div className={styles.contentBody}>
                            {/* stacked (narrow): results, then activity; wide: activity on the right */}
                            <div className={styles.layout} data-results={hasResults}>
                                {hasResults && (
                                    <div className={styles.main}>
                                        <CheckResults
                                            actions={playlistActions}
                                            downloadEta={downloadEta}
                                            downloadHint={downloadHint}
                                            isDownloading={
                                                downloadMutation.isPending ||
                                                findsMutation.isPending
                                            }
                                            items={checked}
                                            onChange={setChecked}
                                            onDownload={() => void handleDownload()}
                                            onWholePlaylist={handleWholePlaylist}
                                            selectedCount={selectedCount}
                                        />
                                    </div>
                                )}
                                <ActivityPanel />
                            </div>
                            {/* over the cards area only: the header, the timer and the box stay in reach */}
                            {recentOpen && (
                                <div className={styles.recentPanel}>
                                    <RecentDownloads />
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className={styles.content} />
                )}
                <button
                    aria-expanded={recentOpen}
                    className={styles.recentBar}
                    onClick={() => setRecentOpen(!recentOpen)}
                    type="button"
                >
                    {t('mubox.downloader.activity.recent')}
                    <Icon icon={recentOpen ? 'arrowDownS' : 'arrowUpS'} />
                </button>
            </div>
        </div>
    );
};
