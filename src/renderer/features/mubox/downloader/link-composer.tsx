import { KeyboardEvent, MouseEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import {
    isInvalidChip,
    LinkChip,
    linksText,
    useDownloaderStore,
} from '/@/renderer/features/mubox/downloader/downloader-state.store';
import { isPersonalMix, ParsedLink, parseLink } from '/@/renderer/features/mubox/lib/links';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Pill } from '/@/shared/components/pill/pill';
import { toast } from '/@/shared/components/toast/toast';

interface LinkComposerProps {
    /** the local app: "Add files..." copies audio files from this PC into the library */
    addFiles?: { isAdding: boolean; onAdd: () => void };
    isChecking: boolean;
    onCheck: () => void;
    status: string;
}

const PERSONAL_MIX_TOAST = 'personal-mix-toast';

/** The same link as a chip already in the box. */
const sameLink = (chip: LinkChip, link: ParsedLink) =>
    !isInvalidChip(chip) && chip.kind === link.kind && chip.id === link.id;

/** What a chip holds as text, to edit it. */
const chipText = (chip: LinkChip) => (isInvalidChip(chip) ? chip.text : chip.url);

/**
 * Every finished word: a link mubox accepts becomes a chip, anything else stays text. While typing, the
 * last word is not finished until a space or Enter follows it; a paste counts as finished.
 */
const split = (text: string, finished: boolean, known: LinkChip[]) => {
    const words = text.split(/\s+/);
    const last = finished || /\s$/.test(text) ? '' : (words.pop() ?? '');
    const chips = [...known];
    const left: string[] = [];
    const personalMixes = words.filter(isPersonalMix);
    for (const word of words.filter(Boolean)) {
        const link = parseLink(word);
        if (!link) left.push(word);
        else if (!chips.some((chip) => sameLink(chip, link))) chips.push(link);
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
const kindOf = (chip: LinkChip) => {
    if (isInvalidChip(chip)) return 'invalid';
    if (chip.kind === 'spotify') {
        if (!chip.spotifyType) return 'spotifyLink';
        const type = chip.spotifyType;
        return `spotify${type[0].toUpperCase()}${type.slice(1)}`;
    }
    const isAlbum = ['MPREb_', 'OLAK5uy_'].some((prefix) => chip.id.startsWith(prefix));
    return chip.kind === 'playlist' && isAlbum ? 'album' : chip.kind;
};

/**
 * The link box, with Add files (the local app) and Find songs inside it at its bottom right. Each link mubox accepts becomes a boxy chip inside the box, with its kind
 * (video, playlist, album, mix or a Spotify kind) and an x; typing goes on after the last chip, and the chips wrap. Space or
 * Enter ends a link, a paste of several links gives several chips, Backspace in an empty box takes the last
 * chip away, Ctrl/Cmd + Enter checks. A double-click on a chip turns it back into text in its place: Enter or
 * leaving it makes chips of it again (what is no link stays a chip marked as such, never checked), Escape keeps the
 * chip as it was. The chips and text live in the Downloader's store (downloader-state.store), so they are still
 * there after a visit to another page; the plain text mubox checks is linksText of them.
 */
export const LinkComposer = ({ addFiles, isChecking, onCheck, status }: LinkComposerProps) => {
    const { t } = useTranslation();
    const chips = useDownloaderStore((state) => state.chips);
    const rest = useDownloaderStore((state) => state.rest);
    const update = useDownloaderStore((state) => state.setLinks);
    const value = linksText(chips, rest);
    const pasted = useRef(false);
    const input = useRef<HTMLInputElement>(null);
    // My Mix links already warned about, so a link left in the box warns once
    const warned = useRef(new Set<string>());
    // the chip being edited (its place in the box) and its text; the ref also stops a second finish
    const [editing, setEditing] = useState<null | number>(null);
    const [draft, setDraft] = useState('');
    const editingRef = useRef<null | number>(null);

    // an empty box (after Download, or every chip taken away) warns again about a My Mix link pasted anew
    useEffect(() => {
        if (chips.length === 0 && rest === '') warned.current.clear();
    }, [chips.length, rest]);

    // the box was emptied while a chip was being edited (Download): there is nothing left to edit
    useEffect(() => {
        if (editing !== null && editing >= chips.length) {
            editingRef.current = null;
            setEditing(null);
        }
    }, [chips.length, editing]);

    // a My Mix link is built for the signed-in account: only its video (if any) becomes a chip
    const warnPersonalMixes = (links: string[]) => {
        const fresh = links.filter((link) => !warned.current.has(link));
        if (!fresh.length) return;
        fresh.forEach((link) => warned.current.add(link));
        toast.hide(PERSONAL_MIX_TOAST);
        toast.warn({
            id: PERSONAL_MIX_TOAST,
            message: t('mubox.downloader.check.personalMix'),
        });
    };

    const handleChange = (text: string, finished = false) => {
        const next = split(text, finished || pasted.current, chips);
        pasted.current = false;
        warnPersonalMixes(next.personalMixes);
        update(next.chips, next.rest);
    };

    const startEdit = (index: number) => {
        editingRef.current = index;
        setEditing(index);
        setDraft(chipText(chips[index]));
    };

    /**
     * Enter or leaving the text: chips of it in the edited chip's place (none when it was emptied). Escape: the chip
     * as it was. Leaving the text (a click elsewhere) leaves the focus where it went.
     */
    const finishEdit = (keep: boolean, refocus = true) => {
        const index = editingRef.current;
        if (index === null) return;
        editingRef.current = null;
        setEditing(null);
        if (keep) {
            const words = draft.split(/\s+/).filter(Boolean);
            const others = chips.filter((_, i) => i !== index);
            const made: LinkChip[] = [];
            for (const word of words) {
                const link = parseLink(word);
                if (!link) made.push({ invalid: true, text: word });
                else if (![...others, ...made].some((chip) => sameLink(chip, link)))
                    made.push(link);
            }
            warnPersonalMixes(words.filter(isPersonalMix));
            update([...chips.slice(0, index), ...made, ...chips.slice(index + 1)], rest);
        }
        if (refocus) input.current?.focus();
    };

    const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            finishEdit(true);
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            finishEdit(false);
        }
    };

    const remove = (link: LinkChip) => {
        update(
            chips.filter((chip) => chip !== link),
            rest,
        );
        input.current?.focus();
    };

    const focusTyping = (event: MouseEvent<HTMLDivElement>) => {
        if (event.target === event.currentTarget) input.current?.focus();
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
        <section className={styles.composer} data-tour="downloader-links">
            {/* a click anywhere in the box, between chips too, goes on typing */}
            <div className={styles.composerBox} onClick={focusTyping}>
                <div className={styles.linkBox} onClick={focusTyping}>
                    {chips.map((chip, index) =>
                        index === editing ? (
                            <input
                                aria-label={t('mubox.downloader.check.editLink')}
                                autoFocus
                                className={styles.linkChipEdit}
                                key="editing"
                                onBlur={() => finishEdit(true, false)}
                                onChange={(event) => setDraft(event.currentTarget.value)}
                                onKeyDown={handleEditKeyDown}
                                value={draft}
                            />
                        ) : (
                            <Pill
                                className={styles.linkChip}
                                data-invalid={isInvalidChip(chip) || undefined}
                                key={
                                    isInvalidChip(chip)
                                        ? `invalid:${index}`
                                        : `${chip.kind}:${chip.id}`
                                }
                                onDoubleClick={() => startEdit(index)}
                                onRemove={() => remove(chip)}
                                radius="sm"
                                removeButtonProps={{
                                    'aria-label': t('mubox.downloader.check.removeLink'),
                                }}
                                title={
                                    isInvalidChip(chip)
                                        ? t('mubox.downloader.check.invalidLink')
                                        : `${chip.url}\n${t('mubox.downloader.check.editHint')}`
                                }
                                withRemoveButton
                            >
                                <span className={styles.linkChipKind}>
                                    {t(`mubox.downloader.check.kind.${kindOf(chip)}`)}
                                </span>
                                {isInvalidChip(chip) ? chip.text : chip.id}
                            </Pill>
                        ),
                    )}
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
                {/* the buttons sit in the box, at its bottom right: one block with it */}
                <div className={styles.composerButtons}>
                    {addFiles && (
                        <Button
                            aria-label={t('mubox.addFiles.hint')}
                            loading={addFiles.isAdding}
                            onClick={addFiles.onAdd}
                            tooltip={{ label: t('mubox.addFiles.hint') }}
                            variant="default"
                        >
                            <Icon icon="paperclip" />
                        </Button>
                    )}
                    <Button
                        aria-label={t('mubox.downloader.check.button')}
                        disabled={!value.trim()}
                        loading={isChecking}
                        onClick={onCheck}
                        tooltip={{ label: t('mubox.downloader.check.button') }}
                        variant="filled"
                    >
                        <Icon icon="search" />
                    </Button>
                </div>
            </div>
            {/* only a status (searching, how many links were ok): no hint line under the box */}
            {status && (
                <span aria-live="polite" className={styles.hint}>
                    {status}
                </span>
            )}
        </section>
    );
};
