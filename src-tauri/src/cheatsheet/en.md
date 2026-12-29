# Cheat sheet

Everything you can write here, and how. Try it in this same note: if you break it, open **History** or create it again from Settings. See how each thing is written with the **Code view** (`⌘E`).

## While you write

Type the sign at the start of a line, then a space.

| Write | You get |
| --- | --- |
| `#` `##` `###` | A large, medium or small heading |
| `[]` | A task to check |
| `*` or `-` | A list |
| `1.` | A numbered list |
| `>` | A toggle list, to open and close |
| `"` | A quote |
| ` ``` ` and Enter | A block of code |
| `---` | A divider |
| `/` | The menu with all of them |
| `[[` | A link to another note |
| `#name` | A tag |

## Text

**Bold** with `**bold**`, *italic* with `*italic*`, ~~crossed out~~ with `~~crossed out~~` and `code` with one `` ` `` at each side.

A [link](https://example.com) is `[link](https://example.com)`. With the cursor away from it, click it with ⌘ to open it.

## Lists

- One
- Two
  - Tab puts it inside, and ⇧Tab takes it out

1. First
2. Second

- [x] A finished task
- [ ] One to do: click its box, or press `⌘Enter`

> [!toggle]+ A toggle list: click the arrow
> What is inside goes here.
> - It can have lists
> - [ ] And tasks
> > [!toggle]- Another one, closed
> > You found me.

> A quote, for what somebody else said.

## Code

Write the language after the three ` ``` ` to give it color.

```js
// Adds the prices, with tax
const total = (prices, tax = 0.16) =>
  prices.reduce((sum, price) => sum + price, 0) * (1 + tax);

console.log(`Total: ${total([120, 80])}`);
```

```python
def greet(name: str) -> str:
    return f"Hello, {name}"
```

## Tables

Write `| Name | Price |` and press Enter. Click a cell to change it. Tab goes to the next one, and in the last one it adds a row.

| Fruit | Pieces |
| :--- | ---: |
| Mango | 3 |
| Papaya | 1 |

## Images

Paste one, drag it here, or use the **+** button. They stay inside the app.

## Notes that connect

[[My first note]] opens that note with a ⌘ click, or creates it. At the bottom of each note you see which ones link to it.

Tags such as #guide gather notes from any folder. They are in the menu at the top of the list.

## Shortcuts

| Keys | What they do |
| --- | --- |
| `⌘N` | New note |
| `⇧⌘N` | New folder |
| `⌘D` | Duplicate the note |
| `⌘F` | Search |
| `⌘E` | Code or formatted view |
| `⇧⌘H` | History of the note |
| `⌘Z` `⇧⌘Z` | Undo and redo, even after quitting |
| `⌘B` `⌘I` `⌘K` | Bold, italic, link |
| `⌥⌘1` `⌥⌘2` `⌥⌘3` | Headings |
| `⇧⌘L` | Tasks |
| `⌘Enter` | Check a task, open or close a toggle |
| `⌃⌥N` | Quick note, from any app |
| `⌃⌘L` | Close the locked notes |
| `⇧⌘I` `⇧⌘E` | Import and export |
| `⌘P` | Print or save as PDF |
| `⇧⌘/` | This cheat sheet |

## More

- **History**: what each note said before. Move the slider and restore what you want.
- **Lock**: in the **⋯** menu. The note is encrypted with your password.
- **Pin, move and order**: right click a note. With the custom order, drag them.
- **Export**: with or without history, images and locked notes.
