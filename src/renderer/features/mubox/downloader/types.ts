import { CheckEntry, CheckItem } from '/@/renderer/features/mubox/api/types';
import {
    leaveOutOwnedByDefault,
    startsSelected,
} from '/@/renderer/features/mubox/lib/playlist-options';

/** A /check result plus the local selection state. */
export type CheckedItem = Omit<CheckItem, 'entries'> & {
    entries?: SelectableCheckEntry[];
    /** playlist: songs already in the library start unticked */
    leaveOutOwned: boolean;
    /** playlist: the video list is expanded */
    open: boolean;
    /** playlist: shown (and downloaded) last song first */
    reversed: boolean;
    selected: boolean;
};

export type SelectableCheckEntry = CheckEntry & { selected: boolean };

export const toCheckedItem = (item: CheckItem): CheckedItem => {
    const leaveOutOwned = leaveOutOwnedByDefault(item);
    return {
        ...item,
        entries: item.entries?.map((entry) => ({
            ...entry,
            selected: startsSelected(entry, leaveOutOwned),
        })),
        leaveOutOwned,
        open: false,
        reversed: false,
        selected: item.status === 'ok',
    };
};
