import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import { ReviewItem } from '/@/renderer/features/mubox/api/cleanup-api';
import { ArtistCard } from '/@/renderer/features/mubox/health/artists-section';
import {
    SAMPLE_ARTISTS,
    SAMPLE_DUPLICATES,
    SAMPLE_HISTORY,
    SAMPLE_LOCKS,
    SAMPLE_MISSING,
} from '/@/renderer/features/mubox/health/health-samples';
import {
    DuplicateList,
    HistoryList,
    LockList,
    MissingList,
} from '/@/renderer/features/mubox/health/lists';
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
} from '/@/renderer/features/mubox/health/review-kinds';
import { SAMPLE_ALBUM, SAMPLE_ITEMS } from '/@/renderer/features/mubox/health/review-samples';
import { entryKey } from '/@/renderer/features/mubox/health/review-section';
import { Button } from '/@/shared/components/button/button';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { toast } from '/@/shared/components/toast/toast';

export type HealthSection = 'artists' | 'duplicates' | 'history' | 'locked' | 'missing' | 'review';

/** The sample review cards: songs, two albums whose songs share changes, and an album card. */
const SAMPLE_REVIEW: ReviewItem[] = [SAMPLE_ALBUM, ...SAMPLE_ITEMS];

/** How many sample review cards have each kind of change, for the filter's labels. */
const SAMPLE_KINDS = countKinds(SAMPLE_REVIEW);

/** How many sample cards each tab has, for its label while the samples are shown. */
export const SAMPLE_COUNTS: Record<HealthSection, number | undefined> = {
    artists: SAMPLE_ARTISTS.length,
    duplicates: SAMPLE_DUPLICATES.length,
    history: undefined,
    locked: SAMPLE_LOCKS.length,
    missing: SAMPLE_MISSING.length,
    review: SAMPLE_REVIEW.length,
};

// sample cards send nothing: their buttons only say so, so the review actions are never called
const SAMPLE_ACTIONS: ReviewActions = {
    enqueue: (task) => task(),
    hide: () => undefined,
    kept: new Map(),
    settle: () => undefined,
};

/** To review with the sample cards: the same filter by kind of change, and the same cards. */
const SampleReview = () => {
    const { t } = useTranslation();
    const [kind, setKind] = useState<ChangeKind | null>(null);
    const entries = useMemo(() => reviewEntries(SAMPLE_REVIEW, kind), [kind]);
    const kinds = KINDS.filter((k) => SAMPLE_KINDS[k]);

    return (
        <ReviewContext.Provider value={SAMPLE_ACTIONS}>
            <div className={styles.page}>
                <div className={styles.filterBar}>
                    <SegmentedControl
                        data={[
                            {
                                label: `${t('mubox.cleanup.filter.all')} (${SAMPLE_REVIEW.length})`,
                                value: 'all',
                            },
                            ...kinds.map((k) => ({
                                label: `${t(`mubox.cleanup.filter.${k}`)} (${SAMPLE_KINDS[k]})`,
                                value: k,
                            })),
                        ]}
                        onChange={(value) =>
                            setKind(value === 'all' ? null : (value as ChangeKind))
                        }
                        size="md"
                        value={kind ?? 'all'}
                    />
                    {kind && (
                        <Button
                            onClick={() =>
                                toast.info({ message: t('mubox.cleanup.card.sampleAction') })
                            }
                            variant="filled"
                        >
                            {t('mubox.cleanup.filter.acceptShown')}
                        </Button>
                    )}
                </div>
                <ul className={styles.cardList}>
                    {entries.map((entry) =>
                        entry.type === 'group' ? (
                            <AlbumGroupCard
                                group={entry.group}
                                key={entryKey(entry)}
                                kind={kind}
                                preview
                            />
                        ) : entry.item.kind === 'album' ? (
                            <AlbumCard item={entry.item} key={entryKey(entry)} preview />
                        ) : (
                            <SongCard item={entry.item} key={entryKey(entry)} kind={kind} preview />
                        ),
                    )}
                </ul>
            </div>
        </ReviewContext.Provider>
    );
};

/** One Library Health tab drawn with made-up data, the same components the real tab uses. */
export const SampleSection = ({ section }: { section: HealthSection }) => {
    switch (section) {
        case 'artists':
            return (
                <div className={styles.page}>
                    <ul
                        className={styles.page}
                        style={{ listStyle: 'none', margin: 0, padding: 0 }}
                    >
                        {SAMPLE_ARTISTS.map((item) => (
                            <ArtistCard item={item} key={item.id} preview />
                        ))}
                    </ul>
                </div>
            );
        case 'duplicates':
            return <DuplicateList groups={SAMPLE_DUPLICATES} preview />;
        case 'history':
            return <HistoryList preview runs={SAMPLE_HISTORY} />;
        case 'locked':
            return <LockList locks={SAMPLE_LOCKS} preview />;
        case 'missing':
            return <MissingList items={SAMPLE_MISSING} preview />;
        case 'review':
            return <SampleReview />;
    }
};
