//! `.notesvlv` files: a ZIP with `notes.json` and the images. They carry notes, folders and, if the
//! user wants, history, images and locked notes, which stay encrypted. Notes can also go out as Markdown.
//! What a file says is never trusted: it can be damaged or made by someone else.

use super::body::Stored;
use super::{Store, missing, new_id, now};
use crate::error::{AppError, Result};
use crate::models::{Place, Row, Time};
use crate::text::{self, fold, summary};
use crate::vault::{Key, Lock};
use base64::{Engine, engine::general_purpose::STANDARD};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const FORMAT: u32 = 1;
const NOTES: &str = "notes.json";
const LONGEST: u64 = 256 << 20;
const LONGEST_TEXT: u64 = 20 << 20;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind", content = "ids")]
pub enum Scope {
    All,
    Folder(String),
    Notes(Vec<String>),
}

#[derive(Debug, Clone, Deserialize)]
pub struct What {
    pub scope: Scope,
    pub history: bool,
    pub images: bool,
    pub locked: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Conflict {
    Both,
    Replace,
    Skip,
}

/// How to bring a file.
#[derive(Debug, Clone, Deserialize)]
pub struct Taken {
    pub history: bool,
    /// Versions older than what is kept get a new term, instead of being left out.
    pub old: bool,
    pub locked: bool,
    pub conflict: Conflict,
    /// Of the file, if its locked notes have another one.
    pub password: Option<String>,
}

/// What a file has, to show it before changing anything.
#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Info {
    pub made: Time,
    pub notes: usize,
    pub folders: usize,
    pub versions: usize,
    /// Of those, how many are older than what is kept here.
    pub old: usize,
    pub images: usize,
    pub locked: usize,
    /// Notes that are already here with another text.
    pub existing: usize,
    /// The locked ones need the password of the file.
    pub password: bool,
}

#[derive(Serialize, Deserialize)]
struct Bundle {
    format: u32,
    made: Time,
    folders: Vec<FolderIn>,
    notes: Vec<NoteIn>,
    lock: Option<Lock>,
}

#[derive(Serialize, Deserialize)]
struct FolderIn {
    id: String,
    name: String,
    parent: Option<String>,
    sort: Option<String>,
}

/// `secret` is in base64.
#[derive(Serialize, Deserialize)]
struct Body {
    #[serde(default, skip_serializing_if = "String::is_empty")]
    text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    secret: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct NoteIn {
    id: String,
    title: String,
    folder: Option<String>,
    created: Time,
    edited: Time,
    pinned: bool,
    #[serde(flatten)]
    body: Body,
    #[serde(default)]
    versions: Vec<VersionIn>,
    #[serde(default)]
    images: Vec<String>,
    /// Titles of the links that go to a note with another title now.
    #[serde(default)]
    links: Vec<(String, String)>,
}

#[derive(Serialize, Deserialize)]
struct VersionIn {
    time: Time,
    replaced: Time,
    #[serde(flatten)]
    body: Body,
}

fn bad_file() -> AppError {
    AppError::new("file", "")
}

impl From<zip::result::ZipError> for AppError {
    fn from(error: zip::result::ZipError) -> Self {
        Self::new("file", error.to_string())
    }
}

impl Body {
    fn new((text, secret): Stored) -> Self {
        Self { text, secret: secret.map(|bytes| STANDARD.encode(bytes)) }
    }

    fn stored(&self) -> Result<Stored> {
        let secret = self.secret.as_ref().map(|text| STANDARD.decode(text).map_err(|_| bad_file())).transpose()?;
        Ok((if secret.is_some() { String::new() } else { self.text.clone() }, secret))
    }
}

impl Store {
    /// The notes of a scope that are not deleted, in the order of the list.
    pub fn scope(&self, scope: &Scope) -> Result<Vec<Row>> {
        let place = match scope {
            Scope::Folder(id) => {
                self.check_folder(id)?;
                Place::Folder(id.clone())
            }
            _ => Place::All,
        };
        let mut rows = self.view(place, "")?.notes;
        if let Scope::Notes(ids) = scope {
            rows.retain(|row| ids.contains(&row.id));
        }
        Ok(rows)
    }

    /// Returns how many notes went out.
    pub fn export(&self, what: &What, out: impl Write + Seek) -> Result<usize> {
        let mut rows = self.scope(&what.scope)?;
        rows.retain(|row| what.locked || !row.locked);
        // By hand, new notes go on top: the last one goes first, so that the order stays.
        let mut position = self.conn.prepare("SELECT id FROM notes ORDER BY position, id")?;
        let order = position.query_map([], |row| row.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        let order: HashMap<_, _> = order.into_iter().enumerate().map(|(i, id)| (id, i)).collect();
        rows.sort_by_key(|row| order.get(&row.id).copied());

        let all = self.folders()?;
        let mut used = HashSet::new();
        for row in &rows {
            let mut next = row.folder.clone();
            while let Some(id) = next.filter(|id| used.insert(id.clone())) {
                next = all.iter().find(|folder| folder.id == id).and_then(|folder| folder.parent.clone());
            }
        }
        let mut folders = Vec::new();
        for folder in all.into_iter().filter(|folder| used.contains(&folder.id)) {
            let sort = self.folder_sort(&folder.id)?.map(|sort| sort.name().to_owned());
            folders.push(FolderIn { id: folder.id, name: folder.name, parent: folder.parent, sort });
        }

        let mut zip = ZipWriter::new(out);
        let mut notes = Vec::new();
        for row in &rows {
            let images = if what.images { self.image_ids(&row.id)? } else { Vec::new() };
            for id in &images {
                // They are already compressed.
                zip.start_file(format!("images/{}/{id}", row.id), SimpleFileOptions::default().compression_method(CompressionMethod::Stored))?;
                let data: Vec<u8> = self.conn.query_row("SELECT data FROM images WHERE note = ?1 AND id = ?2", [&row.id, id], |row| row.get(0))?;
                zip.write_all(&data)?;
            }
            let body = self.conn.query_row("SELECT text, secret FROM notes WHERE id = ?1", [&row.id], |row| Ok((row.get(0)?, row.get(1)?)))?;
            let mut links = self.conn.prepare_cached("SELECT title, target FROM links WHERE note = ?1 AND target IS NOT NULL")?;
            let links = links.query_map([&row.id], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            notes.push(NoteIn {
                id: row.id.clone(),
                title: row.title.clone(),
                folder: row.folder.clone(),
                created: row.created,
                edited: row.edited,
                pinned: row.pinned,
                body: Body::new(body),
                versions: if what.history { self.versions_out(&row.id)? } else { Vec::new() },
                images,
                links,
            });
        }
        let lock = if rows.iter().any(|row| row.locked) { self.lock()? } else { None };
        zip.start_file(NOTES, SimpleFileOptions::default())?;
        serde_json::to_writer(&mut zip, &Bundle { format: FORMAT, made: now(), folders, notes, lock })?;
        zip.finish()?;
        Ok(rows.len())
    }

    fn image_ids(&self, note: &str) -> Result<Vec<String>> {
        let mut query = self.conn.prepare_cached("SELECT id FROM images WHERE note = ?1")?;
        Ok(query.query_map([note], |row| row.get(0))?.collect::<rusqlite::Result<_>>()?)
    }

    fn versions_out(&self, note: &str) -> Result<Vec<VersionIn>> {
        let mut query = self.conn.prepare_cached("SELECT time, replaced, text, secret FROM versions WHERE note = ?1 ORDER BY time")?;
        let read = |row: &rusqlite::Row| Ok(VersionIn { time: row.get(0)?, replaced: row.get(1)?, body: Body::new((row.get(2)?, row.get(3)?)) });
        Ok(query.query_map([note], read)?.collect::<rusqlite::Result<_>>()?)
    }

    /// Writes each note as Markdown, in folders like those of the app, with its images beside.
    pub fn export_markdown(&self, what: &What, to: &Path) -> Result<usize> {
        let mut rows = self.scope(&what.scope)?;
        rows.retain(|row| what.locked || !row.locked);
        if rows.iter().any(|row| row.locked) {
            self.key()?;
        }
        let folders = self.folders()?;
        std::fs::create_dir_all(to)?;
        for row in &rows {
            let mut path = Vec::new();
            let mut next = row.folder.as_ref();
            while let Some(folder) = next.and_then(|id| folders.iter().find(|folder| folder.id == *id)) {
                path.push(file_name(&folder.name));
                next = folder.parent.as_ref();
            }
            let dir = path.iter().rev().fold(to.to_owned(), |dir, name| dir.join(name));
            std::fs::create_dir_all(&dir)?;
            self.write_markdown(&row.id, &free_name(&dir, &file_name(&row.title), "md"), what.images)?;
        }
        Ok(rows.len())
    }

    /// One note in one file. Its images go to a folder beside it.
    pub fn write_markdown(&self, note: &str, file: &Path, images: bool) -> Result<()> {
        let mut text = self.text(note)?;
        let dir = file.parent().ok_or_else(missing)?;
        for id in text::images(&text) {
            let Some(data) = images.then(|| self.image(note, &id)).transpose().unwrap_or_default() else { continue };
            let name = format!("{id}.{}", super::images::kind(&data).unwrap_or("png"));
            std::fs::create_dir_all(dir.join("images"))?;
            std::fs::write(dir.join("images").join(&name), data)?;
            text = text.replace(&format!("image:{id}"), &format!("images/{name}"));
        }
        let mut temporary = tempfile::NamedTempFile::new_in(dir)?;
        temporary.write_all(text.as_bytes())?;
        temporary.persist(file).map_err(|error| error.error)?;
        Ok(())
    }

    /// A Markdown or text file as a new note. Its images come too if they are beside it.
    pub fn import_text(&self, file: &Path) -> Result<String> {
        // Its size first: reading a huge file already hurts.
        if std::fs::metadata(file)?.len() > LONGEST_TEXT {
            return Err(bad_file());
        }
        let bytes = std::fs::read(file)?;
        if bytes.contains(&0) {
            return Err(bad_file());
        }
        // Old files may not be UTF-8. In Latin-1 each byte is a letter.
        let text = String::from_utf8(bytes).unwrap_or_else(|error| error.into_bytes().into_iter().map(char::from).collect());
        let mut text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
        // Files without a title have it in their name.
        if !text.trim_start().starts_with("# ") {
            let name = file.file_stem().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
            if fold(&summary(&text).0) != fold(&name) {
                text = format!("# {name}\n\n{text}");
            }
        }
        let time = std::fs::metadata(file)?.modified().ok();
        let edited = time.and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok()).map_or_else(now, |time| time.as_millis() as Time);
        let id = self.create_note(&Place::All)?;
        let row = self.row(&id)?;
        self.whole(|| {
            if let Some(dir) = file.parent().and_then(|dir| dir.canonicalize().ok()) {
                for address in image_files(&text) {
                    let path = dir.join(address.replace("%20", " ")).canonicalize().ok();
                    // Never from outside of the folder of the file.
                    let Some(path) = path.filter(|path| path.starts_with(&dir) && path.is_file()) else { continue };
                    if std::fs::metadata(&path).map_or(true, |data| data.len() > super::images::LARGEST as u64) {
                        continue;
                    }
                    let Ok(data) = std::fs::read(path) else { continue };
                    let image = new_id();
                    if self.put_image(&row, &image, &data).is_ok() {
                        text = text.replace(&format!("]({address})"), &format!("](image:{image})"));
                    }
                }
            }
            self.put_text(&row, &text, edited)?;
            self.conn.execute("UPDATE notes SET created = min(?2, created), edited = max(?2, 2) WHERE id = ?1", params![id, edited - 1])?;
            Ok(())
        })?;
        Ok(id)
    }
}

/// Addresses of the images of a Markdown text that can be files, each one once.
fn image_files(text: &str) -> Vec<String> {
    let mut found: Vec<String> = Vec::new();
    let mut seen = HashSet::new();
    for (at, _) in text.match_indices("![") {
        let address = text[at..].split_once("](").and_then(|(name, rest)| if name.contains('\n') { None } else { rest.split_once(')') });
        if let Some((address, _)) = address
            && !address.contains(':')
            && !address.contains('\n')
            && seen.insert(address)
        {
            found.push(address.to_owned());
        }
    }
    found
}

/// A name that is safe as a file.
fn file_name(title: &str) -> String {
    let clean: String = title.chars().map(|c| if c.is_control() || matches!(c, '/' | ':' | '\\') { '-' } else { c }).take(80).collect();
    let clean = clean.trim().trim_start_matches('.').trim();
    if clean.is_empty() { "Note".into() } else { clean.into() }
}

/// Adds a number while something has that name.
pub fn free_name(dir: &Path, name: &str, extension: &str) -> std::path::PathBuf {
    let end = if extension.is_empty() { String::new() } else { format!(".{extension}") };
    let numbers = std::iter::once(String::new()).chain((2..).map(|n| format!(" {n}")));
    numbers.map(|n| dir.join(format!("{name}{n}{end}"))).find(|path| !path.exists()).unwrap_or_else(|| dir.join(format!("{name}{end}")))
}

/// A file that was read and waits for the user's answer.
pub struct Incoming {
    zip: ZipArchive<File>,
    bundle: Bundle,
    /// Images are stored as they are, so together they cannot take much more than the file.
    most: u64,
}

impl Incoming {
    pub fn read(file: File) -> Result<Self> {
        let most = file.metadata()?.len().saturating_mul(2).saturating_add(32 << 20);
        let mut zip = ZipArchive::new(file)?;
        let mut json = String::new();
        zip.by_name(NOTES)?.take(LONGEST + 1).read_to_string(&mut json).map_err(|_| bad_file())?;
        if json.len() as u64 > LONGEST {
            return Err(bad_file());
        }
        let bundle: Bundle = serde_json::from_str(&json).map_err(|_| bad_file())?;
        if bundle.format > FORMAT {
            return Err(AppError::new("newer_file", ""));
        }
        // Repeated, one note could fill the disk with its copies.
        let mut seen = HashSet::new();
        if !bundle.notes.iter().all(|note| seen.insert(note.id.as_str())) {
            return Err(bad_file());
        }
        let is_id = |id: &String| uuid::Uuid::try_parse(id).is_ok();
        let good = bundle.folders.iter().all(|one| is_id(&one.id) && !one.name.trim().is_empty())
            && bundle.notes.iter().all(|one| is_id(&one.id) && one.images.iter().all(is_id) && one.created > 0 && one.edited > 0)
            // A locked note needs its lock, and all of it has to be encrypted.
            && bundle.notes.iter().all(|one| {
                let locked = one.body.secret.is_some();
                (!locked || bundle.lock.is_some()) && one.versions.iter().all(|version| version.body.secret.is_some() == locked)
            });
        if good { Ok(Self { zip, bundle, most }) } else { Err(bad_file()) }
    }

    pub fn info(&self, store: &Store) -> Result<Info> {
        let oldest = now() - store.settings()?.keep.time();
        let notes = &self.bundle.notes;
        let versions = || notes.iter().flat_map(|note| &note.versions);
        let locked = notes.iter().filter(|note| note.body.secret.is_some()).count();
        let mut existing = 0;
        for note in notes {
            existing += usize::from(store.has(&note.id)? && !store.is_same(note)?);
        }
        Ok(Info {
            made: self.bundle.made,
            notes: notes.len(),
            folders: self.bundle.folders.len(),
            versions: versions().count(),
            old: versions().filter(|version| version.replaced < oldest).count(),
            images: notes.iter().map(|note| note.images.len()).sum(),
            locked,
            existing,
            password: locked > 0 && !self.same_lock(store)?,
        })
    }

    /// The locked notes here have the same key. If there is none here, the password of the file
    /// is asked for too: otherwise it could leave this Mac with one that nobody here knows.
    fn same_lock(&self, store: &Store) -> Result<bool> {
        Ok(store.lock()?.zip(self.bundle.lock.as_ref()).is_some_and(|(own, file)| own.id == file.id))
    }

    /// Everything comes in or nothing does. Returns how many notes were added or changed.
    pub fn import(&mut self, store: &mut Store, how: &Taken) -> Result<usize> {
        let locked = how.locked && self.bundle.notes.iter().any(|note| note.body.secret.is_some());
        let first = store.lock()?.is_none();
        let mut other = None;
        if locked && !self.same_lock(store)? {
            if !first {
                // These are sealed again with the key of this Mac.
                store.key()?;
            }
            let password = how.password.as_deref().filter(|text| !text.is_empty()).ok_or_else(|| AppError::new("file_password", ""))?;
            let lock = self.bundle.lock.as_ref().ok_or_else(bad_file)?;
            let key = lock.open(password).map_err(|error| if error.code == "password" { AppError::new("file_password", "") } else { error })?;
            if first {
                (store.key, store.used) = (Some(key), now());
            } else {
                other = Some(key);
            }
        }
        let done = self.bring(store, how, first && locked, other.as_ref());
        if done.is_err() && first {
            store.close_vault();
        } else if locked {
            // A note that could be read here may be locked now.
            store.forget_readable()?;
        }
        done
    }

    fn bring(&mut self, store: &Store, how: &Taken, take_lock: bool, other: Option<&Key>) -> Result<usize> {
        store.whole(|| {
            if take_lock {
                store.save_lock(self.bundle.lock.as_ref().ok_or_else(bad_file)?)?;
            }
            let folders = self.bring_folders(store, how)?;
            let mut ids: HashMap<&str, String> = HashMap::new();
            let mut count = 0;
            let mut left = self.most;
            for note in self.bundle.notes.iter().rev().filter(|note| how.locked || note.body.secret.is_none()) {
                let (id, changed) = bring_note(store, (&mut self.zip, &mut left), note, &folders, how, other)?;
                count += usize::from(changed);
                ids.insert(&note.id, id);
            }
            for note in &self.bundle.notes {
                let Some(id) = ids.get(note.id.as_str()) else { continue };
                for (title, target) in &note.links {
                    let target = ids.get(target.as_str()).unwrap_or(target);
                    store.conn.execute(
                        "UPDATE links SET target = ?3 WHERE note = ?1 AND title = ?2 AND target IS NULL AND EXISTS (SELECT 1 FROM notes WHERE id = ?3)",
                        [id, &fold(title), target],
                    )?;
                }
            }
            Ok(count)
        })
    }

    /// Where each folder of the file is here. One with the same name in the same place is the same.
    fn bring_folders(&self, store: &Store, how: &Taken) -> Result<HashMap<String, String>> {
        let notes = self.bundle.notes.iter().filter(|note| how.locked || note.body.secret.is_none());
        let mut wanted: HashSet<&str> = notes.filter_map(|note| note.folder.as_deref()).collect();
        for _ in 0..self.bundle.folders.len() {
            let parents: Vec<&str> = self.bundle.folders.iter().filter(|one| wanted.contains(one.id.as_str())).filter_map(|one| one.parent.as_deref()).collect();
            wanted.extend(parents);
        }
        let mut place = HashMap::new();
        let mut left: Vec<&FolderIn> = self.bundle.folders.iter().filter(|one| wanted.contains(one.id.as_str())).collect();
        while !left.is_empty() {
            // Those whose parent is already in its place. If there are none, the file goes in circles.
            let known: HashSet<&str> = left.iter().map(|one| one.id.as_str()).collect();
            let (now, later): (Vec<_>, Vec<_>) = left.iter().copied().partition(|one: &&FolderIn| one.parent.as_ref().is_none_or(|parent| !known.contains(parent.as_str())));
            if now.is_empty() {
                return Err(bad_file());
            }
            for folder in now {
                let parent = folder.parent.as_ref().and_then(|parent| place.get(parent)).cloned();
                let here = store.folders()?;
                let same = here.iter().find(|one| one.id == folder.id);
                let same = same.or_else(|| here.iter().find(|one| one.parent == parent && fold(&one.name) == fold(folder.name.trim())));
                let id = match same {
                    Some(one) => one.id.clone(),
                    None => {
                        let name: String = folder.name.trim().chars().take(super::LONGEST_NAME).collect();
                        let sort = folder.sort.as_deref().and_then(crate::models::Sort::from_name).map(crate::models::Sort::name);
                        store.conn.execute("INSERT INTO folders VALUES (?1, ?2, ?3, ?4)", params![folder.id, name, parent, sort])?;
                        folder.id.clone()
                    }
                };
                place.insert(folder.id.clone(), id);
            }
            left = later;
        }
        Ok(place)
    }
}

impl Store {
    fn has(&self, id: &str) -> Result<bool> {
        Ok(self.conn.query_row("SELECT 1 FROM notes WHERE id = ?1", [id], |_| Ok(())).optional()?.is_some())
    }

    /// The note here says the same as the one of the file. Of a closed one it is not known.
    fn is_same(&self, note: &NoteIn) -> Result<bool> {
        let row = self.row(&note.id)?;
        if row.deleted.is_some() {
            return Ok(false);
        }
        let stored: Stored = self.conn.query_row("SELECT text, secret FROM notes WHERE id = ?1", [&note.id], |row| Ok((row.get(0)?, row.get(1)?)))?;
        let file = note.body.stored()?;
        if stored == file {
            return Ok(true);
        }
        Ok(file.1.is_some() && row.locked && self.text(&note.id).is_ok_and(|here| self.unwrap(file, "text").is_ok_and(|text| text == here)))
    }

    /// A stored text of the file as it is stored here.
    fn reseal(&self, stored: Stored, about: &str, other: Option<&Key>) -> Result<Stored> {
        match (stored, other) {
            ((text, Some(secret)), Some(key)) => Ok((text, Some(self.key()?.seal(&key.open(&secret, about)?, about)?))),
            (stored, _) => Ok(stored),
        }
    }
}

/// Returns its id here, and whether it changed something.
fn bring_note(
    store: &Store,
    (zip, left): (&mut ZipArchive<File>, &mut u64),
    note: &NoteIn,
    folders: &HashMap<String, String>,
    how: &Taken,
    other: Option<&Key>,
) -> Result<(String, bool)> {
    let exists = store.has(&note.id)?;
    let same = exists && store.is_same(note)?;
    if exists && !same && how.conflict == Conflict::Skip {
        return Ok((note.id.clone(), false));
    }
    let locked = note.body.secret.is_some();
    let new = !exists || (!same && how.conflict == Conflict::Both);
    let id = if exists && new { new_id() } else { note.id.clone() };
    let folder = note.folder.as_ref().and_then(|folder| folders.get(folder));
    if new {
        store.conn.execute(
            "INSERT INTO notes (id, folder, text, title, preview, created, edited, pinned, position, locked)
             VALUES (?1, ?2, '', '', '', ?3, ?4, ?5, (SELECT coalesce(min(position), 0) - 1 FROM notes), ?6)",
            params![id, folder, note.created.min(note.edited - 1), note.edited, note.pinned, locked],
        )?;
    } else if !same {
        // As the file has it, encrypted or not, with its whole history.
        store.set_locked_one(&id, locked)?;
        let row = store.row(&id)?;
        // What was here is never lost. If it is closed, it has to be opened first.
        store.keep_version(&row, &store.text(&id)?, now())?;
        store.conn.execute("DELETE FROM steps WHERE note = ?1", [&id])?;
        store.conn.execute("UPDATE notes SET deleted = NULL WHERE id = ?1", [&id])?;
    }
    if !same {
        let (text, secret) = store.reseal(note.body.stored()?, "text", other)?;
        let (title, preview) = if locked { (note.title.chars().take(120).collect(), String::new()) } else { summary(&text) };
        store.conn.execute(
            "UPDATE notes SET text = ?2, secret = ?3, title = ?4, preview = ?5, edited = ?6 WHERE id = ?1",
            params![id, text, secret, title, preview, note.edited.max(note.created + 1)],
        )?;
        store.index(&id, &text)?;
    }
    if how.history {
        bring_versions(store, note, &id, how, other)?;
    }
    for image in note.images.iter().collect::<HashSet<_>>() {
        let mut data = Vec::new();
        zip.by_name(&format!("images/{}/{image}", note.id))?.take(super::images::LARGEST as u64 + 1024).read_to_end(&mut data)?;
        *left = left.checked_sub(data.len() as u64).ok_or_else(bad_file)?;
        let (kind, data) = if locked {
            let data = match other {
                Some(key) => store.key()?.seal(&key.open(&data, "image")?, "image")?,
                None => data,
            };
            ("sealed", data)
        } else {
            // Only what really is an image.
            let Some(kind) = super::images::kind(&data) else { continue };
            (kind, data)
        };
        store.conn.execute("INSERT OR IGNORE INTO images VALUES (?1, ?2, ?3, ?4, ?5, ?6)", params![id, image, kind, now(), locked, data])?;
    }
    Ok((id, !same))
}

fn bring_versions(store: &Store, note: &NoteIn, id: &str, how: &Taken, other: Option<&Key>) -> Result<()> {
    let now = now();
    let oldest = now - store.settings()?.keep.time();
    let mut known: HashSet<Time> = {
        let mut query = store.conn.prepare_cached("SELECT time FROM versions WHERE note = ?1")?;
        query.query_map([id], |row| row.get(0))?.collect::<rusqlite::Result<_>>()?
    };
    for version in &note.versions {
        if version.replaced < oldest && !how.old || !known.insert(version.time) {
            continue;
        }
        let (text, secret) = store.reseal(version.body.stored()?, "version", other)?;
        // A date in the future would never expire.
        let replaced = if version.replaced < oldest { now } else { version.replaced.min(now) };
        store.conn.execute(
            "INSERT INTO versions (note, time, replaced, text, secret) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, version.time, replaced, text, secret],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::images::tests::PNG;
    use super::super::tests::{add, open, titles};
    use super::*;
    use crate::models::{Sort, Vault};

    const ALL: What = What { scope: Scope::All, history: true, images: true, locked: true };

    fn how(conflict: Conflict) -> Taken {
        Taken { history: true, old: true, locked: true, conflict, password: None }
    }

    fn file(store: &Store, what: &What) -> File {
        let mut file = tempfile::tempfile().unwrap();
        store.export(what, &mut file).unwrap();
        file
    }

    /// Two folders, a link, an image and history.
    fn full() -> (tempfile::TempDir, Store, [String; 3]) {
        let (dir, store) = open();
        let home = store.save_folder(None, "Home", None).unwrap();
        let garden = store.save_folder(None, "Garden", Some(&home)).unwrap();
        store.set_sort(&Place::Folder(garden.clone()), Some(Sort::Title)).unwrap();
        let one = add(&store, &Place::Folder(garden), "# Lavender\n#plants");
        let image = store.add_image(&one, PNG).unwrap();
        store.save_note_at(&one, &format!("# Lavender now\n![](image:{image}) #plants"), None, now() + 600_000).unwrap();
        let two = add(&store, &Place::All, "# Two\n[[Lavender now]]");
        (dir, store, [one, two, image])
    }

    #[test]
    fn a_file_brings_everything_to_another_mac() {
        let (_a, from, [one, two, image]) = full();
        let mut incoming = Incoming::read(file(&from, &ALL)).unwrap();
        let (_b, mut to) = open();
        let info = incoming.info(&to).unwrap();
        assert_eq!((info.notes, info.folders, info.versions, info.images, info.existing, info.password), (2, 2, 1, 1, 0, false));
        assert_eq!(incoming.import(&mut to, &how(Conflict::Both)).unwrap(), 2);
        assert_eq!((to.note(&one).unwrap().text, to.image(&one, &image).unwrap()), (from.note(&one).unwrap().text, PNG.to_vec()));
        assert_eq!(to.version(&one, to.versions(&one).unwrap()[0].id).unwrap(), "# Lavender\n#plants");
        let view = to.view(Place::All, "").unwrap();
        assert_eq!((view.folders.len(), view.tags.len(), to.linked(&one).unwrap()[0].id.as_str()), (2, 1, two.as_str()));
        let sorts: Vec<_> = view.folders.iter().map(|folder| to.folder_sort(&folder.id).unwrap()).collect();
        assert_eq!(sorts, [Some(Sort::Title), None]);
        // Again: nothing new, nothing twice.
        for conflict in [Conflict::Both, Conflict::Replace, Conflict::Skip] {
            assert_eq!(incoming.import(&mut to, &how(conflict)).unwrap(), 0);
        }
        assert_eq!((titles(&to, Place::All, "").len(), to.versions(&one).unwrap().len()), (2, 1));
    }

    #[test]
    fn each_part_can_stay_out() {
        let (_a, from, [one, two, _]) = full();
        let what = What { scope: Scope::Notes(vec![one.clone()]), history: false, images: false, locked: false };
        let info = Incoming::read(file(&from, &what)).unwrap().info(&from).unwrap();
        assert_eq!((info.notes, info.folders, info.versions, info.images), (1, 2, 0, 0));
        let folder = from.row(&one).unwrap().folder.unwrap();
        assert_eq!(from.scope(&Scope::Folder(folder)).unwrap().len(), 1);

        let mut incoming = Incoming::read(file(&from, &ALL)).unwrap();
        let (_b, mut to) = open();
        incoming.import(&mut to, &Taken { history: false, ..how(Conflict::Both) }).unwrap();
        assert!(to.versions(&one).unwrap().is_empty() && to.has(&two).unwrap());
    }

    #[test]
    fn a_note_that_exists_is_kept_replaced_or_skipped() {
        let (_a, mut store, [one, ..]) = full();
        let old = store.note(&one).unwrap().text;
        let mut incoming = Incoming::read(file(&store, &ALL)).unwrap();
        store.save_note_at(&one, "# Changed here", None, now() + 1_200_000).unwrap();
        assert_eq!(incoming.info(&store).unwrap().existing, 1);
        assert_eq!(incoming.import(&mut store, &how(Conflict::Skip)).unwrap(), 0);
        assert_eq!(store.note(&one).unwrap().text, "# Changed here");
        assert_eq!(incoming.import(&mut store, &how(Conflict::Both)).unwrap(), 1);
        assert_eq!(titles(&store, Place::All, "").len(), 3);
        assert_eq!(incoming.import(&mut store, &how(Conflict::Replace)).unwrap(), 1);
        assert_eq!(store.note(&one).unwrap().text, old);
        let texts: Vec<_> = store.version_texts(&one).unwrap().into_iter().map(|(_, text)| text).collect();
        assert!(texts.iter().any(|text| text == "# Changed here"), "what was here is a version");
    }

    #[test]
    fn old_versions_are_counted_and_can_stay_out() {
        let (_a, from, [one, ..]) = full();
        let (_b, mut to) = open();
        let mut query = tempfile::tempfile().unwrap();
        from.conn.execute("INSERT INTO versions (note, time, replaced, text) VALUES (?1, 5, 6, 'old')", [&one]).unwrap();
        let bundle = Bundle {
            format: FORMAT,
            made: now(),
            folders: Vec::new(),
            notes: vec![NoteIn {
                id: one.clone(),
                title: "One".into(),
                folder: None,
                created: 1,
                edited: 2,
                pinned: false,
                body: Body { text: "One".into(), secret: None },
                versions: from.versions_out(&one).unwrap(),
                images: Vec::new(),
                links: Vec::new(),
            }],
            lock: None,
        };
        let mut zip = ZipWriter::new(&mut query);
        zip.start_file(NOTES, SimpleFileOptions::default()).unwrap();
        serde_json::to_writer(&mut zip, &bundle).unwrap();
        zip.finish().unwrap();
        let mut incoming = Incoming::read(query).unwrap();
        assert_eq!(incoming.info(&to).unwrap().old, 1);
        incoming.import(&mut to, &Taken { old: false, ..how(Conflict::Both) }).unwrap();
        assert_eq!(to.versions(&one).unwrap().len(), 1, "only the recent one");
        incoming.import(&mut to, &how(Conflict::Both)).unwrap();
        to.purge(now()).unwrap();
        assert_eq!(to.versions(&one).unwrap().len(), 2);
    }

    #[test]
    fn locked_notes_travel_encrypted() {
        let (_a, mut from, [one, _, image]) = full();
        let text = from.note(&one).unwrap().text;
        from.create_password("fictional one").unwrap();
        from.set_locked(std::slice::from_ref(&one), true).unwrap();
        from.close_vault();
        let mut out = file(&from, &ALL);
        let mut bytes = Vec::new();
        out.rewind().unwrap();
        out.read_to_end(&mut bytes).unwrap();
        assert!(!bytes.windows(9).any(|part| part == b"fictional"));

        // A Mac without a password takes the one of the file, only from who knows it.
        let mut incoming = Incoming::read(out).unwrap();
        let (_b, mut to) = open();
        let with = |password: &str| Taken { password: Some(password.into()), ..how(Conflict::Both) };
        assert!(incoming.info(&to).unwrap().password);
        assert_eq!(incoming.import(&mut to, &how(Conflict::Both)).unwrap_err().code, "file_password");
        assert_eq!(incoming.import(&mut to, &with("fictional two")).unwrap_err().code, "file_password");
        assert_eq!(to.view(Place::All, "").unwrap().vault, Vault::None);
        incoming.import(&mut to, &with("fictional one")).unwrap();
        assert!(!incoming.info(&to).unwrap().password);
        assert_eq!(to.view(Place::All, "").unwrap().vault, Vault::Open);
        to.close_vault();
        to.open_vault("fictional one").unwrap();
        assert_eq!((to.note(&one).unwrap().text, to.image(&one, &image).unwrap()), (text.clone(), PNG.to_vec()));
        assert_eq!(to.versions(&one).unwrap().len(), 1);

        // Another one needs both passwords.
        let (_c, mut to) = open();
        to.create_password("fictional two").unwrap();
        assert!(incoming.info(&to).unwrap().password);
        assert_eq!(incoming.import(&mut to, &how(Conflict::Both)).unwrap_err().code, "file_password");
        assert_eq!(incoming.import(&mut to, &with("fictional two")).unwrap_err().code, "file_password");
        assert!(titles(&to, Place::All, "").is_empty(), "nothing came in halfway");
        to.close_vault();
        assert_eq!(incoming.import(&mut to, &with("fictional one")).unwrap_err().code, "locked");
        to.open_vault("fictional two").unwrap();
        incoming.import(&mut to, &with("fictional one")).unwrap();
        assert_eq!((to.note(&one).unwrap().text, to.image(&one, &image).unwrap()), (text, PNG.to_vec()));

        // Without the locked ones no password is needed.
        let (_d, mut to) = open();
        assert_eq!(incoming.import(&mut to, &Taken { locked: false, ..how(Conflict::Both) }).unwrap(), 1);
        assert_eq!(to.view(Place::All, "").unwrap().vault, Vault::None);
    }

    #[test]
    fn replacing_a_closed_note_loses_nothing() {
        let (_a, mut store, [one, ..]) = full();
        let mut incoming = Incoming::read(file(&store, &ALL)).unwrap();
        store.create_password("fictional one").unwrap();
        store.save_note(&one, "# Only here", None).unwrap();
        store.set_locked(std::slice::from_ref(&one), true).unwrap();
        store.close_vault();
        assert_eq!(incoming.import(&mut store, &how(Conflict::Replace)).unwrap_err().code, "locked");
        store.open_vault("fictional one").unwrap();
        incoming.import(&mut store, &how(Conflict::Replace)).unwrap();
        assert!(store.version_texts(&one).unwrap().iter().any(|(_, text)| text == "# Only here"));
    }

    #[test]
    fn a_damaged_file_changes_nothing() {
        let mut file = tempfile::tempfile().unwrap();
        file.write_all(b"not a zip").unwrap();
        assert_eq!(Incoming::read(file).err().unwrap().code, "file");
        for json in ["{}", r#"{"format":9,"made":1,"folders":[],"notes":[],"lock":null}"#, r#"{"format":1,"made":1,"folders":[{"id":"../x","name":"a"}],"notes":[]}"#] {
            let mut file = tempfile::tempfile().unwrap();
            let mut zip = ZipWriter::new(&mut file);
            zip.start_file(NOTES, SimpleFileOptions::default()).unwrap();
            zip.write_all(json.as_bytes()).unwrap();
            zip.finish().unwrap();
            assert!(["file", "newer_file"].contains(&Incoming::read(file).err().unwrap().code));
        }
    }

    #[test]
    fn markdown_goes_out_and_comes_back_with_its_images() {
        let (_a, store, [one, ..]) = full();
        let dir = tempfile::tempdir().unwrap();
        add(&store, &Place::All, "# Two\nsame title");
        add(&store, &Place::All, "# ../a:b\ntext");
        assert_eq!(store.export_markdown(&ALL, dir.path()).unwrap(), 4);
        let path = dir.path().join("Home/Garden/Lavender now.md");
        assert!(std::fs::read_to_string(&path).unwrap().contains("](images/"));
        assert!(dir.path().join("Two 2.md").exists() && dir.path().join("-a-b.md").exists());

        let (_b, to) = open();
        let id = to.import_text(&path).unwrap();
        let note = to.note(&id).unwrap();
        assert_eq!(to.image(&id, &text::images(&note.text)[0]).unwrap(), PNG);
        assert_eq!(note.row.title, store.row(&one).unwrap().title);

        std::fs::write(dir.path().join("old.txt"), b"caf\xe9\r\n![](../../etc/hosts)").unwrap();
        let note = to.note(&to.import_text(&dir.path().join("old.txt")).unwrap()).unwrap();
        assert_eq!(note.text, "# old\n\ncafé\n![](../../etc/hosts)");
        std::fs::write(dir.path().join("no.txt"), [0, 1, 2]).unwrap();
        assert_eq!(to.import_text(&dir.path().join("no.txt")).unwrap_err().code, "file");
    }

    #[test]
    fn a_replaced_note_that_is_locked_now_cannot_be_read() {
        let (dir, mut store) = open();
        let id = add(&store, &Place::All, "Safe\nwords-to-hide");
        let mut plain = Incoming::read(file(&store, &ALL)).unwrap();
        store.create_password("fictional one").unwrap();
        store.set_locked(std::slice::from_ref(&id), true).unwrap();
        let mut incoming = Incoming::read(file(&store, &ALL)).unwrap();
        plain.import(&mut store, &how(Conflict::Replace)).unwrap();
        incoming.import(&mut store, &how(Conflict::Replace)).unwrap();
        for file in std::fs::read_dir(dir.path()).unwrap() {
            let bytes = std::fs::read(file.unwrap().path()).unwrap();
            assert!(!bytes.windows(13).any(|part| part == b"words-to-hide"));
        }
    }

    #[test]
    fn a_file_cannot_repeat_things_to_fill_the_disk() {
        assert_eq!(image_files("![](a.png) ![](a.png) ![](b.png)"), ["a.png", "b.png"]);
        let (_a, store, _) = full();
        let mut zip = ZipArchive::new(file(&store, &ALL)).unwrap();
        let mut bundle: Bundle = serde_json::from_reader(zip.by_name(NOTES).unwrap()).unwrap();
        let copy = serde_json::from_value(serde_json::to_value(&bundle.notes[0]).unwrap()).unwrap();
        bundle.notes.push(copy);
        let mut out = ZipWriter::new(tempfile::tempfile().unwrap());
        out.start_file(NOTES, SimpleFileOptions::default()).unwrap();
        serde_json::to_writer(&mut out, &bundle).unwrap();
        assert_eq!(Incoming::read(out.finish().unwrap()).err().unwrap().code, "file");
    }
}
