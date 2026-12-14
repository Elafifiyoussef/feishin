import { useTranslation } from 'react-i18next';

import styles from './update-indicator.module.css';

import {
    downloadUpdate,
    installUpdate,
    useUpdateState,
} from '/@/renderer/features/updater/use-update-state';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button, ButtonGroup } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { RingProgress } from '/@/shared/components/ring-progress/ring-progress';
import { Text } from '/@/shared/components/text/text';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';
import { useLocalStorage } from '/@/shared/hooks/use-local-storage';
import { useSmoothValue } from '/@/shared/hooks/use-smooth-value';

/**
 * Next to the app menu's button while there is an update: "Update to vX" (its X hides it for that
 * version; the app menu still has it), a ring that fills as it downloads (not a button: there is
 * nothing to press yet), then a restart button once it is ready. Nothing shows the rest of the time.
 */
export const UpdateIndicator = () => {
    const { t } = useTranslation();
    const { percent = 0, status, version } = useUpdateState();
    const [dismissed, setDismissed] = useLocalStorage({
        defaultValue: '',
        key: 'update_button_dismissed_version',
    });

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

    if (status === 'available' && version && dismissed !== version) {
        return (
            <ButtonGroup>
                <Button
                    leftSection={<Icon icon="download" />}
                    onClick={() => void downloadUpdate()}
                    variant="filled"
                >
                    {t('mubox.update.update', { version })}
                </Button>
                <Button
                    aria-label={t('common.dismiss')}
                    onClick={() => setDismissed(version)}
                    px={0}
                    tooltip={{ label: t('common.dismiss') }}
                    variant="filled"
                    w="calc(2.25rem * var(--mantine-scale))"
                >
                    <Icon icon="x" />
                </Button>
            </ButtonGroup>
        );
    }

    return null;
};
