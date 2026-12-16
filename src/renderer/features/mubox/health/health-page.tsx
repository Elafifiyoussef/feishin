import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import {
    acceptAllReview,
    cleanupKeys,
    cleanupQueries,
    startCleanupRun,
    stopCleanupRun,
    useInvalidateCleanup,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { MuboxPage } from '/@/renderer/features/mubox/components/mubox-page';
import { ArtistsSection } from '/@/renderer/features/mubox/health/artists-section';
import { sourceLabel } from '/@/renderer/features/mubox/health/format';
import {
    DuplicatesSection,
    HistorySection,
    LockedSection,
    MissingSection,
} from '/@/renderer/features/mubox/health/lists';
import { ReviewSection } from '/@/renderer/features/mubox/health/review-section';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Progress } from '/@/shared/components/progress/progress';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

type Section = 'artists' | 'duplicates' | 'history' | 'locked' | 'missing' | 'review';

const SECTIONS: Section[] = ['review', 'duplicates', 'missing', 'artists', 'history', 'locked'];

/**
 * Library Health (mubox 2.0): what the cleanup found and could not decide alone. A summary, the run with
 * its progress, and one section at a time: review cards, duplicates, missing info, history with undo, and
 * everything locked.
 */
export const HealthPage = () => {
    const { t } = useTranslation();
    const { isAdmin } = useMuboxAccess();
    const invalidate = useInvalidateCleanup();
    const [section, setSection] = useState<Section>('review');
    const [busy, setBusy] = useState(false);
    const summary = useQuery({ ...cleanupQueries.summary(), enabled: isAdmin });
    const status = summary.data?.status;
    const run = status?.run;
    const running = !!status?.running;

    // when a run ends, everything on the page may have changed
    const wasRunning = useRef(running);
    useEffect(() => {
        if (wasRunning.current && !running) invalidate();
        wasRunning.current = running;
    }, [running, invalidate]);

    const act = async (task: () => Promise<unknown>, done?: string) => {
        setBusy(true);
        try {
            await task();
            if (done) toast.success({ message: done });
            invalidate();
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    };

    const acceptAll = () =>
        act(async () => {
            const result = await acceptAllReview();
            toast.info({
                message: result.songs
                    ? t('mubox.cleanup.acceptAllDone', { count: result.songs })
                    : t('mubox.cleanup.acceptAllNone'),
            });
        });

    // the lists are read once; while a run adds cards (or anything else changes the counts), read them again,
    // so a tab never says 1 while its list is still the old empty one
    const queryClient = useQueryClient();
    const countsKey = [
        summary.data?.review,
        summary.data?.albums,
        summary.data?.duplicates,
        summary.data?.missing,
        summary.data?.locked,
        summary.data?.artists,
    ].join('/');
    useEffect(() => {
        for (const key of [
            cleanupKeys.review(),
            cleanupKeys.duplicates(),
            cleanupKeys.missing(),
            cleanupKeys.locks(),
            cleanupKeys.history(),
            cleanupKeys.artists(),
        ]) {
            queryClient.invalidateQueries({ queryKey: key });
        }
    }, [countsKey, queryClient]);

    const paused = Object.entries(summary.data?.sources ?? {})
        .filter(([, s]) => s.paused)
        .map(([name]) => sourceLabel(name));

    const counts: Record<Section, number | undefined> = {
        artists: summary.data?.artists,
        duplicates: summary.data?.duplicates,
        history: undefined,
        locked: summary.data?.locked,
        missing: summary.data?.missing,
        review: summary.data ? summary.data.review + summary.data.albums : undefined,
    };

    return (
        <MuboxPage
            adminOnly
            count={summary.data?.attention}
            filterBar={
                <>
                    <div className={styles.bar}>
                        <SegmentedControl
                            data={SECTIONS.map((s) => ({
                                label:
                                    counts[s] !== undefined
                                        ? `${t(`mubox.cleanup.sections.${s}`)} (${counts[s]})`
                                        : t(`mubox.cleanup.sections.${s}`),
                                value: s,
                            }))}
                            onChange={(value) => setSection(value as Section)}
                            size="xs"
                            value={section}
                        />
                        {summary.data && (
                            <span className={styles.barSummary}>
                                {t('mubox.cleanup.summary', {
                                    albums: summary.data.albums,
                                    duplicates: summary.data.duplicates,
                                    missing: summary.data.missing,
                                    review: summary.data.review,
                                })}
                            </span>
                        )}
                    </div>
                    {running && run && (
                        <div className={styles.progress}>
                            <Progress value={run.total ? (100 * run.done) / run.total : 0} />
                            <Text isMuted size="sm">
                                {t('mubox.cleanup.progress', { done: run.done, total: run.total })}
                                {run.current
                                    ? ` - ${t('mubox.cleanup.progressCurrent', { song: run.current })}`
                                    : ''}
                            </Text>
                        </div>
                    )}
                    {!running && run?.state === 'failed' && (
                        <Text isMuted px="md" py="xs" size="sm">
                            {t('mubox.cleanup.runFailed')}
                        </Text>
                    )}
                    {paused.map((name) => (
                        <Text isMuted key={name} px="md" py="xs" size="sm">
                            {t('mubox.cleanup.sourcePaused', { source: name })}
                        </Text>
                    ))}
                </>
            }
            headerActions={
                <div
                    style={{
                        display: 'flex',
                        flexShrink: 0,
                        gap: 'var(--theme-spacing-sm)',
                        marginRight: 'var(--theme-spacing-md)',
                    }}
                >
                    {(summary.data?.review ?? 0) > 0 && (
                        <Button disabled={busy} onClick={acceptAll} variant="default">
                            {t('mubox.cleanup.acceptAll')}
                        </Button>
                    )}
                    {running ? (
                        <Button
                            disabled={busy}
                            leftSection={<Icon icon="mediaStop" />}
                            onClick={() => act(stopCleanupRun)}
                            variant="default"
                        >
                            {t('mubox.cleanup.stop')}
                        </Button>
                    ) : (
                        <>
                            <Button
                                disabled={busy || !summary.data}
                                onClick={() =>
                                    act(() => startCleanupRun(true), t('mubox.cleanup.runStarted'))
                                }
                                tooltip={{ label: t('mubox.cleanup.runAllHelp') }}
                                variant="default"
                            >
                                {t('mubox.cleanup.runAll')}
                            </Button>
                            <Button
                                disabled={busy || !summary.data}
                                leftSection={<Icon icon="refresh" />}
                                onClick={() => act(startCleanupRun, t('mubox.cleanup.runStarted'))}
                                variant="filled"
                            >
                                {t('mubox.cleanup.run')}
                            </Button>
                        </>
                    )}
                </div>
            }
            title={t('mubox.pages.health.title')}
        >
            {section === 'review' && <ReviewSection />}
            {section === 'duplicates' && <DuplicatesSection />}
            {section === 'missing' && <MissingSection />}
            {section === 'artists' && <ArtistsSection />}
            {section === 'history' && <HistorySection />}
            {section === 'locked' && <LockedSection />}
        </MuboxPage>
    );
};
