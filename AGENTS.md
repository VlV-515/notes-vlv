# Notes vlv agent guide

- Always use the local `caveman` skill in `ultra` mode for this project.

Notes vlv is a personal, open source, macOS-only app for notes in Markdown. What makes it
special is the history: what was written in a note must never be lost by changing notes or
closing the app. `docs/ROADMAP.md` says what each version brings.

## Start here

- `docs/ARCHITECTURE.md`: where each thing lives, and why.
- `docs/commands.md`: run, check and package. `docs/release.md`: publish.
- `.claude/rules/`: what keeps the notes safe, and the interface consistent.

## Rules

- Notes are private. Never log, print or send what they say, and never open the real ones:
  tests and development use `NOTES_DATA_DIR`. Development builds do not start without it.
- Rust decides and validates. The interface sends ids, never paths.
- No network, accounts or telemetry. Updates are the only exception.
- A change to the tables needs a new `VERSION` in `store/mod.rs` and a step from the previous one.
- Deleting goes to Recently deleted. Deleting forever always asks.
- Every visible text goes through `t()` and exists in English and Latin American Spanish.
- Colors come from the variables of `src/app.css`. As text, use `accent-ink`, never `accent`.
- Check both themes, both languages and the smallest window (760 × 520).
- No company or workplace references. Examples and screenshots are fictional.

## Before a commit

```sh
npm run check && npm test
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npm run test:app
```

Commit locally in focused steps, with `feat:`, `fix:`, `docs:` or `chore:`. Do not push, tag or
publish unless the user asks.
