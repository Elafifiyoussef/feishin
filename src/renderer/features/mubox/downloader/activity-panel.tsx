import { useQuery } from '@tanstack/react-query';
import { memo, ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './downloader.module.css';

import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import {
    muboxQueries,
    useFindAction,
    useFindsAction,
    useJobAction,
    useJobsBulkAction,
} from '/@/renderer/features/mubox/api/mubox-api';
import {
    Find,
    FindsResponse,
    FindState,
    Job,
    JobsResponse,
    JobState,
} from '/@/renderer/features/mubox/api/types';
import { MuboxCover } from '/@/renderer/features/mubox/components/mubox-cover';
import { formatDuration } from '/@/renderer/features/mubox/downloader/check-results';
import { openChooseSongDialog } from '/@/renderer/features/mubox/downloader/choose-song-dialog';
import { useRecentClearStore } from '/@/renderer/features/mubox/downloader/recent-clear.store';
import { useEta } from '/@/renderer/features/mubox/downloader/use-eta';
import { useOpenInLibrary } from '/@/renderer/features/mubox/downloader/use-open-in-library';
import { openWrongSongDialog } from '/@/renderer/features/mubox/downloader/wrong-song-dialog';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import {
    afterClearMark,
    recentClearMark,
    splitActivity,
    splitFinds,
    summarize,
} from '/@/renderer/features/mubox/lib/queue';
import { AppRoute } from '/@/renderer/router/routes';
import { Button } from '/@/shared/components/button/button';
import { AppIconSelection, Icon, IconColor } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { TextScrolling } from '/@/shared/components/text-scrolling/text-scrolling';
import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

/** A download's state, or a Spotify song waiting for the user to choose its YouTube result. */
type RowState = 'needs_check' | JobState;

const STATE_ICON: Record<RowState, { color: IconColor; icon: AppIconSelection; spin?: boolean }> = {
    canceled: { color: 'muted', icon: 'circleSlash' },
    done: { color: 'success', icon: 'success' },
    failed: { color: 'error', icon: 'xCircle' },
    needs_check: { color: 'warn', icon: 'warn' },
    queued: { color: 'muted', icon: 'duration' },
    running: { color: 'info', icon: 'spinner', spin: true },
    skipped: { color: 'info', icon: 'info' },
};

// The track on YouTube Music (works for any video id). Files only carry YOUTUBE_ID; the link is rebuilt from it.
const trackUrl = (id: string) => `https://music.youtube.com/watch?v=${encodeURIComponent(id)}`;

const jobTitle = (job: Job) => job.video_title || job.title || job.video_id;

// The title and the line under it are one line each: a long one scrolls by itself (Feishin's own
// auto-scrolling text, the one the full screen player uses) instead of wrapping.
const SCROLL = { gap: 32, pause: 3, speed: 40 };

/** One line under a title: muted (red for an error), or plain with muted = false. */
const Line = ({
    children,
    error,
    muted = true,
    title,
}: {
    children: string;
    error?: boolean;
    muted?: boolean;
    title?: string;
}) => (
    <div className={styles.line} title={title}>
        <TextScrolling
            isMuted={muted && !error}
            size="sm"
            style={error ? { color: 'var(--theme-colors-state-error)' } : undefined}
            {...SCROLL}
        >
            {children}
        </TextScrolling>
    </div>
);

const MetaLine = ({ parts }: { parts: (false | null | string | undefined)[] }) => {
    const text = parts.filter((part): part is string => Boolean(part)).join(' · ');
    if (!text) return null;
    return <Line>{text}</Line>;
};

const TitleLink = ({ job }: { job: Job }) => (
    <a
        className={`${styles.line} ${styles.titleLink}`}
        href={trackUrl(job.video_id)}
        rel="noopener noreferrer"
        target="_blank"
        title={jobTitle(job)}
    >
        <TextScrolling fw={500} size="md" {...SCROLL}>
            {jobTitle(job)}
        </TextScrolling>
    </a>
);

/** A downloaded song's name opens it in the library (its album, with the song selected), not on YouTube. */
const LibraryLink = ({ job }: { job: Job }) => {
    const { t } = useTranslation();
    const { open, opening } = useOpenInLibrary();
    const title = jobTitle(job);

    return (
        <button
            aria-busy={opening === job.id || undefined}
            className={`${styles.line} ${styles.titleLink} ${styles.titleButton}`}
            onClick={() => void open(job, title)}
            title={t('mubox.downloader.activity.openInLibrary', { title })}
            type="button"
        >
            <TextScrolling fw={500} size="md" {...SCROLL}>
                {title}
            </TextScrolling>
        </button>
    );
};

interface RowDetail {
    label: string;
    value: string;
}

/**
 * One waiting, running or failed item of the activity panel: state icon, the title, and what is happening to
 * it. Who, from where and the like open with the arrow, before the one action the item allows. A download
 * and a Spotify song being found on YouTube Music (ADR-0014) both use it, so they look and act the same.
 */
const ActivityRow = ({
    action,
    details,
    error,
    state,
    status,
    title,
}: {
    action?: { label: string; loading: boolean; onClick: () => void };
    details: RowDetail[];
    error: boolean;
    state: RowState;
    status: string;
    title: ReactNode;
}) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const mark = STATE_ICON[state];

    return (
        // the same stacked row as a playlist in the check results: the header, then what opens under it
        <li className={`${styles.row} ${styles.playlistRow}`}>
            <div className={styles.rowHead}>
                <span
                    aria-label={t(`mubox.downloader.activity.states.${state}`)}
                    className={styles.rowLead}
                    role="img"
                >
                    <Icon
                        animate={mark.spin ? 'spin' : undefined}
                        color={mark.color}
                        icon={mark.icon}
                    />
                </span>
                <div className={styles.body}>
                    {title}
                    <Line error={error} title={status}>
                        {status}
                    </Line>
                </div>
                <div className={styles.actions}>
                    {details.length > 0 && (
                        <Button
                            aria-expanded={open}
                            aria-label={t(
                                open
                                    ? 'mubox.downloader.activity.actions.hideDetails'
                                    : 'mubox.downloader.activity.actions.showDetails',
                            )}
                            onClick={() => setOpen(!open)}
                            size="compact-sm"
                            variant="default"
                        >
                            <Icon icon={open ? 'arrowUpS' : 'arrowDownS'} />
                        </Button>
                    )}
                    {/* a row with no action has nothing here: the arrow moves to the right edge */}
                    {action && (
                        <div className={styles.rowAction}>
                            <Button
                                fullWidth
                                loading={action.loading}
                                onClick={action.onClick}
                                size="compact-sm"
                                variant="default"
                            >
                                {action.label}
                            </Button>
                        </div>
                    )}
                </div>
            </div>
            {open && (
                <ul className={`${styles.entries} ${styles.details}`}>
                    {details.map((detail) => (
                        <li className={styles.entry} key={detail.label}>
                            <Text isMuted size="sm">
                                {detail.label}
                            </Text>
                            <div className={styles.body}>
                                <Line muted={false}>{detail.value}</Line>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
};

const withValue = (details: { label: string; value: null | string | undefined }[]) =>
    details.filter((detail): detail is RowDetail => Boolean(detail.value));

/** A download that is waiting, running or failed. */
const ActiveRow = memo(({ job }: { job: Job }) => {
    const { t } = useTranslation();
    const action = useJobAction();

    const status =
        job.state === 'failed'
            ? job.error || t('mubox.downloader.activity.note.failed')
            : job.state === 'running'
              ? t('mubox.downloader.activity.note.downloading')
              : job.state === 'canceled'
                ? t('mubox.downloader.activity.note.canceled')
                : job.follows_other
                  ? t('mubox.downloader.activity.note.followsOther')
                  : t('mubox.downloader.activity.note.waiting');

    const details = withValue([
        { label: t('mubox.downloader.activity.detail.uploader'), value: job.uploader },
        {
            label: t('mubox.downloader.activity.detail.playlist'),
            value: job.playlist_title
                ? `${job.playlist_title}${job.position ? ` #${job.position}` : ''}`
                : '',
        },
    ]);

    const verb =
        job.state === 'failed' || job.state === 'canceled'
            ? 'retry'
            : job.state === 'queued'
              ? 'cancel'
              : null;

    return (
        <ActivityRow
            action={
                verb
                    ? {
                          label: t(`mubox.downloader.activity.actions.${verb}`),
                          loading: action.isPending,
                          onClick: () =>
                              action.mutate(
                                  { action: verb, id: job.id },
                                  {
                                      onError: (error) =>
                                          toast.error({ message: getMuboxErrorMessage(error) }),
                                  },
                              ),
                      }
                    : undefined
            }
            details={details}
            error={job.state === 'failed'}
            state={job.state}
            status={status}
            title={<TitleLink job={job} />}
        />
    );
});

/** How a Spotify song being found shows: as the download state it stands for. */
const FIND_STATE: Record<FindState, RowState> = {
    canceled: 'canceled',
    failed: 'failed',
    found: 'done',
    needs_check: 'needs_check',
    not_found: 'failed',
    queued: 'queued',
    running: 'running',
};

/**
 * A Spotify song that is waiting to be found on YouTube, being searched for, waiting for the user to choose
 * the right result, or was not found. Once found it is an ordinary download and shows as one. Its title has no
 * link: there is no video yet.
 */
const FindRow = memo(({ find }: { find: Find }) => {
    const { t } = useTranslation();
    const action = useFindAction();

    const status =
        find.state === 'needs_check'
            ? find.note || t('mubox.downloader.activity.note.needsCheck')
            : find.state === 'not_found'
              ? t('mubox.downloader.activity.note.notFound')
              : find.state === 'failed'
                ? find.note || t('mubox.downloader.activity.note.failed')
                : find.state === 'running'
                  ? t('mubox.downloader.activity.note.finding')
                  : find.state === 'canceled'
                    ? t('mubox.downloader.activity.note.canceled')
                    : t('mubox.downloader.activity.note.toFind');

    const details = withValue([
        { label: t('mubox.downloader.activity.detail.artists'), value: find.artists },
        {
            label: t('mubox.downloader.activity.detail.length'),
            value: formatDuration(find.duration),
        },
        {
            label: t('mubox.downloader.activity.detail.spotify'),
            value: find.source_title
                ? `${find.source_title}${find.position ? ` #${find.position}` : ''}`
                : '',
        },
        // the closest result on YouTube or YouTube Music, when it needs a check
        {
            label: t('mubox.downloader.activity.detail.youtubeMusic'),
            value: find.state === 'needs_check' ? find.yt_title : null,
        },
    ]);

    const verb =
        find.state === 'not_found' || find.state === 'failed' || find.state === 'canceled'
            ? 'retry'
            : find.state === 'queued'
              ? 'cancel'
              : null;

    return (
        <ActivityRow
            action={
                find.state === 'needs_check'
                    ? {
                          label: t('mubox.downloader.activity.actions.choose'),
                          loading: false,
                          onClick: () => openChooseSongDialog(find),
                      }
                    : verb
                      ? {
                            label: t(`mubox.downloader.activity.actions.${verb}`),
                            loading: action.isPending,
                            onClick: () =>
                                action.mutate(
                                    { action: verb, id: find.id },
                                    {
                                        onError: (error) =>
                                            toast.error({ message: getMuboxErrorMessage(error) }),
                                    },
                                ),
                        }
                      : undefined
            }
            details={details}
            error={FIND_STATE[find.state] === 'failed'}
            state={FIND_STATE[find.state]}
            status={status}
            title={
                <div className={styles.line} title={find.title}>
                    <TextScrolling fw={500} size="md" {...SCROLL}>
                        {find.title}
                    </TextScrolling>
                </div>
            }
        />
    );
});

const formatRelative = (updatedSeconds: number, locale: string) => {
    const diff = Math.round(updatedSeconds - Date.now() / 1000); // negative: in the past
    const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
    const abs = Math.abs(diff);

    if (abs < 60) return formatter.format(Math.min(diff, 0), 'second');
    if (abs < 3600) return formatter.format(Math.round(diff / 60), 'minute');
    if (abs < 86400) return formatter.format(Math.round(diff / 3600), 'hour');
    return formatter.format(Math.round(diff / 86400), 'day');
};

/**
 * A finished download (or a copy): cover, title, who and when. A song found from Spotify can be marked as the
 * wrong song (admins only, as every delete): it goes to the Trash and the Spotify song waits for another choice.
 */
const RecentRow = memo(
    ({ canDelete, job, locale }: { canDelete: boolean; job: Job; locale: string }) => {
        const { t } = useTranslation();
        const copyNote =
            job.state === 'skipped'
                ? (job.error ?? '').replace(/^Already in library · (\w)/, (_, first: string) =>
                      first.toUpperCase(),
                  )
                : null;

        return (
            <li className={styles.row}>
                <MuboxCover videoId={job.video_id} />
                <div className={styles.body}>
                    {job.library_path ? <LibraryLink job={job} /> : <TitleLink job={job} />}
                    <MetaLine
                        parts={[job.uploader, formatRelative(job.updated, locale), copyNote]}
                    />
                </div>
                {canDelete && job.state === 'done' && Boolean(job.find_id) && (
                    <div className={styles.actions}>
                        <Button
                            onClick={() => openWrongSongDialog(job.id, jobTitle(job))}
                            size="compact-sm"
                            variant="default"
                        >
                            {t('mubox.downloader.activity.actions.wrongSong')}
                        </Button>
                    </div>
                )}
            </li>
        );
    },
);

/** One count in the summary: a colored state icon and the number, with the full words on hover. */
const SummaryCount = ({
    count,
    label,
    state,
}: {
    count: number;
    label: string;
    state: RowState;
}) => {
    const mark = STATE_ICON[state];
    return (
        <span aria-label={label} className={styles.summaryCount} role="img" title={label}>
            <Icon color={mark.color} icon={mark.icon} />
            {count}
        </span>
    );
};

/**
 * Downloading, waiting and failed as colored icons on the left; the time left, short, on the right. Spotify
 * songs still to find on YouTube count as waiting, being searched for as running, not found as failed.
 */
const Summary = ({ data, finds }: { data?: JobsResponse; finds?: FindsResponse }) => {
    const { t } = useTranslation();
    const { etaShort, etaText } = useEta();

    if (!data) return null;

    const jobs = summarize(data.counts);
    const findCounts = finds?.counts ?? {};
    const running = jobs.running + (findCounts.running ?? 0);
    const waiting = jobs.waiting + (findCounts.queued ?? 0);
    const failed =
        jobs.failed +
        (findCounts.not_found ?? 0) +
        (findCounts.failed ?? 0) +
        (findCounts.canceled ?? 0);
    const toCheck = findCounts.needs_check ?? 0;
    const busy = running + waiting > 0 && !data.pause.paused;
    const eta = busy ? etaShort(running + waiting) : '';

    if (running + waiting + failed + toCheck === 0) {
        return (
            <div aria-live="polite" className={styles.summary}>
                {t('mubox.downloader.activity.idle')}
            </div>
        );
    }

    return (
        <div aria-live="polite" className={styles.summary}>
            <div className={styles.summaryCounts}>
                {running > 0 && (
                    <SummaryCount
                        count={running}
                        label={t('mubox.downloader.activity.summary.running', { count: running })}
                        state="running"
                    />
                )}
                {waiting > 0 && (
                    <SummaryCount
                        count={waiting}
                        label={t('mubox.downloader.activity.summary.waiting', { count: waiting })}
                        state="queued"
                    />
                )}
                {toCheck > 0 && (
                    <SummaryCount
                        count={toCheck}
                        label={t('mubox.downloader.activity.summary.needsCheck', {
                            count: toCheck,
                        })}
                        state="needs_check"
                    />
                )}
                {failed > 0 && (
                    <SummaryCount
                        count={failed}
                        label={t('mubox.downloader.activity.summary.failed', { count: failed })}
                        state="failed"
                    />
                )}
            </div>
            {eta && (
                <span
                    className={styles.summaryEta}
                    title={t('mubox.downloader.activity.summary.timeLeftHint', {
                        eta: etaText(running + waiting),
                    })}
                >
                    {eta}
                </span>
            )}
        </div>
    );
};

const ListSection = ({
    action,
    children,
    kind,
    many,
    title,
}: {
    /** a button for the whole list, on the right of the title */
    action?: React.ReactNode;
    children: React.ReactNode;
    kind?: 'active' | 'failed';
    /** three rows or more: the list keeps room for three before it scrolls */
    many?: boolean;
    title: string;
}) => (
    <section className={styles.activitySection} data-kind={kind} data-many={many || undefined}>
        {action ? (
            <div className={styles.sectionHead}>
                <h3 className={styles.groupHead}>{title}</h3>
                {action}
            </div>
        ) : (
            <h3 className={styles.groupHead}>{title}</h3>
        )}
        {children}
    </section>
);

/**
 * The activity panel: what is happening now, what failed (only when something did), and the newest
 * few finished downloads. The full history is in the library tools.
 */
export const ActivityPanel = () => {
    const { t } = useTranslation();
    const { data, isLoading } = useQuery(muboxQueries.jobs());
    // Spotify songs being found on YouTube show with the downloads, in the same rows (ADR-0014)
    const { data: findsData } = useQuery(muboxQueries.finds());

    const bulk = useJobsBulkAction();
    const findsBulk = useFindsAction();

    const activity = useMemo(() => (data ? splitActivity(data.jobs) : null), [data]);
    const finds = useMemo(() => splitFinds(findsData?.finds ?? []), [findsData]);

    if (isLoading) return <Spinner container />;
    if (!data || !activity) return null;

    // a running download is left to finish, so only waiting ones can be canceled
    const hasWaiting =
        activity.active.some((job) => job.state === 'queued') ||
        finds.active.some((find) => find.state === 'queued');
    const failedCount = activity.failed.length + finds.failed.length;
    const activeCount = activity.active.length + finds.active.length;

    const onError = (error: Error) => toast.error({ message: getMuboxErrorMessage(error) });
    type Bulk = 'cancel' | 'clear' | 'retry';
    const findsVerb = (what: Bulk) => (what === 'cancel' ? 'cancel-all' : what);
    const runBulk = (what: Bulk) => {
        if (activity.active.length || activity.failed.length) {
            bulk.mutate(what, { onError });
        }
        if (finds.active.length || finds.failed.length) {
            findsBulk.mutate(findsVerb(what), { onError });
        }
    };
    const bulkBusy = (what: Bulk) =>
        (bulk.isPending && bulk.variables === what) ||
        (findsBulk.isPending && findsBulk.variables === findsVerb(what));

    return (
        <aside className={styles.activity}>
            {/* title and the one-line summary under it, as one compact header */}
            <div className={styles.activityHead}>
                <TextTitle fw={600} order={4}>
                    {t('mubox.downloader.activity.title')}
                </TextTitle>
                <Summary data={data} finds={findsData} />
            </div>

            {/* songs from Spotify whose YouTube result doesn't clearly match: nothing downloads until the user
                chooses one or pastes a link */}
            {finds.check.length > 0 && (
                <ListSection kind="failed" title={t('mubox.downloader.activity.needsCheck')}>
                    <ul className={`${styles.list} ${styles.scrollY}`}>
                        {finds.check.map((find) => (
                            <FindRow find={find} key={`find-${find.id}`} />
                        ))}
                    </ul>
                </ListSection>
            )}

            {failedCount > 0 && (
                <ListSection
                    action={
                        <div className={styles.actions}>
                            {/* forgets them, for when Cancel all was meant as "never mind" */}
                            <Button
                                loading={bulkBusy('clear')}
                                onClick={() => runBulk('clear')}
                                size="compact-sm"
                                tooltip={{
                                    label: t('mubox.downloader.activity.actions.clearFailedHint'),
                                }}
                                variant="default"
                            >
                                {t('mubox.downloader.activity.actions.clearList')}
                            </Button>
                            <Button
                                loading={bulkBusy('retry')}
                                onClick={() => runBulk('retry')}
                                size="compact-sm"
                                variant="default"
                            >
                                {t('mubox.downloader.activity.actions.retryAll')}
                            </Button>
                        </div>
                    }
                    kind="failed"
                    title={t('mubox.downloader.activity.failed')}
                >
                    <ul className={`${styles.list} ${styles.scrollY}`}>
                        {activity.failed.map((job) => (
                            <ActiveRow job={job} key={job.id} />
                        ))}
                        {finds.failed.map((find) => (
                            <FindRow find={find} key={`find-${find.id}`} />
                        ))}
                    </ul>
                </ListSection>
            )}

            {activeCount > 0 && (
                <ListSection
                    action={
                        hasWaiting ? (
                            <Button
                                loading={bulkBusy('cancel')}
                                onClick={() => runBulk('cancel')}
                                size="compact-sm"
                                variant="default"
                            >
                                {t('mubox.downloader.activity.actions.cancelAll')}
                            </Button>
                        ) : undefined
                    }
                    kind="active"
                    many={activeCount >= 3}
                    title={t('mubox.downloader.activity.inProgress')}
                >
                    {/* Long batches scroll inside this box instead of pushing the page down */}
                    <div
                        aria-label={t('mubox.downloader.activity.inProgress')}
                        className={styles.scrollBox}
                        role="region"
                        tabIndex={0}
                    >
                        <ul className={styles.listBare}>
                            {activity.active.map((job) => (
                                <ActiveRow job={job} key={job.id} />
                            ))}
                            {finds.active.map((find) => (
                                <FindRow find={find} key={`find-${find.id}`} />
                            ))}
                        </ul>
                    </div>
                </ListSection>
            )}
        </aside>
    );
};

const CLEARED_TOAST = 'mubox-recent-cleared';

/**
 * The newest few finished downloads. Shown in the left column under the link box whenever there are no
 * check results (after Download the results clear, so this takes their place). "Clear list" only hides
 * what is listed now (see recent-clear.store): the jobs, the files and the library are left alone, and
 * the toast offers Undo.
 */
export const RecentDownloads = () => {
    const { i18n, t } = useTranslation();
    const { isAdmin } = useMuboxAccess();
    // the same polled /jobs query as the activity panel
    const { data } = useQuery(muboxQueries.jobs());
    const mark = useRecentClearStore((state) => state.mark);
    const setMark = useRecentClearStore((state) => state.setMark);
    const recent = useMemo(
        () => (data ? splitActivity(afterClearMark(data.jobs, mark)).recent : null),
        [data, mark],
    );

    if (!recent) return null;

    const clearList = () => {
        if (!data) return;
        const previous = mark;
        setMark(Math.max(previous, recentClearMark(data.jobs)));

        // one toast at a time: a second clear replaces the first one's Undo
        toast.hide(CLEARED_TOAST);
        toast.success({
            action: {
                label: t('mubox.downloader.activity.actions.undo'),
                onClick: () => setMark(previous),
            },
            autoClose: 8000,
            id: CLEARED_TOAST,
            message: t('mubox.downloader.activity.cleared'),
        });
    };

    return (
        <ListSection
            action={
                recent.length > 0 ? (
                    <Button
                        onClick={clearList}
                        size="compact-sm"
                        tooltip={{ label: t('mubox.downloader.activity.actions.clearListHint') }}
                        variant="default"
                    >
                        {t('mubox.downloader.activity.actions.clearList')}
                    </Button>
                ) : undefined
            }
            title={t('mubox.downloader.activity.recent')}
        >
            {recent.length === 0 ? (
                <p className={styles.empty}>
                    {mark > 0
                        ? t('mubox.downloader.activity.recentCleared')
                        : t('mubox.downloader.activity.recentEmpty')}
                </p>
            ) : (
                <ul className={`${styles.list} ${styles.scrollY}`}>
                    {recent.map((job) => (
                        <RecentRow
                            canDelete={isAdmin}
                            job={job}
                            key={job.id}
                            locale={i18n.language}
                        />
                    ))}
                </ul>
            )}
            <Link className={styles.seeAll} to={AppRoute.LIBRARY_SONGS}>
                {t('mubox.downloader.activity.seeAll')}
            </Link>
        </ListSection>
    );
};
