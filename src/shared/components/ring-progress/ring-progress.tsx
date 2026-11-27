import type { RingProgressProps as MantineRingProgressProps } from '@mantine/core';

import { RingProgress as MantineRingProgress } from '@mantine/core';

export interface RingProgressProps extends Omit<MantineRingProgressProps, 'sections'> {
    /** 0 to 100 */
    value: number;
}

/** A circle that fills as `value` goes up: a download, in the space of an icon. */
export const RingProgress = ({
    size = 16,
    thickness = 2.5,
    value,
    ...props
}: RingProgressProps) => {
    return (
        <MantineRingProgress
            rootColor="var(--theme-colors-border)"
            roundCaps
            sections={[{ color: 'var(--theme-colors-primary-filled)', value }]}
            size={size}
            thickness={thickness}
            {...props}
        />
    );
};
