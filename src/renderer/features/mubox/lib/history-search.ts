/**
 * The search in Library Health's History: which songs of which runs match what you typed. No imports on
 * purpose: unit tested with Node's built-in runner (see history-search.test.ts).
 */

interface SearchSong {
    artist: null | string;
    changes: { field: string }[];
    title: null | string;
}

const fold = (text: null | string | undefined) => (text ?? '').toLocaleLowerCase().trim();

/**
 * The runs with only the songs that match. A song matches by its title or artist, and then shows every change;
 * or by a field's name (as shown, or its tag name), and then shows only the changes to those fields. Runs with no
 * song left are dropped. An empty search keeps everything.
 */
export function searchHistory<R extends { songs: SearchSong[] }>(
    runs: R[],
    search: string,
    label: (field: string) => string,
): { run: R; songs: R['songs'] }[] {
    const words = fold(search);
    if (!words) return runs.map((run) => ({ run, songs: run.songs }));
    const hit = (text: null | string | undefined) => fold(text).includes(words);
    return runs.flatMap((run) => {
        const songs: R['songs'] = run.songs.flatMap((song) => {
            if (hit(song.title) || hit(song.artist)) return [song];
            const changes = song.changes.filter((c) => hit(label(c.field)) || hit(c.field));
            return changes.length > 0 ? [{ ...song, changes }] : [];
        });
        return songs.length > 0 ? [{ run, songs }] : [];
    });
}
