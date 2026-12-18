import { closeModal, openModal } from '@mantine/modals';

import '/@/renderer/features/mubox/i18n/register';
import { ConfirmModal } from '/@/shared/components/modal/modal';
import { Text } from '/@/shared/components/text/text';

let counter = 0;

/** Asks before a step on a whole list (Cancel all): the step runs only on Confirm. */
export function openConfirmDialog({
    body,
    cancel,
    confirm,
    onConfirm,
    title,
}: {
    body: string;
    cancel: string;
    confirm: string;
    onConfirm: () => void;
    title: string;
}) {
    const modalId = `mubox-confirm-${(counter += 1)}`;
    openModal({
        children: (
            <ConfirmModal
                labels={{ cancel, confirm }}
                onCancel={() => closeModal(modalId)}
                onConfirm={() => {
                    onConfirm();
                    closeModal(modalId);
                }}
            >
                <Text>{body}</Text>
            </ConfirmModal>
        ),
        modalId,
        title,
    });
}
