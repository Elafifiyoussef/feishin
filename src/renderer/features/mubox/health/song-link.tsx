import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import { OpenSongTarget, useOpenSong } from '/@/renderer/features/mubox/hooks/use-open-song';
import { toast } from '/@/shared/components/toast/toast';

/**
 * A song's name on Library Health opens the song in the library (its album, with the song selected).
 * A button that reads like the text it replaces, underlined on hover like the Downloader's song links.
 */
export const SongLink = ({
    children,
    names,
    preview,
    title,
    videoId,
}: OpenSongTarget & {
    children: ReactNode;
    preview?: boolean;
    title: string;
}) => {
    const { t } = useTranslation();
    const { open, opening } = useOpenSong();

    return (
        <button
            aria-busy={opening === videoId || undefined}
            className={styles.songLink}
            onClick={() => {
                if (preview) toast.info({ message: t('mubox.cleanup.card.sampleAction') });
                else void open({ names: [title, ...(names ?? [])], videoId }, title);
            }}
            title={t('mubox.cleanup.song.open', { title })}
            type="button"
        >
            {children}
        </button>
    );
};
