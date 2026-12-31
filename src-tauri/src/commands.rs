//! What the interface can ask for. It sends ids, never paths.

use crate::error::{AppError, Result};
use crate::macos::quick;
use crate::models::{Note, Place, Sort, View};
use crate::store::Store;
use crate::{MAIN, show};
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

/// The store opens with the first call, and again after a failure.
pub struct Notes {
    dir: PathBuf,
    /// Tests and development. Nothing of the real Mac is touched.
    pub fictional: bool,
    store: Mutex<Option<Store>>,
}

/// macOS opened the app at login: the first time, the window is not shown.
pub struct Quiet(AtomicBool);

impl Quiet {
    pub fn new(on: bool) -> Self {
        Self(AtomicBool::new(on))
    }
}

impl Notes {
    pub fn new(dir: PathBuf, fictional: bool) -> Self {
        Self { dir, fictional, store: Mutex::default() }
    }

    pub fn with<T>(&self, work: impl FnOnce(&mut Store) -> Result<T>) -> Result<T> {
        let mut store = self.store.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let open = match store.take() {
            Some(open) => open,
            None => Store::open(&self.dir)?,
        };
        work(store.insert(open))
    }
}

/// The interface is drawn.
#[tauri::command]
pub fn ready(app: AppHandle, quiet: State<Quiet>) {
    if !quiet.0.swap(false, Ordering::SeqCst) {
        show(&app);
    }
    #[cfg(debug_assertions)]
    if let Some(script) = std::env::var_os("NOTES_SCRIPT").and_then(|file| std::fs::read_to_string(file).ok()) {
        use tauri::Manager;
        if let Some(window) = app.get_webview_window(MAIN) {
            // macOS pauses a window that is fully covered, also by the one of another part.
            let _ = window.set_always_on_top(true);
            let aside = f64::from(std::process::id() % 8) * 40.0;
            let _ = window.set_position(tauri::LogicalPosition::new(40.0 + aside, 60.0 + aside / 2.0));
            let _ = window.eval(script);
        }
    }
}

/// The result of `NOTES_SCRIPT`, for `scripts/test-app.mjs`.
#[cfg(debug_assertions)]
#[tauri::command]
pub fn report(app: AppHandle, text: String, last: bool) {
    println!("{text}");
    if last {
        app.exit(0);
    }
}

#[cfg(debug_assertions)]
static BROKEN: AtomicBool = AtomicBool::new(false);

/// Saving fails while it is on, for the tests.
#[cfg(debug_assertions)]
#[tauri::command]
pub fn break_saving(on: bool) {
    BROKEN.store(on, Ordering::SeqCst);
}

/// Quits as the menu does, for the tests.
#[cfg(debug_assertions)]
#[tauri::command]
pub fn ask_to_quit(app: AppHandle) {
    crate::leave::ask(&app);
}

/// Runs in the window of the quick note, for the tests.
#[cfg(debug_assertions)]
#[tauri::command]
pub fn in_quick(app: AppHandle, script: String) -> Result<()> {
    use tauri::Manager;
    let window = app.get_webview_window(quick::LABEL).ok_or_else(|| AppError::new("missing", ""))?;
    window.eval(script).map_err(|error| AppError::new("unknown", error.to_string()))
}

#[tauri::command(async)]
pub fn view(notes: State<Notes>, place: Place, search: String) -> Result<View> {
    notes.with(|store| store.view(place, &search))
}

#[tauri::command(async)]
pub fn note(notes: State<Notes>, id: String) -> Result<Note> {
    notes.with(|store| store.note(&id))
}

#[tauri::command(async)]
pub fn create_note(notes: State<Notes>, place: Place) -> Result<String> {
    notes.with(|store| store.create_note(&place))
}

#[tauri::command(async)]
pub fn save_note(window: WebviewWindow, notes: State<Notes>, id: String, text: String, steps: Option<String>) -> Result<()> {
    #[cfg(debug_assertions)]
    if BROKEN.load(Ordering::SeqCst) {
        return Err(AppError::new("store", "fictional"));
    }
    notes.with(|store| store.save_note(&id, &text, steps.as_deref()))?;
    // The other window may show the same note.
    let other = if window.label() == quick::LABEL { MAIN } else { quick::LABEL };
    let _ = window.emit_to(other, "changed", id);
    Ok(())
}

#[tauri::command(async)]
pub fn discard_empty(notes: State<Notes>, id: String) -> Result<bool> {
    notes.with(|store| store.discard_empty(&id))
}

#[tauri::command(async)]
pub fn pin_notes(notes: State<Notes>, ids: Vec<String>, pinned: bool) -> Result<()> {
    notes.with(|store| store.pin_notes(&ids, pinned))
}

#[tauri::command(async)]
pub fn move_notes(notes: State<Notes>, ids: Vec<String>, folder: Option<String>) -> Result<()> {
    notes.with(|store| store.move_notes(&ids, folder.as_deref()))
}

#[tauri::command(async)]
pub fn place_note(notes: State<Notes>, id: String, other: String, after: bool) -> Result<()> {
    notes.with(|store| store.place_note(&id, &other, after))
}

#[tauri::command(async)]
pub fn duplicate_notes(notes: State<Notes>, ids: Vec<String>) -> Result<Vec<String>> {
    notes.with(|store| store.duplicate_notes(&ids))
}

#[tauri::command(async)]
pub fn delete_notes(notes: State<Notes>, ids: Vec<String>) -> Result<()> {
    notes.with(|store| store.delete_notes(&ids))
}

#[tauri::command(async)]
pub fn restore_notes(notes: State<Notes>, ids: Vec<String>) -> Result<()> {
    notes.with(|store| store.restore_notes(&ids))
}

#[tauri::command(async)]
pub fn erase_notes(notes: State<Notes>, ids: Vec<String>) -> Result<()> {
    notes.with(|store| store.erase_notes(&ids))
}

#[tauri::command(async)]
pub fn save_folder(notes: State<Notes>, id: Option<String>, name: String, parent: Option<String>) -> Result<String> {
    notes.with(|store| store.save_folder(id.as_deref(), &name, parent.as_deref()))
}

#[tauri::command(async)]
pub fn delete_folder(notes: State<Notes>, id: String) -> Result<()> {
    notes.with(|store| store.delete_folder(&id))
}

#[tauri::command(async)]
pub fn set_sort(notes: State<Notes>, place: Place, sort: Option<Sort>) -> Result<()> {
    notes.with(|store| store.set_sort(&place, sort))
}

/// The pages of About. The interface only sends the name.
#[tauri::command]
pub fn open_page(app: AppHandle, page: &str) -> Result<()> {
    let address = match page {
        "project" => "https://github.com/VlV-515/notes-vlv",
        "sourceforge" => "https://sourceforge.net/projects/notes-vlv/",
        "author" => "https://github.com/VlV-515",
        "license" => "https://github.com/VlV-515/notes-vlv/blob/master/LICENSE",
        _ => return Err(AppError::new("missing", page)),
    };
    open(&app, address)
}

/// A link written in a note. Only pages and mail: a note must not open files or other apps.
#[tauri::command]
pub fn open_link(app: AppHandle, address: &str) -> Result<()> {
    if !is_safe(address) {
        return Err(AppError::new("link", ""));
    }
    open(&app, address)
}

fn is_safe(address: &str) -> bool {
    let lower = address.to_ascii_lowercase();
    ["https://", "http://", "mailto:"].iter().any(|start| lower.starts_with(start))
        && !address.chars().any(|c| c.is_control() || c.is_whitespace())
}

fn open(app: &AppHandle, address: &str) -> Result<()> {
    app.opener().open_url(address, None::<&str>).map_err(|error| AppError::new("link", error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_only_open_pages_and_mail() {
        assert!(is_safe("https://example.com/a?b=c") && is_safe("MAILTO:ana@example.com"));
        for address in ["file:///etc/hosts", "javascript:alert(1)", "/Applications", "x-apple:here", "https://a b", ""] {
            assert!(!is_safe(address), "{address}");
        }
    }

    #[test]
    fn a_store_that_failed_opens_later() {
        let dir = tempfile::tempdir().unwrap();
        let place = dir.path().join("data");
        std::fs::write(&place, "in the way").unwrap();
        let notes = Notes::new(place.clone(), true);
        assert_eq!(notes.with(|store| store.settings()).unwrap_err().code, "store");
        std::fs::remove_file(place).unwrap();
        assert!(notes.with(|store| store.settings()).is_ok());
    }
}
