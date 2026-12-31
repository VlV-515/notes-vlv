<p align="center"><img src="docs/images/app-icon.png" width="128" alt="Notes vlv app icon"></p>
<h1 align="center">Notes vlv</h1>
<p align="center"><strong>Notes that remember what they said before.</strong><br>A free and open source notes app for macOS, in Markdown and only on your Mac.</p>
<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#good-to-know">Good to know</a> ·
  <a href="https://github.com/VlV-515/notes-vlv/releases/latest">Download</a> ·
  <a href="https://sourceforge.net/projects/notes-vlv/">SourceForge</a>
</p>
<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.0-E6B450" alt="Version 1.0.0">
  <img src="https://img.shields.io/badge/macOS-13%2B-000000?logo=apple&logoColor=white" alt="macOS 13 or later">
  <img src="https://img.shields.io/badge/Rust-Tauri%202-DEA584?logo=rust&logoColor=white" alt="Built with Rust and Tauri 2">
  <img src="https://img.shields.io/badge/Telemetry-None-2D7FF9" alt="No telemetry">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-8A2BE2" alt="MIT License"></a>
</p>

<p align="center"><img src="docs/images/notes-dark.png" width="820" alt="A note with tasks and code, next to the list of notes"></p>

## What it does

- **History for each note.** See what each version changed, compare two side by side and restore the
  one you want. Undo works even after quitting. You choose how long it lasts: 1 day to 1 month.
- **Markdown that looks good while you write**, or as code. Tables, tasks, lists that fold, images
  and code with color.
- **Shortcuts while writing**: `[]` for a task, `>` for a list that folds, `/` for everything. The
  app starts with a cheat sheet.
- **Locked notes**, encrypted with a password that is never stored.
- **Folders, tags and links** between notes. Order them by date, title or by hand.
- **Export and import** everything or a part, with or without history. Also Markdown and PDF.
- **Quick note** over any app with ⌃⌥N.

No account, no cloud and no telemetry. The app only asks GitHub for new versions, and you can turn
that off. In English and Latin American Spanish, dark and light.

<p align="center"><img src="docs/images/history-light.png" width="820" alt="The history of a note, with two versions side by side and the list of changes"></p>

## Install

You need macOS 13 or later and a Mac with Apple silicon.

1. Download the ZIP from [GitHub](https://github.com/VlV-515/notes-vlv/releases/latest) or
   [SourceForge](https://sourceforge.net/projects/notes-vlv/), open it and move **Notes vlv** to
   Applications.
2. Open the app. It is not notarized by Apple, so macOS stops it the first time. Go to
   **System Settings › Privacy & Security** and click **Open Anyway**.

When there is a new version, the app says so. It installs only when you choose it, and only if the
author signed it.

## Good to know

- Without the password and the recovery key, nobody can open a locked note.
- The title of a locked note stays visible.
- The history lives on this Mac. For a copy, use **Export**.

## Build it

```sh
git clone https://github.com/VlV-515/notes-vlv.git
cd notes-vlv
npm install
./scripts/package-app.sh
```

It needs Node.js, [Rust](https://rustup.rs) and the Xcode command line tools.

[Commands](docs/commands.md) · [Architecture](docs/ARCHITECTURE.md) · [Releases](docs/release.md) · [Roadmap](docs/ROADMAP.md) · [License](LICENSE)
