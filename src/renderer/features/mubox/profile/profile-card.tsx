import { useNavigate } from 'react-router';

import styles from './profile.module.css';

import { MuboxPath } from '/@/renderer/features/mubox/constants';
import { ProfileAvatar } from '/@/renderer/features/mubox/profile/profile-avatar';
import { useProfileName } from '/@/renderer/features/mubox/profile/profile.store';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Text } from '/@/shared/components/text/text';

/** The app menu's top card: your picture and name; it opens your profile. */
export const ProfileCard = () => {
    const navigate = useNavigate();
    const name = useProfileName();

    return (
        <ContextMenu.Item onSelect={() => navigate(MuboxPath.PROFILE)}>
            <span className={styles.card}>
                <ProfileAvatar size={40} />
                <Text fw={600} size="sm" truncate>
                    {name}
                </Text>
            </span>
        </ContextMenu.Item>
    );
};
