//! Quitting and restarting without losing what was just written. Both windows save first.

use crate::commands::Notes;
use crate::macos::quick;
use crate::update;
use crate::{MAIN, show};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

/// How long a window that does not answer can hold the app.
const PATIENCE: Duration = Duration::from_secs(3);

#[derive(Default)]
pub struct Leaving {
    /// The window is alive and decides: it may have something that could not be saved.
    heard: AtomicBool,
    quick: Mutex<Option<Sender<bool>>>,
}

/// From the menu. The interface saves, and then calls `quit`.
pub fn ask(app: &AppHandle) {
    app.state::<Leaving>().heard.store(false, Ordering::SeqCst);
    let _ = app.emit_to(MAIN, "menu", "quit");
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(PATIENCE);
        if !handle.state::<Leaving>().heard.load(Ordering::SeqCst) {
            handle.exit(0);
        }
    });
}

/// The window heard that the user wants to quit, so nothing closes it by force.
#[tauri::command]
pub fn leaving(state: State<Leaving>) {
    state.heard.store(true, Ordering::SeqCst);
}

/// The quick note answers whether everything is saved.
#[tauri::command]
pub fn quick_saved(state: State<Leaving>, saved: bool) {
    if let Some(sender) = state.quick.lock().unwrap_or_else(PoisonError::into_inner).take() {
        let _ = sender.send(saved);
    }
}

/// Asks the quick note to save. If it cannot, it is shown with its text and nothing closes.
fn quick_is_safe(app: &AppHandle) -> bool {
    if app.get_webview_window(quick::LABEL).is_none() {
        return true;
    }
    let (sender, answer) = channel();
    *app.state::<Leaving>().quick.lock().unwrap_or_else(PoisonError::into_inner) = Some(sender);
    let _ = app.emit_to(quick::LABEL, "quick-save", ());
    // Without an answer it is not working, and waiting more would not help.
    let safe = answer.recv_timeout(PATIENCE).unwrap_or(true);
    if !safe {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || quick::show(&handle));
    }
    safe
}

#[tauri::command(async)]
pub fn quit(app: AppHandle) {
    if quick_is_safe(&app) {
        // Waits for a change that is being written.
        let _ = app.state::<Notes>().with(|_| Ok(()));
        app.exit(0);
    }
}

/// After an update, once the interface saved everything.
#[tauri::command(async)]
pub fn restart(app: AppHandle) {
    if update::is_installed(&app) && quick_is_safe(&app) {
        app.request_restart();
    }
}

/// The window could not save: it has to be seen.
#[tauri::command]
pub fn stay(app: AppHandle) {
    show(&app);
}
