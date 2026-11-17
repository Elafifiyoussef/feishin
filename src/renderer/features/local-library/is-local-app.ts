import isElectron from 'is-electron';

/**
 * True when this app runs its own library and backend on this PC (mubox as a local app, see
 * local-app.ts). Then everything about other servers is hidden, not removed: connecting to a
 * server, Accounts, sign-out, and the downloads for offline listening (every song is already here).
 * This file imports nothing of the app, so any module can use it.
 */
export const isLocalApp = isElectron() && Boolean(window.api?.localLibrary?.supported);
