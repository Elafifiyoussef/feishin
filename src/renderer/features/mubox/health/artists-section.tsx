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
import { CollapseButton } from '/@/renderer/features/mubox/health/change-table';
import { sourceLabel } from '/@/renderer/features/mubox/health/format';
import { LongArrow } from '/@/renderer/features/mubox/health/long-arrow';
import { RunProgress } from '/@/renderer/features/mubox/health/run-progress';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

/** A picture in a box of the same size whether it has one or not, with what it is under it. */
const Picture = ({ label, url }: { label: string; url: null | string | undefined }) => (
    <div className={styles.picture}>
        <div className={styles.pictureBox}>
            {url ? (
                <img alt="" src={url} />
            ) : (
                <Icon color="muted" icon="emptyArtistImage" size="2xl" />
            )}
        </div>
        <span>{label}</span>
    </div>
);

export const ArtistCard = ({ item, preview }: { item: ArtistCheckItem; preview?: boolean }) => {
    const { t } = useTranslation();
    const invalidate = useInvalidateCleanup();
    const [busy, setBusy] = useState(false);
    // a card you already decided on starts closed; one still waiting for you starts open
    const [open, setOpen] = useState(item.state !== 'fixed');
    const { current, navidrome, right, suggested } = item.data;
    const fixed = item.state === 'fixed';
    const picture = fixed ? item.fixed?.image : suggested?.image;

    const act = async (task: () => Promise<unknown>, done: string) => {
        if (preview) {
            toast.info({ message: t('mubox.cleanup.card.sampleAction') });
            return;
        }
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
                <span className={styles.headIcon}>
                    <Icon color="muted" icon="emptyArtistImage" size="lg" />
                </span>
                <div style={{ minWidth: 0 }}>
                    <Text fw={500} truncate>
                        {item.name}
                        {right?.name && right.name !== item.name ? ` (${right.name})` : ''}
                    </Text>
                    <Text isMuted size="sm">
                        {reason}
                    </Text>
                </div>
                <div className={styles.headEnd}>
                    <Badge variant="outline">
                        {t(`mubox.cleanup.artists.state.${item.state}`)}
                    </Badge>
                    <CollapseButton onToggle={() => setOpen((o) => !o)} open={open} />
                </div>
            </div>

            {open && (
                <div className={styles.pictures}>
                    <Picture
                        label={t('mubox.cleanup.artists.navidromeShows')}
                        url={fixed ? null : current.image}
                    />
                    {picture && <LongArrow />}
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
            )}

            {open && (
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
                                disabled={busy || (!picture && !suggested?.biography?.text)}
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
            )}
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
                <RunProgress
                    current={status.current}
                    done={status.done ?? 0}
                    total={status.total ?? 0}
                />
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
