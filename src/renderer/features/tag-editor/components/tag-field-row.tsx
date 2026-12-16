import type { TagValue } from '/@/shared/types/tag-editor';

import clsx from 'clsx';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { KnownTag } from '../utils/known-tags';

import { useTagAutocompleteSuggestions } from '../hooks/use-tag-autocomplete-suggestions';
import styles from './tag-field-row.module.css';

import { type TagAutocompleteSource } from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Autocomplete } from '/@/shared/components/autocomplete/autocomplete';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { Table } from '/@/shared/components/table/table';
import { TagsInput } from '/@/shared/components/tags-input/tags-input';
import { Textarea } from '/@/shared/components/textarea/textarea';

interface CustomTagsInputProps {
    autocompleteSource: TagAutocompleteSource;
    customValues: string[];
    disabled: boolean;
    mixedPlaceholder?: string;
    onChange: (value: string[]) => void;
    value: string[];
}

interface StringAutocompleteInputProps {
    autocompleteSource: TagAutocompleteSource;
    customValues: string[];
    disabled: boolean;
    mixedPlaceholder?: string;
    onChange: (value: string) => void;
    value: string;
}

interface TagFieldRowProps {
    autocompleteSource: TagAutocompleteSource;
    customValues: string[];
    hasTagConfig: boolean;
    isDirty?: boolean;
    isMixed: boolean;
    isMultiValue: boolean;
    isRemoved: boolean;
    meta: KnownTag;
    mixedPlaceholder?: string;
    onChange: (value: TagValue) => void;
    onRemove: () => void;
    onReset: () => void;
    onRevert: () => void;
    tagKey: string;
    value: TagValue;
}

const useSuggestionData = (
    autocompleteSource: TagAutocompleteSource,
    customValues: string[],
    searchValue: string,
) => {
    const { groups, isLoading } = useTagAutocompleteSuggestions({
        customValues,
        search: searchValue,
        source: autocompleteSource,
    });

    return { data: groups, isLoading };
};

// the chips are Mantine's own; this is how to find one under the mouse
const PILL_SELECTOR = '.mantine-TagsInput-pill';

const CustomTagsInput = ({
    autocompleteSource,
    customValues,
    disabled,
    mixedPlaceholder,
    onChange,
    value,
}: CustomTagsInputProps) => {
    const [searchValue, setSearchValue] = useState('');
    const { data, isLoading } = useSuggestionData(autocompleteSource, customValues, searchValue);
    // where the chip being edited goes back to, so an edit keeps its place in the list
    const editIndex = useRef<null | number>(null);

    const handleChange = (next: string[]) => {
        const index = editIndex.current;
        editIndex.current = null;

        // the edited text comes back as the last chip: move it to where it was
        if (index !== null && next.length === value.length + 1) {
            const rest = next.slice(0, -1);
            rest.splice(Math.min(index, rest.length), 0, next[next.length - 1]);
            onChange(rest);
            return;
        }

        onChange(next);
    };

    const handleSearchChange = (next: string) => {
        setSearchValue(next);
        // an emptied field ends the edit (after the commit that may be on its way)
        if (!next) {
            setTimeout(() => {
                editIndex.current = null;
            });
        }
    };

    /** Click a chip's text to edit it: the text moves into the field, where it can be changed or copied. */
    const handleEdit = (event: React.MouseEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement;
        const pill = target.closest(PILL_SELECTOR);

        // not on a chip or its remove button, or another edit is still open
        if (disabled || !pill || target.closest('button') || searchValue) return;

        const pills = Array.from(event.currentTarget.querySelectorAll(PILL_SELECTOR));
        const index = pills.indexOf(pill);
        if (index < 0 || index >= value.length) return;

        const text = value[index];
        const input = event.currentTarget.querySelector('input');

        editIndex.current = index;
        setSearchValue(text);
        onChange(value.filter((_, i) => i !== index));

        requestAnimationFrame(() => {
            input?.focus();
            input?.setSelectionRange(text.length, text.length);
        });
    };

    return (
        <div className={styles.wrapPills} onClick={handleEdit}>
            <TagsInput
                clearable
                data={data}
                disabled={disabled}
                loading={isLoading}
                onChange={handleChange}
                onSearchChange={handleSearchChange}
                placeholder={mixedPlaceholder}
                searchValue={searchValue}
                size="sm"
                splitChars={[]}
                value={value}
            />
        </div>
    );
};

const StringAutocompleteInput = ({
    autocompleteSource,
    customValues,
    disabled,
    mixedPlaceholder,
    onChange,
    value,
}: StringAutocompleteInputProps) => {
    const { data, isLoading } = useSuggestionData(autocompleteSource, customValues, value);

    return (
        <Autocomplete
            data={data}
            disabled={disabled}
            limit={100}
            loading={isLoading}
            onChange={onChange}
            placeholder={mixedPlaceholder}
            size="sm"
            value={value}
        />
    );
};

interface WrappingTextInputProps {
    disabled: boolean;
    onChange: (value: string) => void;
    placeholder?: string;
    value: string;
}

/**
 * A one-line value in a box that grows onto more lines when the value is long, so a long title or
 * description never runs past the window. Enter adds no line break.
 */
const WrappingTextInput = ({ disabled, onChange, placeholder, value }: WrappingTextInputProps) => (
    <Textarea
        autosize
        disabled={disabled}
        maxRows={6}
        minRows={1}
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
        }}
        placeholder={placeholder}
        size="sm"
        value={value}
    />
);

export const TagFieldRow = ({
    autocompleteSource,
    customValues,
    hasTagConfig,
    isDirty,
    isMixed,
    isMultiValue,
    isRemoved,
    meta,
    mixedPlaceholder,
    onChange,
    onRemove,
    onReset,
    onRevert,
    tagKey,
    value,
}: TagFieldRowProps) => {
    const { t } = useTranslation();
    const stringValue = Array.isArray(value) ? value.join('; ') : value;
    const useStringAutocomplete =
        !isMultiValue && meta.type === 'string' && tagKey !== 'lyrics' && hasTagConfig;

    return (
        <Table.Tr
            className={clsx({
                [styles.removedRow]: isRemoved,
            })}
            data-field-key={tagKey}
            key={tagKey}
        >
            <Table.Th className={clsx({ [styles.dirtyLabel]: isDirty })}>{meta.tagName}</Table.Th>
            <Table.Td>
                {isMultiValue && tagKey !== 'lyrics' ? (
                    <CustomTagsInput
                        autocompleteSource={autocompleteSource}
                        customValues={customValues}
                        disabled={isRemoved}
                        mixedPlaceholder={mixedPlaceholder}
                        onChange={onChange}
                        value={Array.isArray(value) ? value : value ? [value] : []}
                    />
                ) : meta.type === 'textarea' ? (
                    <Textarea
                        autosize
                        disabled={isRemoved}
                        maxRows={6}
                        minRows={2}
                        onChange={(e) => onChange(e.currentTarget.value)}
                        placeholder={mixedPlaceholder}
                        size="sm"
                        value={Array.isArray(value) ? value.join('\n\n') : value}
                    />
                ) : meta.type === 'number' ? (
                    <NumberInput
                        disabled={isRemoved}
                        onChange={(v) => onChange(v === undefined ? '' : String(v))}
                        placeholder={mixedPlaceholder}
                        size="sm"
                        value={
                            isMixed || value === '' || Array.isArray(value)
                                ? undefined
                                : Number(value)
                        }
                    />
                ) : meta.type === 'boolean' ? (
                    <Checkbox
                        checked={!isMixed && value === '1'}
                        disabled={isRemoved}
                        indeterminate={isMixed}
                        onChange={(e) => onChange(e.currentTarget.checked ? '1' : '0')}
                        size="sm"
                    />
                ) : useStringAutocomplete ? (
                    <StringAutocompleteInput
                        autocompleteSource={autocompleteSource}
                        customValues={customValues}
                        disabled={isRemoved}
                        mixedPlaceholder={mixedPlaceholder}
                        onChange={onChange}
                        value={stringValue}
                    />
                ) : (
                    <WrappingTextInput
                        disabled={isRemoved}
                        onChange={onChange}
                        placeholder={mixedPlaceholder}
                        value={stringValue}
                    />
                )}
            </Table.Td>
            <Table.Td className={styles.removeCell}>
                <ActionIcon
                    aria-label={isRemoved || isDirty ? t('common.undo') : t('common.delete')}
                    className={clsx(styles.removeButton, {
                        [styles.removeButtonVisible]: isRemoved || isDirty,
                    })}
                    icon={isRemoved || isDirty ? 'undo' : 'x'}
                    iconProps={{
                        color: isRemoved || isDirty ? 'default' : 'error',
                        size: 'lg',
                    }}
                    onClick={isRemoved ? onReset : isDirty ? onRevert : onRemove}
                    size="sm"
                    tooltip={{
                        label: isRemoved || isDirty ? t('common.undo') : t('common.delete'),
                        openDelay: 0,
                    }}
                    variant="subtle"
                />
            </Table.Td>
        </Table.Tr>
    );
};
