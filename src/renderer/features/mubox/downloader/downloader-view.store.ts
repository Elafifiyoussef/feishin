import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

import { ItemStatus, SortKey } from '/@/renderer/features/mubox/lib/activity-items';

/** How one list of the Downloader shows: cards or rows, its order and its filter. */
export interface ListView {
    /** albums or playlists to show (Recently downloaded); none: all */
    sources: string[];
    sort: SortKey;
    /** statuses to show (Activity); none: all */
    statuses: ItemStatus[];
    view: 'grid' | 'list';
}

export type ListName = 'activity' | 'recent';

/**
 * How Activity and Recently downloaded show, kept on this PC with the app's other saved settings; whether
 * Recently downloaded is open is not kept (it opens closed).
 */
interface DownloaderViewState {
    activity: ListView;
    recent: ListView;
    recentOpen: boolean;
    setRecentOpen: (open: boolean) => void;
    setView: (list: ListName, patch: Partial<ListView>) => void;
}

const DEFAULT_VIEW: ListView = { sort: 'newest', sources: [], statuses: [], view: 'grid' };

export const useDownloaderViewStore = createWithEqualityFn<DownloaderViewState>()(
    persist(
        (set) => ({
            activity: DEFAULT_VIEW,
            recent: DEFAULT_VIEW,
            recentOpen: false,
            setRecentOpen: (recentOpen) => set({ recentOpen }),
            setView: (list, patch) =>
                set((state) =>
                    list === 'activity'
                        ? { activity: { ...state.activity, ...patch } }
                        : { recent: { ...state.recent, ...patch } },
                ),
        }),
        {
            name: 'store_mubox_downloader_view',
            partialize: (state) => ({ activity: state.activity, recent: state.recent }),
            version: 1,
        },
    ),
);
