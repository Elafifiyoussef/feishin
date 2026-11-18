import { closeModal, openModal } from '@mantine/modals';
import i18n from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CropArea, CropExport } from '/@/renderer/features/mubox/cover/crop-area';
import '/@/renderer/features/mubox/i18n/register';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';

const MODAL_ID = 'mubox-crop-artwork';

const CropArtworkBody = ({
    onApply,
    src,
}: {
    onApply: (bytes: Uint8Array, mimeType: string) => void;
    src: string;
}) => {
    const { t } = useTranslation();
    const exportCrop = useRef<CropExport | null>(null);
    const [busy, setBusy] = useState(false);

    const apply = async () => {
        setBusy(true);
        const image = await exportCrop.current?.();
        setBusy(false);
        if (!image) return;
        onApply(new Uint8Array(await image.arrayBuffer()), 'image/jpeg');
        closeModal(MODAL_ID);
    };

    return (
        <Stack gap="md">
            <CropArea exportRef={exportCrop} src={src} />
            <Group justify="flex-end">
                <Button onClick={() => closeModal(MODAL_ID)} variant="subtle">
                    {t('common.cancel')}
                </Button>
                <Button loading={busy} onClick={apply} variant="filled">
                    {t('mubox.cover.cropApply')}
                </Button>
            </Group>
        </Stack>
    );
};

/**
 * Edit Metadata's artwork: crop the current artwork to a square. The result replaces the artwork in
 * the dialog like a newly chosen image does; it is written when the dialog is saved.
 */
export const openCropArtwork = (
    src: string,
    onApply: (bytes: Uint8Array, mimeType: string) => void,
) =>
    openModal({
        children: <CropArtworkBody onApply={onApply} src={src} />,
        modalId: MODAL_ID,
        title: i18n.t('mubox.cover.crop'),
    });
