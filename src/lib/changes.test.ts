import { expect, test } from 'vitest';
import { change } from './changes';

test('each version says how many lines changed, and the first words', () => {
  expect(change('one\ntwo', 'one\ntwo\nthree\nfour')).toEqual({ added: 2, removed: 0, words: 'three four', gone: false });
  expect(change('one\ntwo\nthree', 'one')).toEqual({ added: 0, removed: 2, words: 'two three', gone: true });
  expect(change('if you break it', 'if you break this it')).toMatchObject({ added: 1, removed: 0, words: 'this', gone: false });
  expect(change('# Trip\nFour days', '# Trip\nThree days')).toMatchObject({ added: 1, removed: 1, words: 'Three' });
  expect(change('one', 'one\n- [ ] Get the [map](https://example.com)').words).toBe('Get the map');
  expect(change('same', 'same')).toEqual({ added: 0, removed: 0, words: '', gone: true });
});
