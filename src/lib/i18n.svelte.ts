/** Interface texts: `key: [English, Spanish]`. */
import { texts } from './texts';
import type { Keep, Language as Code } from './types';

export const messages = {
  ...texts,
  all: ['All notes', 'Todas las notas'],
  deleted: ['Recently deleted', 'Eliminadas'],
  folders: ['Folders', 'Carpetas'],
  noFolder: ['No folder', 'Sin carpeta'],
  search: ['Search', 'Buscar'],
  clear: ['Clear', 'Borrar'],
  newNote: ['New note', 'Nota nueva'],
  untitled: ['New note', 'Nota nueva'],
  noText: ['No more text', 'Sin más texto'],
  pinned: ['Pinned', 'Fijadas'],
  notes: ['Notes', 'Notas'],
  settings: ['Settings', 'Ajustes'],
  more: ['More', 'Más'],
  close: ['Close', 'Cerrar'],
  cancel: ['Cancel', 'Cancelar'],
  retry: ['Try again', 'Reintentar'],
  undo: ['Undo', 'Deshacer'],

  sort: ['Order', 'Orden'],
  'sort.edited': ['Last edited', 'Última edición'],
  'sort.created': ['Created', 'Creación'],
  'sort.title': ['Title', 'Título'],
  'sort.custom': ['Custom order', 'Orden personalizado'],
  sortDefault: ['Same as the rest', 'Igual que el resto'],
  sortHint: ['Drag the notes to order them', 'Arrastra las notas para ordenarlas'],
  drag: ['Drag, or press Option and an arrow', 'Arrastra, o presiona Opción y una flecha'],

  choose: ['Select notes', 'Seleccionar notas'],
  chooseAll: ['Select all', 'Marcar todas'],
  chooseNone: ['Select none', 'Quitar todas'],
  done: ['Done', 'Listo'],
  chosenNone: ['Choose notes from the list', 'Elige notas de la lista'],
  chosenOne: ['1 note selected', '1 nota seleccionada'],
  chosenMany: ['{n} notes selected', '{n} notas seleccionadas'],

  pin: ['Pin', 'Fijar'],
  unpin: ['Unpin', 'Quitar de fijadas'],
  duplicate: ['Duplicate', 'Duplicar'],
  move: ['Move to…', 'Mover a…'],
  delete: ['Delete', 'Eliminar'],
  restore: ['Restore', 'Restaurar'],
  erase: ['Delete forever', 'Eliminar para siempre'],
  eraseAll: ['Empty', 'Vaciar'],
  eraseOne: ['Delete this note forever?', '¿Eliminar esta nota para siempre?'],
  eraseMany: ['Delete {n} notes forever?', '¿Eliminar {n} notas para siempre?'],
  eraseText: ['This cannot be undone.', 'No se puede deshacer.'],
  deletedOne: ['Note deleted', 'Nota eliminada'],
  deletedMany: ['{n} notes deleted', '{n} notas eliminadas'],
  restoredOne: ['Note restored', 'Nota restaurada'],
  restoredMany: ['{n} notes restored', '{n} notas restauradas'],
  isDeleted: ['Notes stay here for 30 days. Restore this one to edit it.', 'Las notas se quedan aquí 30 días. Restaura esta para editarla.'],

  newFolder: ['New folder', 'Carpeta nueva'],
  editFolder: ['Edit folder', 'Editar carpeta'],
  editNamed: ['Edit {name}', 'Editar {name}'],
  name: ['Name', 'Nombre'],
  within: ['Inside', 'Dentro de'],
  noParent: ['Nothing, on its own', 'Ninguna, por su cuenta'],
  create: ['Create', 'Crear'],
  save: ['Save', 'Guardar'],
  deleteFolder: ['Delete folder', 'Eliminar carpeta'],
  deleteFolderTitle: ['Delete “{name}”?', '¿Eliminar “{name}”?'],
  deleteFolderText: [
    'The folders inside go too. Their notes stay in Recently deleted for 30 days.',
    'También se van las carpetas de adentro. Sus notas quedan 30 días en Eliminadas.',
  ],

  codeView: ['Code view', 'Vista código'],
  formatView: ['Formatted view', 'Vista formato'],
  view: ['View', 'Vista'],
  heading: ['Heading', 'Título'],
  bold: ['Bold', 'Negrita'],
  italic: ['Italic', 'Cursiva'],
  bullets: ['List', 'Lista'],
  numbers: ['Numbered list', 'Lista numerada'],
  tasks: ['Task list', 'Lista de tareas'],
  quote: ['Quote', 'Cita'],
  link: ['Link', 'Enlace'],
  openLink: ['⌘ click to open', '⌘ clic para abrir'],
  write: ['Write something. The first line is the title.', 'Escribe algo. La primera línea es el título.'],
  textOf: ['Text of the note', 'Texto de la nota'],
  edited: ['Edited {date}', 'Editada {date}'],
  yesterday: ['Yesterday', 'Ayer'],

  emptyAll: ['Your first note starts here', 'Aquí empieza tu primera nota'],
  emptyFolder: ['This folder has no notes', 'Esta carpeta no tiene notas'],
  emptyDeleted: ['Nothing deleted', 'Nada eliminado'],
  emptySearch: ['No note says “{text}”', 'Ninguna nota dice “{text}”'],
  nothingOpen: ['Choose a note, or write a new one', 'Elige una nota o escribe una nueva'],

  general: ['General', 'General'],
  about: ['About', 'Acerca de'],
  theme: ['Theme', 'Tema'],
  'theme.system': ['System', 'Sistema'],
  'theme.dark': ['Dark', 'Oscuro'],
  'theme.light': ['Light', 'Claro'],
  language: ['Language', 'Idioma'],
  sortAll: ['Order of the notes', 'Orden de las notas'],
  sortAllText: ['A folder can have its own', 'Cada carpeta puede tener el suyo'],
  version: ['Version', 'Versión'],
  tagline: ['Your notes, in Markdown, only on this Mac.', 'Tus notas, en Markdown, solo en esta Mac.'],
  by: ['Made by VlV. Free and open source, under the MIT License.', 'Hecha por VlV. Gratis y de código abierto, con licencia MIT.'],
  author: ['Author', 'Autor'],
  license: ['License', 'Licencia'],

  brokenTitle: ['Your notes could not be opened', 'No se pudieron abrir tus notas'],
  'error.store': ['The change could not be saved.', 'No se pudo guardar el cambio.'],
  'error.newer': [
    'These notes were saved by a later version of the app. Install that version to open them.',
    'Una versión más nueva de la app guardó estas notas. Instala esa versión para abrirlas.',
  ],
  'error.missing': ['That is not there anymore.', 'Eso ya no existe.'],
  'error.deleted': ['This note is deleted. Restore it to edit it.', 'Esta nota está eliminada. Restáurala para editarla.'],
  'error.name': ['Write a name of up to 80 characters.', 'Escribe un nombre de hasta 80 caracteres.'],
  'error.loop': ['A folder cannot go inside itself.', 'Una carpeta no puede ir dentro de sí misma.'],
  'error.link': ['Only web pages and mail addresses can be opened.', 'Solo se pueden abrir páginas web y correos.'],
  'error.unknown': ['Something went wrong.', 'Algo salió mal.'],
} satisfies Record<string, [string, string]>;

export type Key = keyof typeof messages;

class Language {
  current = $state<Code>('en');
}
export const language = new Language();

export function t(key: Key, values: Record<string, string | number> = {}): string {
  const text = messages[key][language.current === 'es' ? 1 : 0]!;
  return text.replace(/\{(\w+)\}/g, (hole, name) => String(values[name] ?? hole));
}

export const errorText = (code: string) => t(`error.${code}` in messages ? (`error.${code}` as Key) : 'error.unknown');

export const keepText = (keep: Keep) => t(`keep.${keep}`);

/** Day and time, for the history. */
export const exact = (time: number) =>
  new Date(time).toLocaleString(language.current === 'es' ? 'es-MX' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

/** Like `moment`, and always with the time. */
export function momentAndTime(time: number): string {
  const hour = new Date(time).toLocaleTimeString(language.current === 'es' ? 'es-MX' : 'en-US', { hour: 'numeric', minute: '2-digit' });
  const day = moment(time);
  return day === hour ? hour : `${day}, ${hour}`;
}

/** Time today, then yesterday, the day of the week, and the date. */
export function moment(time: number, now = Date.now()): string {
  const locale = language.current === 'es' ? 'es-MX' : 'en-US';
  const date = new Date(time);
  const day = (value: number) => new Date(value).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(time)) / 86_400_000);
  if (days <= 0) return date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return t('yesterday');
  if (days < 7) return date.toLocaleDateString(locale, { weekday: 'long' });
  const year = date.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric';
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year });
}
