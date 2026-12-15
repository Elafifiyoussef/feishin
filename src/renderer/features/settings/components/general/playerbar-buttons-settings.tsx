import '/@/renderer/features/mubox/i18n/register';
import { DraggableItems } from '/@/renderer/features/settings/components/general/draggable-items';
import {
    PlayerbarButton,
    SortableItem,
    useGeneralSettings,
    useSettingsStoreActions,
} from '/@/renderer/store';

const PLAYERBAR_BUTTONS: Array<[PlayerbarButton, string]> = [
    [PlayerbarButton.CAST, 'mubox.playerBar.cast'],
    [PlayerbarButton.SLEEP_TIMER, 'mubox.playerBar.sleepTimer'],
    [PlayerbarButton.PLAYER_SETTINGS, 'mubox.playerBar.playerSettings'],
    [PlayerbarButton.LYRICS, 'mubox.playerBar.lyrics'],
    [PlayerbarButton.NOW_PLAYING, 'mubox.playerBar.nowPlaying'],
    [PlayerbarButton.QUEUE, 'mubox.playerBar.queue'],
    [PlayerbarButton.VOLUME, 'mubox.playerBar.volume'],
];

/** Show, hide and reorder the buttons on the right of the player bar, like the sidebar items */
export const PlayerbarButtonsSettings = () => {
    const { playerbarButtons } = useGeneralSettings();
    const { setPlayerbarButtons } = useSettingsStoreActions();

    return (
        <DraggableItems
            description="mubox.playerBar.buttons"
            itemLabels={PLAYERBAR_BUTTONS}
            items={playerbarButtons as SortableItem<PlayerbarButton>[]}
            setItems={setPlayerbarButtons}
            title="mubox.playerBar.buttons"
        />
    );
};
