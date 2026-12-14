/**
 * Pure logic of a checked playlist's options in the Downloader: leave out songs already in the library,
 * reverse the order, and add the next part of a long list or a mix. No imports on purpose: unit tested with
 * Node's built-in runner (playlist-options.test.ts).
 */

export interface OptionEntry {
    id: null | string;
    in_library?: boolean;
    position: number;
    selected: boolean;
    skip?: null | string;
}

/** Whether a fresh entry starts ticked: never when it can not be downloaded, not when owned and left out. */
export const startsSelected = (entry: Omit<OptionEntry, 'selected'>, leaveOutOwned: boolean) =>
    !entry.skip && !(leaveOutOwned && entry.in_library);

/**
 * Album links keep songs already in the library: mubox gives them the album's track number or a copy
 * once the album is done. Any other list (a person's own, a mix) leaves them out by default.
 */
export const leaveOutOwnedByDefault = (item: { album?: boolean; kind: string }) =>
    item.kind === 'playlist' && !item.album;

/** Tick or untick only the songs already in the library; the other choices stay as they are. */
export function setLeaveOutOwned<E extends OptionEntry>(entries: E[], leaveOut: boolean): E[] {
    return entries.map((entry) =>
        entry.in_library && !entry.skip ? { ...entry, selected: !leaveOut } : entry,
    );
}

/** The entries in the other order. The download follows the list order; positions stay the list's own. */
export const reverseEntries = <E>(entries: E[]): E[] => [...entries].reverse();

/**
 * The next part of the list after the shown one: songs already shown are not added twice (a mix can repeat
 * itself). In reverse order the new songs, which come later in the list, go first.
 */
export function appendEntries<E extends OptionEntry>(
    current: E[],
    next: Omit<E, 'selected'>[],
    options: { leaveOutOwned: boolean; reversed: boolean },
): E[] {
    const seen = new Set(current.map((entry) => entry.id));
    const added = next
        .filter((entry) => !entry.id || !seen.has(entry.id))
        .map(
            (entry) => ({ ...entry, selected: startsSelected(entry, options.leaveOutOwned) }) as E,
        );
    return options.reversed ? [...reverseEntries(added), ...current] : [...current, ...added];
}

/** First and last list positions shown (null when nothing is). */
export function shownRange(entries: { position: number }[]): null | { from: number; to: number } {
    if (!entries.length) return null;
    const positions = entries.map((entry) => entry.position);
    return { from: Math.min(...positions), to: Math.max(...positions) };
}
