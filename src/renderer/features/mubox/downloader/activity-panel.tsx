import { useQuery } from '@tanstack/react-query';
import { createContext, memo, ReactNode, useContext, useMemo, useState } from 'react';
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
    useQueuePause,
} from '/@/renderer/features/mubox/api/mubox-api';
import { Find, FindState, Job, JobState } from '/@/renderer/features/mubox/api/types';
import { MuboxCover, YoutubeCover } from '/@/renderer/features/mubox/components/mubox-cover';
import {
    ActivityToolbar,
    MenuItems,
    ToolbarAction,
} from '/@/renderer/features/mubox/downloader/activity-toolbar';
import { BatchRing } from '/@/renderer/features/mubox/downloader/batch-ring';
import { openChooseSongDialog } from '/@/renderer/features/mubox/downloader/choose-song-dialog';
import { openConfirmDialog } from '/@/renderer/features/mubox/downloader/confirm-dialog';
import { useDownloaderStore } from '/@/renderer/features/mubox/downloader/downloader-state.store';
import { useDownloaderViewStore } from '/@/renderer/features/mubox/downloader/downloader-view.store';
import { formatDuration } from '/@/renderer/features/mubox/downloader/format-duration';
import { useRecentClearStore } from '/@/renderer/features/mubox/downloader/recent-clear.store';
import { CheckedItem } from '/@/renderer/features/mubox/downloader/types';
import { useEta } from '/@/renderer/features/mubox/downloader/use-eta';
import { useOpenInLibrary } from '/@/renderer/features/mubox/downloader/use-open-in-library';
import { openWrongSongDialog } from '/@/renderer/features/mubox/downloader/wrong-song-dialog';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import {
    ActivityItem,
    activityItems,
    filterItems,
    foundItems,
    itemSources,
    pickAllFound,
    pickFound,
    recentItems,
    removeFound,
    shortError,
    sortItems,
} from '/@/renderer/features/mubox/lib/activity-items';
import { recentClearMark } from '/@/renderer/features/mubox/lib/queue';
import { AppRoute } from '/@/renderer/router/routes';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { AppIconSelection, Icon, IconColor } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { TextScrolling } from '/@/shared/components/text-scrolling/text-scrolling';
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
            ? shortError(job.error, t('mubox.downloader.activity.networkError')) ||
              t('mubox.downloader.activity.note.failed')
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
                ? shortError(find.note, t('mubox.downloader.activity.networkError')) ||
                  t('mubox.downloader.activity.note.failed')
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
                ? (job.error ?? '').replace('Already in library · a', 'A')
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

/** What a found song's ⋮ menu can ask the page for, by the index of its search result. */
export interface FoundActions {
    /** reads the next songs of a playlist that goes on */
    onLoadMore: (item: number) => void;
    /** finds the whole playlist a video link also names, in that video's place */
    onWholePlaylist: (item: number) => void;
}

type Item = ActivityItem<Job, Find>;

const FoundActionsContext = createContext<FoundActions | null>(null);

/** What a card or a row can do: its ⋮ menu, and the one step its chip offers (Retry, Choose). */
const useItemActions = (item: Item) => {
    const { t } = useTranslation();
    const { isAdmin } = useMuboxAccess();
    const jobAction = useJobAction();
    const findAction = useFindAction();
    const { open } = useOpenInLibrary();
    const setChecked = useDownloaderStore((state) => state.setChecked);
    const foundActions = useContext(FoundActionsContext);
    const { find, found, job } = item;
    const onError = (error: Error) => toast.error({ message: getMuboxErrorMessage(error) });

    const run = (verb: 'cancel' | 'clear' | 'retry') => {
        if (job) jobAction.mutate({ action: verb, id: job.id }, { onError });
        else if (find) findAction.mutate({ action: verb, id: find.id }, { onError });
    };
    const busy = jobAction.isPending || findAction.isPending;
    const state = job?.state ?? find?.state;

    const menu: ToolbarAction[] = [];
    if (found) {
        if (found.more && foundActions) {
            menu.push({
                icon: 'add',
                key: 'more',
                label: t('mubox.downloader.results.loadMoreSongs'),
                onClick: () => foundActions.onLoadMore(found.item),
            });
        }
        if (found.wholeUrl && foundActions) {
            menu.push({
                icon: 'playlist',
                key: 'whole',
                label: t('mubox.downloader.results.wholePlaylist'),
                onClick: () => foundActions.onWholePlaylist(found.item),
            });
        }
        menu.push({
            icon: 'x',
            key: 'remove',
            label: t('mubox.downloader.results.remove'),
            onClick: () => setChecked((current) => removeFound(current, found)),
        });
        if (found.entry !== null) {
            menu.push({
                danger: true,
                icon: 'delete',
                key: 'remove-link',
                label: t('mubox.downloader.results.removeLink'),
                onClick: () => setChecked((current) => removeFound(current, found, true)),
            });
        }
    }
    if (find?.state === 'needs_check') {
        menu.push({
            icon: 'warn',
            key: 'choose',
            label: t('mubox.downloader.activity.actions.chooseVideo'),
            onClick: () => openChooseSongDialog(find),
        });
    }
    if (state === 'queued' || state === 'needs_check') {
        menu.push({
            icon: 'x',
            key: 'cancel',
            label: t('mubox.downloader.activity.actions.cancel'),
            onClick: () => run('cancel'),
        });
    }
    if (item.status === 'failed') {
        menu.push(
            {
                icon: 'refresh',
                key: 'retry',
                label: t('mubox.downloader.activity.actions.retry'),
                onClick: () => run('retry'),
            },
            {
                icon: 'delete',
                key: 'clear',
                label: t('mubox.downloader.activity.actions.remove'),
                onClick: () => run('clear'),
            },
        );
    }
    if (item.status === 'done' && job) {
        menu.push({
            icon: 'album',
            key: 'open',
            label: t('mubox.downloader.activity.actions.openAlbum'),
            onClick: () => void open(job, item.title),
        });
        if (isAdmin && job.state === 'done' && job.find_id) {
            menu.push({
                danger: true,
                icon: 'warn',
                key: 'wrong',
                label: t('mubox.downloader.activity.actions.wrongSong'),
                onClick: () => openWrongSongDialog(job.id, item.title),
            });
        }
    }
    if (item.videoId) {
        menu.push({
            href: trackUrl(item.videoId),
            icon: 'externalLink',
            key: 'youtube',
            label: t('mubox.downloader.activity.actions.openYoutube'),
            onClick: () => {},
        });
    }

    const chip =
        find?.state === 'needs_check'
            ? {
                  label: t('mubox.downloader.activity.actions.choose'),
                  onClick: () => openChooseSongDialog(find),
                  warn: true,
              }
            : item.status === 'failed'
              ? {
                    label: t('mubox.downloader.activity.actions.retry'),
                    onClick: () => run('retry'),
                    warn: false,
                }
              : null;

    return { busy, chip, menu };
};

/** The mark of where an item stands, with its error (short) on hover when it failed. */
const ItemMark = ({ item }: { item: Item }) => {
    const { t } = useTranslation();
    const state: RowState = item.job
        ? item.job.state
        : item.find
          ? FIND_STATE[item.find.state]
          : 'done';
    const mark = STATE_ICON[state];
    const error =
        item.status === 'failed'
            ? shortError(
                  item.job?.error ?? item.find?.note,
                  t('mubox.downloader.activity.networkError'),
              ) || t(`mubox.downloader.activity.states.${state}`)
            : t(`mubox.downloader.activity.states.${state}`);
    return (
        <span aria-label={error} className={styles.cardMark} role="img" title={error}>
            <Icon animate={mark.spin ? 'spin' : undefined} color={mark.color} icon={mark.icon} />
        </span>
    );
};

/** The ⋮ menu of a card or a row: what can be done with that one song. */
const ItemMenu = ({ menu }: { menu: ToolbarAction[] }) => {
    const { t } = useTranslation();
    if (menu.length === 0) return null;
    return (
        <DropdownMenu position="bottom-end">
            <DropdownMenu.Target>
                <ActionIcon
                    aria-label={t('mubox.downloader.toolbar.more')}
                    icon="ellipsisVertical"
                    title={t('mubox.downloader.toolbar.more')}
                    variant="default"
                />
            </DropdownMenu.Target>
            <DropdownMenu.Dropdown>
                <MenuItems actions={menu} />
            </DropdownMenu.Dropdown>
        </DropdownMenu>
    );
};

/**
 * A found song's checkbox: picked songs download with Download. A song already in the library has nothing to
 * pick, only its mark.
 */
const FoundPick = ({ item }: { item: Item }) => {
    const { t } = useTranslation();
    const setChecked = useDownloaderStore((state) => state.setChecked);
    const { found } = item;
    if (!found) return null;
    if (found.owned) {
        const label = t('mubox.downloader.results.inLibrary');
        return (
            <span aria-label={label} className={styles.cardMark} role="img" title={label}>
                <Icon color="success" icon="success" />
            </span>
        );
    }
    return (
        <Checkbox
            aria-label={t('mubox.downloader.results.pick')}
            checked={found.picked}
            onChange={(event) => {
                const on = event.currentTarget.checked;
                setChecked((current) => pickFound(current, found, on));
            }}
            size="xs"
            title={t('mubox.downloader.results.pick')}
        />
    );
};

/**
 * One song as a square card: its cover fills it, the album or playlist it came from on top with the ⋮ menu, and
 * its title (to the song) with artist and length at the bottom. A song that failed offers Retry there, one that
 * waits for the user's pick offers Choose, with an attention mark. A song a search found has its checkbox there.
 */
const ActivityCard = memo(({ item }: { item: Item }) => {
    const { busy, chip, menu } = useItemActions(item);
    const { job } = item;

    return (
        <li className={styles.card}>
            {item.status === 'done' && job ? (
                <MuboxCover fill videoId={job.video_id} />
            ) : (
                <YoutubeCover fill videoId={item.videoId} />
            )}
            <div className={styles.cardTop}>
                {item.source ? (
                    <span className={styles.cardSource} title={item.source}>
                        {item.source}
                    </span>
                ) : (
                    <span />
                )}
                <ItemMenu menu={menu} />
            </div>
            <div className={styles.cardBottom}>
                <div className={styles.cardState}>
                    {chip && (
                        <Button
                            leftSection={chip.warn ? <Icon color="warn" icon="warn" /> : undefined}
                            loading={!chip.warn && busy}
                            onClick={chip.onClick}
                            size="compact-sm"
                            variant="default"
                        >
                            {chip.label}
                        </Button>
                    )}
                    {item.found ? <FoundPick item={item} /> : <ItemMark item={item} />}
                </div>
                <div className={styles.cardText}>
                    {job ? (
                        job.library_path && item.status === 'done' ? (
                            <LibraryLink job={job} />
                        ) : (
                            <TitleLink job={job} />
                        )
                    ) : (
                        <div className={styles.line} title={item.title}>
                            <TextScrolling fw={500} size="md" {...SCROLL}>
                                {item.title}
                            </TextScrolling>
                        </div>
                    )}
                    <MetaLine parts={[item.artist, formatDuration(item.duration)]} />
                </div>
            </div>
        </li>
    );
});

/** A song a search found, as a row: its checkbox, cover, title, who, length and where from, and its ⋮ menu. */
const FoundRow = memo(({ item }: { item: Item }) => {
    const { menu } = useItemActions(item);
    return (
        <li className={styles.row}>
            <span className={styles.rowLead}>
                <FoundPick item={item} />
            </span>
            {/* a Spotify song has no YouTube video yet, so no cover */}
            {item.videoId && <YoutubeCover videoId={item.videoId} />}
            <div className={styles.body}>
                <div className={styles.line} title={item.title}>
                    <TextScrolling fw={500} size="md" {...SCROLL}>
                        {item.title}
                    </TextScrolling>
                </div>
                <MetaLine parts={[item.artist, formatDuration(item.duration), item.source]} />
            </div>
            {menu.length > 0 && (
                <div className={styles.actions}>
                    <ItemMenu menu={menu} />
                </div>
            )}
        </li>
    );
});

/** The time left for what is on its way, short, beside the ring; the long form on hover. */
const TimeLeft = ({ count, paused }: { count: number; paused: boolean }) => {
    const { t } = useTranslation();
    const { etaShort, etaText } = useEta();
    const eta = count > 0 && !paused ? etaShort(count) : '';
    if (!eta) return null;
    return (
        <span
            className={styles.summaryEta}
            title={t('mubox.downloader.activity.summary.timeLeftHint', { eta: etaText(count) })}
        >
            {eta}
        </span>
    );
};

/** The items as cards or as rows, as the toolbar says; rows are the detailed form (status line, details). */
const ItemList = ({
    empty,
    items,
    view,
}: {
    empty: string;
    items: Item[];
    view: 'grid' | 'list';
}) => {
    const { i18n } = useTranslation();
    const { isAdmin } = useMuboxAccess();

    if (items.length === 0) return <p className={styles.empty}>{empty}</p>;
    if (view === 'grid') {
        return (
            <ul className={styles.cardGrid}>
                {items.map((item) => (
                    <ActivityCard item={item} key={item.key} />
                ))}
            </ul>
        );
    }
    return (
        <ul className={`${styles.list} ${styles.scrollY}`}>
            {items.map((item) =>
                item.found ? (
                    <FoundRow item={item} key={item.key} />
                ) : item.status === 'done' && item.job ? (
                    <RecentRow
                        canDelete={isAdmin}
                        job={item.job}
                        key={item.key}
                        locale={i18n.language}
                    />
                ) : item.job ? (
                    <ActiveRow job={item.job} key={item.key} />
                ) : item.find ? (
                    <FindRow find={item.find} key={item.key} />
                ) : null,
            )}
        </ul>
    );
};

/** The Download button of the toolbar, for the found songs that are picked. */
export interface DownloadAction {
    count: number;
    /** the time these take, shown on hover */
    hint: string;
    loading: boolean;
    onDownload: () => void;
}

/**
 * Activity: the songs a search found, what is on its way, what failed and what waits for the user's pick, as cards
 * or rows. Downloaded songs leave it for Recently downloaded. The toolbar has the batch ring, the order, the view,
 * the filter, in its ⋮ menu Pick all, Pick none, Clear found songs, Cancel all (asked first), Retry all and Clear
 * all failed, and Download when found songs are picked.
 */
export const ActivityPanel = ({
    download,
    foundActions,
}: {
    download: DownloadAction;
    foundActions: FoundActions;
}) => {
    const { t } = useTranslation();
    const checked = useDownloaderStore((state) => state.checked);
    const setChecked = useDownloaderStore((state) => state.setChecked);
    const { data, isLoading } = useQuery(muboxQueries.jobs());
    // Spotify songs being found on YouTube show with the downloads, as the same cards (ADR-0014)
    const { data: findsData } = useQuery(muboxQueries.finds());
    const pause = useQueuePause();
    const view = useDownloaderViewStore((state) => state.activity);

    const bulk = useJobsBulkAction();
    const findsBulk = useFindsAction();

    const found = useMemo(() => foundItems<Job, Find, CheckedItem>(checked), [checked]);
    const activity = useMemo(
        () => activityItems(data?.jobs ?? [], findsData?.finds ?? []),
        [data, findsData],
    );
    const all = useMemo(() => [...found, ...activity], [activity, found]);
    const shown = useMemo(
        () => sortItems(filterItems(all, view.statuses), view.sort),
        [all, view.sort, view.statuses],
    );

    if (isLoading) return <Spinner container />;
    if (!data) return null;

    const onError = (error: Error) => toast.error({ message: getMuboxErrorMessage(error) });
    const waiting = activity.filter(
        (item) => item.job?.state === 'queued' || item.find?.state === 'queued',
    ).length;
    const failed = activity.filter((item) => item.status === 'failed');
    const onTheirWay = activity.filter((item) => item.status === 'progress').length;

    const actions: ToolbarAction[] = [];
    if (found.length > 0) {
        actions.push(
            {
                icon: 'success',
                key: 'pick-all',
                label: t('mubox.downloader.results.pickAll'),
                onClick: () => setChecked((current) => pickAllFound(current, true)),
            },
            {
                icon: 'x',
                key: 'pick-none',
                label: t('mubox.downloader.results.pickNone'),
                onClick: () => setChecked((current) => pickAllFound(current, false)),
            },
            {
                icon: 'delete',
                key: 'clear-found',
                label: t('mubox.downloader.toolbar.clearFound'),
                onClick: () => setChecked([]),
            },
        );
    }
    if (waiting > 0) {
        actions.push({
            danger: true,
            icon: 'x',
            key: 'cancel-all',
            label: t('mubox.downloader.activity.actions.cancelAll'),
            onClick: () =>
                openConfirmDialog({
                    body: t('mubox.downloader.activity.cancelAllBody', { count: waiting }),
                    cancel: t('mubox.downloader.activity.actions.keep'),
                    confirm: t('mubox.downloader.activity.actions.cancelAll'),
                    onConfirm: () => {
                        bulk.mutate('cancel', { onError });
                        findsBulk.mutate('cancel-all', { onError });
                    },
                    title: t('mubox.downloader.activity.cancelAllTitle'),
                }),
        });
    }
    if (failed.length > 0) {
        actions.push(
            {
                icon: 'refresh',
                key: 'retry-all',
                label: t('mubox.downloader.activity.actions.retryAll'),
                onClick: () => {
                    if (failed.some((item) => item.job)) bulk.mutate('retry', { onError });
                    if (failed.some((item) => item.find)) findsBulk.mutate('retry', { onError });
                },
            },
            {
                icon: 'delete',
                key: 'clear-all',
                // forgets them, for when Cancel all was meant as "never mind"; nothing was downloaded for them
                label: t('mubox.downloader.activity.actions.clearAllFailed'),
                onClick: () => {
                    if (failed.some((item) => item.job)) bulk.mutate('clear', { onError });
                    if (failed.some((item) => item.find)) findsBulk.mutate('clear', { onError });
                },
            },
        );
    }

    return (
        <aside className={styles.activity}>
            <ActivityToolbar
                actions={actions}
                lead={
                    <>
                        <BatchRing />
                        <TimeLeft count={onTheirWay} paused={Boolean(pause?.paused)} />
                    </>
                }
                list="activity"
                trailing={
                    download.count > 0 && (
                        <Button
                            leftSection={<Icon icon="download" />}
                            loading={download.loading}
                            onClick={download.onDownload}
                            tooltip={download.hint ? { label: download.hint } : undefined}
                            variant="filled"
                        >
                            {t('mubox.downloader.results.downloadCount', { count: download.count })}
                        </Button>
                    )
                }
            />
            <FoundActionsContext.Provider value={foundActions}>
                <ItemList
                    empty={
                        all.length === 0
                            ? t('mubox.downloader.activity.idle')
                            : t('mubox.downloader.toolbar.nothingShown')
                    }
                    items={shown}
                    view={view.view}
                />
            </FoundActionsContext.Provider>
        </aside>
    );
};

const CLEARED_TOAST = 'mubox-recent-cleared';

/**
 * Recently downloaded: the downloaded songs, as cards or rows, with the same toolbar as Activity (filtered by
 * album or playlist). Clear all only hides what is listed now (see recent-clear.store): the jobs, the files and
 * the library are left alone, and the toast offers Undo.
 */
export const RecentDownloads = () => {
    const { t } = useTranslation();
    // the same polled /jobs query as the activity panel
    const { data } = useQuery(muboxQueries.jobs());
    const mark = useRecentClearStore((state) => state.mark);
    const setMark = useRecentClearStore((state) => state.setMark);
    const view = useDownloaderViewStore((state) => state.recent);

    const all = useMemo(() => recentItems(data?.jobs ?? [], mark), [data, mark]);
    const sources = useMemo(() => itemSources(all), [all]);
    const shown = useMemo(
        () => sortItems(filterItems(all, [], view.sources), view.sort),
        [all, view.sort, view.sources],
    );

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
        <section className={styles.activity}>
            <ActivityToolbar
                actions={
                    all.length > 0
                        ? [
                              {
                                  icon: 'delete',
                                  key: 'clear-all',
                                  label: t('mubox.downloader.activity.actions.clearAll'),
                                  onClick: clearList,
                              },
                          ]
                        : []
                }
                list="recent"
                sources={sources}
            />
            <ItemList
                empty={
                    all.length > 0
                        ? t('mubox.downloader.toolbar.nothingShown')
                        : mark > 0
                          ? t('mubox.downloader.activity.recentCleared')
                          : t('mubox.downloader.activity.recentEmpty')
                }
                items={shown}
                view={view.view}
            />
            <Link className={styles.seeAll} to={AppRoute.LIBRARY_SONGS}>
                {t('mubox.downloader.activity.seeAll')}
            </Link>
        </section>
    );
};
