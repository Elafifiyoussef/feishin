import { ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './local-app-gate.module.css';

import { signInLocalApp, useLocalAppStatus } from '/@/renderer/features/local-library/local-app';
import '/@/renderer/features/mubox/i18n/register';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { LocalAppStatus, LocalAppStep } from '/@/shared/types/local-library-types';

const STEPS: LocalAppStep[] = ['library', 'account', 'tools', 'scan'];
const MOVE_STEPS: LocalAppStep[] = ['move', ...STEPS];

/** The progress list: what is done, what runs now, what is still to come. */
const Progress = ({
    current,
    isSetup,
    steps,
}: {
    current?: LocalAppStep;
    isSetup?: boolean;
    steps: LocalAppStep[];
}) => {
    const { t } = useTranslation();
    const at = current ? steps.indexOf(current) : -1;
    return (
        <Stack gap="sm">
            {steps.map((step, index) => (
                <Group gap="sm" key={step} wrap="nowrap">
                    <span className={styles.mark}>
                        {index < at ? (
                            <Icon icon="check" size="md" />
                        ) : index === at ? (
                            <Spinner size="md" />
                        ) : null}
                    </span>
                    <Text isMuted={index > at} size="md">
                        {t(
                            // a later start signs in to the account the first launch created
                            !isSetup && step === 'account'
                                ? 'mubox.localApp.step.signIn'
                                : `mubox.localApp.step.${step}`,
                        )}
                    </Text>
                </Group>
            ))}
        </Stack>
    );
};

/** First launch: the music folder and the name, then the setup runs on this same screen. */
const Setup = ({ status }: { status: LocalAppStatus }) => {
    const { t } = useTranslation();
    const bridge = window.api.localLibrary;
    const [folder, setFolder] = useState('');
    const [name, setName] = useState('');
    const [running, setRunning] = useState(false);

    useEffect(() => {
        bridge.defaults().then((defaults) => {
            setFolder((value) => value || defaults.musicFolder);
            setName((value) => value || defaults.username);
        });
    }, [bridge]);

    const change = async () => {
        const chosen = await bridge.chooseFolder(folder);
        if (chosen) setFolder(chosen);
    };

    const start = async () => {
        setRunning(true);
        await bridge.setup({ musicFolder: folder, username: name.trim() }).catch(() => {});
        setRunning(false);
    };

    if (running || status.state === 'starting') {
        return (
            <>
                <Text size="xl" weight={600}>
                    {t('mubox.localApp.settingUp')}
                </Text>
                <Progress current={status.step} isSetup steps={STEPS} />
            </>
        );
    }

    return (
        <>
            <Stack gap="xs">
                <Text size="xl" weight={600}>
                    {t('mubox.localApp.welcome')}
                </Text>
                <Text isMuted size="md">
                    {t('mubox.localApp.welcomeBody')}
                </Text>
            </Stack>
            <Stack gap="xs">
                <Text size="sm" weight={500}>
                    {t('mubox.localApp.musicFolder')}
                </Text>
                <Group gap="sm" wrap="nowrap">
                    <TextInput flex={1} readOnly value={folder} />
                    <Button onClick={change} variant="default">
                        {t('mubox.localApp.change')}
                    </Button>
                </Group>
                <Text isMuted size="sm">
                    {t('mubox.localApp.musicFolderHelp')}
                </Text>
            </Stack>
            <TextInput
                description={t('mubox.localApp.nameHelp')}
                label={t('mubox.localApp.name')}
                onChange={(event) => setName(event.currentTarget.value)}
                value={name}
            />
            <Group justify="flex-end">
                <Button disabled={!folder || !name.trim()} onClick={start} variant="filled">
                    {t('mubox.localApp.start')}
                </Button>
            </Group>
        </>
    );
};

const Problem = ({ status }: { status: LocalAppStatus }) => {
    const { t } = useTranslation();
    const bridge = window.api.localLibrary;
    const [busy, setBusy] = useState(false);
    const isLocked = status.state === 'locked';

    const run = async (action: () => Promise<unknown>) => {
        setBusy(true);
        await action().catch(() => {});
        setBusy(false);
    };

    return (
        <>
            <Stack gap="xs">
                <Text size="xl" weight={600}>
                    {t(isLocked ? 'mubox.localApp.lockedTitle' : 'mubox.localApp.errorTitle')}
                </Text>
                <Text isMuted size="md">
                    {isLocked ? t('mubox.localApp.lockedBody') : status.error}
                </Text>
            </Stack>
            <Group justify="flex-end">
                <Button onClick={() => bridge.openLogs()} variant="default">
                    {t('mubox.localApp.openLogs')}
                </Button>
                <Button
                    loading={busy}
                    onClick={() => run(isLocked ? bridge.resetAccount : bridge.retry)}
                    variant="filled"
                >
                    {t(isLocked ? 'mubox.localApp.resetAccount' : 'mubox.localApp.retry')}
                </Button>
            </Group>
        </>
    );
};

/**
 * The local app's way in: on the first launch the setup, afterwards a short "starting" list while the
 * library and the tools come up. The app's pages show once the app has signed itself in.
 */
export const LocalAppGate = ({ children }: { children: ReactNode }) => {
    const { t } = useTranslation();
    const status = useLocalAppStatus();
    const [signedIn, setSignedIn] = useState(false);
    const [signInError, setSignInError] = useState<null | string>(null);
    // the first-launch screen stays for the whole setup, also while its steps run
    const [inSetup, setInSetup] = useState(false);
    const state = status?.state;

    useEffect(() => {
        if (state === 'setup') setInSetup(true);
        if (state !== 'running') return;
        let cancelled = false;
        signInLocalApp().then(
            (done) => {
                if (cancelled) return;
                setSignedIn(done);
                setInSetup(false);
                setSignInError(done ? null : t('mubox.localApp.signInFailed'));
            },
            (error) => !cancelled && setSignInError(String((error as Error)?.message ?? error)),
        );
        return () => {
            cancelled = true;
        };
    }, [state, t]);

    if (state === 'unsupported' || (state === 'running' && signedIn)) return <>{children}</>;

    let body: ReactNode = <Spinner container />;
    if (status) {
        if (state === 'error' || state === 'locked') body = <Problem status={status} />;
        else if (signInError) {
            body = <Problem status={{ ...status, error: signInError, state: 'error' }} />;
        } else if (inSetup || state === 'setup') body = <Setup status={status} />;
        else if (status.moving) {
            body = (
                <>
                    <Text size="xl" weight={600}>
                        {t('mubox.localApp.moving')}
                    </Text>
                    <Progress current={status.step} steps={MOVE_STEPS} />
                    {status.step === 'move' && status.progress && (
                        <Text isMuted size="sm">
                            {t('mubox.localApp.moveProgress', status.progress)}
                        </Text>
                    )}
                </>
            );
        } else {
            body = (
                <>
                    <Text size="xl" weight={600}>
                        {t('mubox.localApp.starting')}
                    </Text>
                    <Progress current={status.step} steps={STEPS.slice(0, 3)} />
                </>
            );
        }
    }

    return (
        <div className={styles.page}>
            <div className={styles.dragBar} />
            <div className={styles.card}>{body}</div>
        </div>
    );
};
