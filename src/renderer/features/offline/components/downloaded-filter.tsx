import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { isOfflineSupported } from '/@/renderer/features/offline/offline-store';
import { parseCustomFiltersParam, setJsonSearchParam } from '/@/renderer/utils/query-params';
import { runInUrlTransition } from '/@/renderer/utils/url-transition';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

const CUSTOM_KEY = '_custom';

/** `_custom.downloaded` in the URL: the list is answered from the downloads (see api/controller.ts). */
export const useDownloadedFilter = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const custom = useMemo(() => parseCustomFiltersParam(searchParams, CUSTOM_KEY), [searchParams]);
    const downloaded = Boolean(custom?.downloaded);

    const setDownloaded = useCallback(
        (value: boolean) => {
            runInUrlTransition(() => {
                setSearchParams(
                    (prev) => {
                        const current = parseCustomFiltersParam(prev, CUSTOM_KEY) ?? {};
                        const next = { ...current };
                        if (value) next.downloaded = true;
                        else delete next.downloaded;
                        return setJsonSearchParam(
                            prev,
                            CUSTOM_KEY,
                            Object.keys(next).length ? next : null,
                        );
                    },
                    { replace: true },
                );
            });
        },
        [setSearchParams],
    );

    return { downloaded, setDownloaded };
};

/** The "Downloaded" segment control, built like the Favorite filter. Desktop only. */
export const DownloadedFilter = ({ compact }: { compact?: boolean }) => {
    const { t } = useTranslation();
    const { downloaded, setDownloaded } = useDownloadedFilter();

    if (!isOfflineSupported) return null;

    const control = (
        <SegmentedControl
            data={[
                { label: compact ? t('mubox.offline.all') : t('common.none'), value: 'none' },
                {
                    label: compact ? t('mubox.offline.downloadedOnly') : t('common.yes'),
                    value: 'true',
                },
            ]}
            onChange={(value) => setDownloaded(value === 'true')}
            size={compact ? 'xs' : 'sm'}
            value={downloaded ? 'true' : 'none'}
            w={compact ? undefined : '100%'}
        />
    );

    if (compact) return control;

    return (
        <Stack gap="xs" pt="md" px="md">
            <Text size="sm" weight={500}>
                {t('mubox.offline.downloadedOnly')}
            </Text>
            {control}
        </Stack>
    );
};
