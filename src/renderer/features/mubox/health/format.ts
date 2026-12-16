import i18n from 'i18next';

import { CleanupCover, CleanupValue } from '/@/renderer/features/mubox/api/cleanup-api';

const isCover = (value: unknown): value is CleanupCover =>
    !!value && typeof value === 'object' && !Array.isArray(value) && 'sha1' in value;

/** A tag value as text: lists joined, a cover as its size, an album source by its name, nothing as "empty". */
export const formatValue = (value: CleanupValue | { url: string }, field?: string): string => {
    if (value === null || value === undefined || value === '')
        return i18n.t('mubox.cleanup.noValue');
    if (
        field === 'album_source' &&
        typeof value === 'string' &&
        i18n.exists(`mubox.cleanup.albumSources.${value}`)
    ) {
        return i18n.t(`mubox.cleanup.albumSources.${value}`);
    }
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'boolean') return value ? i18n.t('common.yes') : i18n.t('common.no');
    if (isCover(value)) {
        return value.width
            ? i18n.t('mubox.cleanup.cover.size', { height: value.height, width: value.width })
            : i18n.t('mubox.cleanup.fields.cover');
    }
    if (typeof value === 'object') return i18n.t('mubox.cleanup.fields.cover');
    return String(value);
};

export const fieldLabel = (field: string) =>
    i18n.exists(`mubox.cleanup.fields.${field}`) ? i18n.t(`mubox.cleanup.fields.${field}`) : field;

export const sourceLabel = (source: null | string | undefined) =>
    source && i18n.exists(`mubox.cleanup.sourceNames.${source}`)
        ? i18n.t(`mubox.cleanup.sourceNames.${source}`)
        : (source ?? '');

export const sameValue = (a: unknown, b: unknown) =>
    JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const formatDate = (seconds: null | number | undefined) =>
    seconds ? new Date(seconds * 1000).toLocaleString() : '';

/**
 * When a text change can't be seen (a full-width ＃, a space at the end), what changed, in words.
 * Null when the change can be seen.
 */
export const invisibleChange = (before: CleanupValue, after: CleanupValue): null | string => {
    if (typeof before !== 'string' || typeof after !== 'string' || before === after) return null;
    const plain = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim();
    if (plain(before) !== plain(after)) return null;
    if (before.trim() === after) return i18n.t('mubox.cleanup.history.invisible.trimmed');
    if (after.trim() === before) return i18n.t('mubox.cleanup.history.invisible.padded');
    if (before.normalize('NFKC') === after.normalize('NFKC')) {
        const pairs = new Set<string>();
        for (const char of before) {
            const normal = char.normalize('NFKC');
            if (normal !== char && !after.includes(char)) pairs.add(`${char} → ${normal}`);
        }
        for (const char of after) {
            const normal = char.normalize('NFKC');
            if (normal !== char && !before.includes(char)) pairs.add(`${normal} → ${char}`);
        }
        const list = [...pairs].join(', ');
        if (list) return i18n.t('mubox.cleanup.history.invisible.width', { pairs: list });
    }
    return i18n.t('mubox.cleanup.history.invisible.spaces');
};
