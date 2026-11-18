import { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Textarea } from '/@/shared/components/textarea/textarea';

interface LinkComposerProps {
    /** the local app: "Add files..." copies audio files from this PC into the library */
    addFiles?: { isAdding: boolean; onAdd: () => void };
    isChecking: boolean;
    onChange: (value: string) => void;
    onCheck: () => void;
    status: string;
    value: string;
}

/** The link box and the Check button (Ctrl/Cmd + Enter also checks). */
export const LinkComposer = ({
    addFiles,
    isChecking,
    onChange,
    onCheck,
    status,
    value,
}: LinkComposerProps) => {
    const { t } = useTranslation();

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) onCheck();
    };

    return (
        <section>
            <Textarea
                aria-label={t('mubox.downloader.check.label')}
                autosize
                maxRows={12}
                minRows={4}
                onChange={(event) => onChange(event.currentTarget.value)}
                onKeyDown={handleKeyDown}
                placeholder={t('mubox.downloader.check.placeholder')}
                value={value}
            />
            <div className={styles.composerBar}>
                <span aria-live="polite" className={styles.hint}>
                    {status || t('mubox.downloader.check.hint')}
                </span>
                {/* the buttons stay together on the right */}
                <Group gap="sm" wrap="nowrap">
                    {addFiles && (
                        <Button
                            leftSection={<Icon icon="folder" />}
                            loading={addFiles.isAdding}
                            onClick={addFiles.onAdd}
                            variant="default"
                        >
                            {t('mubox.addFiles.button')}
                        </Button>
                    )}
                    <Button
                        disabled={!value.trim()}
                        leftSection={<Icon icon="search" />}
                        loading={isChecking}
                        onClick={onCheck}
                        variant="filled"
                    >
                        {t('mubox.downloader.check.button')}
                    </Button>
                </Group>
            </div>
        </section>
    );
};
