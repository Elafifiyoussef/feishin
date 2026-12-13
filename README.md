<img src="assets/icons/icon.png" alt="mubox" align="right" height="60px" width="60px" />

# mubox

mubox is a music app for Windows. Paste YouTube or YouTube Music links, and mubox downloads the songs into a music folder on your PC, tags them and plays them. Everything runs on your own computer: no account, no server to set up.

## What it does

- **Downloader:** paste one link, several links or a playlist, check them, then download. Songs land in your library about a minute later. Audio files already on your PC can be added too.
- **My music:** your library by album, artist, genre and song, with search, playlists, a queue and a Now playing panel.
- **Editing:** edit tags and covers, edit a whole album at once, move songs to the trash and undo.
- **Profile:** your name, picture and banner in the app menu.
- **Settings > This PC:** change the password, open, rescan or move the music folder, and open the logs.
- **Updates:** the app menu checks for a new version and installs it.

While a download runs, closing the window keeps mubox in the tray until the download finishes.

## Install

Download `mubox-Setup-<version>.exe` from the [Releases](https://github.com/Elafifiyoussef/feishin/releases) page and run it. It installs for your Windows user only. On the first launch, pick your music folder and a password.

Uninstalling keeps your data (`%APPDATA%\mubox`) unless you tick the box to delete it, and never touches your music folder.

## Build from source

The installer bundles the library engine and the backend runtime, which the backend repo builds. With the backend repo in a `mubox` folder next to this one:

```powershell
cd mubox
python packaging\desktop\build_runtime.py
cd ..\feishin-mubox
pnpm install
pnpm package:win:pr
```

The installer is then in `dist\`. For development, `pnpm dev` runs the app with hot reload.

## Licence

mubox is free software under the [GNU General Public License v3.0](LICENSE). It is built from [Feishin](https://github.com/jeffvli/feishin); see [NOTICE](NOTICE).
