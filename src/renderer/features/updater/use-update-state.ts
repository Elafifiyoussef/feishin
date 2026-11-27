import isElectron from 'is-electron';
import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { toast } from '/@/shared/components/toast/toast';
import { UpdateState } from '/@/shared/types/update-types';

/** The app's own update, as the main process reports it (src/main/features/core/updater). */
const updater = isElectron() ? window.api.updater : null;

let current: UpdateState = { status: updater ? 'idle' : 'unsupported' };
let pushed = false;
const listeners = new Set<() => void>();

const set = (next: UpdateState) => {
    current = next;
    listeners.forEach((listener) => listener());
};

if (updater) {
    // a change pushed while this asks is newer than the answer
    void updater.getState().then((state) => !pushed && set(state));
    updater.onChange((state) => {
        pushed = true;
        set(state);
    });
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const useUpdateState = () => useSyncExternalStore(subscribe, () => current);

export const checkForUpdate = () => updater?.check();

export const downloadUpdate = () => updater?.download();

export const installUpdate = () => updater?.install();

const notified = new Set<string>();

/** One toast per version that is found: the app menu is where to press Update. */
export const useUpdateNotice = () => {
    const { t } = useTranslation();
    const { status, version } = useUpdateState();

    useEffect(() => {
        if (status !== 'available' || !version || notified.has(version)) return;
        notified.add(version);
        toast.info({
            message: t('mubox.update.availableMessage', { version }),
            title: t('mubox.update.availableTitle'),
        });
    }, [status, t, version]);
};
