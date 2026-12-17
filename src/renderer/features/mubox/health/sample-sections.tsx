import styles from './health.module.css';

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
    AlbumGroupCard,
    ReviewActions,
    ReviewContext,
    SongCard,
} from '/@/renderer/features/mubox/health/review-cards';
import { reviewEntries } from '/@/renderer/features/mubox/health/review-kinds';
import { SAMPLE_ITEMS } from '/@/renderer/features/mubox/health/review-samples';
import { entryKey } from '/@/renderer/features/mubox/health/review-section';

export type HealthSection = 'artists' | 'duplicates' | 'history' | 'locked' | 'missing' | 'review';

/** The sample songs as the review list groups them: one card per album, with each song's own rows. */
const SAMPLE_ENTRIES = reviewEntries(SAMPLE_ITEMS, null);

/** How many sample cards each tab has, for its label while the samples are shown. */
export const SAMPLE_COUNTS: Record<HealthSection, number | undefined> = {
    artists: SAMPLE_ARTISTS.length,
    duplicates: SAMPLE_DUPLICATES.length,
    history: undefined,
    locked: SAMPLE_LOCKS.length,
    missing: SAMPLE_MISSING.length,
    review: SAMPLE_ITEMS.length,
};

// sample cards send nothing: their buttons only say so, so the review actions are never called
const SAMPLE_ACTIONS: ReviewActions = {
    enqueue: (task) => task(),
    hide: () => undefined,
    kept: new Map(),
    settle: () => undefined,
};

const SampleReview = () => (
    <ReviewContext.Provider value={SAMPLE_ACTIONS}>
        <div className={styles.page}>
            <ul className={styles.cardList}>
                {SAMPLE_ENTRIES.map((entry) =>
                    entry.type === 'group' ? (
                        <AlbumGroupCard
                            group={entry.group}
                            key={entryKey(entry)}
                            kind={null}
                            preview
                        />
                    ) : entry.item.kind === 'song' ? (
                        <SongCard item={entry.item} key={entryKey(entry)} preview />
                    ) : null,
                )}
            </ul>
        </div>
    </ReviewContext.Provider>
);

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
