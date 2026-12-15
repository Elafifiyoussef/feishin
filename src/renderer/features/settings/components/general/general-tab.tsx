import { memo, useMemo } from 'react';
import { Fragment } from 'react/jsx-runtime';

import { isLocalApp } from '/@/renderer/features/local-library/is-local-app';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import { ApplicationSettings } from '/@/renderer/features/settings/components/general/application-settings';
import { CleanupSettings } from '/@/renderer/features/settings/components/general/cleanup-settings';
import { ControlSettings } from '/@/renderer/features/settings/components/general/control-settings';
import { ExternalLinksSettings } from '/@/renderer/features/settings/components/general/external-links-settings';
import { LocalAppSettings } from '/@/renderer/features/settings/components/general/local-app-settings';
import { LyricSettings } from '/@/renderer/features/settings/components/general/lyric-settings';
import { QueryBuilderSettings } from '/@/renderer/features/settings/components/general/query-builder-settings';
import { ScrobbleSettings } from '/@/renderer/features/settings/components/general/scrobble-settings';
import { SidebarSettings } from '/@/renderer/features/settings/components/general/sidebar-settings';
import { ThemeSettings } from '/@/renderer/features/settings/components/general/theme-settings';
import { useCurrentServer } from '/@/renderer/store';
import { hasFeature } from '/@/shared/api/utils';
import { Divider } from '/@/shared/components/divider/divider';
import { Stack } from '/@/shared/components/stack/stack';
import { ServerFeature } from '/@/shared/types/features-types';

export const GeneralTab = memo(() => {
    const server = useCurrentServer();
    const supportsSmartPlaylists = hasFeature(server, ServerFeature.PLAYLISTS_SMART);
    const { isAdmin: isMuboxAdmin } = useMuboxAccess();

    const sections = useMemo(() => {
        const baseSections = [
            { component: ThemeSettings, key: 'theme' },
            { component: ApplicationSettings, key: 'application' },
            { component: ExternalLinksSettings, key: 'externalLinks' },
            { component: ControlSettings, key: 'control' },
            { component: SidebarSettings, key: 'sidebar' },
            { component: ScrobbleSettings, key: 'scrobble' },
            { component: LyricSettings, key: 'lyrics' },
        ];

        if (isLocalApp) {
            baseSections.splice(2, 0, { component: LocalAppSettings, key: 'localApp' });
        }

        if (isMuboxAdmin) {
            baseSections.push({ component: CleanupSettings, key: 'libraryCleanup' });
        }

        if (supportsSmartPlaylists) {
            baseSections.push({ component: QueryBuilderSettings, key: 'queryBuilder' });
        }

        return baseSections;
    }, [isMuboxAdmin, supportsSmartPlaylists]);

    return (
        <Stack gap="md">
            {sections.map(({ component: Section, key }, index) => (
                <Fragment key={key}>
                    <Section />
                    {index < sections.length - 1 && <Divider />}
                </Fragment>
            ))}
        </Stack>
    );
});
