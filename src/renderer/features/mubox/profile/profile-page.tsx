import { useTranslation } from 'react-i18next';

import styles from './profile.module.css';

import { MuboxPage } from '/@/renderer/features/mubox/components/mubox-page';
import { openCropArtwork } from '/@/renderer/features/mubox/cover/crop-artwork';
import {
    ProfileAvatar,
    toProfileBanner,
    toProfilePicture,
} from '/@/renderer/features/mubox/profile/profile-avatar';
import { useProfileName, useProfileStore } from '/@/renderer/features/mubox/profile/profile.store';
import { useAuthStore } from '/@/renderer/store/auth.store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { FileButton } from '/@/shared/components/file-button/file-button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

/**
 * Your profile: a card with a banner and your picture over its lower left corner, your name beside it,
 * and the name to change below. Opened from the app menu's top card.
 */
export const ProfilePage = () => {
    const { t } = useTranslation();
    const { banner, name, picture, setBanner, setName, setPicture } = useProfileStore();
    const displayName = useProfileName();
    const account = useAuthStore((state) => state.currentServer?.username);

    const isImage = (file: File | null): file is File => {
        if (!file) return false;
        if (file.type.startsWith('image/')) return true;
        toast.error({ message: t('mubox.profile.notAnImage') });
        return false;
    };

    // a picture from this PC goes through the same square crop as a cover
    const choosePicture = (file: File | null) => {
        if (!isImage(file)) return;
        const src = URL.createObjectURL(file);
        openCropArtwork(src, async (bytes) => {
            URL.revokeObjectURL(src);
            try {
                setPicture(
                    await toProfilePicture(
                        new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
                    ),
                );
            } catch {
                toast.error({ message: t('mubox.profile.notAnImage') });
            }
        });
    };

    // a banner keeps the middle of the image, filling its wide shape
    const chooseBanner = async (file: File | null) => {
        if (!isImage(file)) return;
        try {
            setBanner(await toProfileBanner(file));
        } catch {
            toast.error({ message: t('mubox.profile.notAnImage') });
        }
    };

    return (
        <MuboxPage title={t('mubox.profile.title')}>
            <div className={styles.page}>
                <section className={styles.profileCard}>
                    <div
                        className={styles.banner}
                        style={banner ? { backgroundImage: `url(${banner})` } : undefined}
                    >
                        <Group className={styles.bannerActions} gap="xs">
                            <FileButton accept="image/*" onChange={chooseBanner}>
                                {(props) => (
                                    <Button {...props} size="compact-sm" variant="default">
                                        {banner
                                            ? t('mubox.profile.changeBanner')
                                            : t('mubox.profile.chooseBanner')}
                                    </Button>
                                )}
                            </FileButton>
                            {banner && (
                                <Button
                                    onClick={() => setBanner(null)}
                                    size="compact-sm"
                                    variant="default"
                                >
                                    {t('mubox.profile.removeBanner')}
                                </Button>
                            )}
                        </Group>
                    </div>
                    <div className={styles.identity}>
                        <span className={styles.avatarRing}>
                            <ProfileAvatar size={128} />
                            {/* on the picture, shown on hover, like an artist page's image */}
                            <Group className={styles.pictureActions} gap="xs">
                                <FileButton accept="image/*" onChange={choosePicture}>
                                    {(props) => (
                                        <ActionIcon
                                            icon="uploadImage"
                                            iconProps={{ size: 'lg' }}
                                            radius="xl"
                                            size="xs"
                                            tooltip={{
                                                label: picture
                                                    ? t('mubox.profile.changePicture')
                                                    : t('mubox.profile.choosePicture'),
                                            }}
                                            variant="default"
                                            {...props}
                                        />
                                    )}
                                </FileButton>
                                {picture && (
                                    <ActionIcon
                                        icon="delete"
                                        iconProps={{ size: 'lg' }}
                                        onClick={() => setPicture(null)}
                                        radius="xl"
                                        size="xs"
                                        tooltip={{ label: t('mubox.profile.removePicture') }}
                                        variant="default"
                                    />
                                )}
                            </Group>
                        </span>
                        <div className={styles.identityText}>
                            <TextTitle fw={700} order={2}>
                                {displayName}
                            </TextTitle>
                        </div>
                    </div>
                </section>
                <Stack gap="xs">
                    <TextInput
                        label={t('mubox.profile.name')}
                        maxLength={60}
                        onChange={(event) => setName(event.currentTarget.value)}
                        placeholder={account}
                        value={name}
                    />
                    <Text isMuted size="sm">
                        {t('mubox.profile.nameHint', { account })}
                    </Text>
                </Stack>
            </div>
        </MuboxPage>
    );
};
