/**
 * mubox as a local app: the desktop app runs its own library (Navidrome), the mubox backend and the
 * YouTube token helper on this PC, behind one local address, with one hidden local account.
 */

/** What the renderer signs in with. Never show or log the password. */
export interface LocalAppCredentials {
    /** `<origin>/mubox`: the mubox backend */
    muboxUrl: string;
    password: string;
    /** `<origin>/navidrome`: the library */
    url: string;
    username: string;
}

export interface LocalAppDefaults {
    musicFolder: string;
    username: string;
}

export interface LocalAppSetup {
    musicFolder: string;
    username: string;
}

export type LocalAppState =
    /** something could not start; `error` says what */
    | 'error'
    /** the stored password cannot be read (another PC or Windows user): the account must be reset */
    | 'locked'
    | 'running'
    /** first launch: no music folder and account yet */
    | 'setup'
    | 'starting'
    /** this build or platform has no local backend: the app connects to servers as before */
    | 'unsupported';

export interface LocalAppStatus {
    error?: string;
    musicFolder: null | string;
    /** `http://127.0.0.1:<port>`: the one address of the app's pages, `/mubox` and `/navidrome` */
    origin: null | string;
    state: LocalAppState;
    /** what the setup or start is doing right now, for the progress list */
    step?: LocalAppStep;
    username: null | string;
}

export type LocalAppStep = 'account' | 'library' | 'scan' | 'tools';

export const LOCAL_LIBRARY_NAME = 'mubox';
