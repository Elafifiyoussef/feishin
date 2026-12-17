import { useQuery, useQueryClient } from '@tanstack/react-query';
import isElectron from 'is-electron';
import { useTranslation } from 'react-i18next';

import packageJson from '../../../../../package.json';
import styles from './app-context-menu.module.css';

import { controller } from '/@/renderer/api/controller';
import { isLocalApp } from '/@/renderer/features/local-library/local-app';
import { ProfileCard } from '/@/renderer/features/mubox/profile/profile-card';
import { openSettingsModal } from '/@/renderer/features/settings/utils/open-settings-modal';
import { sharedQueries } from '/@/renderer/features/shared/api/shared-api';
import { startScanWatch, useScanStatus } from '/@/renderer/features/shared/hooks/use-scan-status';
import { ServerSelector } from '/@/renderer/features/sidebar/components/server-selector';
import {
    checkForUpdate,
    downloadUpdate,
    installUpdate,
    useUpdateState,
} from '/@/renderer/features/updater/use-update-state';
import { openReleaseNotesModal } from '/@/renderer/release-notes-modal';
import {
    useAppStore,
    useAppStoreActions,
    useAuthStoreActions,
    useCurrentServer,
} from '/@/renderer/store';
import { hasFeature } from '/@/shared/api/utils';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { AppIconSelection } from '/@/shared/components/icon/icon';
import { toast } from '/@/shared/components/toast/toast';
import { ServerFeature } from '/@/shared/types/features-types';

const browser = isElectron() ? window.api.browser : null;

/**
 * The app menu (the button at the right of the top bar): the title card, rescan, the music folder
 * list, settings, private mode, updates, release notes and quit. Built like every other menu of the
 * app (ContextMenu).
 */
export const AppContextMenu = () => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const privateMode = useAppStore((state) => state.privateMode);
    const { setPrivateMode } = useAppStoreActions();
    const { setMusicFolderId } = useAuthStoreActions();
    const currentServer = useCurrentServer();
    const { isScanning } = useScanStatus();

    const { data: musicFolders } = useQuery(
        currentServer
            ? sharedQueries.musicFolders({ query: null, serverId: currentServer.id })
            : { enabled: false, queryKey: ['disabled'] },
    );

    const supportsMultiSelect = hasFeature(currentServer, ServerFeature.MUSIC_FOLDER_MULTISELECT);

    const isFolderSelected = (folderId: string) =>
        supportsMultiSelect
            ? currentServer?.musicFolderId?.includes(folderId) || false
            : (Array.isArray(currentServer?.musicFolderId)
                  ? currentServer?.musicFolderId[0]
                  : currentServer?.musicFolderId) === folderId;

    const hasNoFolderSelected = !musicFolders?.items.some((folder) => isFolderSelected(folder.id));

    const handleRescanLibrary = async () => {
        // a scan already running is enough; a watch alone (after a tag edit) is no reason to wait
        if (!currentServer || isScanning) return;

        try {
            await controller.startLibraryScan({
                apiClientProps: { serverId: currentServer.id },
            });
            startScanWatch();
        } catch (err) {
            toast.error({ message: err instanceof Error ? err.message : String(err) });
        }
    };

    const handleToggleMusicFolder = (folderId: string) => {
        const currentIds = currentServer?.musicFolderId || [];

        if (supportsMultiSelect) {
            const next = currentIds.includes(folderId)
                ? currentIds.filter((id) => id !== folderId)
                : [...currentIds, folderId];
            setMusicFolderId(next.length > 0 ? next : undefined);
        } else {
            setMusicFolderId(isFolderSelected(folderId) ? undefined : [folderId]);
        }

        queryClient.removeQueries();
    };

    const handleClearMusicFolders = () => {
        setMusicFolderId(undefined);
        queryClient.removeQueries();
    };

    const handleTogglePrivateMode = () => {
        setPrivateMode(!privateMode);
        toast.info({
            message: t(privateMode ? 'form.privateMode.disabled' : 'form.privateMode.enabled'),
            title: t('form.privateMode.title'),
        });
    };

    // one item walks through the update: check, Update, the download, Restart to update
    const update = useUpdateState();

    const handleUpdate = async () => {
        if (update.status === 'ready') {
            void installUpdate();
            return;
        }

        const next = await (update.status === 'available' ? downloadUpdate() : checkForUpdate());

        if (next?.status === 'error') {
            toast.error({
                message: next.error ?? t('mubox.update.failed'),
                title: t('mubox.update.failed'),
            });
        } else if (next?.status === 'current') {
            toast.success({ message: t('mubox.update.upToDate') });
        }
    };

    // while it downloads, the ring next to this menu's button shows how far it is (UpdateIndicator)
    const updateItem: null | { disabled: boolean; icon: AppIconSelection; label: string } =
        update.status === 'unsupported'
            ? null
            : update.status === 'checking'
              ? { disabled: true, icon: 'refresh', label: t('mubox.update.checking') }
              : update.status === 'available'
                ? {
                      disabled: false,
                      icon: 'download',
                      label: t('mubox.update.update', { version: update.version }),
                  }
                : update.status === 'downloading'
                  ? {
                        disabled: true,
                        icon: 'download',
                        label: t('mubox.update.downloading', { percent: update.percent ?? 0 }),
                    }
                  : update.status === 'ready'
                    ? { disabled: false, icon: 'refresh', label: t('mubox.update.install') }
                    : { disabled: false, icon: 'refresh', label: t('mubox.update.check') };

    return (
        <ContextMenu.Content>
            {/* the local app has one library and one person: your profile instead of the server */}
            {isLocalApp ? (
                <>
                    <div className={styles.header}>
                        <ProfileCard />
                    </div>
                    <ContextMenu.Divider />
                </>
            ) : (
                currentServer && (
                    <>
                        <div className={styles.header}>
                            <ServerSelector />
                        </div>
                        <ContextMenu.Divider />
                    </>
                )
            )}
            {currentServer?.isAdmin && (
                <ContextMenu.Item leftIcon="refresh" onSelect={handleRescanLibrary}>
                    {t('page.appMenu.rescanLibrary')}
                </ContextMenu.Item>
            )}
            {musicFolders && musicFolders.items.length > 0 && (
                <ContextMenu.Submenu>
                    <ContextMenu.SubmenuTarget>
                        <ContextMenu.Item
                            leftIcon="folder"
                            onSelect={(event) => event.preventDefault()}
                            rightIcon="arrowRightS"
                        >
                            {t('page.appMenu.selectMusicFolder')}
                        </ContextMenu.Item>
                    </ContextMenu.SubmenuTarget>
                    <ContextMenu.SubmenuContent>
                        <ContextMenu.Item
                            isSelected={hasNoFolderSelected}
                            leftIcon="minus"
                            onSelect={handleClearMusicFolders}
                        >
                            {t('common.none')}
                        </ContextMenu.Item>
                        {musicFolders.items.map((folder) => {
                            const isSelected = isFolderSelected(folder.id);
                            return (
                                <ContextMenu.Item
                                    isSelected={isSelected}
                                    key={`musicFolder-${folder.id}`}
                                    leftIcon={isSelected ? 'check' : 'folder'}
                                    onSelect={() => handleToggleMusicFolder(folder.id)}
                                >
                                    {folder.name}
                                </ContextMenu.Item>
                            );
                        })}
                    </ContextMenu.SubmenuContent>
                </ContextMenu.Submenu>
            )}
            <ContextMenu.Divider />
            <ContextMenu.Item leftIcon="settings" onSelect={() => openSettingsModal()}>
                {t('page.appMenu.settings')}
            </ContextMenu.Item>
            <ContextMenu.Item
                leftIcon={privateMode ? 'lock' : 'lockOpen'}
                onSelect={handleTogglePrivateMode}
            >
                {t(privateMode ? 'page.appMenu.privateModeOff' : 'page.appMenu.privateModeOn')}
            </ContextMenu.Item>
            {updateItem && (
                <ContextMenu.Item
                    disabled={updateItem.disabled}
                    leftIcon={updateItem.icon}
                    onSelect={handleUpdate}
                >
                    {updateItem.label}
                </ContextMenu.Item>
            )}
            <ContextMenu.Item
                leftIcon="info"
                onSelect={() =>
                    openReleaseNotesModal(
                        t('page.appMenu.version', { version: packageJson.version }) as string,
                    )
                }
            >
                {t('common.viewReleaseNotes')}
            </ContextMenu.Item>
            {isElectron() && (
                <ContextMenu.Item leftIcon="x" onSelect={() => browser?.quit()}>
                    {t('page.appMenu.quit')}
                </ContextMenu.Item>
            )}
        </ContextMenu.Content>
    );
};
