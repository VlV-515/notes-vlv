# Commands

```sh
npm install
npm run dev        # the interface in a browser, with fictional notes
npm run app        # the real app, with fictional notes in a temporary folder
```

In the browser, `?language=es`, `?theme=light`, `?notes=2000` and `?quick` change what it shows.

## Checks

```sh
npm run check && npm test
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npm run test:app   # opens the real window, uses it and closes it. The notes are temporary
```

If `cargo` is not found, run `source "$HOME/.cargo/env"`.

## Development builds

| Variable | What it does |
| --- | --- |
| `NOTES_DATA_DIR` | Where the notes live. Needed. The shortcut, the login item and updates stay off |
| `NOTES_DEMO` | Starts with fictional notes |
| `NOTES_FILE` | The file to export to and import from, instead of asking |
| `NOTES_SCRIPT` | A script that runs in the window |

## Package and install

```sh
./scripts/local-certificate.sh    # once on each Mac
./scripts/package-app.sh
```

Quit Notes vlv, and then:

```sh
ditto "dist/Notes vlv.app" "/Applications/Notes vlv.app" && open "/Applications/Notes vlv.app"
```

The notes live in `~/Library/Application Support/dev.vlv.notesvlv/notes.sqlite`. Installing
again does not touch them.

`./scripts/generate-icons.sh` creates every size from `src-tauri/icons/icon.svg`.
To publish a version, see [release.md](release.md).
