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
import { describeRun, LastRun, RunProgress } from '/@/renderer/features/mubox/health/run-progress';
import {
    HealthSection,
    SAMPLE_COUNTS,
    SampleSection,
} from '/@/renderer/features/mubox/health/sample-sections';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

/** While a run adds cards, the review list (the largest) is read again at most this often. */
const REVIEW_READ_EVERY_MS = 10_000;

type Section = HealthSection;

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
    const [samples, setSamples] = useState(false);
    const summary = useQuery({ ...cleanupQueries.summary(), enabled: isAdmin });
    const status = summary.data?.status;
    const run = status?.run;
    const running = !!status?.running;

    // when a run ends, everything on the page may have changed, and a toast says how it went (also for a
    // run started here that ended before the page saw it running)
    const wasRunning = useRef(running);
    const startedHere = useRef<null | string>(null);
    useEffect(() => {
        const ended = !running && run && run.state !== 'running';
        if (ended && (wasRunning.current || startedHere.current === run.id)) {
            invalidate();
            const { failed, text } = describeRun(run);
            if (failed) toast.error({ message: text });
            else toast.success({ message: text });
            startedHere.current = null;
        }
        wasRunning.current = running;
    }, [running, run, invalidate]);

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

    const startRun = (all: boolean) =>
        act(async () => {
            startedHere.current = (await startCleanupRun(all)).id;
        }, t('mubox.cleanup.runStarted'));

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
    const lastReviewRead = useRef(0);
    useEffect(() => {
        for (const key of [
            cleanupKeys.duplicates(),
            cleanupKeys.missing(),
            cleanupKeys.locks(),
            cleanupKeys.history(),
            cleanupKeys.artists(),
        ]) {
            queryClient.invalidateQueries({ queryKey: key });
        }
        const readReview = () => {
            lastReviewRead.current = Date.now();
            queryClient.invalidateQueries({ queryKey: cleanupKeys.review() });
        };
        const wait = running ? lastReviewRead.current + REVIEW_READ_EVERY_MS - Date.now() : 0;
        if (wait <= 0) {
            readReview();
            return undefined;
        }
        const timer = setTimeout(readReview, wait);
        return () => clearTimeout(timer);
    }, [countsKey, queryClient, running]);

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
                            data={SECTIONS.map((s) => {
                                const count = samples ? SAMPLE_COUNTS[s] : counts[s];
                                const label = t(`mubox.cleanup.sections.${s}`);
                                return {
                                    label: count !== undefined ? `${label} (${count})` : label,
                                    value: s,
                                };
                            })}
                            onChange={(value) => setSection(value as Section)}
                            size="md"
                            value={section}
                        />
                        <Button
                            className={styles.barEnd}
                            leftSection={<Icon icon={samples ? 'visibilityOff' : 'visibility'} />}
                            onClick={() => setSamples((on) => !on)}
                            size="compact-sm"
                            variant="subtle"
                        >
                            {samples
                                ? t('mubox.cleanup.card.samplesHide')
                                : t('mubox.cleanup.card.samples')}
                        </Button>
                    </div>
                    {samples && (
                        <Text isMuted px="md" py="xs" size="sm">
                            {t('mubox.cleanup.card.samplesNote')}
                        </Text>
                    )}
                    {running && run && (
                        <RunProgress
                            current={
                                run.current ?? (run.total ? null : t('mubox.cleanup.runStarting'))
                            }
                            done={run.done}
                            total={run.total}
                        />
                    )}
                    {!running && run && run.state !== 'running' && <LastRun run={run} />}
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
                    {running && (
                        <Button
                            disabled={busy}
                            leftSection={<Icon icon="mediaStop" />}
                            onClick={() => act(stopCleanupRun)}
                            variant="default"
                        >
                            {t('mubox.cleanup.stop')}
                        </Button>
                    )}
                    <Button
                        disabled={busy || running || !summary.data}
                        onClick={() => startRun(true)}
                        tooltip={{ label: t('mubox.cleanup.runAllHelp') }}
                        variant="default"
                    >
                        {t('mubox.cleanup.runAll')}
                    </Button>
                    <Button
                        disabled={busy || running || !summary.data}
                        leftSection={<Icon icon="refresh" />}
                        loading={running}
                        onClick={() => startRun(false)}
                        variant="filled"
                    >
                        {t('mubox.cleanup.run')}
                    </Button>
                </div>
            }
            title={t('mubox.pages.health.title')}
        >
            {samples && <SampleSection section={section} />}
            {!samples && section === 'review' && <ReviewSection />}
            {!samples && section === 'duplicates' && <DuplicatesSection />}
            {!samples && section === 'missing' && <MissingSection />}
            {!samples && section === 'artists' && <ArtistsSection />}
            {!samples && section === 'history' && <HistorySection />}
            {!samples && section === 'locked' && <LockedSection />}
        </MuboxPage>
    );
};
