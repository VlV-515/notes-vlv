//! The notes and their folders, in one SQLite file. Nothing here knows about windows.

mod archive;
mod body;
mod history;
mod images;
mod links;
mod lock;

pub use archive::{Incoming, Info, Scope, Taken, What, free_name};

use crate::error::{AppError, Result};
use crate::models::{Folder, Note, Place, Row, Settings, Sort, Time, Vault, View};
use crate::text::{TOGGLE_CLOSED, TOGGLE_OPEN, fold, summary};
use crate::vault::Key;
use rusqlite::{Connection, OptionalExtension, functions::FunctionFlags, params};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const VERSION: i64 = 2;
/// How long a deleted note can come back.
const KEEP_DELETED: Time = 30 * 86_400_000;
const LONGEST_NAME: usize = 80;

/// The tables of version 1. A new database also starts here and takes the steps below.
const TABLES: &str = "
CREATE TABLE folders (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, parent TEXT REFERENCES folders (id) ON DELETE CASCADE, sort TEXT
);
CREATE TABLE notes (
    id TEXT PRIMARY KEY, folder TEXT REFERENCES folders (id) ON DELETE SET NULL,
    text TEXT NOT NULL, title TEXT NOT NULL, preview TEXT NOT NULL,
    created INTEGER NOT NULL, edited INTEGER NOT NULL, deleted INTEGER,
    pinned INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL
);
CREATE INDEX notes_folder ON notes (folder);
CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
";

/// From version 1 to 2: history, locked notes, images, tags and links. In a locked note `text` is
/// empty and `secret` has it encrypted, here and in `versions` and `steps`.
const STEP_2: &str = "
ALTER TABLE notes ADD COLUMN locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notes ADD COLUMN secret BLOB;
CREATE TABLE versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    time INTEGER NOT NULL, replaced INTEGER NOT NULL, text TEXT NOT NULL, secret BLOB
);
CREATE INDEX versions_note ON versions (note, replaced);
CREATE INDEX versions_replaced ON versions (replaced);
CREATE TABLE steps (
    note TEXT PRIMARY KEY REFERENCES notes (id) ON DELETE CASCADE,
    saved INTEGER NOT NULL, text TEXT NOT NULL, secret BLOB
);
CREATE TABLE images (
    note TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE, id TEXT NOT NULL,
    kind TEXT NOT NULL, added INTEGER NOT NULL, locked INTEGER NOT NULL, data BLOB NOT NULL,
    PRIMARY KEY (note, id)
);
CREATE TABLE tags (
    note TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE, id TEXT NOT NULL, name TEXT NOT NULL,
    PRIMARY KEY (note, id)
);
CREATE INDEX tags_id ON tags (id);
CREATE TABLE links (
    note TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE, title TEXT NOT NULL,
    target TEXT REFERENCES notes (id) ON DELETE SET NULL,
    PRIMARY KEY (note, title)
);
CREATE INDEX links_target ON links (target);
CREATE INDEX links_title ON links (title);
CREATE TABLE lock (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
PRAGMA user_version = 2;
";

const ROW: &str = "id, title, preview, folder, pinned, created, edited, deleted, locked";

pub struct Store {
    conn: Connection,
    /// Only while the locked notes are open.
    key: Option<Key>,
    /// When a locked note was last used.
    used: Time,
}

pub fn now() -> Time {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_millis() as Time)
}

fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

fn missing() -> AppError {
    AppError::new("missing", "")
}

fn read_row(row: &rusqlite::Row) -> rusqlite::Result<Row> {
    Ok(Row {
        id: row.get("id")?,
        title: row.get("title")?,
        preview: row.get("preview")?,
        folder: row.get("folder")?,
        pinned: row.get("pinned")?,
        created: row.get("created")?,
        edited: row.get("edited")?,
        deleted: row.get("deleted")?,
        locked: row.get("locked")?,
    })
}

impl Store {
    pub fn open(dir: &Path) -> Result<Self> {
        std::fs::create_dir_all(dir)?;
        let mut conn = Connection::open(dir.join("notes.sqlite"))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", true)?;
        // What is deleted or encrypted does not stay readable in the free space of the file.
        conn.pragma_update(None, "secure_delete", true)?;
        let flags = FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC;
        conn.create_scalar_function("fold", 1, flags, |args| Ok(fold(&args.get::<String>(0)?)))?;
        let version = conn.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))?;
        // Made by a later version of the app: writing there could lose something.
        if version > VERSION {
            return Err(AppError::new("newer", version.to_string()));
        }
        // All the steps or none.
        let tx = conn.transaction()?;
        if version < 1 {
            tx.execute_batch(TABLES)?;
        }
        if version < 2 {
            tx.execute_batch(STEP_2)?;
        }
        tx.commit()?;
        let store = Self { conn, key: None, used: 0 };
        if version == 1 {
            store.index_all()?;
        }
        // Notes that never had text, left by a session that ended without closing them.
        store.conn.execute("DELETE FROM notes WHERE edited = created AND trim(text) = '' AND NOT locked", [])?;
        store.purge(now())?;
        store.tidy_images(now())?;
        Ok(store)
    }

    fn purge(&self, now: Time) -> Result<()> {
        let mut deleted = self.conn.prepare_cached("DELETE FROM notes WHERE deleted < ?1")?;
        deleted.execute([now - KEEP_DELETED])?;
        self.purge_history(now)
    }

    /// Everything inside happens or nothing does.
    fn whole<T>(&self, work: impl FnOnce() -> Result<T>) -> Result<T> {
        let tx = self.conn.unchecked_transaction()?;
        let done = work()?;
        tx.commit()?;
        Ok(done)
    }

    // Settings

    pub fn settings(&self) -> Result<Settings> {
        let json: Option<String> = self.conn.query_row("SELECT json FROM settings", [], |row| row.get(0)).optional()?;
        Ok(json.map(|json| serde_json::from_str(&json)).transpose()?.unwrap_or_default())
    }

    pub fn save_settings(&self, settings: &Settings) -> Result<()> {
        let json = serde_json::to_string(settings)?;
        self.conn.execute("INSERT INTO settings VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET json = ?1", [json])?;
        Ok(())
    }

    // Reading

    /// With a search, `place` is not a limit: it looks at every note that is not deleted.
    pub fn view(&self, place: Place, search: &str) -> Result<View> {
        self.purge(now())?;
        let mut folders = self.folders()?;
        // The folder on screen may be gone.
        let place = match place {
            Place::Folder(id) if !folders.iter().any(|folder| folder.id == id) => Place::All,
            place => place,
        };
        let mut direct: HashMap<String, usize> = HashMap::new();
        let mut total = 0;
        let mut query = self.conn.prepare_cached("SELECT folder, count(*) FROM notes WHERE deleted IS NULL GROUP BY folder")?;
        for group in query.query_map([], |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, usize>(1)?)))? {
            let (folder, count) = group?;
            total += count;
            if let Some(folder) = folder {
                direct.insert(folder, count);
            }
        }
        let counts: Vec<usize> =
            folders.iter().map(|folder| inside(&folders, &folder.id).iter().filter_map(|id| direct.get(id)).sum()).collect();
        for (folder, count) in folders.iter_mut().zip(counts) {
            folder.count = count;
        }
        let deleted = self.conn.query_row("SELECT count(*) FROM notes WHERE deleted IS NOT NULL", [], |row| row.get(0))?;
        let own = match &place {
            Place::Folder(id) => self.folder_sort(id)?,
            _ => None,
        };
        let sort = own.map_or_else(|| self.settings().map(|settings| settings.sort), Ok)?;
        let tags = self.tags()?;
        // So may the tag.
        let place = match place {
            Place::Tag(id) if !tags.iter().any(|tag| tag.id == id) => Place::All,
            place => place,
        };
        let notes = self.rows(&place, sort, search, &folders)?;
        let locked = self.conn.query_row("SELECT count(*) FROM notes WHERE locked", [], |row| row.get(0))?;
        let vault = match (&self.key, self.lock()?) {
            (_, None) => Vault::None,
            (None, _) => Vault::Closed,
            _ => Vault::Open,
        };
        Ok(View { place, folders, tags, total, deleted, sort, own_sort: own.is_some(), notes, vault, locked })
    }

    fn rows(&self, place: &Place, sort: Sort, search: &str, folders: &[Folder]) -> Result<Vec<Row>> {
        let order = match sort {
            Sort::Edited => "edited DESC",
            Sort::Created => "created DESC",
            Sort::Title => "title = '', fold(title)",
            Sort::Custom => "position",
        };
        let search = fold(search.trim());
        let (filter, order) = match place {
            _ if !search.is_empty() => ("deleted IS NULL AND (locked OR instr(fold(text), ?1) > 0)", format!("pinned DESC, {order}")),
            Place::Deleted => ("deleted IS NOT NULL", "deleted DESC".to_owned()),
            _ => ("deleted IS NULL", format!("pinned DESC, {order}")),
        };
        let filter = if search.is_empty() { format!("{filter} AND ?1 = ''") } else { filter.to_owned() };
        let sql = format!("SELECT {ROW} FROM notes WHERE {filter} ORDER BY {order}, id");
        let mut query = self.conn.prepare_cached(&sql)?;
        let mut rows = query.query_map([&search], read_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
        if !search.is_empty() {
            // The text of a locked note is only searched while it is open.
            rows.retain(|row| {
                !row.locked || fold(&row.title).contains(&search) || self.text(&row.id).is_ok_and(|text| fold(&text).contains(&search))
            });
            return Ok(rows);
        }
        match place {
            Place::Folder(id) => {
                let within = inside(folders, id);
                rows.retain(|row| row.folder.as_ref().is_some_and(|folder| within.contains(folder)));
            }
            Place::Tag(id) => {
                let mut query = self.conn.prepare_cached("SELECT note FROM tags WHERE id = ?1")?;
                let with = query.query_map([id], |row| row.get::<_, String>(0))?.collect::<rusqlite::Result<HashSet<_>>>()?;
                rows.retain(|row| with.contains(&row.id));
            }
            Place::All | Place::Deleted => {}
        }
        Ok(rows)
    }

    fn row(&self, id: &str) -> Result<Row> {
        let sql = format!("SELECT {ROW} FROM notes WHERE id = ?1");
        self.conn.query_row(&sql, [id], read_row).optional()?.ok_or_else(missing)
    }

    pub fn note(&self, id: &str) -> Result<Note> {
        let row = self.row(id)?;
        let closed = row.locked && self.key.is_none();
        let (text, steps) = if closed { Default::default() } else { (self.text(id)?, self.steps(id)?) };
        let linked = self.linked(id)?.len();
        Ok(Note { row, text, steps, closed, linked })
    }

    // Notes

    pub fn create_note(&self, place: &Place) -> Result<String> {
        let folder = match place {
            Place::Folder(id) => {
                self.check_folder(id)?;
                Some(id)
            }
            _ => None,
        };
        let id = new_id();
        self.conn.execute(
            "INSERT INTO notes (id, folder, text, title, preview, created, edited, position)
             VALUES (?1, ?2, '', '', '', ?3, ?3, (SELECT coalesce(min(position), 0) - 1 FROM notes))",
            params![id, folder, now()],
        )?;
        Ok(id)
    }

    /// `steps` are the undo steps that lead to this text.
    pub fn save_note(&self, id: &str, text: &str, steps: Option<&str>) -> Result<()> {
        self.save_note_at(id, text, steps, now())
    }

    fn save_note_at(&self, id: &str, text: &str, steps: Option<&str>, now: Time) -> Result<()> {
        self.whole(|| {
            let row = self.row(id)?;
            if row.deleted.is_some() {
                return Err(AppError::new("deleted", ""));
            }
            let old = self.text(id)?;
            if old != text {
                // Folding a part is not writing: it changes neither the date nor the history.
                if unfolded(&old) == unfolded(text) {
                    self.put_text(&row, text, row.edited)?;
                } else {
                    self.keep_before(&row, &old, text, now)?;
                    self.hold_links(&row, now)?;
                    self.put_text(&row, text, now)?;
                }
            }
            self.save_steps(&row, steps, now)
        })
    }

    /// Writes the text and all that comes from it.
    fn put_text(&self, row: &Row, text: &str, edited: Time) -> Result<()> {
        let (title, preview) = summary(text);
        let (plain, secret) = self.wrap(row.locked, "text", text)?;
        // `edited` is always after `created`: this tells apart a note that never had text.
        self.conn.prepare_cached("UPDATE notes SET text = ?2, secret = ?3, title = ?4, preview = ?5, edited = max(?6, created + 1) WHERE id = ?1")?.execute(
            params![row.id, plain, secret, title, if row.locked { "" } else { &preview }, edited],
        )?;
        self.index(&row.id, if row.locked { "" } else { text })?;
        self.bring_images(row, text)
    }

    /// Removes a new note that was left without writing. One that had text stays.
    pub fn discard_empty(&self, id: &str) -> Result<bool> {
        Ok(self.conn.execute("DELETE FROM notes WHERE id = ?1 AND edited = created AND text = '' AND NOT locked", [id])? > 0)
    }

    pub fn pin_notes(&mut self, ids: &[String], pinned: bool) -> Result<()> {
        self.each(ids, "UPDATE notes SET pinned = ?2 WHERE id = ?1 AND deleted IS NULL", pinned)
    }

    pub fn move_notes(&mut self, ids: &[String], folder: Option<&str>) -> Result<()> {
        if let Some(folder) = folder {
            self.check_folder(folder)?;
        }
        self.each(ids, "UPDATE notes SET folder = ?2 WHERE id = ?1 AND deleted IS NULL", folder)
    }

    pub fn delete_notes(&mut self, ids: &[String]) -> Result<()> {
        self.each(ids, "UPDATE notes SET deleted = ?2, pinned = 0 WHERE id = ?1 AND deleted IS NULL", now())
    }

    pub fn restore_notes(&mut self, ids: &[String]) -> Result<()> {
        self.each(ids, "UPDATE notes SET deleted = ?2 WHERE id = ?1", None::<Time>)
    }

    /// For good. Only notes that were already deleted.
    pub fn erase_notes(&mut self, ids: &[String]) -> Result<()> {
        self.each(ids, "DELETE FROM notes WHERE id = ?1 AND deleted IS NOT NULL AND ?2", true)
    }

    /// All of them or none.
    fn each(&mut self, ids: &[String], sql: &str, value: impl rusqlite::ToSql) -> Result<()> {
        let tx = self.conn.transaction()?;
        for id in ids {
            if tx.execute(sql, params![id, value])? == 0 {
                return Err(missing());
            }
        }
        Ok(tx.commit()?)
    }

    /// Each copy goes right after its note, without its history. Returns the copies.
    pub fn duplicate_notes(&self, ids: &[String]) -> Result<Vec<String>> {
        self.whole(|| {
            let mut copies = Vec::new();
            for id in ids {
                let copy = new_id();
                let made = self.conn.execute(
                    "INSERT INTO notes (id, folder, text, title, preview, created, edited, pinned, position, locked, secret)
                     SELECT ?2, folder, text, title, preview, ?3, ?3 + 1, pinned, position, locked, secret FROM notes
                     WHERE id = ?1 AND deleted IS NULL",
                    params![id, copy, now()],
                )?;
                if made == 0 {
                    return Err(missing());
                }
                for (table, columns) in [("images", "id, kind, added, locked, data"), ("tags", "id, name"), ("links", "title, target")] {
                    let sql = format!("INSERT INTO {table} (note, {columns}) SELECT ?2, {columns} FROM {table} WHERE note = ?1");
                    self.conn.execute(&sql, [id, &copy])?;
                }
                put_beside(&self.conn, &copy, id, true)?;
                copies.push(copy);
            }
            Ok(copies)
        })
    }

    /// Gives a note its place by hand, before or after another one.
    pub fn place_note(&mut self, id: &str, other: &str, after: bool) -> Result<()> {
        let tx = self.conn.transaction()?;
        put_beside(&tx, id, other, after)?;
        Ok(tx.commit()?)
    }

    // Folders

    fn folders(&self) -> Result<Vec<Folder>> {
        let mut query = self.conn.prepare_cached("SELECT id, name, parent FROM folders ORDER BY fold(name), id")?;
        let read = |row: &rusqlite::Row| Ok(Folder { id: row.get(0)?, name: row.get(1)?, parent: row.get(2)?, count: 0 });
        Ok(query.query_map([], read)?.collect::<rusqlite::Result<_>>()?)
    }

    fn check_folder(&self, id: &str) -> Result<()> {
        self.conn.query_row("SELECT 1 FROM folders WHERE id = ?1", [id], |_| Ok(())).optional()?.ok_or_else(missing)
    }

    fn folder_sort(&self, id: &str) -> Result<Option<Sort>> {
        let name: Option<String> = self.conn.query_row("SELECT sort FROM folders WHERE id = ?1", [id], |row| row.get(0))?;
        Ok(name.and_then(|name| Sort::from_name(&name)))
    }

    /// Creates a folder, or changes the name and place of one. Returns its id.
    pub fn save_folder(&self, id: Option<&str>, name: &str, parent: Option<&str>) -> Result<String> {
        let name = name.trim();
        if name.is_empty() || name.chars().count() > LONGEST_NAME {
            return Err(AppError::new("name", ""));
        }
        if let Some(parent) = parent {
            self.check_folder(parent)?;
        }
        let Some(id) = id else {
            let id = new_id();
            self.conn.execute("INSERT INTO folders (id, name, parent) VALUES (?1, ?2, ?3)", params![id, name, parent])?;
            return Ok(id);
        };
        self.check_folder(id)?;
        if parent.is_some_and(|parent| self.folders().is_ok_and(|folders| inside(&folders, id).contains(parent))) {
            return Err(AppError::new("loop", ""));
        }
        self.conn.execute("UPDATE folders SET name = ?2, parent = ?3 WHERE id = ?1", params![id, name, parent])?;
        Ok(id.to_owned())
    }

    /// Its notes, and those of the folders inside, go to the deleted ones.
    pub fn delete_folder(&mut self, id: &str) -> Result<()> {
        self.check_folder(id)?;
        let within = inside(&self.folders()?, id);
        let tx = self.conn.transaction()?;
        for folder in within {
            tx.execute(
                "UPDATE notes SET deleted = ?2, pinned = 0 WHERE folder = ?1 AND deleted IS NULL",
                params![folder, now()],
            )?;
        }
        tx.execute("DELETE FROM folders WHERE id = ?1", [id])?;
        Ok(tx.commit()?)
    }

    /// Without `sort`, the folder goes back to the order of the rest.
    pub fn set_sort(&self, place: &Place, sort: Option<Sort>) -> Result<()> {
        if let Place::Folder(id) = place {
            self.check_folder(id)?;
            self.conn.execute("UPDATE folders SET sort = ?2 WHERE id = ?1", params![id, sort.map(Sort::name)])?;
            return Ok(());
        }
        let settings = self.settings()?;
        self.save_settings(&Settings { sort: sort.unwrap_or_default(), ..settings })
    }

    #[cfg(debug_assertions)]
    pub fn is_empty(&self) -> Result<bool> {
        Ok(self.conn.query_row("SELECT NOT EXISTS (SELECT 1 FROM notes)", [], |row| row.get(0))?)
    }
}

/// The text with every part that folds open.
fn unfolded(text: &str) -> String {
    text.replace(TOGGLE_CLOSED, TOGGLE_OPEN)
}

/// A folder and all those inside.
fn inside(folders: &[Folder], id: &str) -> HashSet<String> {
    let mut found = HashSet::from([id.to_owned()]);
    loop {
        let before = found.len();
        for folder in folders {
            if folder.parent.as_ref().is_some_and(|parent| found.contains(parent)) {
                found.insert(folder.id.clone());
            }
        }
        if found.len() == before {
            return found;
        }
    }
}

fn put_beside(tx: &Connection, id: &str, other: &str, after: bool) -> Result<()> {
    let mut ids = tx
        .prepare_cached("SELECT id FROM notes WHERE id <> ?1 ORDER BY position, id")?
        .query_map([id], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let at = ids.iter().position(|one| one == other).ok_or_else(missing)?;
    ids.insert(at + usize::from(after), id.to_owned());
    let mut update = tx.prepare_cached("UPDATE notes SET position = ?2 WHERE id = ?1 AND position <> ?2")?;
    for (position, id) in ids.iter().enumerate() {
        update.execute(params![id, position as i64])?;
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use tempfile::{TempDir, tempdir};

    pub fn open() -> (TempDir, Store) {
        let dir = tempdir().unwrap();
        let store = Store::open(dir.path()).unwrap();
        (dir, store)
    }

    pub fn add(store: &Store, place: &Place, text: &str) -> String {
        let id = store.create_note(place).unwrap();
        store.save_note(&id, text, None).unwrap();
        id
    }

    pub fn titles(store: &Store, place: Place, search: &str) -> Vec<String> {
        store.view(place, search).unwrap().notes.into_iter().map(|note| note.title).collect()
    }

    fn date(store: &Store, id: &str, created: Time, edited: Time) {
        store.conn.execute("UPDATE notes SET created = ?2, edited = ?3 WHERE id = ?1", params![id, created, edited]).unwrap();
    }

    #[test]
    fn notes_survive_closing_the_app() {
        let (dir, store) = open();
        let id = add(&store, &Place::All, "# Garden\nLavender");
        drop(store);
        let note = Store::open(dir.path()).unwrap().note(&id).unwrap();
        assert_eq!(
            (note.text.as_str(), note.row.title.as_str(), note.row.preview.as_str()),
            ("# Garden\nLavender", "Garden", "Lavender")
        );
    }

    #[test]
    fn only_a_note_that_never_had_text_is_discarded() {
        let (dir, store) = open();
        let new = store.create_note(&Place::All).unwrap();
        let cleared = add(&store, &Place::All, "Something");
        store.save_note(&cleared, "", None).unwrap();
        assert!(store.discard_empty(&new).unwrap());
        assert!(!store.discard_empty(&cleared).unwrap());
        store.create_note(&Place::All).unwrap();
        drop(store);
        assert_eq!(Store::open(dir.path()).unwrap().view(Place::All, "").unwrap().total, 1);
    }

    #[test]
    fn every_order_keeps_the_pinned_first() {
        let (_dir, mut store) = open();
        let ids = ["b", "Á", "c"].map(|text| add(&store, &Place::All, text));
        date(&store, &ids[0], 1, 30);
        date(&store, &ids[1], 3, 10);
        date(&store, &ids[2], 2, 20);
        let order = |sort| {
            store.set_sort(&Place::All, Some(sort)).unwrap();
            titles(&store, Place::All, "").concat()
        };
        assert_eq!([order(Sort::Edited), order(Sort::Created), order(Sort::Title)], ["bcÁ", "Ácb", "Ábc"]);
        // New ones start at the top.
        assert_eq!(order(Sort::Custom), "cÁb");
        store.place_note(&ids[2], &ids[0], true).unwrap();
        assert_eq!(titles(&store, Place::All, "").concat(), "Ábc");
        store.place_note(&ids[2], &ids[1], false).unwrap();
        assert_eq!(titles(&store, Place::All, "").concat(), "cÁb");
        store.pin_notes(&ids[..1], true).unwrap();
        assert_eq!(titles(&store, Place::All, "").concat(), "bcÁ");
        assert!(store.place_note(&ids[0], "other", true).is_err());
    }

    #[test]
    fn a_folder_shows_what_is_inside_and_has_its_order() {
        let (_dir, mut store) = open();
        let home = store.save_folder(None, " Home ", None).unwrap();
        let garden = store.save_folder(None, "Garden", Some(&home)).unwrap();
        add(&store, &Place::Folder(home.clone()), "one");
        add(&store, &Place::Folder(garden.clone()), "two");
        add(&store, &Place::All, "three");
        let view = store.view(Place::Folder(home.clone()), "").unwrap();
        assert_eq!((view.notes.len(), view.total, view.own_sort), (2, 3, false));
        assert_eq!(view.folders.iter().map(|f| (f.name.as_str(), f.count)).collect::<Vec<_>>(), [("Garden", 1), ("Home", 2)]);
        store.set_sort(&Place::Folder(home.clone()), Some(Sort::Title)).unwrap();
        let view = store.view(Place::Folder(home.clone()), "").unwrap();
        assert!(view.own_sort && view.sort == Sort::Title);
        assert_eq!(store.view(Place::All, "").unwrap().sort, Sort::Edited);

        assert_eq!(store.save_folder(Some(&home), "Home", Some(&garden)).unwrap_err().code, "loop");
        assert_eq!(store.save_folder(None, "  ", None).unwrap_err().code, "name");

        store.delete_folder(&home).unwrap();
        let view = store.view(Place::Folder(home), "").unwrap();
        assert_eq!((view.place, view.total, view.deleted, view.folders.len()), (Place::All, 1, 2, 0));
    }

    #[test]
    fn deleted_notes_come_back_for_30_days() {
        let (_dir, mut store) = open();
        let ids = vec![add(&store, &Place::All, "one"), add(&store, &Place::All, "two")];
        assert_eq!(store.erase_notes(&ids).unwrap_err().code, "missing");
        store.delete_notes(&ids).unwrap();
        assert_eq!(store.save_note(&ids[0], "late", None).unwrap_err().code, "deleted");
        assert!(titles(&store, Place::All, "").is_empty() && titles(&store, Place::All, "one").is_empty());
        store.restore_notes(&ids[..1]).unwrap();
        assert_eq!(titles(&store, Place::All, ""), ["one"]);
        store.purge(now() + KEEP_DELETED - 60_000).unwrap();
        assert_eq!(titles(&store, Place::Deleted, ""), ["two"]);
        store.purge(now() + KEEP_DELETED + 60_000).unwrap();
        assert!(titles(&store, Place::Deleted, "").is_empty());
    }

    #[test]
    fn search_looks_at_every_folder_without_accents() {
        let (_dir, store) = open();
        let folder = store.save_folder(None, "Music", None).unwrap();
        add(&store, &Place::Folder(folder.clone()), "Letra\nUna canción");
        add(&store, &Place::All, "100% other_thing");
        assert_eq!(titles(&store, Place::All, "CANCION"), ["Letra"]);
        assert_eq!(titles(&store, Place::Folder(folder), "0% o"), ["100% other_thing"]);
    }

    #[test]
    fn copies_and_moves_are_all_or_nothing() {
        let (_dir, mut store) = open();
        let folder = store.save_folder(None, "Home", None).unwrap();
        let id = add(&store, &Place::All, "one");
        let copies = store.duplicate_notes(std::slice::from_ref(&id)).unwrap();
        assert_eq!((copies.len(), titles(&store, Place::All, "").len()), (1, 2));
        assert!(store.move_notes(&[id.clone(), "gone".into()], Some(&folder)).is_err());
        assert!(titles(&store, Place::Folder(folder.clone()), "").is_empty());
        assert!(store.move_notes(std::slice::from_ref(&id), Some("gone")).is_err());
        store.move_notes(&[id], Some(&folder)).unwrap();
        assert_eq!(titles(&store, Place::Folder(folder), "").len(), 1);
    }

    #[test]
    fn notes_of_version_1_keep_everything() {
        let dir = tempdir().unwrap();
        let old = Connection::open(dir.path().join("notes.sqlite")).unwrap();
        old.execute_batch(TABLES).unwrap();
        old.execute_batch(
            r##"PRAGMA user_version = 1;
            INSERT INTO folders VALUES ('f', 'Home', NULL, 'title');
            INSERT INTO notes VALUES ('a', 'f', '# One
#tag [[Two]]', 'One', '#tag Two', 1, 5, NULL, 1, 0), ('b', NULL, 'Two', 'Two', '', 2, 6, NULL, 0, 1);
            INSERT INTO settings VALUES (1, '{"language":"es","theme":"light","sort":"title"}');"##,
        )
        .unwrap();
        drop(old);
        let store = Store::open(dir.path()).unwrap();
        let view = store.view(Place::All, "").unwrap();
        assert_eq!((view.total, view.tags.len(), view.notes[0].pinned, view.notes[0].edited), (2, 1, true, 5));
        assert_eq!((store.note("a").unwrap().text.as_str(), store.note("b").unwrap().linked), ("# One\n#tag [[Two]]", 1));
        let settings = store.settings().unwrap();
        assert!(settings.language == crate::models::Language::Spanish && settings.sort == Sort::Title && !settings.welcomed);
        drop(store);
        assert_eq!(Store::open(dir.path()).unwrap().view(Place::All, "").unwrap().total, 2);
    }

    #[test]
    fn data_of_a_later_version_is_not_touched() {
        let (dir, store) = open();
        store.conn.pragma_update(None, "user_version", 9).unwrap();
        drop(store);
        assert_eq!(Store::open(dir.path()).err().unwrap().code, "newer");
    }
}
