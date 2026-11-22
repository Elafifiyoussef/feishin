import { useAppStore } from '/@/renderer/store';

/** Opens the Now playing view in the right panel, or closes the panel when that view is already open. */
export const toggleNowPlayingView = () => {
    const { actions, sidebar } = useAppStore.getState();
    if (sidebar.rightExpanded && sidebar.rightView === 'nowPlaying') {
        actions.setSideBar({ rightExpanded: false });
    } else {
        actions.setSideBar({ rightExpanded: true, rightView: 'nowPlaying' });
    }
};
