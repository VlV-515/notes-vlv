//! Exporting, importing and printing. Paths come from the windows of macOS and stay here: the
//! interface never sees them.

use crate::commands::Notes;
use crate::error::{AppError, Result};
use crate::extras;
use crate::models::Note;
use crate::store::{Incoming, Info, Scope, Taken, What, free_name};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

/// The file that was read and waits for an answer.
#[derive(Default)]
pub struct Waiting(Mutex<Option<Incoming>>);

/// Tests cannot use the windows of macOS to choose a file: this says which one.
#[cfg(debug_assertions)]
fn chosen_by_test() -> Option<PathBuf> {
    std::env::var_os("NOTES_FILE").map(PathBuf::from)
}
#[cfg(not(debug_assertions))]
fn chosen_by_test() -> Option<PathBuf> {
    None
}

/// `None` if the user cancels. `name` is only a suggestion.
fn save_as(app: &AppHandle, name: &str, kind: &str, extension: &str) -> Option<PathBuf> {
    if let Some(path) = chosen_by_test() {
        return Some(path.with_extension(extension));
    }
    let safe = |c: char| if matches!(c, '/' | ':' | '\\') || c.is_control() { '-' } else { c };
    let name: String = name.chars().map(safe).take(80).collect();
    let dialog = app.dialog().file().set_file_name(format!("{name}.{extension}")).add_filter(kind, &[extension]);
    let path = dialog.blocking_save_file()?.into_path().ok()?;
    if path.extension().is_some_and(|one| one.eq_ignore_ascii_case(extension)) {
        return Some(path);
    }
    // macOS asked about another name, so this one must not replace anything.
    let name = path.file_name()?.to_string_lossy().into_owned();
    Some(free_name(path.parent()?, &name, extension))
}

/// Returns how many notes went out, or nothing if the user cancels.
#[tauri::command(async)]
pub fn export_file(app: AppHandle, notes: State<Notes>, what: What, name: String) -> Result<Option<usize>> {
    let Some(path) = save_as(&app, &name, "Notes vlv", "notesvlv") else { return Ok(None) };
    let dir = path.parent().ok_or_else(|| AppError::new("missing", ""))?;
    // Only the user can read it, and it takes its place when it is whole.
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    let count = notes.with(|store| store.export(&what, &mut file))?;
    file.persist(path).map_err(|error| error.error)?;
    Ok(Some(count))
}

/// One note is one file. Several go to a new folder, inside the one that the user chooses.
#[tauri::command(async)]
pub fn export_markdown(app: AppHandle, notes: State<Notes>, what: What, name: String) -> Result<Option<usize>> {
    if let Scope::Notes(ids) = &what.scope
        && let [id] = ids.as_slice()
    {
        let Some(path) = save_as(&app, &name, "Markdown", "md") else { return Ok(None) };
        notes.with(|store| store.write_markdown(id, &path, what.images))?;
        return Ok(Some(1));
    }
    let dir = match chosen_by_test() {
        Some(path) => path.parent().map(PathBuf::from),
        None => app.dialog().file().blocking_pick_folder().and_then(|path| path.into_path().ok()),
    };
    let Some(dir) = dir else { return Ok(None) };
    notes.with(|store| store.export_markdown(&what, &free_name(&dir, "Notes vlv", ""))).map(Some)
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case", tag = "kind")]
pub enum Chosen {
    /// A file of this app: it asks first.
    File { name: String, info: Info },
    /// Markdown and text files, already brought.
    Texts { count: usize, failed: usize, first: Option<String> },
}

#[tauri::command(async)]
pub fn choose_import(app: AppHandle, notes: State<Notes>, waiting: State<Waiting>) -> Result<Option<Chosen>> {
    let files: Vec<PathBuf> = match chosen_by_test() {
        Some(path) => vec![path],
        None => {
            let dialog = app.dialog().file().add_filter("Notes vlv, Markdown", &["notesvlv", "md", "markdown", "txt"]);
            let Some(files) = dialog.blocking_pick_files() else { return Ok(None) };
            files.into_iter().filter_map(|file| file.into_path().ok()).collect()
        }
    };
    let own = files.iter().find(|file| file.extension().is_some_and(|one| one.eq_ignore_ascii_case("notesvlv")));
    if let Some(path) = own {
        let incoming = Incoming::read(std::fs::File::open(path)?)?;
        let info = notes.with(|store| incoming.info(store))?;
        *waiting.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(incoming);
        let name = path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
        return Ok(Some(Chosen::File { name, info }));
    }
    let done: Vec<_> = files.iter().map(|file| notes.with(|store| store.import_text(file))).collect();
    if let [Err(error)] = done.as_slice() {
        return Err(error.clone());
    }
    let ids: Vec<&String> = done.iter().flatten().collect();
    Ok(Some(Chosen::Texts { count: ids.len(), failed: files.len() - ids.len(), first: ids.first().map(|id| id.to_string()) }))
}

/// Brings the file that was chosen. After an error it can be tried again.
#[tauri::command(async)]
pub fn run_import(app: AppHandle, notes: State<Notes>, waiting: State<Waiting>, how: Taken) -> Result<usize> {
    let mut waiting = waiting.0.lock().unwrap_or_else(PoisonError::into_inner);
    let incoming = waiting.as_mut().ok_or_else(|| AppError::new("missing", ""))?;
    let count = notes.with(|store| incoming.import(store, &how))?;
    *waiting = None;
    // With the password of the file, the locked notes stay open.
    if notes.with(|store| Ok(store.is_open()))? {
        extras::watch(app);
    }
    Ok(count)
}

#[tauri::command(async)]
pub fn cancel_import(waiting: State<Waiting>) {
    *waiting.0.lock().unwrap_or_else(PoisonError::into_inner) = None;
}

/// The notes to print. Those that are closed do not go.
#[tauri::command(async)]
pub fn scope_notes(notes: State<Notes>, scope: Scope, locked: bool) -> Result<Vec<Note>> {
    notes.with(|store| {
        let rows = store.scope(&scope)?.into_iter().filter(|row| locked || !row.locked);
        let all = rows.map(|row| store.note(&row.id)).collect::<Result<Vec<_>>>()?;
        Ok(all.into_iter().filter(|note| !note.closed).collect())
    })
}

/// The macOS window to print, which also saves as PDF.
#[tauri::command]
pub fn print(window: WebviewWindow) -> Result<()> {
    window.print().map_err(|error| AppError::new("print", error.to_string()))
}
