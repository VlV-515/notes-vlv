//! History, images, links and locked notes for the interface. Passwords are never logged nor put
//! in an error.

use crate::commands::Notes;
use crate::error::{AppError, Result};
use crate::models::{Keep, Title, Version};
use crate::store::now;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, State};

#[tauri::command(async)]
pub fn versions(notes: State<Notes>, note: String) -> Result<Vec<Version>> {
    notes.with(|store| store.versions(&note))
}

#[tauri::command(async)]
pub fn version(notes: State<Notes>, note: String, version: i64) -> Result<String> {
    notes.with(|store| store.version(&note, version))
}

#[tauri::command(async)]
pub fn restore_version(notes: State<Notes>, note: String, version: i64) -> Result<String> {
    notes.with(|store| store.restore_version(&note, version))
}

#[tauri::command(async)]
pub fn older_than(notes: State<Notes>, keep: Keep) -> Result<usize> {
    notes.with(|store| store.older_than(keep.time()))
}

/// The bytes are the body, and the note goes in a header.
#[tauri::command(async)]
pub fn add_image(notes: State<Notes>, request: Request) -> Result<String> {
    let note = request.headers().get("note").and_then(|note| note.to_str().ok()).ok_or_else(|| AppError::new("missing", ""))?;
    let InvokeBody::Raw(data) = request.body() else { return Err(AppError::new("image", "")) };
    notes.with(|store| store.add_image(note, data))
}

#[tauri::command(async)]
pub fn image(notes: State<Notes>, note: String, id: String) -> Result<Response> {
    Ok(Response::new(notes.with(|store| store.image(&note, &id))?))
}

#[tauri::command(async)]
pub fn follow(notes: State<Notes>, note: String, title: String) -> Result<Option<String>> {
    notes.with(|store| store.follow(&note, &title))
}

#[tauri::command(async)]
pub fn linked(notes: State<Notes>, id: String) -> Result<Vec<Title>> {
    notes.with(|store| store.linked(&id))
}

#[tauri::command(async)]
pub fn titles(notes: State<Notes>, search: String) -> Result<Vec<Title>> {
    notes.with(|store| store.titles(&search))
}

#[tauri::command(async)]
pub fn set_locked(notes: State<Notes>, ids: Vec<String>, locked: bool) -> Result<()> {
    notes.with(|store| store.set_locked(&ids, locked))
}

#[tauri::command(async)]
pub fn create_password(app: AppHandle, notes: State<Notes>, password: String) -> Result<String> {
    let recovery = notes.with(|store| store.create_password(&password))?;
    watch(app);
    Ok(recovery)
}

#[tauri::command(async)]
pub fn open_vault(app: AppHandle, notes: State<Notes>, secret: String) -> Result<()> {
    notes.with(|store| store.open_vault(&secret))?;
    watch(app);
    Ok(())
}

#[tauri::command(async)]
pub fn close_vault(notes: State<Notes>) -> Result<()> {
    notes.with(|store| {
        store.close_vault();
        Ok(())
    })
}

/// The user is doing something, so the locked notes stay open.
#[tauri::command(async)]
pub fn touch(notes: State<Notes>) -> Result<()> {
    notes.with(|store| {
        store.touch();
        Ok(())
    })
}

#[tauri::command(async)]
pub fn change_password(app: AppHandle, notes: State<Notes>, secret: String, password: String) -> Result<()> {
    notes.with(|store| store.change_password(&secret, &password))?;
    watch(app);
    Ok(())
}

#[tauri::command(async)]
pub fn renew_recovery(notes: State<Notes>, password: String) -> Result<String> {
    notes.with(|store| store.renew_recovery(&password))
}

/// Closes the locked notes when nobody uses them. It only runs while they are open.
pub fn watch(app: AppHandle) {
    static RUNNING: AtomicBool = AtomicBool::new(false);
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_secs(10));
            let looked = app.state::<Notes>().with(|store| {
                let closed = store.close_if_idle(now())?;
                // In here, so that opening them at this moment starts another watch.
                RUNNING.store(store.is_open(), Ordering::SeqCst);
                Ok((closed, store.is_open()))
            });
            let Ok((closed, open)) = looked else { continue };
            if closed {
                let _ = app.emit("vault-closed", ());
            }
            if !open {
                return;
            }
        }
    });
}
