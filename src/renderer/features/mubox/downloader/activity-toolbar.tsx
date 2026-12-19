import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './downloader.module.css';

import {
    ListName,
    useDownloaderViewStore,
} from '/@/renderer/features/mubox/downloader/downloader-view.store';
import { ItemStatus, SortKey } from '/@/renderer/features/mubox/lib/activity-items';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { AppIconSelection, Icon } from '/@/shared/components/icon/icon';

/** One action of the toolbar's ⋮ menu (Cancel all, Retry all, Clear all). */
export interface ToolbarAction {
    danger?: boolean;
    /** opens this address (YouTube) instead of running onClick */
    href?: string;
    icon: AppIconSelection;
    key: string;
    label: string;
    onClick: () => void;
}

/** The items of a ⋮ menu; one with an address opens it (on YouTube) like a link. */
export const MenuItems = ({ actions }: { actions: ToolbarAction[] }) => (
    <>
        {actions.map((action) => {
            const icon = <Icon color={action.danger ? 'error' : undefined} icon={action.icon} />;
            return action.href ? (
                <DropdownMenu.Item
                    component="a"
                    href={action.href}
                    key={action.key}
                    leftSection={icon}
                    rel="noopener noreferrer"
                    target="_blank"
                >
                    {action.label}
                </DropdownMenu.Item>
            ) : (
                <DropdownMenu.Item
                    isDanger={action.danger}
                    key={action.key}
                    leftSection={icon}
                    onClick={action.onClick}
                >
                    {action.label}
                </DropdownMenu.Item>
            );
        })}
    </>
);

const SORTS: SortKey[] = ['newest', 'oldest', 'name', 'artist', 'source', 'status'];
const STATUSES: ItemStatus[] = ['found', 'progress', 'failed', 'check'];

/**
 * The bar over Activity and Recently downloaded: on the left an optional mark (the batch ring) and the order;
 * on the right cards or rows, the filter, the ⋮ menu for the whole list and, last, an optional button
 * (`trailing`: Download, for the found songs that are picked). Activity filters by status, Recently downloaded by
 * album or playlist (`sources`), and only Activity sorts by status.
 */
export const ActivityToolbar = ({
    actions,
    lead,
    list,
    sources = [],
    trailing,
}: {
    actions: ToolbarAction[];
    lead?: ReactNode;
    list: ListName;
    sources?: string[];
    trailing?: ReactNode;
}) => {
    const { t } = useTranslation();
    const view = useDownloaderViewStore((state) => state[list]);
    const setView = useDownloaderViewStore((state) => state.setView);
    const sorts = list === 'activity' ? SORTS : SORTS.filter((key) => key !== 'status');
    const filtered = list === 'activity' ? view.statuses.length > 0 : view.sources.length > 0;

    const toggle = <T,>(values: T[], value: T) =>
        values.includes(value) ? values.filter((v) => v !== value) : [...values, value];

    return (
        <div className={styles.toolbar}>
            <div className={styles.toolbarSide}>
                {lead}
                <DropdownMenu position="bottom-start">
                    <DropdownMenu.Target>
                        <ActionIcon
                            aria-label={t('mubox.downloader.toolbar.sort')}
                            icon="sort"
                            title={t('mubox.downloader.toolbar.sort')}
                            variant="default"
                        />
                    </DropdownMenu.Target>
                    <DropdownMenu.Dropdown>
                        {sorts.map((key) => (
                            <DropdownMenu.Item
                                isSelected={view.sort === key}
                                key={key}
                                onClick={() => setView(list, { sort: key })}
                            >
                                {t(`mubox.downloader.toolbar.sortBy.${key}`)}
                            </DropdownMenu.Item>
                        ))}
                    </DropdownMenu.Dropdown>
                </DropdownMenu>
            </div>
            <div className={styles.toolbarSide}>
                <ActionIcon
                    aria-label={t(
                        view.view === 'grid'
                            ? 'mubox.downloader.toolbar.showList'
                            : 'mubox.downloader.toolbar.showGrid',
                    )}
                    icon={view.view === 'grid' ? 'layoutList' : 'layoutGrid'}
                    onClick={() => setView(list, { view: view.view === 'grid' ? 'list' : 'grid' })}
                    tooltip={{
                        label: t(
                            view.view === 'grid'
                                ? 'mubox.downloader.toolbar.showList'
                                : 'mubox.downloader.toolbar.showGrid',
                        ),
                    }}
                    variant="default"
                />
                <DropdownMenu closeOnItemClick={false} position="bottom-end">
                    <DropdownMenu.Target>
                        <ActionIcon
                            aria-label={t('mubox.downloader.toolbar.filter')}
                            data-active={filtered || undefined}
                            icon="filter"
                            title={t('mubox.downloader.toolbar.filter')}
                            variant={filtered ? 'filled' : 'default'}
                        />
                    </DropdownMenu.Target>
                    <DropdownMenu.Dropdown>
                        {list === 'activity'
                            ? STATUSES.map((status) => (
                                  <DropdownMenu.Item
                                      isSelected={view.statuses.includes(status)}
                                      key={status}
                                      onClick={() =>
                                          setView(list, {
                                              statuses: toggle(view.statuses, status),
                                          })
                                      }
                                  >
                                      {t(`mubox.downloader.toolbar.status.${status}`)}
                                  </DropdownMenu.Item>
                              ))
                            : sources.map((source) => (
                                  <DropdownMenu.Item
                                      isSelected={view.sources.includes(source)}
                                      key={source || '-'}
                                      onClick={() =>
                                          setView(list, { sources: toggle(view.sources, source) })
                                      }
                                  >
                                      {source || t('mubox.downloader.toolbar.noSource')}
                                  </DropdownMenu.Item>
                              ))}
                        {filtered && (
                            <>
                                <DropdownMenu.Divider />
                                <DropdownMenu.Item
                                    leftSection={<Icon icon="x" />}
                                    onClick={() => setView(list, { sources: [], statuses: [] })}
                                >
                                    {t('mubox.downloader.toolbar.showAll')}
                                </DropdownMenu.Item>
                            </>
                        )}
                    </DropdownMenu.Dropdown>
                </DropdownMenu>
                {actions.length > 0 && (
                    <DropdownMenu position="bottom-end">
                        <DropdownMenu.Target>
                            <ActionIcon
                                aria-label={t('mubox.downloader.toolbar.more')}
                                icon="ellipsisVertical"
                                title={t('mubox.downloader.toolbar.more')}
                                variant="default"
                            />
                        </DropdownMenu.Target>
                        <DropdownMenu.Dropdown>
                            <MenuItems actions={actions} />
                        </DropdownMenu.Dropdown>
                    </DropdownMenu>
                )}
                {trailing}
            </div>
        </div>
    );
};
