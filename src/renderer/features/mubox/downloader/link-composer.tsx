import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { ParsedLink, parseLink } from '/@/renderer/features/mubox/lib/links';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Pill } from '/@/shared/components/pill/pill';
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

const NEW_LINE = '\n';

/**
 * Every finished word: a link mubox accepts becomes a chip, anything else stays text. While typing, the
 * last word is not finished until a space or a new line follows it; a paste counts as finished.
 */
const split = (text: string, finished: boolean, known: ParsedLink[]) => {
    const words = text.split(/\s+/);
    const last = finished || /\s$/.test(text) ? '' : (words.pop() ?? '');
    const chips = [...known];
    const left: string[] = [];
    for (const word of words.filter(Boolean)) {
        const link = parseLink(word);
        if (!link) left.push(word);
        else if (!chips.some((chip) => chip.kind === link.kind && chip.id === link.id))
            chips.push(link);
    }
    const rest = [...left, last].filter(Boolean).join(NEW_LINE);
    return { chips, rest };
};

/**
 * The link box and the Check button (Ctrl/Cmd + Enter also checks). Valid links show as chips
 * ("video: <id>", "playlist: <id>") with an x to remove them; `value` is still the plain text mubox
 * checks: one link per line, then whatever text is left.
 */
export const LinkComposer = ({
    addFiles,
    isChecking,
    onChange,
    onCheck,
    status,
    value,
}: LinkComposerProps) => {
    const { t } = useTranslation();
    const [chips, setChips] = useState<ParsedLink[]>([]);
    const [rest, setRest] = useState('');
    const pasted = useRef(false);

    // the page empties the box after Download
    useEffect(() => {
        if (value === '') {
            setChips([]);
            setRest('');
        }
    }, [value]);

    const update = (nextChips: ParsedLink[], nextRest: string) => {
        setChips(nextChips);
        setRest(nextRest);
        onChange(
            [...nextChips.map((chip) => chip.url), nextRest.trim()].filter(Boolean).join(NEW_LINE),
        );
    };

    const handleChange = (text: string) => {
        const next = split(text, pasted.current, chips);
        pasted.current = false;
        update(next.chips, next.rest);
    };

    const handlePaste = () => {
        pasted.current = true;
    };

    const remove = (link: ParsedLink) =>
        update(
            chips.filter((chip) => chip !== link),
            rest,
        );

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) onCheck();
        // Backspace in an empty box takes the last chip away
        if (event.key === 'Backspace' && !event.currentTarget.value && chips.length) {
            remove(chips[chips.length - 1]);
        }
    };

    return (
        <section>
            {chips.length > 0 && (
                <Pill.Group className={styles.linkChips}>
                    {chips.map((chip) => (
                        <Pill
                            key={`${chip.kind}:${chip.id}`}
                            onRemove={() => remove(chip)}
                            removeButtonProps={{
                                'aria-label': t('mubox.downloader.check.removeLink'),
                            }}
                            title={chip.url}
                            withRemoveButton
                        >
                            {chip.kind === 'spotify'
                                ? t('mubox.downloader.spotify.chip', { type: chip.spotifyType })
                                : chip.kind}
                            : {chip.id}
                        </Pill>
                    ))}
                </Pill.Group>
            )}
            <Textarea
                aria-label={t('mubox.downloader.check.label')}
                autosize
                maxRows={12}
                minRows={4}
                onChange={(event) => handleChange(event.currentTarget.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={chips.length ? '' : t('mubox.downloader.check.placeholder')}
                value={rest}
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
