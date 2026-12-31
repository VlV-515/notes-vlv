<p align="center"><img src="docs/images/app-icon.png" width="128" alt=""></p>
<h1 align="center">Notes vlv</h1>
<p align="center">Your notes, in Markdown, only on this Mac.</p>
<p align="center">Version 0.8.0 · macOS 13 or later · Apple silicon · MIT</p>

<p align="center"><img src="docs/images/notes-dark.png" width="820" alt="A note with tasks and code, next to the list of notes"></p>

## What it does

- **History for each note.** Go back to what a note said hours or days ago, see what changes and
  restore it. Undo works even after quitting. You choose how long it lasts: 1 day to 1 month.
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

## Good to know

- Without the password and the recovery key, nobody can open a locked note.
- The title of a locked note stays visible.
- The history lives on this Mac. For a copy, use **Export**.

## Build it

```sh
npm install
./scripts/package-app.sh
```

It needs Node.js, [Rust](https://rustup.rs) and the Xcode command line tools.

[Commands](docs/commands.md) · [Architecture](docs/ARCHITECTURE.md) · [Releases](docs/release.md) · [Roadmap](docs/ROADMAP.md)
