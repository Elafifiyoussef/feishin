import i18n from 'i18next';

import styles from './health.module.css';

import { CleanupRun } from '/@/renderer/features/mubox/api/cleanup-api';
import { formatDate } from '/@/renderer/features/mubox/health/format';
import { Icon } from '/@/shared/components/icon/icon';
import { Progress } from '/@/shared/components/progress/progress';
import { Text } from '/@/shared/components/text/text';

interface RunProgressProps {
    /** The song or artist being looked at now. */
    current?: null | string;
    done: number;
    total: number;
}

/** A run's progress: "3 / 9" and what it is on now, the percentage at the right, the bar below. */
export const RunProgress = ({ current, done, total }: RunProgressProps) => {
    const percent = total > 0 ? Math.round((100 * done) / total) : 0;
    return (
        <div aria-live="polite" className={styles.progress}>
            <div className={styles.progressHead}>
                <span className={styles.progressCount}>
                    {done} / {total}
                </span>
                {current && (
                    <span className={styles.progressLabel} title={current}>
                        {current}
                    </span>
                )}
                <span className={styles.progressPercent}>{percent}%</span>
            </div>
            <Progress
                aria-label={`${done} / ${total}`}
                color="var(--theme-colors-primary)"
                size="md"
                value={percent}
            />
        </div>
    );
};

/** What the last run came to, in one line: how it ended, what it did, and the error when it failed. */
export const describeRun = (run: CleanupRun): { failed: boolean; text: string } => {
    const date = formatDate(run.finished ?? run.started);
    if (run.state === 'failed') {
        const error = typeof run.note === 'string' ? run.note.replace(/^failed:\s*/, '') : '';
        return {
            failed: true,
            text: error
                ? i18n.t('mubox.cleanup.lastRun.failed', { date, error })
                : i18n.t('mubox.cleanup.lastRun.failedNoDetail', { date }),
        };
    }
    if (run.state === 'stopped') {
        return {
            failed: false,
            text: i18n.t('mubox.cleanup.lastRun.stopped', { done: run.done, total: run.total }),
        };
    }
    if (!run.total)
        return { failed: false, text: i18n.t('mubox.cleanup.lastRun.nothing', { date }) };
    const text = i18n.t('mubox.cleanup.lastRun.done', {
        applied: run.applied,
        date,
        done: run.done,
        reviewed: run.reviewed,
    });
    return {
        failed: false,
        text: run.errors
            ? `${text} ${i18n.t('mubox.cleanup.lastRun.errors', { errors: run.errors })}`
            : text,
    };
};

/** Under the tabs once a run has ended: how it went, so a run that ends at once still says so. */
export const LastRun = ({ run }: { run: CleanupRun }) => {
    const { failed, text } = describeRun(run);
    return (
        <div aria-live="polite" className={styles.lastRun}>
            <Icon color={failed ? 'error' : 'success'} icon={failed ? 'warn' : 'success'} />
            <Text isMuted={!failed} size="sm">
                {text}
            </Text>
        </div>
    );
};
