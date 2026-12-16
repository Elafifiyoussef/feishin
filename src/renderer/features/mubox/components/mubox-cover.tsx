import styles from './mubox-cover.module.css';

import { useMuboxCoverSrc } from '/@/renderer/features/mubox/hooks/use-mubox-cover';
import { Icon } from '/@/shared/components/icon/icon';

interface MuboxCoverProps {
    /** mubox serves the cover of the file's embedded thumbnail (16:9 YouTube thumbnails). */
    videoId: string;
    /** Keep the 16:9 shape (cards) instead of a small square tile (rows). */
    wide?: boolean;
}

/** Square cover tile: the 16:9 thumbnail is cropped to fill, a muted note shows when there is none. */
export const MuboxCover = ({ videoId, wide }: MuboxCoverProps) => {
    const { failed, src } = useMuboxCoverSrc(videoId, { full: wide });

    return (
        <span aria-hidden="true" className={wide ? `${styles.cover} ${styles.wide}` : styles.cover}>
            {failed ? (
                <Icon color="muted" icon="emptySongImage" />
            ) : (
                src && <img alt="" decoding="async" loading="lazy" src={src} />
            )}
        </span>
    );
};
