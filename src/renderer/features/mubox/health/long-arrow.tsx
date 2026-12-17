import styles from './health.module.css';

/** A long, thin arrow between what the song has now and what it would get. */
export const LongArrow = () => (
    <svg
        aria-hidden
        className={styles.longArrow}
        fill="none"
        height="12"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        viewBox="0 0 48 12"
        width="48"
    >
        <path d="M1 6h45M40 1l6 5-6 5" />
    </svg>
);
