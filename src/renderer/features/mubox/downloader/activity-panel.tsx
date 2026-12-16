import { useQuery } from '@tanstack/react-query';
import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './downloader.module.css';

import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import {
    muboxQueries,
    useFindsAction,
    useJobAction,
    useJobsBulkAction,
} from '/@/renderer/features/mubox/api/mubox-api';
import { Job, JobsResponse, JobState } from '/@/renderer/features/mubox/api/types';
import { MuboxCover } from '/@/renderer/features/mubox/components/mubox-cover';
import { useRecentClearStore } from '/@/renderer/features/mubox/downloader/recent-clear.store';
import { useEta } from '/@/renderer/features/mubox/downloader/use-eta';
import {
    afterClearMark,
    recentClearMark,
    splitActivity,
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

const STATE_ICON: Record<JobState, { color: IconColor; icon: AppIconSelection; spin?: boolean }> = {
    canceled: { color: 'muted', icon: 'circleSlash' },
    done: { color: 'success', icon: 'success' },
    failed: { color: 'error', icon: 'xCircle' },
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

/**
 * A job that is waiting, running or failed: state icon, the title, and what is happening to it
 * (waiting, downloading, the error). Who, from where and the like open with the arrow, before the
 * one action the job allows.
 */
const ActiveRow = memo(({ job }: { job: Job }) => {
    const { t } = useTranslation();
    const action = useJobAction();
    const [open, setOpen] = useState(false);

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

    // what the arrow opens, each with its label; a job with nothing to show has no arrow
    const details = [
        { label: t('mubox.downloader.activity.detail.uploader'), value: job.uploader },
        {
            label: t('mubox.downloader.activity.detail.playlist'),
            value: job.playlist_title
                ? `${job.playlist_title}${job.position ? ` #${job.position}` : ''}`
                : '',
        },
    ].filter((detail): detail is { label: string; value: string } => Boolean(detail.value));

    const run = (what: 'cancel' | 'retry') => {
        action.mutate(
            { action: what, id: job.id },
            { onError: (error) => toast.error({ message: getMuboxErrorMessage(error) }) },
        );
    };

    const mark = STATE_ICON[job.state];
    const verb =
        job.state === 'failed' || job.state === 'canceled'
            ? 'retry'
            : job.state === 'queued'
              ? 'cancel'
              : null;

    return (
        // the same stacked row as a playlist in the check results: the header, then what opens under it
        <li className={`${styles.row} ${styles.playlistRow}`}>
            <div className={styles.rowHead}>
                <span
                    aria-label={t(`mubox.downloader.activity.states.${job.state}`)}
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
                    <TitleLink job={job} />
                    <Line error={job.state === 'failed'} title={status}>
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
                    {verb && (
                        <div className={styles.rowAction}>
                            <Button
                                fullWidth
                                loading={action.isPending}
                                onClick={() => run(verb)}
                                size="compact-sm"
                                variant="default"
                            >
                                {t(`mubox.downloader.activity.actions.${verb}`)}
                            </Button>
                        </div>
                    )}
                </div>
            </div>
            {open && (
                <ul className={styles.entries}>
                    {details.map((detail) => (
                        <li className={styles.entry} key={detail.label}>
                            <Text className={styles.detailLabel} isMuted size="sm">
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

/** A finished download (or a copy): cover, title, who and when. */
const RecentRow = memo(({ job, locale }: { job: Job; locale: string }) => {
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
                <TitleLink job={job} />
                <MetaLine parts={[job.uploader, formatRelative(job.updated, locale), copyNote]} />
            </div>
        </li>
    );
});

/** One count in the summary: a colored state icon and the number, with the full words on hover. */
const SummaryCount = ({
    count,
    label,
    state,
}: {
    count: number;
    label: string;
    state: JobState;
}) => {
    const mark = STATE_ICON[state];
    return (
        <span aria-label={label} className={styles.summaryCount} role="img" title={label}>
            <Icon color={mark.color} icon={mark.icon} />
            {count}
        </span>
    );
};

/** Downloading, waiting and failed as colored icons on the left; the time left, short, on the right. */
const Summary = ({ data }: { data?: JobsResponse }) => {
    const { t } = useTranslation();
    const { etaShort, etaText } = useEta();

    if (!data) return null;

    const { failed, running, waiting } = summarize(data.counts);
    const busy = running + waiting > 0 && !data.pause.paused;
    const eta = busy ? etaShort(running + waiting) : '';

    if (running + waiting + failed === 0) {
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
 * Spotify songs being found on YouTube Music (ADR-0014): how many wait, how many were found (they are
 * downloads now) and which were not found, with a note on the closest result. Hidden when there are none.
 */
const FindsSection = () => {
    const { t } = useTranslation();
    const { data } = useQuery(muboxQueries.finds());
    const action = useFindsAction();

    const finds = data?.finds.filter((find) => find.state !== 'canceled') ?? [];
    if (finds.length === 0) return null;

    const counts = data?.counts ?? {};
    const waiting = (counts.queued ?? 0) + (counts.running ?? 0);
    const found = counts.found ?? 0;
    const notFound = finds.filter((find) => find.state === 'not_found' || find.state === 'failed');

    const run = (what: 'cancel-all' | 'clear' | 'retry') =>
        action.mutate(what, {
            onError: (error) => toast.error({ message: getMuboxErrorMessage(error) }),
        });

    const button = (what: 'cancel-all' | 'clear' | 'retry', label: string) => (
        <Button
            key={what}
            loading={action.isPending && action.variables === what}
            onClick={() => run(what)}
            size="compact-sm"
            variant="default"
        >
            {label}
        </Button>
    );

    return (
        <ListSection
            action={
                <div className={styles.actions}>
                    {waiting > 0 &&
                        button('cancel-all', t('mubox.downloader.finds.actions.cancel'))}
                    {notFound.length > 0 &&
                        button('retry', t('mubox.downloader.finds.actions.retry'))}
                    {waiting === 0 && button('clear', t('mubox.downloader.finds.actions.clear'))}
                </div>
            }
            many={notFound.length >= 3}
            title={t('mubox.downloader.finds.title')}
        >
            <div className={styles.meta}>
                {[
                    waiting > 0 && t('mubox.downloader.finds.summary.waiting', { count: waiting }),
                    found > 0 && t('mubox.downloader.finds.summary.found', { count: found }),
                    notFound.length > 0 &&
                        t('mubox.downloader.finds.summary.notFound', { count: notFound.length }),
                ]
                    .filter(Boolean)
                    .join(' · ')}
            </div>
            {notFound.length > 0 && (
                <ul className={`${styles.list} ${styles.scrollY}`}>
                    {notFound.map((find) => (
                        <li className={styles.row} key={find.id}>
                            <div className={styles.body}>
                                <div className={styles.title}>
                                    <span className={styles.titleText} title={find.title}>
                                        {find.title}
                                    </span>
                                </div>
                                <div className={styles.meta}>
                                    {[
                                        find.artists,
                                        find.note ?? t('mubox.downloader.finds.notFound'),
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </div>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </ListSection>
    );
};

/**
 * The activity panel: what is happening now, what failed (only when something did), and the newest
 * few finished downloads. The full history is in the library tools.
 */
export const ActivityPanel = () => {
    const { t } = useTranslation();
    const { data, isLoading } = useQuery(muboxQueries.jobs());

    const bulk = useJobsBulkAction();

    const activity = useMemo(() => (data ? splitActivity(data.jobs) : null), [data]);

    if (isLoading) return <Spinner container />;
    if (!data || !activity) return null;

    // a running download is left to finish, so only waiting ones can be canceled
    const hasWaiting = activity.active.some((job) => job.state === 'queued');

    const runBulk = (what: 'cancel' | 'retry') => {
        bulk.mutate(what, {
            onError: (error) => toast.error({ message: getMuboxErrorMessage(error) }),
        });
    };

    return (
        <aside className={styles.activity}>
            {/* title and the one-line summary under it, as one compact header */}
            <div className={styles.activityHead}>
                <TextTitle fw={600} order={4}>
                    {t('mubox.downloader.activity.title')}
                </TextTitle>
                <Summary data={data} />
            </div>

            <FindsSection />

            {activity.failed.length > 0 && (
                <ListSection
                    action={
                        <Button
                            loading={bulk.isPending && bulk.variables === 'retry'}
                            onClick={() => runBulk('retry')}
                            size="compact-sm"
                            variant="default"
                        >
                            {t('mubox.downloader.activity.actions.retryAll')}
                        </Button>
                    }
                    kind="failed"
                    title={t('mubox.downloader.activity.failed')}
                >
                    <ul className={`${styles.list} ${styles.scrollY}`}>
                        {activity.failed.map((job) => (
                            <ActiveRow job={job} key={job.id} />
                        ))}
                    </ul>
                </ListSection>
            )}

            {activity.active.length > 0 && (
                <ListSection
                    action={
                        hasWaiting ? (
                            <Button
                                loading={bulk.isPending && bulk.variables === 'cancel'}
                                onClick={() => runBulk('cancel')}
                                size="compact-sm"
                                variant="default"
                            >
                                {t('mubox.downloader.activity.actions.cancelAll')}
                            </Button>
                        ) : undefined
                    }
                    kind="active"
                    many={activity.active.length >= 3}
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
                        <RecentRow job={job} key={job.id} locale={i18n.language} />
                    ))}
                </ul>
            )}
            <Link className={styles.seeAll} to={AppRoute.LIBRARY_SONGS}>
                {t('mubox.downloader.activity.seeAll')}
            </Link>
        </ListSection>
    );
};
