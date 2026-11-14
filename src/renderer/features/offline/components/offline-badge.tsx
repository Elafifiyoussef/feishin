import { useTranslation } from 'react-i18next';

import { useIsKept } from '/@/renderer/features/offline/offline-store';
import { Icon } from '/@/shared/components/icon/icon';
import { Song } from '/@/shared/types/domain-types';

/** Circle-with-arrow mark after a downloaded song's title. Nothing for songs that are not downloaded (and on the web). */
export const OfflineBadge = ({ song }: { song: Pick<Song, '_serverId' | 'id'> | undefined }) => {
    const { t } = useTranslation();
    const isKept = useIsKept(song);

    if (!isKept) return null;

    return (
        <span
            aria-label={t('mubox.offline.downloaded')}
            style={{
                alignItems: 'center',
                display: 'inline-flex',
                marginLeft: 'var(--theme-spacing-sm)',
            }}
            title={t('mubox.offline.downloaded')}
        >
            <Icon color="muted" icon="circleArrowDown" size="md" />
        </span>
    );
};
