<p align="center">
  <img src="build/icon.png" width="96" height="96" alt="Wavezz logo">
</p>

<h1 align="center">Wavezz</h1>

<p align="center">Discover music, make it yours, and keep listening.</p>

<p align="center">
  <a href="../../releases/latest"><strong>Download for Windows</strong></a>
  · <a href="#features">Features</a>
  · <a href="#screenshots">Screenshots</a>
  · <a href="LICENSE">MIT License</a>
</p>

Wavezz is an open-source music player for Windows. Find a track, build a playlist, or let **Keep playing** find what comes next. No account required.

## Screenshots

![Now Playing with spinning cover art and synced lyrics](docs/now-playing.png)

| Home | Search |
| --- | --- |
| ![Home with recently played tracks and music suggestions](docs/home.png) | ![Search with songs and music videos together in Top results](docs/search.png) |
| **Queue** | **Playlists** |
| ![Right-side queue open over the current view](docs/queue.png) | ![A local playlist with cover art and playback controls](docs/playlists.png) |
| **Library** | **Liked Songs** |
| ![Library with Liked Songs and local playlists](docs/library.png) | ![Liked Songs with its fixed heart cover and saved tracks](docs/liked-songs.png) |

## Features

- **Find your next listen.** Search songs, videos, albums, and artists. Video results play audio only.
- **Stay in control.** Open the queue from the player without leaving the current view. Drag tracks to reorder, play a song next, or clear what’s upcoming without interrupting the current song.
- **Keep playing.** Let Wavezz add related tracks when the queue runs low.
- **Make playlists.** Create, rename, reorder, and shuffle playlists stored on your device.
- **Save what’s playing.** Use the heart to save a song to Liked Songs, or use the folder-plus icon in the player or queue to add it to a playlist. Find both in Library.
- **Follow the lyrics.** Watch the active line change as the song plays, or select a line to jump to it. Plain lyrics are shown when available without timing.
- **See what’s playing.** Cover art spins like a record during playback and stops when you pause.

## Download

Download `Wavezz-Setup` for **Windows 10 and 11, 64-bit** from the [latest release](../../releases/latest). Run it to install Wavezz and add desktop and Start menu shortcuts. Only the installer is published.

The installer is unsigned, so Windows SmartScreen may show a warning.

Preview the [Windows installer](docs/installer.png), [completion screen](docs/install-complete.png), and [uninstaller](docs/uninstaller.png).

Wavezz checks for new releases in the background. You can also check in **Settings → About**.

## Build and release

On Windows, run `npm ci` and `npm run dist` to build the custom installer into a versioned folder such as `release/v1.0.1/`. A portable executable is also produced for local testing, but it isn’t published. Local builds never publish. To publish the installer, bump the version on `main` (for example, `npm version patch`), add release notes in `docs/release-notes/v<version>.md`, push `main`, then push the matching version tag. Pushing `main` by itself doesn’t publish anything.

## License

Wavezz source code is released under the [MIT License](LICENSE).

## Disclaimer

Wavezz is an independent project provided for educational purposes. It isn’t affiliated with or endorsed by any streaming service or rights holder. Music, lyrics, artwork, and trademarks belong to their respective rights holders and are not covered by the app’s MIT license. Use Wavezz in accordance with applicable laws and service terms.
