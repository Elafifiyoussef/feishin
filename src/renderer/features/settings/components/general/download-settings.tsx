import { openModal } from '@mantine/modals';
import { memo, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
    disableLikedDownloads,
    enableLikedDownloads,
    removeAllDownloads,
} from '/@/renderer/features/offline/downloads';
import { offlineBridge, useOfflineStore } from '/@/renderer/features/offline/offline-store';
import {
    SettingOption,
    SettingsSection,
} from '/@/renderer/features/settings/components/settings-section';
import { useCurrentServerId } from '/@/renderer/store';
import { formatSizeString } from '/@/renderer/utils/format';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { ConfirmModal } from '/@/shared/components/modal/modal';
import { Progress } from '/@/shared/components/progress/progress';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

const confirmRemoveAll = (t: (key: string) => string) => {
    openModal({
        children: (
            <ConfirmModal onConfirm={() => removeAllDownloads()}>
                <Text>{t('mubox.offline.settings.removeAllConfirm')}</Text>
            </ConfirmModal>
        ),
        title: t('mubox.offline.settings.removeAll'),
    });
};

/** Settings > General > Downloads (desktop only). */
export const DownloadSettings = memo(() => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const likedAuto = useOfflineStore((state) => state.likedAuto);
    const entries = useOfflineStore((state) => state.entries);
    const moving = useOfflineStore((state) => state.moving);
    const [dir, setDir] = useState<string>('');

    useEffect(() => {
        offlineBridge
            ?.dirInfo()
            .then((info) => setDir(info.dir))
            .catch(() => {});
    }, [moving]);

    const storage = useMemo(() => {
        const list = Object.values(entries);
        return {
            count: list.length,
            size: formatSizeString(list.reduce((sum, entry) => sum + (entry.size ?? 0), 0)),
        };
    }, [entries]);

    const changeFolder = async () => {
        const chosen = await offlineBridge?.chooseDir();
        if (!chosen || chosen === dir) return;
        const result = await offlineBridge?.setDir(chosen);
        if (!result) return;
        if (result.ok) {
            toast.success({ message: t('mubox.offline.settings.folderMoved') });
            setDir(chosen);
        } else if (result.error === 'space') {
            toast.error({ message: t('mubox.offline.settings.folderSpace') });
        } else if (result.error === 'busy') {
            toast.error({ message: t('mubox.offline.settings.folderBusy') });
        } else {
            toast.error({
                message: t('mubox.offline.settings.folderUnknown', { detail: result.message }),
            });
        }
    };

    const options: SettingOption[] = [
        {
            control: (
                <Switch
                    aria-label={t('mubox.offline.settings.liked')}
                    checked={likedAuto}
                    onChange={(e) => {
                        if (e.currentTarget.checked) enableLikedDownloads(serverId);
                        else disableLikedDownloads();
                    }}
                />
            ),
            description: t('mubox.offline.settings.likedDescription'),
            title: t('mubox.offline.settings.liked'),
        },
        {
            control: (
                <Button
                    disabled={storage.count === 0}
                    onClick={() => confirmRemoveAll(t)}
                    variant="default"
                >
                    {t('mubox.offline.settings.removeAll')}
                </Button>
            ),
            description: t('mubox.offline.settings.storageValue', {
                count: storage.count,
                size: storage.size,
            }),
            title: t('mubox.offline.settings.storage'),
        },
        {
            control: (
                <Stack align="flex-end" gap="xs">
                    <Group gap="sm" wrap="nowrap">
                        <Button disabled={Boolean(moving)} onClick={changeFolder} variant="default">
                            {t('mubox.offline.settings.changeFolder')}
                        </Button>
                        <Button onClick={() => offlineBridge?.openDir()} variant="default">
                            {t('mubox.offline.settings.openFolder')}
                        </Button>
                    </Group>
                    {moving && (
                        <Stack gap={4} w={240}>
                            <Progress value={(moving.done / Math.max(1, moving.total)) * 100} />
                            <Text isMuted size="xs">
                                {t('mubox.offline.settings.moving', {
                                    done: moving.done,
                                    total: moving.total,
                                })}
                            </Text>
                        </Stack>
                    )}
                </Stack>
            ),
            description: `${t('mubox.offline.settings.folderDescription')} ${dir}`,
            title: t('mubox.offline.settings.folder'),
        },
    ];

    return <SettingsSection options={options} title={t('mubox.offline.settings.title')} />;
});
