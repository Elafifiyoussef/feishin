import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';

import {
    cleanupKeys,
    cleanupQueries,
    startDailyCleanup,
} from '/@/renderer/features/mubox/api/cleanup-api';
import { muboxNavItems } from '/@/renderer/features/mubox/components/mubox-nav-items';
import { useMuboxAccess } from '/@/renderer/features/mubox/hooks/use-mubox-access';
import { useMuboxServerProbe } from '/@/renderer/features/mubox/hooks/use-mubox-probe';
import '/@/renderer/features/mubox/i18n/register';
import { CollapsedSidebarItem } from '/@/renderer/features/sidebar/components/collapsed-sidebar-item';
import { SidebarItem } from '/@/renderer/features/sidebar/components/sidebar-item';
import { Accordion } from '/@/shared/components/accordion/accordion';
import { Badge } from '/@/shared/components/badge/badge';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Text } from '/@/shared/components/text/text';

const useVisibleMuboxItems = () => {
    const { isAdmin, isSupported } = useMuboxAccess();

    if (!isSupported) return [];
    return muboxNavItems.filter((item) => !item.adminOnly || isAdmin);
};

// once per app start, whichever sidebar mounts first
let dailyCleanupAsked = false;

/**
 * The library cleanup's daily run starts here, in the background, once per app start (the backend
 * skips it when it is off or already ran today), and the Library Health entry shows how many things
 * wait for a look.
 */
const useCleanupAttention = (isAdmin: boolean) => {
    const queryClient = useQueryClient();
    const { data } = useQuery({
        ...cleanupQueries.summary(),
        enabled: isAdmin,
        refetchInterval: (query) => (query.state.data?.status.running ? 2000 : 5 * 60_000),
    });

    useEffect(() => {
        if (!isAdmin || dailyCleanupAsked) return;
        dailyCleanupAsked = true;
        startDailyCleanup()
            .then(() => queryClient.invalidateQueries({ queryKey: cleanupKeys.summary() }))
            .catch(() => {
                // an older backend without the cleanup: nothing to start
            });
    }, [isAdmin, queryClient]);

    return data?.attention ?? 0;
};

interface MuboxSidebarSectionProps {
    /** `collapsed` renders the icon rail entries used by the collapsed sidebar. */
    variant?: 'collapsed' | 'expanded';
}

/**
 * Self-contained mubox navigation. In `expanded` form it is an Accordion.Item, so it must be mounted
 * inside the sidebar's Accordion. Renders nothing unless the current user may see at least one
 * mubox page, so upstream sidebars can mount it unconditionally.
 */
export const MuboxSidebarSection = ({ variant = 'expanded' }: MuboxSidebarSectionProps) => {
    const { t } = useTranslation();
    const items = useVisibleMuboxItems();
    const attention = useCleanupAttention(items.some((item) => item.id === 'health'));
    // servers saved before the connect flow have no mubox address yet: find it (desktop app)
    useMuboxServerProbe();
    // the mubox pages talk to the server: grey them out while it cannot be reached

    if (items.length === 0) return null;

    if (variant === 'collapsed') {
        return (
            <>
                {items.map((item) => (
                    <CollapsedSidebarItem
                        activeIcon={<Icon color="primary" icon={item.icon} size="2xl" />}
                        component={NavLink}
                        icon={<Icon color="muted" icon={item.icon} size="2xl" />}
                        key={item.id}
                        label={t(item.labelKey)}
                        route={item.to}
                        to={item.to}
                    />
                ))}
            </>
        );
    }

    return (
        <Accordion.Item value="mubox">
            <Accordion.Control>
                <Text fw={500} variant="secondary">
                    {t('mubox.nav.title')}
                </Text>
            </Accordion.Control>
            <Accordion.Panel>
                {items.map((item) => (
                    <SidebarItem key={item.id} to={item.to}>
                        <Group gap="md">
                            <Icon icon={item.icon} />
                            {t(item.labelKey)}
                            {item.id === 'health' && attention > 0 && (
                                <Badge size="sm">{attention}</Badge>
                            )}
                        </Group>
                    </SidebarItem>
                ))}
            </Accordion.Panel>
        </Accordion.Item>
    );
};
