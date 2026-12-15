import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import {
    ArtistCheckItem,
    checkArtists,
    cleanupQueries,
    fixArtist,
    keepArtist,
    undoArtist,
    useInvalidateCleanup,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { MuboxStateMessage } from '/@/renderer/features/mubox/components/mubox-state-message';
import { sourceLabel } from '/@/renderer/features/mubox/health/format';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Progress } from '/@/shared/components/progress/progress';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

const Picture = ({ label, url }: { label: string; url: null | string | undefined }) => (
    <div className={styles.coverBox}>
        {url ? <img alt="" src={url} /> : <Icon color="muted" icon="emptyArtistImage" size="4xl" />}
        <span>{label}</span>
    </div>
);

const ArtistCard = ({ item }: { item: ArtistCheckItem }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [busy, setBusy] = useState(false);
    const { current, navidrome, right, suggested } = item.data;
    const fixed = item.state === 'fixed';
    const bio = fixed ? item.fixed?.biography : suggested?.biography;
    const picture = fixed ? item.fixed?.image : suggested?.image;

    const act = async (task: () => Promise<unknown>, done: string) => {
        setBusy(true);
        try {
            await task();
            toast.success({ message: done });
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    };

    const reason =
        item.state === 'wrong' && navidrome
            ? t('mubox.cleanup.artists.wrongWhy', {
                  fans: navidrome.fans ?? 0,
                  name: navidrome.name ?? item.name,
              })
            : item.state === 'missing'
              ? t('mubox.cleanup.artists.missingWhy')
              : t('mubox.cleanup.artists.fixedWhy');

    return (
        <li className={styles.card}>
            <div className={styles.cardHead}>
                <Icon color="muted" icon="emptyArtistImage" size="2xl" />
                <div style={{ minWidth: 0 }}>
                    <Text fw={500} truncate>
                        {item.name}
                        {right?.name && right.name !== item.name ? ` (${right.name})` : ''}
                    </Text>
                    <Text isMuted size="sm">
                        {reason}
                    </Text>
                </div>
                <Badge variant="outline">{t(`mubox.cleanup.artists.state.${item.state}`)}</Badge>
            </div>

            <div className={styles.covers}>
                <Picture
                    label={t('mubox.cleanup.artists.navidromeShows')}
                    url={fixed ? null : current.image}
                />
                {picture && (
                    <Picture
                        label={
                            fixed
                                ? t('mubox.cleanup.artists.used')
                                : `${t('mubox.cleanup.cover.suggested')} (${sourceLabel(suggested?.image_source ?? 'deezer')})`
                        }
                        url={picture}
                    />
                )}
            </div>

            {bio?.text && (
                <div>
                    <Text isMuted size="sm">
                        {t('mubox.cleanup.artists.biography', { lang: bio.lang ?? 'en' })}
                    </Text>
                    <Text lineClamp={4} size="sm">
                        {bio.text}
                    </Text>
                </div>
            )}

            <div className={styles.actions}>
                {fixed ? (
                    <Button
                        disabled={busy}
                        onClick={() =>
                            act(() => undoArtist(item.id), t('mubox.cleanup.artists.undone'))
                        }
                        variant="default"
                    >
                        {t('mubox.cleanup.artists.undo')}
                    </Button>
                ) : (
                    <>
                        <Button
                            disabled={busy}
                            onClick={() =>
                                act(() => keepArtist(item.id), t('mubox.cleanup.artists.kept'))
                            }
                            variant="default"
                        >
                            {t('mubox.cleanup.artists.keep')}
                        </Button>
                        <Button
                            disabled={busy || (!picture && !bio?.text)}
                            onClick={() =>
                                act(
                                    () => fixArtist(item.id, { biography: true, image: true }),
                                    t('mubox.cleanup.artists.fixed'),
                                )
                            }
                            variant="filled"
                        >
                            {t('mubox.cleanup.artists.use')}
                        </Button>
                    </>
                )}
            </div>
        </li>
    );
};

/** Artists whose picture or biography in Navidrome belongs to someone else, or is missing. */
export const ArtistsSection = () => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const query = useQuery(cleanupQueries.artists());
    const [busy, setBusy] = useState(false);
    const status = query.data?.status;
    const items = query.data?.items ?? [];

    const start = async () => {
        setBusy(true);
        try {
            await checkArtists();
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    };

    if (query.isLoading) return <Spinner container />;
    if (query.isError) {
        return (
            <MuboxStateMessage
                description={getMuboxErrorMessage(query.error)}
                icon="wifiOff"
                title={t('mubox.status.unreachable')}
            />
        );
    }

    return (
        <div className={styles.page}>
            <div className={styles.actions} style={{ alignItems: 'center' }}>
                <Text isMuted size="sm" style={{ flex: 1 }}>
                    {t('mubox.cleanup.artists.help')}
                </Text>
                <Button
                    disabled={busy || status?.running}
                    leftSection={<Icon icon="refresh" />}
                    onClick={start}
                    variant="default"
                >
                    {t('mubox.cleanup.artists.check')}
                </Button>
            </div>
            {status?.running && (
                <div>
                    <Progress
                        value={status.total ? (100 * (status.done ?? 0)) / status.total : 0}
                    />
                    <Text isMuted size="sm">
                        {t('mubox.cleanup.progress', {
                            done: status.done ?? 0,
                            total: status.total ?? 0,
                        })}
                        {status.current
                            ? ` - ${t('mubox.cleanup.progressCurrent', { song: status.current })}`
                            : ''}
                    </Text>
                </div>
            )}
            {!status?.running && status?.error && (
                <Text isMuted size="sm">
                    {status.error}
                </Text>
            )}
            {items.length === 0 ? (
                <MuboxStateMessage
                    description={t('mubox.cleanup.artists.emptyHelp')}
                    icon="success"
                    title={t('mubox.cleanup.artists.empty')}
                />
            ) : (
                <ul className={styles.page} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {items.map((item) => (
                        <ArtistCard item={item} key={item.id} />
                    ))}
                </ul>
            )}
        </div>
    );
};
