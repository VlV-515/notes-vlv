//! What the app does on the Mac apart from the window: settings that macOS follows, the shortcut,
//! the quick note, opening at login. Also the cheat sheet of the first time.

use crate::commands::Notes;
use crate::error::{AppError, Result};
use crate::macos::login_item::{self, LoginItem};
use crate::macos::quick;
use crate::models::{Language, Place, Settings, Shortcut};
use crate::store::Store;
use crate::{MAIN, menu, show, tray};
use std::str::FromStr;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut as Keys};

#[tauri::command(async)]
pub fn settings(notes: State<Notes>) -> Result<Settings> {
    notes.with(|store| store.settings())
}

#[tauri::command(async)]
pub fn save_settings(app: AppHandle, notes: State<Notes>, settings: Settings) -> Result<()> {
    let old = notes.with(|store| store.settings())?;
    if old.shortcut != settings.shortcut {
        if notes.fictional {
            settings.shortcut.as_ref().map(read_keys).transpose()?;
        } else {
            set_shortcut(&app, old.shortcut.as_ref(), settings.shortcut.as_ref())?;
        }
    }
    // These two only change here, not in the interface.
    let settings = Settings { welcomed: old.welcomed, cheatsheet: old.cheatsheet, ..settings };
    notes.with(|store| store.save_settings(&settings))?;
    set_menus(&app, settings);
    Ok(())
}

fn set_menus(app: &AppHandle, settings: Settings) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let _ = menu::set(&handle, settings.language);
        let _ = tray::update(&handle, &settings);
    });
}

fn read_keys(shortcut: &Shortcut) -> Result<Keys> {
    let keys = Keys::from_str(&shortcut.keys).map_err(|error| AppError::new("shortcut", error.to_string()))?;
    if keys.mods.is_empty() { Err(AppError::new("shortcut", "")) } else { Ok(keys) }
}

/// Registers the new shortcut before letting go of the old one, so a failure changes nothing.
pub fn set_shortcut(app: &AppHandle, old: Option<&Shortcut>, new: Option<&Shortcut>) -> Result<()> {
    let next = new.map(read_keys).transpose()?;
    let previous = old.and_then(|old| read_keys(old).ok());
    if previous == next {
        return Ok(());
    }
    let shortcuts = app.global_shortcut();
    if let Some(next) = next {
        shortcuts.register(next).map_err(|error| AppError::new("shortcut", error.to_string()))?;
    }
    if let Some(previous) = previous {
        // It fails if the old one never got registered, which is fine.
        let _ = shortcuts.unregister(previous);
    }
    Ok(())
}

/// Opens the cheat sheet, or writes it again if it is gone.
#[tauri::command(async)]
pub fn cheatsheet(notes: State<Notes>) -> Result<String> {
    notes.with(write_cheatsheet)
}

fn write_cheatsheet(store: &mut Store) -> Result<String> {
    let settings = store.settings()?;
    if let Some(id) = &settings.cheatsheet
        && store.note(id).is_ok_and(|note| note.row.deleted.is_none())
    {
        return Ok(id.clone());
    }
    let text = match settings.language {
        Language::English => include_str!("cheatsheet/en.md"),
        Language::Spanish => include_str!("cheatsheet/es.md"),
    };
    let id = store.write_new(text)?;
    store.save_settings(&Settings { welcomed: true, cheatsheet: Some(id.clone()), ..settings })?;
    Ok(id)
}

/// The first time only: takes the language of the Mac and writes the cheat sheet.
#[tauri::command(async)]
pub fn welcome(app: AppHandle, notes: State<Notes>, language: Language) -> Result<Settings> {
    let settings = notes.with(|store| {
        let settings = store.settings()?;
        if !settings.welcomed {
            // Who already used the app also chose a language.
            if settings == Settings::default() && store.view(Place::All, "")?.total == 0 {
                store.save_settings(&Settings { language, ..settings })?;
            }
            write_cheatsheet(store)?;
        }
        store.settings()
    })?;
    set_menus(&app, settings.clone());
    Ok(settings)
}

pub fn toggle_quick(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if quick::is_visible(&handle) {
            // It saves first, and then asks to hide.
            let _ = handle.emit_to(quick::LABEL, "quick-close", ());
        } else {
            quick::show(&handle);
        }
    });
}

#[tauri::command]
pub fn quick(app: AppHandle) {
    toggle_quick(&app);
}

#[tauri::command]
pub fn hide_quick(app: AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || quick::hide(&handle));
}

/// From the quick note to the same note in the window.
#[tauri::command]
pub fn open_in_main(app: AppHandle, id: String) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        quick::hide(&handle);
        show(&handle);
        let _ = handle.emit_to(MAIN, "open-note", id);
    });
}

#[tauri::command]
pub fn login_status() -> LoginItem {
    login_item::status()
}

#[tauri::command]
pub fn set_login(on: bool) -> Result<LoginItem> {
    login_item::set(on)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_cheat_sheet_is_written_once_until_it_is_gone() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::open(dir.path()).unwrap();
        let first = write_cheatsheet(&mut store).unwrap();
        assert_eq!(write_cheatsheet(&mut store).unwrap(), first);
        store.delete_notes(std::slice::from_ref(&first)).unwrap();
        assert_ne!(write_cheatsheet(&mut store).unwrap(), first);
        assert!(store.settings().unwrap().welcomed);
    }

    #[test]
    fn a_shortcut_needs_a_modifier() {
        let keys = |keys: &str| read_keys(&Shortcut { keys: keys.into(), label: String::new() });
        assert!(keys("control+alt+KeyN").is_ok());
        assert!(keys("KeyN").is_err() && keys("nothing").is_err());
        assert!(read_keys(&Settings::default().shortcut.unwrap()).is_ok());
    }
}
