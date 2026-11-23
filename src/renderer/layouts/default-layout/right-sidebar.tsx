import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { forwardRef, Ref } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './right-sidebar.module.css';

import { NowPlayingPanel } from '/@/renderer/features/now-playing/components/now-playing-panel';
import {
    SidebarPlayQueue,
    useSidebarPanels,
} from '/@/renderer/features/now-playing/components/sidebar-play-queue';
import { ResizeHandle } from '/@/renderer/features/shared/components/resize-handle';
import {
    useAppStore,
    useAppStoreActions,
    useSideQueueLayout,
    useSideQueueType,
} from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';

// const queueDrawerVariants: Variants = {
//     closed: (windowBarStyle) => ({
//         height:
//             windowBarStyle === Platform.WINDOWS || Platform.MACOS
//                 ? 'calc(100vh - 205px)'
//                 : 'calc(100vh - 175px)',
//         position: 'absolute',
//         right: 0,
//         top: '75px',
//         transition: {
//             duration: 0.4,
//             ease: 'anticipate',
//         },
//         width: '450px',
//         x: '50vw',
//     }),
//     open: (windowBarStyle) => ({
//         boxShadow: '0px 0px 10px 0px rgba(0, 0, 0, 0.8)',
//         height:
//             windowBarStyle === Platform.WINDOWS || Platform.MACOS
//                 ? 'calc(100vh - 205px)'
//                 : 'calc(100vh - 175px)',
//         position: 'absolute',
//         right: '20px',
//         top: '75px',
//         transition: {
//             damping: 10,
//             delay: 0,
//             duration: 0.4,
//             ease: 'anticipate',
//             mass: 0.5,
//         },
//         width: '450px',
//         x: 0,
//         zIndex: 120,
//     }),
// };

interface RightSidebarProps {
    isResizing: boolean;
    startResizing: (direction: 'left' | 'right' | 'top', mouseEvent?: MouseEvent) => void;
}

export const RightSidebar = forwardRef(
    (
        { isResizing: isResizingRight, startResizing }: RightSidebarProps,
        ref: Ref<HTMLDivElement>,
    ) => {
        const { t } = useTranslation();
        const { setSideBar } = useAppStoreActions();
        const rightExpanded = useAppStore((state) => state.sidebar.rightExpanded);
        const sideQueueType = useSideQueueType();
        const sideQueueLayout = useSideQueueLayout();
        const sidebarPanels = useSidebarPanels();
        const rightView = useAppStore((state) => state.sidebar.rightView);
        const isNowPlaying = rightView === 'nowPlaying';
        // the Now playing view is always a column on the right
        const isVerticalLayout = sideQueueLayout === 'vertical' && !isNowPlaying;

        const showNowPlaying = () => setSideBar({ rightExpanded: true, rightView: 'nowPlaying' });

        const showRightSidebar =
            rightExpanded &&
            (isNowPlaying || (sideQueueType === 'sideQueue' && sidebarPanels.length > 0));

        return (
            // the column is always there: the page animates its width, and the panel slides in with it
            <div className={clsx(styles.slot, { [styles.verticalSlot]: isVerticalLayout })}>
                <AnimatePresence initial={false}>
                    {showRightSidebar && (
                        <motion.aside
                            className={clsx(styles.rightSidebarContainer, {
                                [styles.verticalLayout]: isVerticalLayout,
                            })}
                            exit={{ opacity: 0 }}
                            id="sidebar-queue"
                            key="queue-sidebar"
                            transition={{ duration: 0.2 }}
                        >
                            <ResizeHandle
                                isResizing={isResizingRight}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    startResizing(
                                        isVerticalLayout ? 'top' : 'right',
                                        e.nativeEvent,
                                    );
                                }}
                                placement={isVerticalLayout ? 'top' : 'left'}
                                ref={ref}
                            />
                            {isNowPlaying ? <NowPlayingPanel /> : <SidebarPlayQueue />}
                        </motion.aside>
                    )}
                </AnimatePresence>
                {/* panel closed: a thin strip keeps the way back, and the panel's leading edge shows
                    through it, dimmed, while the pointer is over it, like Spotify's */}
                {!showRightSidebar && (
                    <Tooltip label={t('mubox.nowPlaying.show')} position="left">
                        <div
                            aria-label={t('mubox.nowPlaying.show')}
                            className={styles.edge}
                            data-right-edge
                            onClick={showNowPlaying}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') showNowPlaying();
                            }}
                            role="button"
                            tabIndex={0}
                        >
                            <div aria-hidden className={styles.peek} inert>
                                <NowPlayingPanel />
                            </div>
                            <Icon icon="arrowLeftS" size="3xl" />
                        </div>
                    </Tooltip>
                )}
            </div>
        );
    },
);
