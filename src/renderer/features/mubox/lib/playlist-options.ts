/**
 * Pure logic of a checked playlist's options in the Downloader: pick songs (none picked is the whole list),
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

/** A song that can be picked: not one already in the library, not one YouTube will not give. */
export const canPick = (entry: Omit<OptionEntry, 'selected'>) => !entry.skip && !entry.in_library;

/**
 * Pick a song, or with shift every song from the last one clicked (`anchor`) to this one. A range takes the
 * state the clicked song moves to, like the library list. Songs that can not be picked never are.
 */
export function pickEntries<E extends OptionEntry>(
    entries: E[],
    index: number,
    anchor: null | number,
    shift: boolean,
): E[] {
    if (index < 0 || index >= entries.length) return entries;
    const turnOn = !entries[index].selected;
    const useRange = shift && anchor !== null && anchor >= 0 && anchor < entries.length;
    const from = useRange ? Math.min(anchor, index) : index;
    const to = useRange ? Math.max(anchor, index) : index;
    return entries.map((entry, i) =>
        i >= from && i <= to && canPick(entry) ? { ...entry, selected: turnOn } : entry,
    );
}

/** Pick every song that can be downloaded, or none (none picked downloads the whole list). */
export const pickAll = <E extends OptionEntry>(entries: E[], on: boolean): E[] =>
    entries.map((entry) => ({ ...entry, selected: on && canPick(entry) }));

/** The entries in the other order. The download follows the list order; positions stay the list's own. */
export const reverseEntries = <E>(entries: E[]): E[] => [...entries].reverse();

/**
 * The next part of the list after the shown one: songs already shown are not added twice (a mix can repeat
 * itself), and new songs start unpicked. In reverse order the new songs, which come later in the list, go first.
 */
export function appendEntries<E extends OptionEntry>(
    current: E[],
    next: Omit<E, 'selected'>[],
    options: { reversed: boolean },
): E[] {
    const seen = new Set(current.map((entry) => entry.id));
    const added = next
        .filter((entry) => !entry.id || !seen.has(entry.id))
        .map((entry) => ({ ...entry, selected: false }) as E);
    return options.reversed ? [...reverseEntries(added), ...current] : [...current, ...added];
}

/** First and last list positions shown (null when nothing is). */
export function shownRange(entries: { position: number }[]): null | { from: number; to: number } {
    if (!entries.length) return null;
    const positions = entries.map((entry) => entry.position);
    return { from: Math.min(...positions), to: Math.max(...positions) };
}
