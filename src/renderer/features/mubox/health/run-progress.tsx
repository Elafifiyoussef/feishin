import styles from './health.module.css';

import { Progress } from '/@/shared/components/progress/progress';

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
