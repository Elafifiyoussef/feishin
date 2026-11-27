import { useTranslation } from 'react-i18next';
import { RiHome6Fill, RiHome6Line } from 'react-icons/ri';
import { useLocation, useNavigate } from 'react-router';

import styles from './top-bar.module.css';

import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { useScanStatus } from '/@/renderer/features/shared/hooks/use-scan-status';
import { UpdateIndicator } from '/@/renderer/features/updater/update-indicator';
import { AppRoute } from '/@/renderer/router/routes';
import { useCommandPalette } from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Icon } from '/@/shared/components/icon/icon';
import { TextInput } from '/@/shared/components/text-input/text-input';

/**
 * The bar across the top of the window, laid out like Spotify's: back and forward on the left, Home
 * and a wide search in the middle, and the app menu where Spotify has the profile.
 */
export const TopBar = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { open } = useCommandPalette();
    const { isScanning } = useScanStatus();
    const isHome = pathname === AppRoute.HOME;

    return (
        <div className={styles.topBar}>
            <div className={styles.left}>
                <ActionIcon
                    icon="arrowLeftS"
                    iconProps={{ size: 'lg' }}
                    onClick={() => navigate(-1)}
                    size="input-sm"
                    tooltip={{ label: t('common.back', { defaultValue: 'Back' }) }}
                    variant="default"
                />
                <ActionIcon
                    icon="arrowRightS"
                    iconProps={{ size: 'lg' }}
                    onClick={() => navigate(1)}
                    size="input-sm"
                    tooltip={{ label: t('common.forward', { defaultValue: 'Forward' }) }}
                    variant="default"
                />
            </div>
            <div className={styles.center}>
                <ActionIcon
                    aria-label={t('page.sidebar.home')}
                    onClick={() => navigate(AppRoute.HOME)}
                    size="input-sm"
                    tooltip={{ label: t('page.sidebar.home') }}
                    variant="default"
                >
                    {isHome ? <RiHome6Fill size={20} /> : <RiHome6Line size={20} />}
                </ActionIcon>
                <div className={styles.search}>
                    <TextInput
                        leftSection={<Icon icon="search" />}
                        onClick={open}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                open();
                            }
                        }}
                        placeholder={t('common.search')}
                        readOnly
                    />
                </div>
            </div>
            <div className={styles.right}>
                <UpdateIndicator />
                <ActionIcon
                    icon={isScanning ? 'spinner' : 'menu'}
                    iconProps={{ animate: isScanning ? 'spin' : undefined, size: 'lg' }}
                    onClick={(event) => ContextMenuController.call({ cmd: { type: 'app' }, event })}
                    size="input-sm"
                    tooltip={{ label: t('common.menu') }}
                    variant="default"
                />
            </div>
        </div>
    );
};
