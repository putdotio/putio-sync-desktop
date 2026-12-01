<div align="center">
  <p>
    <img src="https://static.put.io/images/putio-boncuk.png" width="72" alt="put.io">
  </p>

  <h1>putio-sync-desktop</h1>

  <p>Menubar desktop app for macOS and Windows that syncs a local folder with put.io</p>

  <p>
    <a href="https://github.com/putdotio/putio-sync-desktop/actions/workflows/build.yml?query=branch%3Amaster" style="text-decoration:none;"><img src="https://img.shields.io/github/actions/workflow/status/putdotio/putio-sync-desktop/build.yml?branch=master&style=flat&label=ci&colorA=000000&colorB=000000" alt="CI"></a>
    <a href="https://github.com/putdotio/putio-sync-desktop/releases/latest" style="text-decoration:none;"><img src="https://img.shields.io/github/v/release/putdotio/putio-sync-desktop?style=flat&label=release&colorA=000000&colorB=000000" alt="Latest release"></a>
    <a href="https://github.com/putdotio/putio-sync-desktop/blob/master/LICENSE" style="text-decoration:none;"><img src="https://img.shields.io/github/license/putdotio/putio-sync-desktop?style=flat&label=license&colorA=000000&colorB=000000" alt="License"></a>
  </p>
</div>

Wraps the [`putio-sync`](https://github.com/putdotio/putio-sync) binary with a system tray menu, OAuth login, drag-and-drop transfers, and automatic updates.

## Requirements

- macOS 12 Monterey or later, on Apple Silicon or Intel. This build never updates itself.
- Windows 10 or later, 64-bit.

Older macOS versions (10.10 to 12) can use [v1.2.5](https://github.com/putdotio/putio-sync-desktop/releases/tag/v1.2.5). It gets no fixes or updates.

## Install

### macOS

Universal binary for Apple Silicon and Intel Macs.

1. Download the `.dmg` file from the [latest release](https://github.com/putdotio/putio-sync-desktop/releases/latest).
2. Open the `.dmg` file and drag **Putio Sync** into **Applications**.
3. Launch **Putio Sync** from **Applications**.

### Windows

1. Download the `.exe` installer from the [latest release](https://github.com/putdotio/putio-sync-desktop/releases/latest).
2. Run the installer to install and launch the app.

## Usage

- On first launch, sign in to your put.io account in the login window to authorize the app.
- The app creates a `putio-sync` folder in your home directory (`~/putio-sync`) and in your put.io account, then keeps them in sync.
- Drop magnet links, HTTP or HTTPS URLs, or `.torrent` files onto the tray icon to start transfers.
- Click the tray icon to check sync status, toggle launch on startup, open the log file, log out, or quit.

## Docs

- [Contributing](./CONTRIBUTING.md)
- [Security](https://github.com/putdotio/.github/blob/main/SECURITY.md)
