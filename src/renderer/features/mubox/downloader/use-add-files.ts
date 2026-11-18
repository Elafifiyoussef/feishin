import { useQueryClient } from '@tanstack/react-query';
import { DragEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isLocalApp } from '/@/renderer/features/local-library/is-local-app';
import { getMuboxErrorMessage } from '/@/renderer/features/mubox/api/client';
import { addLocalFiles } from '/@/renderer/features/mubox/api/mubox-api';
import { afterMuboxChange } from '/@/renderer/features/mubox/batch/after-change';
import { toast } from '/@/shared/components/toast/toast';

const name = (path: string) => path.split(/[\\/]/).pop() ?? path;

/**
 * "Add files..." and dropping files on the Downloader page (the local app): the files are copied into
 * the library by mubox, which registers them like downloads.
 */
export const useAddFiles = () => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const [isAdding, setIsAdding] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    // the web build has no window.api: there the hook does nothing
    const bridge = isLocalApp ? window.api.localLibrary : null;

    const add = async (paths: string[]) => {
        if (!bridge || !paths.length) return;
        setIsAdding(true);
        try {
            const result = await addLocalFiles(paths);
            const first = result.skipped[0];
            const skipped = first
                ? t('mubox.addFiles.skipped', {
                      count: result.skipped.length,
                      name: name(first.path),
                      reason: first.reason,
                  })
                : '';
            const message = [
                result.added.length
                    ? t('mubox.addFiles.added', { count: result.added.length })
                    : '',
                skipped,
            ]
                .filter(Boolean)
                .join(' ');
            if (result.added.length) {
                toast.success({ message });
                afterMuboxChange(queryClient, { fast: true });
            } else toast.error({ message });
        } catch (error) {
            toast.error({ message: getMuboxErrorMessage(error) });
        }
        setIsAdding(false);
    };

    const choose = async () => add((await bridge?.chooseFiles()) ?? []);

    const dropProps = {
        onDragLeave: (event: DragEvent) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false);
        },
        onDragOver: (event: DragEvent) => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            setIsDragging(true);
        },
        onDrop: (event: DragEvent) => {
            if (!event.dataTransfer.files.length) return;
            event.preventDefault();
            setIsDragging(false);
            add(
                [...event.dataTransfer.files]
                    .map((file) => bridge?.pathForFile(file) ?? '')
                    .filter(Boolean),
            );
        },
    };

    return { choose, dropProps, isAdding, isDragging };
};
