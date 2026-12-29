import type { Folder } from './types';

/** Every folder under the one that holds it, with its level. */
export function tree(folders: Folder[], parent: string | null = null, depth = 0): { folder: Folder; depth: number }[] {
  return folders.filter((folder) => folder.parent === parent).flatMap((folder) => [{ folder, depth }, ...tree(folders, folder.id, depth + 1)]);
}

/** A folder and all those inside. */
export function inside(folders: Folder[], id: string): string[] {
  return [id, ...folders.filter((folder) => folder.parent === id).flatMap((folder) => inside(folders, folder.id))];
}
