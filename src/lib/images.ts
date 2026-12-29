/** Images of the notes, brought from Rust once and kept while they are on screen. */
import { api } from './api';

const kept = new Map<string, Promise<string>>();

/** An address that `<img>` can show. */
export function picture(note: string, id: string): Promise<string> {
  const key = `${note} ${id}`;
  let found = kept.get(key);
  if (!found) {
    found = api.image(note, id).then((data) => URL.createObjectURL(new Blob([data])));
    // It may be there later, as when a locked note opens.
    found.catch(() => kept.delete(key));
    kept.set(key, found);
  }
  return found;
}

/** Those of locked notes do not stay in memory after closing them. */
export function forgetPictures() {
  for (const one of kept.values()) one.then(URL.revokeObjectURL, () => {});
  kept.clear();
}

export const imageId = (address: string) => /^image:([\w-]+)$/.exec(address)?.[1] ?? null;
