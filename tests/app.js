// Runs inside the window of the real app. `scripts/test-app.mjs` starts it and reads what it reports.
// PART is written before this text.
(async () => {
  const { invoke } = window.__TAURI_INTERNALS__;
  const report = (text, last = false) => invoke('report', { text, last });
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const all = (selector) => [...document.querySelectorAll(selector)];
  async function until(what, test) {
    for (const end = Date.now() + 5000; Date.now() < end; await pause(30)) {
      const value = await test();
      if (value) return value;
    }
    throw new Error(`waited for: ${what}\n${document.body.innerText.slice(0, 600)}`);
  }
  async function check(name, run) {
    try {
      await run();
      await report(`✓ ${name}`);
    } catch (error) {
      await report(`✗ ${name}\n    ${error?.message ?? JSON.stringify(error)}`);
    }
  }
  const equal = (got, wanted) => {
    if (JSON.stringify(got) !== JSON.stringify(wanted)) throw new Error(`got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
  };
  /** Clicks what is really at that point, so anything on top makes it fail. */
  async function click(target, options = {}) {
    const element = typeof target === 'string' ? await until(target, () => named(target)) : target;
    element.scrollIntoView({ block: 'nearest' });
    const { left, top, width, height } = element.getBoundingClientRect();
    const [clientX, clientY] = [left + width / 2, top + height / 2];
    const hit = document.elementFromPoint(clientX, clientY);
    if (!element.contains(hit)) throw new Error(`something covers ${element.outerHTML.slice(0, 120)}: ${hit?.outerHTML.slice(0, 120)}`);
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) hit.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, ...options }));
    await pause(60);
  }
  /** A button by its name, the ones of an open dialog first. */
  const named = (name) => {
    const inside = all('dialog[open]').at(-1) ?? document;
    return [...inside.querySelectorAll('button')].find((one) => one.offsetParent !== null && (one.getAttribute('aria-label') ?? one.querySelector('.cut')?.textContent ?? one.textContent).trim() === name);
  };
  const titles = () => all('.note .title').map((one) => one.textContent.trim());
  const row = (title) => all('.note').find((one) => one.querySelector('.title').textContent.trim() === title);
  const text = () => document.querySelector('.cm-content').innerText.replaceAll('\u200b', '');
  const type = async (words) => {
    document.querySelector('.cm-content').focus();
    document.execCommand('insertText', false, words);
    await pause(60);
  };
  const menu = (event) => invoke('plugin:event|emit', { event: 'menu', payload: event });
  const stored = async () => (await invoke('view', { place: { kind: 'all' }, search: '' })).notes;

  await until('the notes', () => titles().length);

  if (PART === 1) {
    await check('the notes open with their format', async () => {
      equal([titles()[0], document.querySelectorAll('.cm-box').length], ['Trip to Oaxaca', 3]);
      if (text().includes('**') || !text().includes('November')) throw new Error(text());
    });
    await check('code shows the signs, from the button and from the menu', async () => {
      await click('Code');
      await until('signs', () => text().includes('**November**'));
      await menu('code');
      await until('format', () => !text().includes('**'));
    });
    await check('a new note saves what is written', async () => {
      await click('New note');
      await until('an empty note', () => row('New note'));
      await type('# Canción');
      await until('the title', () => row('Canción'));
      await until('the text on disk', async () => (await stored()).some((note) => note.title === 'Canción'));
    });
    await check('undo comes back to a note after opening another', async () => {
      await click(row('Garden ideas'));
      await until('the other note', () => text().includes('Lavender'));
      await click(row('Canción'));
      await until('the note', () => text().includes('Canción'));
      await menu('undo');
      await until('the text undone', () => !text().includes('Canción'));
      await menu('redo');
      await until('the text again', () => text().includes('Canción'));
    });
    await check('a new note without text goes away', async () => {
      const before = (await stored()).length;
      await menu('new-note');
      await until('an empty note', () => row('New note'));
      await click(row('Canción'));
      await until('the empty one gone', () => !row('New note'));
      equal((await stored()).length, before);
    });
    await check('search ignores accents and looks inside', async () => {
      const field = document.querySelector('.find input');
      const look = (words) => { field.value = words; field.dispatchEvent(new Event('input', { bubbles: true })); };
      look('cancion');
      await until('one note', () => titles().join() === 'Canción');
      look('lavender');
      await until('another', () => titles().join() === 'Garden ideas');
      look('');
      await until('every note', () => titles().length === 6);
    });
    await check('a folder is created with its notes', async () => {
      await click('All notes');
      await click('New folder');
      const field = await until('the name', () => document.querySelector('#folder-name'));
      field.value = 'Work';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await pause(50);
      await click('Create');
      await until('the folder', () => named('Work') && !titles().length);
      await click(all('.top .square')[0]);
      await type('# Plan');
      await until('the note', () => row('Plan'));
      await click('Work');
      await click('All notes');
      await until('every note', () => titles().length === 7);
    });
    await check('the order by hand can be changed by dragging', async () => {
      await click(all('.where .square')[1]);
      await click('Custom order');
      await until('notes to drag', () => document.querySelector('.note[draggable=true]'));
      const from = titles();
      const [moved, target] = [row(from[2]), row(from[4])];
      const data = new DataTransfer();
      const { bottom, left } = target.getBoundingClientRect();
      moved.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
      await pause(30);
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: left + 5, clientY: bottom - 3, dataTransfer: data }));
      await pause(30);
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
      const wanted = [from[0], from[1], from[3], from[4], from[2], ...from.slice(5)];
      await until('the new order', () => titles().join() === wanted.join());
      equal((await stored()).map((note) => note.title), wanted);
    });
    await check('several notes are deleted, and undo brings them back', async () => {
      await click('Select notes');
      await click(row('Plan'));
      await click(row('Pizza dough'));
      await click('Delete');
      await until('two less', () => titles().length === 5);
      await click('Undo');
      await until('all of them', () => titles().length === 7);
    });
    await check('deleting forever asks first', async () => {
      await click(row('Plan'));
      await until('the note', () => text().includes('Plan'));
      await click(document.querySelector('section [aria-label=More]'));
      await click('Delete');
      await click(document.querySelector('button[aria-label="Recently deleted"]'));
      await until('the deleted one', () => titles().join() === 'Plan');
      await click('Empty');
      await click('Cancel');
      equal(titles(), ['Plan']);
      await click('Empty');
      await click('Delete forever');
      await until('nothing', () => !titles().length);
      await click(document.querySelector('button[aria-label="Recently deleted"]'));
      await until('the rest', () => titles().length === 6);
    });
    await check('settings change language and theme', async () => {
      await menu('settings');
      await click('Español');
      await click('Claro');
      equal([document.documentElement.lang, document.documentElement.dataset.theme], ['es', 'light']);
      await click('Acerca de');
      await until('the version', () => document.querySelector('.about')?.innerText.includes('0.1.0'));
      await click('Cerrar');
    });
    await check('a link that is not a page does not open', async () => {
      const code = await invoke('open_link', { address: 'file:///etc/hosts' }).catch((error) => error.code);
      equal(code, 'link');
    });
    await report('part 1 ended');
    await click(row('Canción'));
    await until('the note', () => text().includes('Canción'));
    // Quitting right after a key.
    await type('Última frase ');
    await menu('quit');
  } else {
    await check('everything is there after quitting, even the last words', async () => {
      const notes = await stored();
      equal([document.documentElement.lang, notes.length], ['es', 6]);
      const found = await invoke('view', { place: { kind: 'all' }, search: 'ultima frase' });
      equal(found.notes.length, 1);
    });
    await report('part 2 ended', true);
  }
})();
