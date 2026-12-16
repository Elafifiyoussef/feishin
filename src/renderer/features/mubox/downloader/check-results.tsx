import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { CheckPlaylistOptions } from '/@/renderer/features/mubox/api/types';
import { YoutubeCover } from '/@/renderer/features/mubox/components/mubox-cover';
import { CheckedItem } from '/@/renderer/features/mubox/downloader/types';
import {
    canPick,
    pickAll,
    pickEntries,
    reverseEntries,
    shownRange,
} from '/@/renderer/features/mubox/lib/playlist-options';
import { entriesToDownload } from '/@/renderer/features/mubox/lib/queue';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { NumberInput } from '/@/shared/components/number-input/number-input';

/** The most a playlist read can ask for (mubox's own cap). */
const MAX_LIMIT = 5000;

/** A length in seconds as m:ss, empty when unknown. */
export const formatDuration = (seconds?: null | number) =>
    seconds
        ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
        : '';

const Meta = ({ parts }: { parts: (false | null | string | undefined)[] }) => (
    <div className={styles.meta}>
        {parts
            .filter((part): part is string => Boolean(part))
            .map((part, index) => (
                <span key={`${part}-${index}`}>{index > 0 ? `· ${part}` : part}</span>
            ))}
    </div>
);

/** What a playlist row can ask the page for: read another part of the list, or the part after the shown one. */
export interface PlaylistActions {
    /** the playlist being read again right now, and why */
    busy: null | { id: null | string; kind: 'more' | 'reload' };
    isChecking: boolean;
    onLoadMore: (item: CheckedItem) => void;
    onReload: (item: CheckedItem, options: CheckPlaylistOptions) => void;
}

/** Which part of a playlist to read: the From and Max boxes fill it, the Reload button in the header uses it. */
interface ReadPart {
    from: number;
    max: number;
    setFrom: (from: number) => void;
    setMax: (max: number) => void;
}

/**
 * A playlist's options on one line above its videos: which part of the list to read (From, Max; Reload is in
 * the header) and the order. Songs already in the library are never downloaded, so they need no option.
 * `data-tour` marks it for a future guided tour.
 */
const PlaylistOptions = ({
    item,
    onChange,
    part,
}: {
    item: CheckedItem;
    onChange: (next: CheckedItem) => void;
    /** YouTube playlists only */
    part?: ReadPart;
}) => {
    const { t } = useTranslation();
    const entries = item.entries ?? [];
    // a Spotify link is read whole (its page gives no other part), so it only has the order
    const isSpotify = item.kind === 'spotify';
    const reverseLabel = isSpotify
        ? t('mubox.downloader.spotify.reverse')
        : t('mubox.downloader.results.reverse');
    const reversedLabel = isSpotify
        ? t('mubox.downloader.spotify.reversed')
        : t('mubox.downloader.results.reversed');

    return (
        <div className={styles.playlistOptions} data-tour="downloader-playlist-options">
            {!isSpotify && part && (
                <>
                    <label className={styles.optionField}>
                        <span>{t('mubox.downloader.results.from')}</span>
                        <NumberInput
                            allowDecimal={false}
                            min={1}
                            onChange={(value) => part.setFrom(Math.max(1, Number(value) || 1))}
                            size="sm"
                            value={part.from}
                            variant="filled"
                            width={80}
                        />
                    </label>
                    <label className={styles.optionField}>
                        <span>{t('mubox.downloader.results.max')}</span>
                        <NumberInput
                            allowDecimal={false}
                            max={MAX_LIMIT}
                            min={1}
                            onChange={(value) =>
                                part.setMax(Math.min(MAX_LIMIT, Math.max(1, Number(value) || 1)))
                            }
                            size="sm"
                            value={part.max}
                            variant="filled"
                            width={80}
                        />
                    </label>
                </>
            )}
            <ActionIcon
                aria-label={reverseLabel}
                aria-pressed={item.reversed}
                icon={item.reversed ? 'sortDesc' : 'sortAsc'}
                iconProps={{ size: 'lg' }}
                onClick={() =>
                    onChange({
                        ...item,
                        entries: reverseEntries(entries),
                        reversed: !item.reversed,
                    })
                }
                tooltip={{ label: item.reversed ? reversedLabel : reverseLabel }}
                variant={item.reversed ? 'filled' : 'default'}
            />
        </div>
    );
};

/**
 * A playlist's songs. Click a song to pick it, shift-click to pick every song up to it (Ctrl/Cmd + A picks
 * all, Escape none). With nothing picked the whole list downloads and the ticks stay hidden until a song is
 * hovered; once one is picked, every tick shows, with a line to pick all or none.
 */
const EntryList = ({
    item,
    onChange,
}: {
    item: CheckedItem;
    onChange: (next: CheckedItem) => void;
}) => {
    const { t } = useTranslation();
    const anchor = useRef<null | number>(null);
    const entries = item.entries ?? [];
    const picked = entries.filter((entry) => entry.selected && canPick(entry)).length;

    const pick = (index: number, shift: boolean) => {
        onChange({ ...item, entries: pickEntries(entries, index, anchor.current, shift) });
        anchor.current = index;
    };
    const setAll = (on: boolean) => {
        onChange({ ...item, entries: pickAll(entries, on) });
        anchor.current = null;
    };

    return (
        <>
            <div className={styles.pickBar}>
                <span className={styles.hint}>
                    {picked
                        ? t('mubox.downloader.results.picked', { count: picked })
                        : t('mubox.downloader.results.pickHint')}
                </span>
                {picked > 0 && (
                    <Group gap="xs">
                        <Button onClick={() => setAll(true)} size="compact-sm" variant="default">
                            {t('mubox.downloader.results.pickAll')}
                        </Button>
                        <Button onClick={() => setAll(false)} size="compact-sm" variant="default">
                            {t('mubox.downloader.results.pickNone')}
                        </Button>
                    </Group>
                )}
            </div>
            <ol
                className={styles.entries}
                data-picking={picked > 0}
                onKeyDown={(event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
                        event.preventDefault();
                        setAll(true);
                    } else if (event.key === 'Escape' && picked) {
                        setAll(false);
                    }
                }}
            >
                {entries.map((entry, index) => {
                    // greyed out and never picked: already in the library, or YouTube will not give it
                    const pickable = canPick(entry);
                    const on = entry.selected && pickable;
                    return (
                        <li key={`${entry.position}-${entry.id ?? entry.spotify_id}`}>
                            <div
                                aria-checked={on}
                                aria-disabled={!pickable}
                                aria-label={entry.title || entry.id || entry.spotify_id || ''}
                                className={styles.entry}
                                data-left-out={!pickable}
                                data-selected={on}
                                onClick={(event) => pickable && pick(index, event.shiftKey)}
                                onKeyDown={(event) => {
                                    if (pickable && (event.key === ' ' || event.key === 'Enter')) {
                                        event.preventDefault();
                                        pick(index, event.shiftKey);
                                    }
                                }}
                                role="checkbox"
                                tabIndex={0}
                            >
                                <span className={styles.entryCheck}>
                                    <Checkbox
                                        checked={on}
                                        disabled={!pickable}
                                        onChange={() => {}}
                                        size="xs"
                                        tabIndex={-1}
                                    />
                                </span>
                                <span className={styles.entryPosition}>{entry.position}</span>
                                {/* a Spotify song has no YouTube video yet, so no cover */}
                                {item.kind !== 'spotify' && <YoutubeCover videoId={entry.id} />}
                                <div className={styles.body}>
                                    <div className={styles.title}>
                                        <span className={styles.titleText} title={entry.title}>
                                            {entry.title}
                                        </span>
                                        {entry.skip && <Badge size="xs">{entry.skip}</Badge>}
                                        {entry.in_library && (
                                            <Badge size="xs">
                                                {t('mubox.downloader.results.inLibrary')}
                                            </Badge>
                                        )}
                                    </div>
                                    <Meta
                                        parts={[entry.uploader, formatDuration(entry.duration)]}
                                    />
                                </div>
                            </div>
                        </li>
                    );
                })}
            </ol>
        </>
    );
};

interface CheckResultRowProps {
    actions: PlaylistActions;
    item: CheckedItem;
    onChange: (next: CheckedItem) => void;
    /** takes the row out of the results */
    onRemove: () => void;
    onWholePlaylist: (item: CheckedItem) => void;
}

const CheckResultRow = ({
    actions,
    item,
    onChange,
    onRemove,
    onWholePlaylist,
}: CheckResultRowProps) => {
    const { t } = useTranslation();
    const [from, setFrom] = useState<number>(item.start ?? 1);
    const [max, setMax] = useState<number>(item.limit ?? 50);

    const entries = item.entries ?? [];

    if (item.kind === 'video') {
        return (
            <li className={styles.row}>
                <span className={styles.rowLead}>
                    <Checkbox
                        aria-label={item.title || item.raw}
                        checked={item.selected}
                        onChange={(event) =>
                            onChange({ ...item, selected: event.currentTarget.checked })
                        }
                        size="xs"
                    />
                </span>
                <div className={styles.body}>
                    <div className={styles.title}>
                        <span className={styles.titleText} title={item.title}>
                            {item.title}
                        </span>
                        {item.in_library && (
                            <Badge size="xs">{t('mubox.downloader.results.inLibrary')}</Badge>
                        )}
                    </div>
                    <Meta parts={[item.uploader, formatDuration(item.duration)]} />
                </div>
                {item.playlist_url && (
                    <div className={styles.actions}>
                        <Button
                            onClick={() => onWholePlaylist(item)}
                            size="compact-sm"
                            variant="default"
                        >
                            {item.playlist_mix
                                ? t('mubox.downloader.results.getMix')
                                : t('mubox.downloader.results.wholePlaylist')}
                        </Button>
                    </div>
                )}
            </li>
        );
    }

    const count = item.count ?? 0;
    const chosen = entriesToDownload(entries).length;
    const isSpotify = item.kind === 'spotify';
    const kindLabel = isSpotify
        ? t(`mubox.downloader.spotify.${item.spotify_type ?? 'playlist'}`)
        : item.mix
          ? t('mubox.downloader.results.mix')
          : t('mubox.downloader.results.playlist');
    const countLabel = isSpotify
        ? chosen === count
            ? t('mubox.downloader.spotify.songs', { count })
            : t('mubox.downloader.spotify.songsOf', { chosen, count })
        : chosen === count
          ? t('mubox.downloader.results.videos', { count })
          : t('mubox.downloader.results.videosOf', { chosen, count });
    // which part of the list is shown, when it is not simply all of it
    const range = shownRange(entries);
    const partial = Boolean(item.more || (range && range.from > 1));
    const loadingMore = actions.busy?.kind === 'more' && actions.busy.id === item.playlist_id;
    const reloading = actions.busy?.kind === 'reload' && actions.busy.id === item.playlist_id;
    const rangeText =
        range && partial
            ? item.total
                ? t('mubox.downloader.results.rangeOf', { ...range, total: item.total })
                : t('mubox.downloader.results.range', range)
            : null;

    return (
        <li className={`${styles.row} ${styles.playlistRow}`}>
            {/* the header keeps its checkbox and button centered on the title, open or not */}
            <div className={styles.rowHead}>
                <span className={styles.rowLead}>
                    <Checkbox
                        aria-label={item.title || item.playlist_id || item.raw}
                        checked={item.selected}
                        onChange={(event) =>
                            onChange({ ...item, selected: event.currentTarget.checked })
                        }
                        size="xs"
                    />
                </span>
                <div className={styles.body}>
                    <div className={styles.title}>
                        <span className={styles.titleText} title={item.title}>
                            {item.title || item.playlist_id}
                        </span>
                    </div>
                    <Meta parts={[kindLabel, item.uploader, countLabel, rangeText]} />
                    {isSpotify && item.maybe_more && (
                        <div className={styles.meta}>{t('mubox.downloader.spotify.maybeMore')}</div>
                    )}
                </div>
                <div className={styles.actions}>
                    <Button
                        aria-expanded={item.open}
                        onClick={() => onChange({ ...item, open: !item.open })}
                        size="compact-sm"
                        variant="default"
                    >
                        {isSpotify
                            ? item.open
                                ? t('mubox.downloader.spotify.hideSongs')
                                : t('mubox.downloader.spotify.chooseSongs')
                            : item.open
                              ? t('mubox.downloader.results.hideVideos')
                              : t('mubox.downloader.results.chooseVideos')}
                    </Button>
                    {/* Spotify's page gives one fixed list, so there is no other part to read */}
                    {!isSpotify && (
                        <ActionIcon
                            aria-label={t('mubox.downloader.results.reload')}
                            disabled={actions.isChecking && !reloading}
                            icon="refresh"
                            loading={reloading}
                            onClick={() => actions.onReload(item, { limit: max, start: from })}
                            size="compact-sm"
                            tooltip={{
                                label: t('mubox.downloader.results.reloadHelp', { from, max }),
                            }}
                        />
                    )}
                    <ActionIcon
                        aria-label={t('mubox.downloader.results.remove')}
                        icon="x"
                        onClick={onRemove}
                        size="compact-sm"
                        tooltip={{ label: t('mubox.downloader.results.remove') }}
                    />
                </div>
            </div>
            {item.open && (
                <PlaylistOptions
                    item={item}
                    onChange={onChange}
                    part={isSpotify ? undefined : { from, max, setFrom, setMax }}
                />
            )}
            {item.open && <EntryList item={item} onChange={onChange} />}
            {item.open && item.more && !isSpotify && (
                <div className={styles.loadMore}>
                    <Button
                        disabled={actions.isChecking && !loadingMore}
                        loading={loadingMore}
                        onClick={() => actions.onLoadMore(item)}
                        size="compact-sm"
                        variant="default"
                    >
                        {t('mubox.downloader.results.loadMore', { count: item.limit ?? 50 })}
                    </Button>
                </div>
            )}
        </li>
    );
};

interface CheckResultsProps {
    actions: PlaylistActions;
    downloadEta: string;
    downloadHint: string;
    isDownloading: boolean;
    items: CheckedItem[];
    onChange: (items: CheckedItem[]) => void;
    onDownload: () => void;
    onWholePlaylist: (item: CheckedItem) => void;
    selectedCount: number;
}

/** Per-URL check results and the Download bar (with the estimated time on the button). */
export const CheckResults = ({
    actions,
    downloadEta,
    downloadHint,
    isDownloading,
    items,
    onChange,
    onDownload,
    onWholePlaylist,
    selectedCount,
}: CheckResultsProps) => {
    const { t } = useTranslation();

    if (items.length === 0) return null;

    return (
        <section className={styles.results}>
            {/* many results scroll inside the list; the Download bar below always stays in view */}
            <ul className={`${styles.list} ${styles.scrollY}`}>
                {items.map((item, index) => (
                    <CheckResultRow
                        actions={actions}
                        item={item}
                        key={`${item.raw}-${index}`}
                        onChange={(next) =>
                            onChange(items.map((existing) => (existing === item ? next : existing)))
                        }
                        onRemove={() => onChange(items.filter((existing) => existing !== item))}
                        onWholePlaylist={onWholePlaylist}
                    />
                ))}
            </ul>
            <div className={styles.actionBar}>
                <span aria-live="polite" className={styles.hint}>
                    {selectedCount
                        ? t('mubox.downloader.results.selected', { count: selectedCount })
                        : t('mubox.downloader.results.nothingSelected')}
                </span>
                <Button
                    disabled={selectedCount === 0}
                    leftSection={<Icon icon="download" />}
                    loading={isDownloading}
                    onClick={onDownload}
                    title={downloadHint || undefined}
                    variant="filled"
                >
                    {t('mubox.downloader.results.download')}
                    {selectedCount > 0 && downloadEta ? ` · ${downloadEta}` : ''}
                </Button>
            </div>
        </section>
    );
};
