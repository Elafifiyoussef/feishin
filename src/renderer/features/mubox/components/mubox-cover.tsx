import clsx from 'clsx';
import { useState } from 'react';

import styles from './mubox-cover.module.css';

import { useMuboxCoverSrc } from '/@/renderer/features/mubox/hooks/use-mubox-cover';
import { Icon } from '/@/shared/components/icon/icon';

interface MuboxCoverProps {
    /** Fill the box it is in, edge to edge (a square card). */
    fill?: boolean;
    /** mubox serves the cover of the file's embedded thumbnail (16:9 YouTube thumbnails). */
    videoId: string;
    /** Keep the 16:9 shape (cards) instead of a small square tile (rows). */
    wide?: boolean;
}

/** Square cover tile: the 16:9 thumbnail is cropped to fill, a muted note shows when there is none. */
export const MuboxCover = ({ fill, videoId, wide }: MuboxCoverProps) => {
    const { failed, src } = useMuboxCoverSrc(videoId);

    return (
        <span
            aria-hidden="true"
            className={clsx(styles.cover, { [styles.fill]: fill, [styles.wide]: wide })}
        >
            {failed ? (
                <Icon color="muted" icon="emptySongImage" />
            ) : (
                src && <img alt="" decoding="async" src={src} />
            )}
        </span>
    );
};

/**
 * The same square tile for a video that is not in the library yet: YouTube's own thumbnail (the medium one,
 * cropped to fill), the muted note when there is none.
 */
export const YoutubeCover = ({ fill, videoId }: { fill?: boolean; videoId: null | string }) => {
    const [failed, setFailed] = useState(false);

    return (
        <span aria-hidden="true" className={clsx(styles.cover, { [styles.fill]: fill })}>
            {failed || !videoId ? (
                <Icon color="muted" icon="emptySongImage" />
            ) : (
                <img
                    alt=""
                    decoding="async"
                    loading="lazy"
                    onError={() => setFailed(true)}
                    // a card filling a square needs the bigger thumbnail
                    src={`https://i.ytimg.com/vi/${videoId}/${fill ? 'hqdefault' : 'mqdefault'}.jpg`}
                />
            )}
        </span>
    );
};
