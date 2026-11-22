import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, Link } from 'react-router';

import styles from './now-playing-panel.module.css';

import { useItemImageUrl } from '/@/renderer/components/item-image/item-image';
import '/@/renderer/features/mubox/i18n/register';
import { useCreateFavorite } from '/@/renderer/features/shared/mutations/create-favorite-mutation';
import { useDeleteFavorite } from '/@/renderer/features/shared/mutations/delete-favorite-mutation';
import { AppRoute } from '/@/renderer/router/routes';
import {
    useAppStoreActions,
    usePlayerData,
    usePlayerSong,
    useSetFullScreenPlayerStore,
} from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Group } from '/@/shared/components/group/group';
import { ImageUnloader } from '/@/shared/components/image/image';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem, QueueSong } from '/@/shared/types/domain-types';

interface Credit {
    id?: string;
    name: string;
    roles: string[];
}

const COVERED_BY_ARTISTS = new Set(['albumartist', 'artist']);
const CREDITS_SHOWN = 3;

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

/** Everyone on the song with what they did: the artists first, then composer, lyricist, producer... */
const buildCredits = (song: QueueSong, mainArtist: string, otherArtist: string): Credit[] => {
    const credits = new Map<string, Credit>();
    const add = (person: { id?: string; name: string }, role: string) => {
        const key = person.id || person.name;
        const known = credits.get(key);
        if (!known) credits.set(key, { id: person.id, name: person.name, roles: [role] });
        else if (!known.roles.includes(role)) known.roles.push(role);
    };

    song.artists?.forEach((artist, index) => add(artist, index === 0 ? mainArtist : otherArtist));
    Object.entries(song.participants ?? {}).forEach(([role, people]) => {
        if (COVERED_BY_ARTISTS.has(role.toLowerCase())) return;
        people.forEach((person) => add(person, titleCase(role)));
    });
    return [...credits.values()];
};

const artistLink = (id?: string) =>
    id ? generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, { albumArtistId: id }) : '';

const Cover = ({ song }: { song: QueueSong }) => {
    const url = useItemImageUrl({
        id: song.imageId || undefined,
        itemType: LibraryItem.SONG,
        serverId: song._serverId,
        type: 'sidebar',
    });

    return (
        <div className={styles.cover}>
            {url ? <img alt="" src={url} /> : <ImageUnloader icon="emptySongImage" />}
        </div>
    );
};

const Thumb = ({ song }: { song: QueueSong }) => {
    const url = useItemImageUrl({
        id: song.imageId || undefined,
        itemType: LibraryItem.SONG,
        serverId: song._serverId,
        type: 'table',
    });

    return (
        <div className={styles.thumb}>
            {url ? <img alt="" src={url} /> : <ImageUnloader icon="emptySongImage" />}
        </div>
    );
};

/**
 * The "Now playing view" in the right panel, laid out like Spotify's: the cover, the title with the
 * artists and a heart, who made the song, and what plays next. Opens from a click on the cover in the
 * player bar.
 */
export const NowPlayingPanel = () => {
    const { t } = useTranslation();
    const { setSideBar } = useAppStoreActions();
    const setFullScreenPlayer = useSetFullScreenPlayerStore();
    const song = usePlayerSong();
    const { nextSong } = usePlayerData();
    const addFavorite = useCreateFavorite({});
    const removeFavorite = useDeleteFavorite({});
    const [showAll, setShowAll] = useState(false);

    const toggleFavorite = () => {
        if (!song?.id) return;
        const args = {
            apiClientProps: { serverId: song._serverId || '' },
            query: { id: [song.id], type: LibraryItem.SONG },
        };
        if (song.userFavorite) removeFavorite.mutate(args);
        else addFavorite.mutate(args);
    };

    const credits = song
        ? buildCredits(song, t('mubox.nowPlaying.mainArtist'), t('mubox.nowPlaying.artist'))
        : [];
    const shownCredits = showAll ? credits : credits.slice(0, CREDITS_SHOWN);

    return (
        <Stack className={styles.panel} gap={0} h="100%" w="100%">
            {/* the buttons show while the pointer is over the panel, like Spotify's */}
            <Group className={styles.header} justify="space-between" wrap="nowrap">
                <Group gap={0} wrap="nowrap">
                    <div className={styles.hideButton}>
                        <div className={styles.hideButtonInner}>
                            <ActionIcon
                                icon="panelRightClose"
                                iconProps={{ size: 'lg' }}
                                onClick={() => setSideBar({ rightExpanded: false })}
                                size="sm"
                                tooltip={{ label: t('mubox.nowPlaying.hide') }}
                                variant="subtle"
                            />
                        </div>
                    </div>
                    <Text fw={700} size="lg">
                        {t('mubox.nowPlaying.title')}
                    </Text>
                </Group>
                <div className={styles.headerActions}>
                    <ActionIcon
                        icon="expand"
                        iconProps={{ size: 'lg' }}
                        onClick={() => setFullScreenPlayer({ expanded: true })}
                        size="sm"
                        tooltip={{ label: t('mubox.nowPlaying.fullscreen') }}
                        variant="subtle"
                    />
                </div>
            </Group>
            {!song?.id ? (
                <Text isMuted p="md">
                    {t('mubox.nowPlaying.nothing')}
                </Text>
            ) : (
                <ScrollArea className={styles.scroll}>
                    <Stack className={styles.content} gap="md">
                        <Cover song={song} />
                        <Group align="center" justify="space-between" wrap="nowrap">
                            <Stack gap={2} style={{ minWidth: 0 }}>
                                <Text
                                    component={Link}
                                    fw={700}
                                    isLink
                                    overflow="hidden"
                                    size="xl"
                                    to={
                                        song.albumId
                                            ? generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, {
                                                  albumId: song.albumId,
                                              })
                                            : ''
                                    }
                                >
                                    {song.name}
                                </Text>
                                <Text isMuted overflow="hidden">
                                    {song.artists?.map((artist, index) => (
                                        <span key={artist.id || artist.name}>
                                            {index > 0 && ', '}
                                            <Text
                                                component={Link}
                                                isLink
                                                isMuted
                                                to={artistLink(artist.id)}
                                            >
                                                {artist.name}
                                            </Text>
                                        </span>
                                    )) ?? song.artistName}
                                </Text>
                            </Stack>
                            <ActionIcon
                                icon="favorite"
                                iconProps={{
                                    fill: song.userFavorite ? 'primary' : undefined,
                                    size: 'xl',
                                }}
                                onClick={toggleFavorite}
                                tooltip={{
                                    label: song.userFavorite
                                        ? t('player.unfavorite')
                                        : t('player.favorite'),
                                }}
                                variant="subtle"
                            />
                        </Group>

                        {credits.length > 0 && (
                            <div className={styles.card}>
                                <Group justify="space-between" mb="sm">
                                    <Text fw={700}>{t('mubox.nowPlaying.credits')}</Text>
                                    {credits.length > CREDITS_SHOWN && (
                                        <Text
                                            className={styles.linkButton}
                                            component="button"
                                            fw={600}
                                            isMuted
                                            onClick={() => setShowAll((value) => !value)}
                                            size="sm"
                                            type="button"
                                        >
                                            {t(
                                                showAll
                                                    ? 'mubox.nowPlaying.showLess'
                                                    : 'mubox.nowPlaying.showAll',
                                            )}
                                        </Text>
                                    )}
                                </Group>
                                <Stack gap="sm">
                                    {shownCredits.map((credit) => (
                                        <Stack gap={0} key={credit.id || credit.name}>
                                            {credit.id ? (
                                                <Text
                                                    component={Link}
                                                    fw={600}
                                                    isLink
                                                    overflow="hidden"
                                                    to={artistLink(credit.id)}
                                                >
                                                    {credit.name}
                                                </Text>
                                            ) : (
                                                <Text fw={600} overflow="hidden">
                                                    {credit.name}
                                                </Text>
                                            )}
                                            <Text isMuted overflow="hidden" size="sm">
                                                {credit.roles.join(' • ')}
                                            </Text>
                                        </Stack>
                                    ))}
                                </Stack>
                            </div>
                        )}

                        {nextSong && (
                            <div className={styles.card}>
                                <Group justify="space-between" mb="sm">
                                    <Text fw={700}>{t('mubox.nowPlaying.nextInQueue')}</Text>
                                    <Text
                                        className={styles.linkButton}
                                        component="button"
                                        fw={600}
                                        isMuted
                                        onClick={() => setSideBar({ rightView: 'queue' })}
                                        size="sm"
                                        type="button"
                                    >
                                        {t('mubox.nowPlaying.openQueue')}
                                    </Text>
                                </Group>
                                <Group gap="sm" wrap="nowrap">
                                    <Thumb song={nextSong} />
                                    <Stack gap={0} style={{ minWidth: 0 }}>
                                        <Text fw={600} overflow="hidden">
                                            {nextSong.name}
                                        </Text>
                                        <Text isMuted overflow="hidden" size="sm">
                                            {nextSong.artistName}
                                        </Text>
                                    </Stack>
                                </Group>
                            </div>
                        )}
                    </Stack>
                </ScrollArea>
            )}
        </Stack>
    );
};
