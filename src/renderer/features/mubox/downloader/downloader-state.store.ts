import { createWithEqualityFn } from 'zustand/traditional';

import { CheckedItem } from '/@/renderer/features/mubox/downloader/types';
import { ParsedLink } from '/@/renderer/features/mubox/lib/links';

/**
 * A chip in the link box: a link mubox accepts, or what a chip was edited into when that is no such link. That one
 * stays in its place, marked, so it can be edited again; it is never checked.
 */
export type LinkChip = InvalidChip | ParsedLink;

/**
 * What the Downloader holds before Download: the pasted links, the Check results and the songs picked in them. It
 * lives here, not in the page, so it is still there after a visit to another page. It is kept in memory only: it
 * goes when the person clears it, when Download takes it, or when the app closes.
 */
interface DownloaderState {
    checked: CheckedItem[];
    /** a Check is running (it may have been started before the page was left) */
    checking: boolean;
    chips: LinkChip[];
    clear: () => void;
    /** the text typed after the last chip */
    rest: string;
    setChecked: (next: ((current: CheckedItem[]) => CheckedItem[]) | CheckedItem[]) => void;
    setChecking: (checking: boolean) => void;
    setLinks: (chips: LinkChip[], rest: string) => void;
    setSince: (since: number) => void;
    setStatus: (status: string) => void;
    /** when Download started the current batch (seconds, as mubox's times), 0 when not known */
    since: number;
    /** the line under the link box after a Check */
    status: string;
}

interface InvalidChip {
    invalid: true;
    text: string;
}

export const isInvalidChip = (chip: LinkChip): chip is InvalidChip => 'invalid' in chip;

/** The text mubox's Check gets: one link per line, then whatever text is left (an invalid chip is left out). */
export const linksText = (chips: LinkChip[], rest: string) =>
    [...chips.flatMap((chip) => (isInvalidChip(chip) ? [] : [chip.url])), rest.trim()]
        .filter(Boolean)
        .join('\n');

export const useDownloaderStore = createWithEqualityFn<DownloaderState>()((set) => ({
    checked: [],
    checking: false,
    chips: [],
    clear: () => set({ checked: [], chips: [], rest: '', status: '' }),
    rest: '',
    setChecked: (next) =>
        set((state) => ({ checked: typeof next === 'function' ? next(state.checked) : next })),
    setChecking: (checking) => set({ checking }),
    setLinks: (chips, rest) => set({ chips, rest }),
    setSince: (since) => set({ since }),
    setStatus: (status) => set({ status }),
    since: 0,
    status: '',
}));
