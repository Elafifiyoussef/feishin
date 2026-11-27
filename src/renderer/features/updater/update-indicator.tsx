import { useTranslation } from 'react-i18next';

import styles from './update-indicator.module.css';

import { installUpdate, useUpdateState } from '/@/renderer/features/updater/use-update-state';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { RingProgress } from '/@/shared/components/ring-progress/ring-progress';
import { Text } from '/@/shared/components/text/text';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';
import { useSmoothValue } from '/@/shared/hooks/use-smooth-value';

/**
 * Next to the app menu's button while an update is on its way: a ring that fills as it downloads
 * (not a button: there is nothing to press yet), then a restart button once it is ready. Nothing
 * shows the rest of the time.
 */
export const UpdateIndicator = () => {
    const { t } = useTranslation();
    const { percent = 0, status } = useUpdateState();

    // the ring glides to where the download is, and to the end when it is done
    const shown = useSmoothValue(status === 'downloading' ? percent : status === 'ready' ? 100 : 0);

    // a finished download lets the ring reach the end before it turns into the button
    if (status === 'downloading' || (status === 'ready' && shown < 99.5)) {
        const label = t('mubox.update.downloading', { percent: Math.round(shown) });

        return (
            <Tooltip label={label} withinPortal>
                <div aria-label={label} className={styles.ring} role="progressbar">
                    <RingProgress
                        label={
                            <Text fw={600} isNoSelect lh={1} size="xs" ta="center">
                                {Math.round(shown)}
                            </Text>
                        }
                        size={32}
                        thickness={3}
                        value={shown}
                    />
                </div>
            </Tooltip>
        );
    }

    if (status === 'ready') {
        return (
            <ActionIcon
                aria-label={t('mubox.update.install')}
                icon="refresh"
                iconProps={{ color: 'primary', size: 'lg' }}
                onClick={() => void installUpdate()}
                size="input-sm"
                tooltip={{ label: t('mubox.update.install') }}
                variant="default"
            />
        );
    }

    return null;
};
