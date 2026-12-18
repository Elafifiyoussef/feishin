// Run: node --test --experimental-strip-types src/renderer/features/mubox/lib/links.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Node's test runner needs the explicit .ts extension; the app tsconfig does not allow it
import * as links from './links.ts';

const { isPersonalMix, parseLink } = links;

test('videos in every link shape', () => {
    for (const raw of [
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        'youtube.com/watch?v=dQw4w9WgXcQ',
        'https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=x',
        'https://youtu.be/dQw4w9WgXcQ?t=3',
        'https://www.youtube.com/shorts/dQw4w9WgXcQ',
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ/',
    ]) {
        assert.deepEqual(parseLink(raw), {
            id: 'dQw4w9WgXcQ',
            kind: 'video',
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        });
    }
});

test('a video inside a playlist or album is the playlist', () => {
    const album = 'OLAK5uy_l2CuHaJasp5A7qVKdU8XIhEI6jNZbasFQ';
    assert.deepEqual(
        parseLink(`https://www.youtube.com/watch?v=jC5zXvDmN-s&list=${album}&index=2`),
        {
            id: album,
            kind: 'playlist',
            url: `https://www.youtube.com/playlist?list=${album}`,
        },
    );
    assert.equal(parseLink('https://youtu.be/dQw4w9WgXcQ?list=PLabcdefghij')?.kind, 'playlist');
    // a list YouTube does not let anyone download leaves the video
    assert.equal(
        parseLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDMMdQw4w9WgXcQ')?.kind,
        'video',
    );
    assert.equal(parseLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=LL')?.kind, 'video');
    // a bad video id is no link at all, whatever the list
    assert.equal(parseLink('https://www.youtube.com/watch?v=bad&list=PLabcdefghij'), null);
});

test('playlists, and the VL prefix', () => {
    const id = 'OLAK5uy_kx2Xw1hYkRCwJzcHqjgtd3uAMNdBYu0Hk';
    for (const raw of [
        `https://music.youtube.com/playlist?list=${id}`,
        `https://www.youtube.com/playlist?list=VL${id}`,
    ]) {
        assert.deepEqual(parseLink(raw), {
            id,
            kind: 'playlist',
            url: `https://www.youtube.com/playlist?list=${id}`,
        });
    }
});

test('what mubox refuses is not a link here either', () => {
    for (const raw of [
        'hello',
        'https://vimeo.com/123',
        'https://www.youtube.com/watch?v=short',
        'https://www.youtube.com/playlist?list=LL', // liked, private
        'https://www.youtube.com/playlist?list=RDMM', // your own mix, needs sign-in
        'https://music.youtube.com/playlist?list=RDTMAK5uy_mbMKa8dmOr8Fz8ZbsCt6pWRCFl0cIDu5c',
        'https://www.youtube.com/@channel',
        'https://www.youtube.com/',
        'ftp://youtube.com/watch?v=dQw4w9WgXcQ',
    ]) {
        assert.equal(parseLink(raw), null, raw);
    }
});

test('a mix on its own is a mix, with the song it grew from', () => {
    const mix = 'RDdQw4w9WgXcQ';
    for (const raw of [
        `https://www.youtube.com/playlist?list=${mix}`,
        `https://www.youtube.com/watch?list=${mix}`,
    ]) {
        assert.deepEqual(parseLink(raw), {
            id: mix,
            kind: 'mix',
            url: `https://www.youtube.com/playlist?list=${mix}&v=dQw4w9WgXcQ`,
        });
    }
    // mubox's own form, for a mix whose id does not name its song
    const other = 'RDEMhe7oGRhn6a8dW5Bvd6ndEQ';
    assert.equal(
        parseLink(`https://www.youtube.com/playlist?list=${other}&v=dQw4w9WgXcQ`)?.url,
        `https://www.youtube.com/playlist?list=${other}&v=dQw4w9WgXcQ`,
    );
    assert.equal(
        parseLink(`https://www.youtube.com/playlist?list=${other}`)?.url,
        `https://www.youtube.com/playlist?list=${other}`,
    );
});

test('a playlist YouTube Music made is a playlist, not a mix', () => {
    const id = 'RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs';
    assert.deepEqual(parseLink(`https://music.youtube.com/playlist?list=${id}`), {
        id,
        kind: 'playlist',
        url: `https://www.youtube.com/playlist?list=${id}`,
    });
});

test('a video inside a mix is the mix, read from that video', () => {
    // a song YouTube played next inside a mix that grew from another song
    assert.deepEqual(
        parseLink(
            'https://www.youtube.com/watch?v=jC5zXvDmN-s&list=RDdQw4w9WgXcQ&index=3&start_radio=1',
        ),
        {
            id: 'RDdQw4w9WgXcQ',
            kind: 'mix',
            url: 'https://www.youtube.com/playlist?list=RDdQw4w9WgXcQ&v=jC5zXvDmN-s',
        },
    );
    const other = 'RDEMhe7oGRhn6a8dW5Bvd6ndEQ';
    for (const raw of [
        `https://youtu.be/dQw4w9WgXcQ?list=${other}`,
        `https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=${other}`,
    ]) {
        assert.deepEqual(parseLink(raw), {
            id: other,
            kind: 'mix',
            url: `https://www.youtube.com/playlist?list=${other}&v=dQw4w9WgXcQ`,
        });
    }
});

test('a personal mix is told apart, whatever the link shape', () => {
    for (const raw of [
        'https://www.youtube.com/watch?v=Q2n-G_SMAEw&list=RDMMQ2n-G_SMAEw&start_radio=1',
        'https://www.youtube.com/playlist?list=RDMM',
        'https://music.youtube.com/playlist?list=RDTMAK5uy_mbMKa8dmOr8Fz8ZbsCt6pWRCFl0cIDu5c',
        'youtu.be/dQw4w9WgXcQ?list=RDMMdQw4w9WgXcQ',
    ]) {
        assert.equal(isPersonalMix(raw), true, raw);
    }
    for (const raw of [
        'https://www.youtube.com/watch?v=jC5zXvDmN-s&list=RDdQw4w9WgXcQ&start_radio=1',
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        'https://music.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs',
        'https://vimeo.com/123?list=RDMM',
        'hello',
    ]) {
        assert.equal(isPersonalMix(raw), false, raw);
    }
});

test('Spotify playlist, album and song links (ADR-0014)', () => {
    const album = '4aawyAB9vmqN3uQ7FjRGTy';
    for (const raw of [
        `https://open.spotify.com/album/${album}`,
        `open.spotify.com/album/${album}?si=abc`,
        `https://open.spotify.com/intl-fr/album/${album}`,
        `https://open.spotify.com/embed/album/${album}`,
        `spotify:album:${album}`,
    ]) {
        assert.deepEqual(parseLink(raw), {
            id: album,
            kind: 'spotify',
            spotifyType: 'album',
            url: `https://open.spotify.com/album/${album}`,
        });
    }
    assert.equal(
        parseLink('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')?.spotifyType,
        'playlist',
    );
    assert.equal(
        parseLink('https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl')?.spotifyType,
        'track',
    );
});

test('Spotify links mubox can not read stay text', () => {
    for (const raw of [
        'https://open.spotify.com/artist/0bAsR2unSRpn6BQPEnNlZm',
        'https://open.spotify.com/collection/tracks',
        'https://open.spotify.com/album/short',
        'https://spotify.link/',
        'https://spotify.link/a/b',
        'https://open.spotify.com.evil.com/album/4aawyAB9vmqN3uQ7FjRGTy',
    ]) {
        assert.equal(parseLink(raw), null, raw);
    }
});

test('short Spotify share links are Spotify links Check follows', () => {
    assert.deepEqual(parseLink('https://spotify.link/AbC12dEf?_branch_match_id=1'), {
        id: 'AbC12dEf',
        kind: 'spotify',
        url: 'https://spotify.link/AbC12dEf',
    });
    assert.deepEqual(parseLink('spoti.fi/3xYz9Q'), {
        id: '3xYz9Q',
        kind: 'spotify',
        url: 'https://spoti.fi/3xYz9Q',
    });
});

test('a YouTube Music album page is a playlist; other browse pages are not links', () => {
    assert.deepEqual(
        parseLink('https://music.youtube.com/browse/MPREb_4pL8gzRtw1p?feature=share'),
        {
            id: 'MPREb_4pL8gzRtw1p',
            kind: 'playlist',
            url: 'https://music.youtube.com/browse/MPREb_4pL8gzRtw1p',
        },
    );
    assert.deepEqual(
        parseLink('https://music.youtube.com/browse/VLPLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG'),
        {
            id: 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG',
            kind: 'playlist',
            url: 'https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG',
        },
    );
    for (const raw of [
        'https://music.youtube.com/browse/UCuAXFkgsw1L7xaCfnd5JJOw',
        'https://music.youtube.com/browse/FEmusic_home',
        'https://www.youtube.com/browse/MPREb_4pL8gzRtw1p',
    ]) {
        assert.equal(parseLink(raw), null, raw);
    }
});
