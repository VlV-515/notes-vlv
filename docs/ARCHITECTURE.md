# Architecture

Rust keeps the notes and checks every change. Svelte shows them. The interface asks for a
`View` (folders, tags, counts and the ordered list) after each change, instead of keeping its
own copy of the rules.

## Rust, `src-tauri/src`

| File | What it does |
| --- | --- |
| `store/mod.rs` | Tables and their versions, notes, folders, order, search and deletion |
| `store/body.rs` | Reads and writes a text, encrypted when the note is locked |
| `store/history.rs` | Versions, undo steps and how long they last |
| `store/images.rs`, `store/links.rs` | Images of a note; tags and links between notes |
| `store/lock.rs`, `vault.rs` | Locked notes: what is encrypted, and how |
| `store/archive.rs` | The `.notesvlv` file, Markdown, and what an import does |
| `text.rs` | Title, preview, tags and links from the Markdown, and search without accents |
| `commands.rs`, `desk.rs`, `extras.rs`, `files.rs` | What the interface can call |
| `update.rs` | Updates, the only use of the network |
| `leave.rs` | Quitting and restarting, once both windows saved |
| `menu.rs`, `tray.rs` | The menu bar of the app, and its icon at the right |
| `macos/` | The panel of the quick note and the login item. The only place with `unsafe` |
| `cheatsheet/` | The note that explains the app, in both languages |
| `demo.rs` | Fictional notes, only in development builds |

### Order and deletion

- The order by hand is one position for each note, the same in every folder. A folder shows its
  notes and those of the folders inside.
- A folder without an order of its own uses the one in Settings.
- A new note where nothing was ever written is removed when leaving it. One that had text stays,
  even if it is empty now.
- Data from a later version of the app is refused, not changed.

### History

- A version is what a note said before a change. It is kept when writing starts again after two
  minutes, every ten minutes without a pause, and before 80 letters or more go away at once.
- Between versions there are the undo steps, which are stored with the note and survive quitting.
- Both last as long as Settings says, counted since the text was replaced.
- Restoring keeps what was there, and can be undone.

### Locked notes

- One random key encrypts the text, versions, undo steps and images of every locked note
  (XChaCha20-Poly1305). The password and the recovery key each open a copy of that key (Argon2id).
- The title stays visible, and the interface says so. Preview, search, tags and links do not have
  what a locked note says.
- The key is in memory only while they are open. They close after the time in Settings.
- Without the password and the recovery key nobody can open them, not even the author.

### Files

- `.notesvlv` is one file with notes, folders and, if chosen, history, images and locked notes.
  The locked ones stay encrypted. It is read whole and checked before anything changes, and an
  import happens completely or not at all.
- Markdown leaves the locked notes readable, so it asks for them to be open and warns.

## Interface, `src`

| File | What it does |
| --- | --- |
| `lib/app.svelte.ts` | State and actions |
| `lib/api.ts`, `lib/demo.ts` | Calls to Rust, and the fictional answers for the browser |
| `lib/editor.ts` | CodeMirror: undo steps of each note, keys, images and comparing versions |
| `lib/changes.ts` | What changed from one version to the next, for the list of the history |
| `lib/live.ts` | Formatted view: hides the signs of Markdown, except at the cursor |
| `lib/blocks.ts`, `lib/table.ts`, `lib/toggles.ts` | Tables as a grid, and lists that fold |
| `lib/typing.ts` | What `[]`, `>`, `*` and the others become, and Enter and Backspace |
| `lib/complete.ts` | The `/` menu, links and tags |
| `lib/markdown.ts`, `lib/colors.ts` | The Markdown of the app, and the colors of the code |
| `lib/render.ts`, `lib/print.ts` | Markdown as a page, for printing and for table cells |
| `lib/menus.ts` | What each menu offers |
| `lib/i18n.svelte.ts`, `lib/texts.ts` | Every text, in both languages |
| `components/Quick.svelte` | The quick note, in its own window (`index.html?quick`) |

- The text is always Markdown. Both views edit the same text, so nothing is converted.
- A list that folds is `> [!toggle]+ Title`, a quote for other apps. Obsidian also folds it.
- Text is saved 250 ms after the last key, when changing notes, when the window loses focus and
  before quitting. If it fails, it stays in memory and the notice offers to try again.
- macOS does not change quotes and dashes while writing: in Markdown and code they mean something.
- CodeMirror was chosen because its state, with the undo steps, can be stored and brought back.
