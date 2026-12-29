import { expect, test } from 'vitest';
import { language, messages, moment } from './i18n.svelte';

test('both languages have every text, with the same values', () => {
  const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();
  for (const [key, [english, spanish]] of Object.entries(messages)) {
    expect(english && spanish, key).toBeTruthy();
    expect(holes(spanish!), key).toEqual(holes(english!));
  }
});

test('dates', () => {
  const now = new Date(2026, 11, 29, 9).getTime();
  const at = (month: number, day: number, hour: number, year = 2026) => moment(new Date(year, month, day, hour).getTime(), now);
  expect([at(11, 28, 23), at(11, 24, 8), at(10, 2, 8), at(10, 2, 8, 2025)]).toEqual(['Yesterday', 'Thursday', 'Nov 2', 'Nov 2, 2025']);
  expect(at(11, 29, 8)).toMatch(/^8:00/);
  language.current = 'es';
  expect([at(11, 28, 1), at(11, 24, 8)]).toEqual(['Ayer', 'jueves']);
  language.current = 'en';
});
