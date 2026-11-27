import { useEffect, useRef, useState } from 'react';

import { approach } from '/@/shared/hooks/smooth-value';

/**
 * Follows `target` smoothly: every frame it moves a part of the way there (a lerp), so a value that
 * arrives in steps, like a download's percent, glides instead of jumping.
 *
 * `halfLifeMs` is how long it takes to cover half of what is left. It starts at `target`, so a
 * component that mounts with a value does not animate in.
 */
export const useSmoothValue = (target: number, halfLifeMs = 200) => {
    const [value, setValue] = useState(target);
    const current = useRef(target);

    useEffect(() => {
        let frame = 0;
        let last = performance.now();

        const step = (now: number) => {
            current.current = approach(current.current, target, now - last, halfLifeMs);
            last = now;
            setValue(current.current);

            if (current.current !== target) frame = requestAnimationFrame(step);
        };

        frame = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frame);
    }, [halfLifeMs, target]);

    return value;
};
