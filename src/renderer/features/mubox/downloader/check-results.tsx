import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { CheckPlaylistOptions } from '/@/renderer/features/mubox/api/types';
import { CheckedItem, SelectableCheckEntry } from '/@/renderer/features/mubox/downloader/types';
import {
    reverseEntries,
    setLeaveOutOwned,
    shownRange,
} from '/@/renderer/features/mubox/lib/playlist-options';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { NumberInput } from '/@/shared/components/number-input/number-input';

/** The most a playlist read can ask for (mubox's own cap). */
const MAX_LIMIT = 5000;

const formatDuration = (seconds?: null | number) =>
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

/**
 * A playlist's options, above its videos: which part of the list to read (From, Max, Reload), whether videos
 * already in the library are left out, and the order. `data-tour` marks it for a future guided tour.
 */
const PlaylistOptions = ({
    actions,
    item,
    onChange,
}: {
    actions: PlaylistActions;
    item: CheckedItem;
    onChange: (next: CheckedItem) => void;
}) => {
    const { t } = useTranslation();
    const [from, setFrom] = useState<number>(item.start ?? 1);
    const [max, setMax] = useState<number>(item.limit ?? 50);
    const busy = actions.busy?.kind === 'reload' && actions.busy.id === item.playlist_id;
    const entries = item.entries ?? [];

    return (
        <div className={styles.playlistOptions} data-tour="downloader-playlist-options">
            <Group align="flex-end" gap="sm">
                <NumberInput
                    allowDecimal={false}
                    label={t('mubox.downloader.results.from')}
                    min={1}
                    onChange={(value) => setFrom(Math.max(1, Number(value) || 1))}
                    size="xs"
                    value={from}
                    width={110}
                />
                <NumberInput
                    allowDecimal={false}
                    label={t('mubox.downloader.results.max')}
                    max={MAX_LIMIT}
                    min={1}
                    onChange={(value) =>
                        setMax(Math.min(MAX_LIMIT, Math.max(1, Number(value) || 1)))
                    }
                    size="xs"
                    value={max}
                    width={110}
                />
                <Button
                    disabled={actions.isChecking && !busy}
                    loading={busy}
                    onClick={() => actions.onReload(item, { limit: max, start: from })}
                    size="compact-sm"
                    variant="default"
                >
                    {t('mubox.downloader.results.reload')}
                </Button>
            </Group>
            <Group gap="lg">
                <Checkbox
                    checked={item.leaveOutOwned}
                    label={t('mubox.downloader.results.leaveOutOwned')}
                    onChange={(event) => {
                        const leaveOutOwned = event.currentTarget.checked;
                        onChange({
                            ...item,
                            entries: setLeaveOutOwned(entries, leaveOutOwned),
                            leaveOutOwned,
                        });
                    }}
                    size="xs"
                />
                <Checkbox
                    checked={item.reversed}
                    label={t('mubox.downloader.results.reverse')}
                    onChange={(event) =>
                        onChange({
                            ...item,
                            entries: reverseEntries(entries),
                            reversed: event.currentTarget.checked,
                        })
                    }
                    size="xs"
                />
            </Group>
        </div>
    );
};

interface CheckResultRowProps {
    actions: PlaylistActions;
    item: CheckedItem;
    onChange: (next: CheckedItem) => void;
    onWholePlaylist: (item: CheckedItem) => void;
}

const CheckResultRow = ({ actions, item, onChange, onWholePlaylist }: CheckResultRowProps) => {
    const { t } = useTranslation();

    const entries = item.entries ?? [];

    const setEntry = (entry: SelectableCheckEntry, selected: boolean) =>
        onChange({
            ...item,
            entries: entries.map((e) => (e === entry ? { ...e, selected } : e)),
        });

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
    const chosen = entries.filter((e) => e.selected && !e.skip).length;
    // which part of the list is shown, when it is not simply all of it
    const range = shownRange(entries);
    const partial = Boolean(item.more || (range && range.from > 1));
    const loadingMore = actions.busy?.kind === 'more' && actions.busy.id === item.playlist_id;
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
                    <Meta
                        parts={[
                            item.mix
                                ? t('mubox.downloader.results.mix')
                                : t('mubox.downloader.results.playlist'),
                            item.uploader,
                            chosen === count
                                ? t('mubox.downloader.results.videos', { count })
                                : t('mubox.downloader.results.videosOf', { chosen, count }),
                            rangeText,
                        ]}
                    />
                </div>
                <div className={styles.actions}>
                    <Button
                        aria-expanded={item.open}
                        onClick={() => onChange({ ...item, open: !item.open })}
                        size="compact-sm"
                        variant="default"
                    >
                        {item.open
                            ? t('mubox.downloader.results.hideVideos')
                            : t('mubox.downloader.results.chooseVideos')}
                    </Button>
                </div>
            </div>
            {item.open && <PlaylistOptions actions={actions} item={item} onChange={onChange} />}
            {item.open && (
                <ol className={styles.entries}>
                    {entries.map((entry) => (
                        <li
                            className={styles.entry}
                            data-skipped={Boolean(entry.skip)}
                            key={`${entry.position}-${entry.id}`}
                        >
                            <Checkbox
                                aria-label={entry.title || entry.id || ''}
                                checked={entry.selected && !entry.skip}
                                disabled={Boolean(entry.skip)}
                                onChange={(event) => setEntry(entry, event.currentTarget.checked)}
                                size="xs"
                            />
                            <span className={styles.entryPosition}>{entry.position}</span>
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
                                <Meta parts={[entry.uploader, formatDuration(entry.duration)]} />
                            </div>
                        </li>
                    ))}
                </ol>
            )}
            {item.open && item.more && (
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
