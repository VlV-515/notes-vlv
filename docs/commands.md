# Commands

```sh
npm install
npm run dev        # the interface in a browser, with fictional notes. ?notes=2000 adds more
npm run app        # the real app, with fictional notes in a temporary folder
```

## Checks

```sh
npm run check && npm test
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npm run test:app   # opens the real window, uses it and closes it. The notes are temporary
```

If `cargo` is not found, run `source "$HOME/.cargo/env"`.

## Package and install

```sh
./scripts/local-certificate.sh    # once on each Mac
./scripts/package-app.sh && open "dist/Notes vlv.app"
```

```sh
pkill -x notes-vlv; sleep 2; ditto "dist/Notes vlv.app" "/Applications/Notes vlv.app" && open "/Applications/Notes vlv.app"
```

The notes live in `~/Library/Application Support/dev.vlv.notesvlv/notes.sqlite`. Installing
again does not touch them.

`./scripts/generate-icons.sh` creates every size from `src-tauri/icons/icon.svg`.
