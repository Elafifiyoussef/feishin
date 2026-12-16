import clsx from 'clsx';
import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './health.module.css';

import { CleanupCover } from '/@/renderer/features/mubox/api/cleanup-api';
import { fieldLabel } from '/@/renderer/features/mubox/health/format';
import { LongArrow } from '/@/renderer/features/mubox/health/long-arrow';
import { useMuboxCoverSrc } from '/@/renderer/features/mubox/hooks/use-mubox-cover';
import { Icon } from '/@/shared/components/icon/icon';
import { Table } from '/@/shared/components/table/table';

/** A value as text, in a box like a list beside it. Shows in full on hover. */
export const ValueBox = ({ undone, value }: { undone?: boolean; value: string }) => (
    <span className={clsx(styles.currentText, undone && styles.undone)} title={value}>
        {value}
    </span>
);

interface ChangeRowProps {
    /** What the song had (or has now): text goes in a box, anything else as it is. */
    current: ReactNode;
    /** A last cell after the change, such as where it came from and an Undo button. */
    extra?: ReactNode;
    field: string;
    label?: string;
    suggestion: ReactNode;
}

/** One change on one line: the field, then the value before, an arrow and the value after. */
export const ChangeRow = ({ current, extra, field, label, suggestion }: ChangeRowProps) => (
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
        {extra !== undefined && <Table.Td className={styles.extraCell}>{extra}</Table.Td>}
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
    undone,
    videoId,
}: {
    cover: CleanupCover | null;
    live?: boolean;
    undone?: boolean;
    videoId: string;
}) => {
    const { t } = useTranslation();
    const { failed, src } = useMuboxCoverSrc(videoId);
    return (
        <span className={styles.thumb}>
            {live && cover && !failed && src ? (
                <img alt="" src={src} />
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
        </span>
    );
};
