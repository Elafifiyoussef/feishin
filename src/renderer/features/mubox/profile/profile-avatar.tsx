import styles from './profile.module.css';

import { useProfileName, useProfileStore } from '/@/renderer/features/mubox/profile/profile.store';

/** The profile picture as a circle, or the name's first letter while there is no picture. */
export const ProfileAvatar = ({ size }: { size: number }) => {
    const picture = useProfileStore((state) => state.picture);
    const name = useProfileName();

    return picture ? (
        <img alt="" className={styles.avatar} src={picture} style={{ height: size, width: size }} />
    ) : (
        <span
            aria-hidden
            className={`${styles.avatar} ${styles.initial}`}
            style={{ fontSize: size * 0.42, height: size, width: size }}
        >
            {Array.from(name)[0]?.toUpperCase()}
        </span>
    );
};

/** The picture is kept this many pixels square: enough for the page, small enough to save with settings. */
const PICTURE_SIZE = 256;

/** A cropped image (any size) as the small square JPEG the profile keeps. */
export const toProfilePicture = async (image: Blob): Promise<string> => {
    const bitmap = await createImageBitmap(image);
    const canvas = document.createElement('canvas');
    canvas.width = PICTURE_SIZE;
    canvas.height = PICTURE_SIZE;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, PICTURE_SIZE, PICTURE_SIZE);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.9);
};

/** The banner is kept this size: three times as wide as it is tall, sharp enough for a wide window. */
const BANNER_WIDTH = 1500;
const BANNER_HEIGHT = 500;

/** An image (any size) as the banner the profile keeps: the middle of it, filling the banner's shape. */
export const toProfileBanner = async (image: Blob): Promise<string> => {
    const bitmap = await createImageBitmap(image);
    const scale = Math.max(BANNER_WIDTH / bitmap.width, BANNER_HEIGHT / bitmap.height);
    const width = BANNER_WIDTH / scale;
    const height = BANNER_HEIGHT / scale;
    const canvas = document.createElement('canvas');
    canvas.width = BANNER_WIDTH;
    canvas.height = BANNER_HEIGHT;
    canvas
        .getContext('2d')
        ?.drawImage(
            bitmap,
            (bitmap.width - width) / 2,
            (bitmap.height - height) / 2,
            width,
            height,
            0,
            0,
            BANNER_WIDTH,
            BANNER_HEIGHT,
        );
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.85);
};
