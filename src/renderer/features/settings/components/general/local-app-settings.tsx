import { closeModal, openModal } from '@mantine/modals';
import i18n from 'i18next';
import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { signInLocalApp, useLocalAppStatus } from '/@/renderer/features/local-library/local-app';
import '/@/renderer/features/mubox/i18n/register';
import {
    SettingOption,
    SettingsSection,
} from '/@/renderer/features/settings/components/settings-section';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { ConfirmModal } from '/@/shared/components/modal/modal';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

const PASSWORD_MODAL = 'local-app-change-password';
const MOVE_MODAL = 'local-app-move-music-folder';

/** The songs move; Settings closes while the library restarts, so the answer comes as a toast. */
const moveMusicFolder = async (to: string) => {
    const result = await window.api.localLibrary.moveMusicFolder(to);
    if (result.error) {
        toast.error({ message: i18n.t('mubox.localApp.moveFailed', { error: result.error }) });
        return;
    }
    toast.success({ message: i18n.t('mubox.localApp.moveDone', { folder: to }) });
    if (result.oldFolderRemoved === false) {
        toast.info({ message: i18n.t('mubox.localApp.moveOldKept') });
    }
};

const openMoveModal = (from: string, to: string) =>
    openModal({
        children: (
            <ConfirmModal
                labels={{
                    cancel: i18n.t('common.cancel'),
                    confirm: i18n.t('mubox.localApp.moveConfirm'),
                }}
                onCancel={() => closeModal(MOVE_MODAL)}
                onConfirm={() => {
                    closeModal(MOVE_MODAL);
                    moveMusicFolder(to);
                }}
            >
                <Text>{i18n.t('mubox.localApp.moveConfirmBody', { from, to })}</Text>
            </ConfirmModal>
        ),
        modalId: MOVE_MODAL,
        title: i18n.t('mubox.localApp.moveTitle'),
    });

const ChangePasswordBody = () => {
    const { t } = useTranslation();
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);

    const change = async () => {
        setBusy(true);
        try {
            await window.api.localLibrary.changePassword(password);
            await signInLocalApp();
            toast.success({ message: t('mubox.localApp.passwordChanged') });
            closeModal(PASSWORD_MODAL);
        } catch (error) {
            toast.error({ message: String((error as Error)?.message ?? error) });
        }
        setBusy(false);
    };

    return (
        <ConfirmModal
            labels={{ cancel: t('common.cancel'), confirm: t('mubox.localApp.changePassword') }}
            loading={busy}
            onCancel={() => closeModal(PASSWORD_MODAL)}
            onConfirm={change}
        >
            <Stack gap="md">
                <Text>{t('mubox.localApp.changePasswordBody')}</Text>
                <TextInput
                    label={t('mubox.localApp.newPassword')}
                    onChange={(event) => setPassword(event.currentTarget.value)}
                    value={password}
                />
            </Stack>
        </ConfirmModal>
    );
};

const openChangePasswordModal = () =>
    openModal({
        children: <ChangePasswordBody />,
        modalId: PASSWORD_MODAL,
        title: i18n.t('mubox.localApp.changePassword'),
    });

/** Settings > General > This PC: the local account, the music folder and the library (local app only). */
export const LocalAppSettings = memo(() => {
    const { t } = useTranslation();
    const status = useLocalAppStatus();
    const bridge = window.api.localLibrary;
    const [password, setPassword] = useState<null | string>(null);

    const togglePassword = async () => {
        if (password !== null) return setPassword(null);
        setPassword((await bridge.credentials())?.password ?? null);
    };

    const changeFolder = async () => {
        const from = status?.musicFolder;
        if (!from) return;
        const to = await bridge.chooseFolder(from);
        if (to) openMoveModal(from, to);
    };

    const rescan = async () => {
        if (await bridge.rescan()) toast.success({ message: t('mubox.localApp.rescanStarted') });
        else toast.error({ message: t('mubox.localApp.rescanFailed') });
    };

    const options: SettingOption[] = [
        {
            control: <Text size="sm">{status?.username}</Text>,
            description: t('mubox.localApp.accountDescription'),
            title: t('mubox.localApp.account'),
        },
        {
            control: (
                <Stack align="flex-end" gap="xs">
                    {password !== null && (
                        <Text size="sm" style={{ userSelect: 'text', wordBreak: 'break-all' }}>
                            {password}
                        </Text>
                    )}
                    <Group gap="sm" wrap="nowrap">
                        <Button onClick={togglePassword} variant="default">
                            {t(
                                password === null
                                    ? 'mubox.localApp.showPassword'
                                    : 'mubox.localApp.hidePassword',
                            )}
                        </Button>
                        <Button onClick={openChangePasswordModal} variant="default">
                            {t('mubox.localApp.changePassword')}
                        </Button>
                    </Group>
                </Stack>
            ),
            description: t('mubox.localApp.passwordDescription'),
            title: t('mubox.localApp.password'),
        },
        {
            control: (
                <Stack align="flex-end" gap="xs">
                    <Text size="sm">{status?.musicFolder}</Text>
                    <Group gap="sm" wrap="nowrap">
                        <Button onClick={() => bridge.openMusicFolder()} variant="default">
                            {t('mubox.localApp.openFolder')}
                        </Button>
                        <Button
                            disabled={status?.state !== 'running' || status?.downloading}
                            onClick={changeFolder}
                            variant="default"
                        >
                            {t('mubox.localApp.change')}
                        </Button>
                    </Group>
                    {status?.downloading && (
                        <Text isMuted size="sm">
                            {t('mubox.localApp.moveWaitDownloads')}
                        </Text>
                    )}
                </Stack>
            ),
            description: t('mubox.localApp.musicFolderHelp'),
            title: t('mubox.localApp.musicFolder'),
        },
        {
            control: (
                <Group gap="sm" wrap="nowrap">
                    <Button onClick={rescan} variant="default">
                        {t('mubox.localApp.rescan')}
                    </Button>
                    <Button onClick={() => bridge.openLogs()} variant="default">
                        {t('mubox.localApp.openLogs')}
                    </Button>
                </Group>
            ),
            description: t('mubox.localApp.statusDescription'),
            title: t('mubox.localApp.status'),
        },
    ];

    return <SettingsSection options={options} title={t('mubox.localApp.title')} />;
});
