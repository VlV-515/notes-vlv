---
name: notes-vlv-development
description: Build, fix, test and package Notes vlv, the macOS app for Markdown notes with history made with Tauri 2, Rust and Svelte 5. Use for any change to notes, history, locked notes, the editor, export and import, the quick note, updates, texts, packaging or docs.
---

# Notes vlv development

## Where to change what

| Change | Start in |
| --- | --- |
| Tables, notes, folders, order, search | `src-tauri/src/store/mod.rs` |
| When a version is kept, and for how long | `src-tauri/src/store/history.rs` |
| Locked notes | `store/lock.rs` and `vault.rs` in `src-tauri/src` |
| Export and import | `store/archive.rs`, `files.rs`, `Export.svelte`, `Import.svelte` |
| Title, preview, tags and links | `src-tauri/src/text.rs`, and `src/lib/markdown.ts` for the editor |
| A shortcut while writing | `src/lib/typing.ts`, then `src-tauri/src/cheatsheet/` |
| A block of the `/` menu | `COMMANDS` in `src/lib/complete.ts`, `insert` in `editor.ts`, `menus.ts` |
| How the formatted view looks | `src/lib/live.ts`, `blocks.ts`, `editor.css` |
| Quick note, menu bar, login | `desk.rs`, `tray.rs`, `macos/`, `src/components/Quick.svelte` |
| Quitting without losing anything | `leave.rs`, `quit` in `app.svelte.ts` |
| Updates | `update.rs`, `Updates.svelte`, `docs/release.md` |
| A setting | `Settings` in `models.rs` and `types.ts`, `Settings.svelte` |
| An action or shared state | `src/lib/app.svelte.ts` |
| Texts | `src/lib/i18n.svelte.ts`, `src/lib/texts.ts` |

## Verify

1. `npm run check && npm test`, `cargo test` and `cargo clippy`.
2. `npm run dev` shows the interface with fictional notes in a browser.
3. `npm run test:app` uses the real window. Add a check to `tests/app.js` for what changed. It takes
   over the screen for half a minute.
4. If startup, permissions or packaging changed, run `./scripts/package-app.sh`.

## Finish

Update the docs that the change makes wrong, and commit locally.
