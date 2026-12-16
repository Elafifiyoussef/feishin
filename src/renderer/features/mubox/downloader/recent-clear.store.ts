import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

/**
 * "Clear list" on the Downloader's recently downloaded strip, kept on this PC with the app's other saved
 * settings. It only hides finished downloads from that strip: no job, file or library entry is touched.
 * The mark is the newest finish time that was cleared (see recentClearMark); 0 means nothing is hidden.
 */
interface RecentClearState {
    mark: number;
    setMark: (mark: number) => void;
}

export const useRecentClearStore = createWithEqualityFn<RecentClearState>()(
    persist(
        (set) => ({
            mark: 0,
            setMark: (mark) => set({ mark }),
        }),
        { name: 'store_mubox_recent_clear', version: 1 },
    ),
);
