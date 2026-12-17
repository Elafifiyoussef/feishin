import clsx from 'clsx';
import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import { CleanupCover } from '/@/renderer/features/mubox/api/cleanup-api';
import { fieldLabel } from '/@/renderer/features/mubox/health/format';
import { LongArrow } from '/@/renderer/features/mubox/health/long-arrow';
import { useMuboxCoverSrc } from '/@/renderer/features/mubox/hooks/use-mubox-cover';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Icon } from '/@/shared/components/icon/icon';
import { Table } from '/@/shared/components/table/table';

/** The arrow at the end of a card's head that hides the card's details or shows them again. */
export const CollapseButton = ({ onToggle, open }: { onToggle: () => void; open: boolean }) => {
    const { t } = useTranslation();
    const label = open ? t('mubox.cleanup.card.collapse') : t('mubox.cleanup.card.expand');
    return (
        <ActionIcon
            aria-expanded={open}
            aria-label={label}
            icon={open ? 'arrowUpS' : 'arrowDownS'}
            onClick={onToggle}
            tooltip={{ label }}
            variant="subtle"
        />
    );
};

/**
 * A value as text, in a box like a list beside it. Shows in full on hover. A note (such as where it
 * came from) goes after it in the box, smaller and muted.
 */
export const ValueBox = ({
    note,
    undone,
    value,
}: {
    note?: string;
    undone?: boolean;
    value: string;
}) => (
    <span className={styles.currentText}>
        <span className={clsx(styles.valueText, undone && styles.undone)} title={value}>
            {value}
        </span>
        {note && (
            <span className={styles.optionMeta} title={note}>
                {note}
            </span>
        )}
    </span>
);

interface ChangeRowProps {
    /** What the song had (or has now): text goes in a box, anything else as it is. */
    current: ReactNode;
    field: string;
    label?: string;
    suggestion: ReactNode;
}

/** One change on one line: the field, then the value before, an arrow and the value after. */
export const ChangeRow = ({ current, field, label, suggestion }: ChangeRowProps) => (
    <Table.Tr>
        <Table.Td className={styles.fieldCell}>{label ?? fieldLabel(field)}</Table.Td>
        <Table.Td>
            <div className={styles.changeLine}>
                <span className={styles.current}>
                    {typeof current === 'string' ? <ValueBox value={current} /> : current}
                </span>
                <LongArrow />
                {suggestion}
            </div>
        </Table.Td>
    </Table.Tr>
);

/** The rows of a card, in the same plain table as the hotkeys in Settings. */
export const ChangeTable = ({ children }: { children: ReactNode }) => (
    <Table className={styles.changes} highlightOnHover={false} withColumnBorders withRowBorders>
        <Table.Tbody>{children}</Table.Tbody>
    </Table>
);

/**
 * A cover as a thumbnail and its size. The song's cover file is only the one it has now, so a cover
 * that isn't on the song any more (live false) shows as an empty box with its size.
 */
export const CoverThumb = ({
    cover,
    live = true,
    note,
    undone,
    videoId,
}: {
    cover: CleanupCover | null;
    live?: boolean;
    note?: string;
    undone?: boolean;
    videoId: string;
}) => {
    const { t } = useTranslation();
    const { failed, src } = useMuboxCoverSrc(videoId);
    return (
        <span className={styles.thumb}>
            {live && cover && !failed && src ? (
                <img alt="" decoding="async" loading="lazy" src={src} />
            ) : (
                <span className={styles.thumbEmpty}>
                    <Icon color="muted" icon="emptySongImage" size="lg" />
                </span>
            )}
            <span className={clsx(styles.thumbText, undone && styles.undone)}>
                {cover?.width
                    ? t('mubox.cleanup.cover.size', { height: cover.height, width: cover.width })
                    : t('mubox.cleanup.cover.none')}
            </span>
            {note && (
                <span className={styles.optionMeta} title={note}>
                    {note}
                </span>
            )}
        </span>
    );
};
