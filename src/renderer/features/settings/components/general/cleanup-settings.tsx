import { closeModal, openModal } from '@mantine/modals';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import i18n from 'i18next';
import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
    cleanupKeys,
    cleanupQueries,
    CleanupSettingsChange,
    CleanupSettings as CleanupSettingsData,
    clearListening,
    exportListening,
    runSelfTest,
    SelfTestCheck,
    useUpdateCleanupSettings,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { sourceLabel } from '/@/renderer/features/mubox/health/format';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import '/@/renderer/features/mubox/i18n/register';
import {
    SettingOption,
    SettingsSection,
} from '/@/renderer/features/settings/components/settings-section';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { PasswordInput } from '/@/shared/components/password-input/password-input';
import { Select } from '/@/shared/components/select/select';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

const SELFTEST_MODAL = 'mubox-cleanup-selftest';

type KeyName = 'acoustid_key' | 'discogs_token' | 'lastfm_key';

const showSelfTest = (checks: SelfTestCheck[]) =>
    openModal({
        children: (
            <Stack gap="sm">
                {checks.map((check) => (
                    <Group gap="sm" key={check.source} wrap="nowrap">
                        <Text
                            c={check.state === 'failed' ? 'red' : undefined}
                            fw={500}
                            style={{ minWidth: '10rem' }}
                        >
                            {sourceLabel(check.source)}
                        </Text>
                        <Text isMuted={check.state !== 'failed'} size="sm">
                            {check.detail}
                        </Text>
                    </Group>
                ))}
                <Group justify="flex-end">
                    <Button onClick={() => closeModal(SELFTEST_MODAL)} variant="default">
                        {i18n.t('common.close')}
                    </Button>
                </Group>
            </Stack>
        ),
        modalId: SELFTEST_MODAL,
        size: 'lg',
        title: i18n.t('mubox.cleanup.settings.checkResult'),
    });

/** A key field: what is typed is sent once and never shown again; the backend only says whether one is set. */
const KeyField = ({
    isSet,
    name,
    onSave,
}: {
    isSet: boolean;
    name: KeyName;
    onSave: (change: CleanupSettingsChange) => Promise<unknown>;
}) => {
    const { t } = useTranslation();
    const [value, setValue] = useState('');

    const save = async (key: string) => {
        await onSave({ [name]: key });
        setValue('');
        toast.success({ message: t('mubox.cleanup.settings.keySaved') });
    };

    return (
        <Stack align="flex-end" gap="xs">
            <Group gap="sm" wrap="nowrap">
                <PasswordInput
                    autoComplete="off"
                    onChange={(event) => setValue(event.currentTarget.value)}
                    value={value}
                    width={260}
                />
                <Button
                    disabled={!value.trim()}
                    onClick={() => save(value.trim())}
                    variant="default"
                >
                    {t('mubox.cleanup.settings.save')}
                </Button>
                {isSet && (
                    <Button onClick={() => save('')} variant="default">
                        {t('mubox.cleanup.settings.remove')}
                    </Button>
                )}
            </Group>
            {isSet && (
                <Text isMuted size="sm">
                    {t('mubox.cleanup.settings.keySet')}
                </Text>
            )}
        </Stack>
    );
};

const CleanupOptions = ({ settings }: { settings: CleanupSettingsData }) => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const update = useUpdateCleanupSettings();
    const { data: listening } = useQuery(cleanupQueries.listening());
    const [checking, setChecking] = useState(false);

    const save = (change: CleanupSettingsChange) =>
        update.mutateAsync(change).catch((error: Error) => {
            toast.error({ message: error.message });
        });

    const check = async () => {
        setChecking(true);
        try {
            showSelfTest((await runSelfTest()).checks);
        } catch (error) {
            toast.error({ message: (error as Error).message });
        }
        setChecking(false);
    };

    const clear = async () => {
        try {
            const { deleted } = await clearListening();
            toast.success({
                message: t('mubox.cleanup.settings.listeningCleared', { count: deleted }),
            });
            queryClient.invalidateQueries({ queryKey: cleanupKeys.listening() });
        } catch (error) {
            toast.error({ message: (error as Error).message });
        }
    };

    const toggle = (
        key: 'auto_apply' | 'daily' | 'download_albums' | 'keep_feat' | 'listening',
        label: string,
    ) => (
        <Switch
            aria-label={label}
            checked={settings[key]}
            onChange={(event) => save({ [key]: event.currentTarget.checked })}
        />
    );

    const number = (key: 'apply_at' | 'cover_log_mb', max: number) => (
        <NumberInput
            defaultValue={settings[key]}
            key={`${key}-${settings[key]}`}
            max={max}
            min={0}
            onBlur={(event) => {
                const value = Number(event.currentTarget.value);
                if (Number.isFinite(value) && value !== settings[key]) {
                    save({ [key]: Math.round(Math.min(Math.max(value, 0), max)) });
                }
            }}
            width={100}
        />
    );

    const options: SettingOption[] = [
        {
            control: toggle('daily', t('mubox.cleanup.settings.daily')),
            description: t('mubox.cleanup.settings.dailyDescription'),
            title: t('mubox.cleanup.settings.daily'),
        },
        {
            control: toggle('auto_apply', t('mubox.cleanup.settings.autoApply')),
            description: t('mubox.cleanup.settings.autoApplyDescription'),
            title: t('mubox.cleanup.settings.autoApply'),
        },
        {
            control: number('apply_at', 100),
            description: t('mubox.cleanup.settings.applyAtDescription'),
            indent: true,
            isHidden: !settings.auto_apply,
            title: t('mubox.cleanup.settings.applyAt'),
        },
        {
            control: toggle('download_albums', t('mubox.cleanup.settings.downloadAlbums')),
            description: t('mubox.cleanup.settings.downloadAlbumsDescription'),
            title: t('mubox.cleanup.settings.downloadAlbums'),
        },
        {
            control: toggle('keep_feat', t('mubox.cleanup.settings.keepFeat')),
            description: t('mubox.cleanup.settings.keepFeatDescription'),
            title: t('mubox.cleanup.settings.keepFeat'),
        },
        {
            control: (
                <Select
                    data={[
                        { label: t('mubox.cleanup.settings.displayOriginal'), value: 'original' },
                        { label: t('mubox.cleanup.settings.displayBoth'), value: 'both' },
                        { label: t('mubox.cleanup.settings.displayRomanized'), value: 'romanized' },
                    ]}
                    onChange={(value) =>
                        value && save({ display: value as CleanupSettingsData['display'] })
                    }
                    value={settings.display}
                />
            ),
            description: t('mubox.cleanup.settings.displayDescription'),
            title: t('mubox.cleanup.settings.display'),
        },
        {
            control: (
                <KeyField isSet={settings.keys.acoustid_key} name="acoustid_key" onSave={save} />
            ),
            description: t('mubox.cleanup.settings.acoustidKeyDescription'),
            title: t('mubox.cleanup.settings.acoustidKey'),
        },
        {
            control: <KeyField isSet={settings.keys.lastfm_key} name="lastfm_key" onSave={save} />,
            description: t('mubox.cleanup.settings.lastfmKeyDescription'),
            title: t('mubox.cleanup.settings.lastfmKey'),
        },
        {
            control: (
                <KeyField isSet={settings.keys.discogs_token} name="discogs_token" onSave={save} />
            ),
            description: t('mubox.cleanup.settings.discogsTokenDescription'),
            isHidden: !settings.sources.discogs && !settings.keys.discogs_token,
            title: t('mubox.cleanup.settings.discogsToken'),
        },
        {
            alignTop: true,
            control: (
                <Stack gap="xs">
                    {Object.entries(settings.sources).map(([source, on]) => (
                        <Switch
                            checked={on}
                            key={source}
                            label={sourceLabel(source)}
                            onChange={(event) =>
                                save({ sources: { [source]: event.currentTarget.checked } })
                            }
                        />
                    ))}
                </Stack>
            ),
            description: t('mubox.cleanup.settings.sourcesDescription'),
            title: t('mubox.cleanup.settings.sources'),
        },
        {
            control: (
                <Button loading={checking} onClick={check} variant="default">
                    {t('mubox.cleanup.settings.check')}
                </Button>
            ),
            description: t('mubox.cleanup.settings.checkDescription'),
            title: t('mubox.cleanup.settings.check'),
        },
        {
            control: number('cover_log_mb', 10000),
            description: t('mubox.cleanup.settings.coverLogDescription'),
            title: t('mubox.cleanup.settings.coverLog'),
        },
        {
            control: (
                <Stack align="flex-end" gap="xs">
                    {toggle('listening', t('mubox.cleanup.settings.listening'))}
                    <Group gap="sm" wrap="nowrap">
                        <Button
                            disabled={!listening?.events}
                            onClick={() =>
                                exportListening('csv').catch((error: Error) =>
                                    toast.error({ message: error.message }),
                                )
                            }
                            variant="default"
                        >
                            {t('mubox.cleanup.settings.listeningExport')}
                        </Button>
                        <Button disabled={!listening?.events} onClick={clear} variant="default">
                            {t('mubox.cleanup.settings.listeningClear')}
                        </Button>
                    </Group>
                </Stack>
            ),
            description: t('mubox.cleanup.settings.listeningDescription', {
                count: listening?.events ?? 0,
            }),
            title: t('mubox.cleanup.settings.listening'),
        },
    ];

    return <SettingsSection options={options} title={t('mubox.cleanup.settings.title')} />;
};

/** Settings > General > Library cleanup (mubox admins only). */
export const CleanupSettings = memo(() => {
    const { isAdmin } = useMuboxAccess();
    const { data: settings } = useQuery({ ...cleanupQueries.settings(), enabled: isAdmin });

    // the section only shows for mubox admins (General tab), and waits for the backend's settings
    return isAdmin && settings ? <CleanupOptions settings={settings} /> : <></>;
});
