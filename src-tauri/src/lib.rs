#![forbid(unsafe_code)]

mod commands;
#[cfg(debug_assertions)]
mod demo;
mod error;
mod menu;
mod models;
mod store;
mod text;

use commands::Notes;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};

pub const MAIN: &str = "main";

/// `NOTES_DATA_DIR` is for tests. Development builds do not start without it, so they can never
/// open the real notes.
fn data_dir(app: &AppHandle) -> Result<PathBuf, Box<dyn std::error::Error>> {
    match std::env::var_os("NOTES_DATA_DIR") {
        Some(dir) => Ok(dir.into()),
        None if cfg!(debug_assertions) => Err("Set NOTES_DATA_DIR, or use npm run app".into()),
        None => Ok(app.path().app_data_dir()?),
    }
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN) {
        let _ = window.unminimize().and_then(|()| window.show()).and_then(|()| window.set_focus());
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let notes = Notes::new(data_dir(app.handle())?);
            #[cfg(debug_assertions)]
            if std::env::var_os("NOTES_DEMO").is_some() {
                notes.with(|store| if store.is_empty()? { demo::fill(store) } else { Ok(()) })?;
            }
            let language = notes.with(|store| store.settings()).unwrap_or_default().language;
            app.manage(notes);
            menu::set(app.handle(), language)?;
            Ok(())
        })
        .on_menu_event(|app, event| menu::on_event(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            // As in other Mac apps, closing the window does not quit.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::ready,
            commands::quit,
            commands::settings,
            commands::save_settings,
            commands::view,
            commands::note,
            commands::create_note,
            commands::save_note,
            commands::discard_empty,
            commands::pin_notes,
            commands::move_notes,
            commands::place_note,
            commands::duplicate_notes,
            commands::delete_notes,
            commands::restore_notes,
            commands::erase_notes,
            commands::save_folder,
            commands::delete_folder,
            commands::set_sort,
            commands::open_page,
            commands::open_link,
            #[cfg(debug_assertions)]
            commands::report,
        ])
        .build(tauri::generate_context!())
        .expect("failed to start the app");
    app.run(|app, event| {
        // A click on the Dock, or opening the app again.
        if let RunEvent::Reopen { .. } = event {
            show(app);
        }
    });
}
