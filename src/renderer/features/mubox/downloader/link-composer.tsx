import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import { isPersonalMix, ParsedLink, parseLink } from '/@/renderer/features/mubox/lib/links';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Pill } from '/@/shared/components/pill/pill';
import { toast } from '/@/shared/components/toast/toast';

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
const PERSONAL_MIX_TOAST = 'personal-mix-toast';

/**
 * Every finished word: a link mubox accepts becomes a chip, anything else stays text. While typing, the
 * last word is not finished until a space or Enter follows it; a paste counts as finished.
 */
const split = (text: string, finished: boolean, known: ParsedLink[]) => {
    const words = text.split(/\s+/);
    const last = finished || /\s$/.test(text) ? '' : (words.pop() ?? '');
    const chips = [...known];
    const left: string[] = [];
    const personalMixes = words.filter(isPersonalMix);
    for (const word of words.filter(Boolean)) {
        const link = parseLink(word);
        if (!link) left.push(word);
        else if (!chips.some((chip) => chip.kind === link.kind && chip.id === link.id))
            chips.push(link);
    }
    // a word that is no link stays in the box, followed by a space when more is being typed after it
    const rest = [...left, last].filter(Boolean).join(' ') + (left.length && !last ? ' ' : '');
    return { chips, personalMixes, rest };
};

/**
 * What a chip says it is: an album link (OLAK5uy_) or album page (MPREb_) is a playlist to mubox, but the person knows
 * it as an album. A Spotify link says which Spotify kind it is (playlist, album or song); a short share link is only
 * a Spotify link until Check follows it.
 */
const kindOf = (chip: ParsedLink) => {
    if (chip.kind === 'spotify') {
        if (!chip.spotifyType) return 'spotifyLink';
        const type = chip.spotifyType;
        return `spotify${type[0].toUpperCase()}${type.slice(1)}`;
    }
    const isAlbum = ['MPREb_', 'OLAK5uy_'].some((prefix) => chip.id.startsWith(prefix));
    return chip.kind === 'playlist' && isAlbum ? 'album' : chip.kind;
};

/**
 * The link box and the Check button. Each link mubox accepts becomes a boxy chip inside the box, with its kind
 * (video, playlist, album, mix or a Spotify kind) and an x; typing goes on after the last chip, and the chips wrap. Space or
 * Enter ends a link, a paste of several links gives several chips, Backspace in an empty box takes the last
 * chip away, Ctrl/Cmd + Enter checks. `value` is still the plain text mubox checks: one link per line, then
 * whatever text is left.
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
    const input = useRef<HTMLInputElement>(null);
    // My Mix links already warned about, so a link left in the box warns once
    const warned = useRef(new Set<string>());

    // the page empties the box after Download
    useEffect(() => {
        if (value === '') {
            setChips([]);
            setRest('');
            warned.current.clear();
        }
    }, [value]);

    const update = (nextChips: ParsedLink[], nextRest: string) => {
        setChips(nextChips);
        setRest(nextRest);
        onChange(
            [...nextChips.map((chip) => chip.url), nextRest.trim()].filter(Boolean).join(NEW_LINE),
        );
    };

    const handleChange = (text: string, finished = false) => {
        const next = split(text, finished || pasted.current, chips);
        pasted.current = false;
        // a My Mix link is built for the signed-in account: only its video (if any) becomes a chip
        const fresh = next.personalMixes.filter((link) => !warned.current.has(link));
        if (fresh.length) {
            fresh.forEach((link) => warned.current.add(link));
            toast.hide(PERSONAL_MIX_TOAST);
            toast.warn({
                id: PERSONAL_MIX_TOAST,
                message: t('mubox.downloader.check.personalMix'),
            });
        }
        update(next.chips, next.rest);
    };

    const remove = (link: ParsedLink) => {
        update(
            chips.filter((chip) => chip !== link),
            rest,
        );
        input.current?.focus();
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            if (event.ctrlKey || event.metaKey) onCheck();
            else handleChange(event.currentTarget.value, true);
        }
        // Backspace in an empty box takes the last chip away
        if (event.key === 'Backspace' && !event.currentTarget.value && chips.length) {
            remove(chips[chips.length - 1]);
        }
    };

    return (
        <section data-tour="downloader-links">
            {/* a click anywhere in the box, between chips too, goes on typing */}
            <div
                className={styles.linkBox}
                onClick={(event) => {
                    if (event.target === event.currentTarget) input.current?.focus();
                }}
            >
                {chips.map((chip) => (
                    <Pill
                        className={styles.linkChip}
                        key={`${chip.kind}:${chip.id}`}
                        onRemove={() => remove(chip)}
                        radius="sm"
                        removeButtonProps={{
                            'aria-label': t('mubox.downloader.check.removeLink'),
                        }}
                        title={chip.url}
                        withRemoveButton
                    >
                        <span className={styles.linkChipKind}>
                            {t(`mubox.downloader.check.kind.${kindOf(chip)}`)}
                        </span>
                        {chip.id}
                    </Pill>
                ))}
                <input
                    aria-label={t('mubox.downloader.check.label')}
                    className={styles.linkInput}
                    onBlur={(event) => handleChange(event.currentTarget.value, true)}
                    onChange={(event) => handleChange(event.currentTarget.value)}
                    onKeyDown={handleKeyDown}
                    onPaste={() => {
                        pasted.current = true;
                    }}
                    placeholder={chips.length ? '' : t('mubox.downloader.check.placeholder')}
                    ref={input}
                    value={rest}
                />
            </div>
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
