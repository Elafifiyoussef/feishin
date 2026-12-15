import { CheckEntry, CheckItem } from '/@/renderer/features/mubox/api/types';
import { leaveOutOwnedByDefault } from '/@/renderer/features/mubox/lib/playlist-options';

/** A /check result plus the local selection state. */
export type CheckedItem = Omit<CheckItem, 'entries'> & {
    entries?: SelectableCheckEntry[];
    /** playlist: with no song picked, songs already in the library are not downloaded */
    leaveOutOwned: boolean;
    /** playlist: the video list is expanded */
    open: boolean;
    /** playlist: shown (and downloaded) last song first */
    reversed: boolean;
    selected: boolean;
};

/** `selected`: the song is picked; none picked downloads the whole list. */
export type SelectableCheckEntry = CheckEntry & { selected: boolean };

export const toCheckedItem = (item: CheckItem): CheckedItem => {
    const leaveOutOwned = leaveOutOwnedByDefault(item);
    return {
        ...item,
        entries: item.entries?.map((entry) => ({ ...entry, selected: false })),
        leaveOutOwned,
        open: false,
        reversed: false,
        selected: item.status === 'ok',
    };
};
