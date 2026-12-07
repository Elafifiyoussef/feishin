import { persist } from 'zustand/middleware';
import { createWithEqualityFn } from 'zustand/traditional';

import { useAuthStore } from '/@/renderer/store/auth.store';

/**
 * Your profile in the app: a display name, a picture and a banner, kept on this PC with the app's other
 * saved settings. Navidrome has no profile pictures, and the name here is only how the app greets you: the
 * library account keeps its own name.
 */
interface ProfileState {
    /** a wide JPEG as a data: URL, or null for the gradient in the theme's color */
    banner: null | string;
    /** empty: the library account's name is shown */
    name: string;
    /** a small square JPEG as a data: URL, or null for the initial */
    picture: null | string;
    setBanner: (banner: null | string) => void;
    setName: (name: string) => void;
    setPicture: (picture: null | string) => void;
}

export const useProfileStore = createWithEqualityFn<ProfileState>()(
    persist(
        (set) => ({
            banner: null,
            name: '',
            picture: null,
            setBanner: (banner) => set({ banner }),
            setName: (name) => set({ name }),
            setPicture: (picture) => set({ picture }),
        }),
        { name: 'store_profile', version: 1 },
    ),
);

/** The name to show: yours, or the library account's while you have not set one. */
export const useProfileName = () => {
    const name = useProfileStore((state) => state.name);
    const account = useAuthStore((state) => state.currentServer?.username);
    return name.trim() || account || 'mubox';
};
