#![deny(unsafe_code)]

mod commands;
#[cfg(debug_assertions)]
mod demo;
mod desk;
mod error;
mod extras;
mod files;
mod leave;
mod macos;
mod menu;
mod models;
mod store;
mod text;
mod tray;
mod update;
mod vault;

use commands::Notes;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};
use tauri_plugin_global_shortcut::{Shortcut, ShortcutEvent, ShortcutState};

pub const MAIN: &str = "main";

/// Where the notes are, and whether they are fictional. `NOTES_DATA_DIR` is for tests. Development
/// builds do not start without it, so they can never open the real notes.
fn data_dir(app: &AppHandle) -> Result<(PathBuf, bool), Box<dyn std::error::Error>> {
    match std::env::var_os("NOTES_DATA_DIR") {
        Some(dir) => Ok((dir.into(), true)),
        None if cfg!(debug_assertions) => Err("Set NOTES_DATA_DIR, or use npm run app".into()),
        None => Ok((app.path().app_data_dir()?, false)),
    }
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN) {
        let _ = window.unminimize().and_then(|()| window.show()).and_then(|()| window.set_focus());
    }
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle();
    let (dir, fictional) = data_dir(handle)?;
    let notes = Notes::new(dir, fictional);
    #[cfg(debug_assertions)]
    if std::env::var_os("NOTES_DEMO").is_some() {
        notes.with(|store| if store.is_empty()? { demo::fill(store) } else { Ok(()) })?;
    }
    // If the notes cannot be opened, the window explains it.
    let settings = notes.with(|store| store.settings()).unwrap_or_default();
    // Opened by macOS at login, the window waits until it is asked for.
    let quiet = macos::login_item::opened_at_login() && settings.menu_bar;
    app.manage(notes);
    app.manage(commands::Quiet::new(quiet));
    app.manage(files::Waiting::default());
    app.manage(leave::Leaving::default());
    app.manage(update::Updates::default());
    menu::set(handle, settings.language)?;
    tray::update(handle, &settings)?;
    if let (Some(keys), false) = (&settings.shortcut, fictional) {
        // Another app may have it. Settings is the place to choose another one.
        let _ = desk::set_shortcut(handle, None, Some(keys));
    }
    update::keep_looking(handle.clone());
    Ok(())
}

/// The windows only show the app. Links open in the browser, and nothing can take their place.
fn stay_here() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let own = |url: &tauri::Url| url.scheme() == "tauri" || cfg!(debug_assertions) && url.port() == Some(1470);
    tauri::plugin::Builder::new("stay-here").on_navigation(move |_, url| own(url)).build()
}

pub fn run() {
    macos::keep_plain_signs();
    let mut builder = tauri::Builder::default();
    // Tests run beside the real app.
    if std::env::var_os("NOTES_DATA_DIR").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)));
    }
    let on_keys = |app: &AppHandle, _: &Shortcut, event: ShortcutEvent| {
        if event.state() == ShortcutState::Pressed {
            desk::toggle_quick(app);
        }
    };
    let app = builder
        .plugin(stay_here())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_nspanel::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(on_keys).build())
        .setup(setup)
        .on_menu_event(|app, event| menu::on_event(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            // As in other Mac apps, closing the window does not quit.
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.label() == MAIN
            {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::ready,
            leave::leaving,
            leave::quit,
            leave::quick_saved,
            leave::stay,
            desk::settings,
            desk::save_settings,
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
            extras::versions,
            extras::version,
            extras::restore_version,
            extras::older_than,
            extras::add_image,
            extras::image,
            extras::follow,
            extras::linked,
            extras::titles,
            extras::set_locked,
            extras::create_password,
            extras::open_vault,
            extras::close_vault,
            extras::touch,
            extras::change_password,
            extras::renew_recovery,
            files::export_file,
            files::export_markdown,
            files::choose_import,
            files::run_import,
            files::cancel_import,
            files::scope_notes,
            files::print,
            desk::cheatsheet,
            desk::welcome,
            desk::quick,
            desk::hide_quick,
            desk::open_in_main,
            desk::login_status,
            desk::set_login,
            update::update_status,
            update::check_update,
            update::install_update,
            leave::restart,
            commands::open_page,
            commands::open_link,
            #[cfg(debug_assertions)]
            commands::report,
            #[cfg(debug_assertions)]
            commands::in_quick,
            #[cfg(debug_assertions)]
            commands::ask_to_quit,
            #[cfg(debug_assertions)]
            commands::break_saving,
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
