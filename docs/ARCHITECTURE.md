# Architecture

Rust keeps the notes and checks every change. Svelte shows them. The interface asks for a
`View` (folders, counts and the ordered list) after each change, instead of keeping its own copy
of the rules.

## Rust, `src-tauri/src`

| File | What it does |
| --- | --- |
| `store.rs` | Notes, folders, order, search and deletion, in one SQLite file |
| `text.rs` | Title and preview from the Markdown, and search without accents |
| `commands.rs` | What the interface can call |
| `menu.rs` | The menu bar, in both languages |
| `demo.rs` | Fictional notes, only in development builds |

- The order by hand is one position for each note, the same in every folder. A folder shows its
  notes and those of the folders inside.
- A folder without an order of its own uses the one in Settings.
- A new note where nothing was ever written is removed when leaving it. One that had text stays,
  even if it is empty now.
- Data from a later version of the app is refused, not changed.

## Interface, `src`

| File | What it does |
| --- | --- |
| `lib/app.svelte.ts` | State and actions |
| `lib/editor.ts` | CodeMirror, with the undo steps of each note |
| `lib/live.ts` | Formatted view: hides the signs of Markdown, except at the cursor |
| `lib/format.ts` | The formatting buttons |
| `lib/menus.ts` | What each menu offers |
| `lib/demo.ts` | Fictional notes for the browser |

- The text is always Markdown. Both views edit the same text, so nothing is converted.
- Text is saved 250 ms after the last key, when changing notes, when the window loses focus and
  before quitting. If it fails, it stays in memory and the notice offers to try again.
- In v0.1.0 the undo steps live in memory, until the app quits.

CodeMirror was chosen because its state, with the undo steps, can be stored and brought back:
the history of v0.2.0 needs that.
