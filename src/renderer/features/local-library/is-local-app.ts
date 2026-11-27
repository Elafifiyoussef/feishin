import isElectron from 'is-electron';

/**
 * True when this app runs its own library and backend on this PC (mubox as a local app, see
 * local-app.ts). Then the screens for other servers (connect, manage servers, sign-out) are hidden,
 * not removed.
 * This file imports nothing of the app, so any module can use it.
 */
export const isLocalApp = isElectron() && Boolean(window.api?.localLibrary?.supported);
