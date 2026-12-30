---
paths:
  - "src/**"
---

# Interface rules

- State and actions live in `lib/app.svelte.ts`. Only the editor, the dialogs with their own
  form and the quick note call `api` on their own.
- Every visible text goes through `t()` and exists in English and Latin American Spanish.
- Colors come from the variables in `app.css`. The only loose ones are the flags and `print.css`.
- Icon-only buttons need `aria-label` and `title`.
- Check both themes, both languages and the smallest window (760 × 520).
- A new call to Rust also needs its fictional answer in `lib/demo.ts`.
- What the editor writes on its own goes in `lib/typing.ts`, with a test, and in both cheat sheets.
