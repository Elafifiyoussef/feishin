import type { NotificationData } from '@mantine/notifications';

import {
    cleanNotifications,
    cleanNotificationsQueue,
    hideNotification,
    notifications,
    updateNotification,
} from '@mantine/notifications';
import clsx from 'clsx';

import styles from './toast.module.css';

import { Button } from '/@/shared/components/button/button';

interface NotificationProps extends Omit<NotificationData, 'message'> {
    /** a small button on the right, lined up with the close button (e.g. Undo); it closes the toast */
    action?: { label: string; onClick: () => void };
    message?: string;
    onClose?: () => void;
    type?: 'error' | 'info' | 'success' | 'warning';
}

const getTitle = (type: NotificationProps['type']) => {
    if (type === 'success') return 'Success';
    if (type === 'warning') return 'Warning';
    if (type === 'error') return 'Error';
    return 'Info';
};

let actionToasts = 0;

const showToast = ({ action, message, onClose, type, ...props }: NotificationProps) => {
    const id = props.id ?? (action ? `toast-action-${++actionToasts}` : undefined);

    return notifications.show({
        ...props,
        classNames: {
            body: clsx(styles.body, { [styles.bodyWithAction]: action }),
            closeButton: styles.closeButton,
            description: clsx(styles.description, { [styles.descriptionWithAction]: action }),
            loader: styles.loader,
            root: clsx(styles.root, {
                [styles.error]: type === 'error',
                [styles.info]: type === 'info',
                [styles.success]: type === 'success',
                [styles.warning]: type === 'warning',
            }),
            title: styles.title,
        },
        id,
        message: action ? (
            <>
                <span className={styles.message}>{message}</span>
                <Button
                    className={styles.action}
                    onClick={() => {
                        action.onClick();
                        if (id) hideNotification(id);
                    }}
                    size="compact-sm"
                    variant="default"
                >
                    {action.label}
                </Button>
            </>
        ) : (
            (message ?? '')
        ),
        onClose,
        title: getTitle(type),
        withBorder: true,
        withCloseButton: true,
    });
};

export const toast = {
    clean: cleanNotifications,
    cleanQueue: cleanNotificationsQueue,
    error: (props: NotificationProps) => showToast({ type: 'error', ...props }),
    hide: hideNotification,
    info: (props: NotificationProps) => showToast({ type: 'info', ...props }),
    show: showToast,
    success: (props: NotificationProps) => showToast({ type: 'success', ...props }),
    update: updateNotification,
    warn: (props: NotificationProps) => showToast({ type: 'warning', ...props }),
};
