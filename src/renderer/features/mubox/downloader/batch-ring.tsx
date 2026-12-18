import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { muboxQueries } from '/@/renderer/features/mubox/api/mubox-api';
import { useDownloaderStore } from '/@/renderer/features/mubox/downloader/downloader-state.store';
import { batchCounts } from '/@/renderer/features/mubox/lib/queue';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';

const SIZE = 28;
const STROKE = 4;
const RADIUS = (SIZE - STROKE) / 2;
// a small gap between two parts, in hundredths of the circle
const GAP = 2;

const PARTS = ['done', 'toCheck', 'failed', 'waiting'] as const;

/**
 * Beside the Downloader's title: one ring for the songs of the current batch, split by where they stand. Green
 * is downloaded, amber waits for the user's pick, red failed and gray is still waiting. The counts are in its
 * tooltip. Nothing on its way or waiting for a pick: no ring.
 */
export const BatchRing = () => {
    const { t } = useTranslation();
    const { data: jobs } = useQuery(muboxQueries.jobs());
    const { data: finds } = useQuery(muboxQueries.finds());
    const since = useDownloaderStore((state) => state.since);

    const counts = useMemo(
        () => batchCounts(jobs?.jobs ?? [], finds?.finds ?? [], since),
        [finds, jobs, since],
    );
    const total = PARTS.reduce((n, part) => n + counts[part], 0);
    // shown while songs are on their way or wait for a pick; once done, it goes (failed ones are listed in Failed)
    if (counts.waiting + counts.toCheck === 0) return null;

    const shown = PARTS.filter((part) => counts[part] > 0);
    const gap = shown.length > 1 ? GAP : 0;
    // each part starts where the parts before it end
    const arcs = shown.map((part, index) => {
        const share = (counts[part] / total) * 100;
        const before = shown.slice(0, index).reduce((n, p) => n + counts[p], 0);
        return { length: Math.max(share - gap, 0.5), part, start: (before / total) * 100 };
    });

    const label = [
        counts.done && t('mubox.downloader.ring.done', { count: counts.done }),
        counts.toCheck &&
            t('mubox.downloader.activity.summary.needsCheck', { count: counts.toCheck }),
        counts.failed && t('mubox.downloader.activity.summary.failed', { count: counts.failed }),
        counts.waiting && t('mubox.downloader.activity.summary.waiting', { count: counts.waiting }),
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <Tooltip label={label} withinPortal>
            <svg
                aria-label={label}
                className={styles.batchRing}
                height={SIZE}
                role="img"
                viewBox={`0 0 ${SIZE} ${SIZE}`}
                width={SIZE}
            >
                {arcs.map((arc) => (
                    <circle
                        cx={SIZE / 2}
                        cy={SIZE / 2}
                        data-part={arc.part}
                        fill="none"
                        key={arc.part}
                        pathLength={100}
                        r={RADIUS}
                        strokeDasharray={`${arc.length} ${100 - arc.length}`}
                        strokeDashoffset={-arc.start}
                        strokeWidth={STROKE}
                    />
                ))}
            </svg>
        </Tooltip>
    );
};
