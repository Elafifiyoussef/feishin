import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

import { cleanupQueries } from '/@/renderer/features/mubox/api/cleanup-api';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';

export interface ShownName {
    /** The name to show. */
    main: string;
    /** The romanized name to show beside it in small grey text ("both"), or null. */
    sub: null | string;
}

/**
 * Names in other scripts (Settings > Library cleanup > Names in other scripts): the original, the
 * romanized name found by the cleanup, or the original with the romanized one beside it.
 */
export const useNameDisplay = () => {
    const { isSupported } = useMuboxAccess();
    const { data } = useQuery({ ...cleanupQueries.names(), enabled: isSupported });

    return useCallback(
        (kind: 'album' | 'artist' | 'title', original: null | string | undefined): ShownName => {
            const name = original ?? '';
            const romanized = name ? data?.[kind]?.[name] : undefined;
            if (!romanized || romanized === name || !data || data.display === 'original') {
                return { main: name, sub: null };
            }
            if (data.display === 'romanized') return { main: romanized, sub: null };
            return { main: name, sub: romanized };
        },
        [data],
    );
};
