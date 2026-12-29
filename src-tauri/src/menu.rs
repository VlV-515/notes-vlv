//! The menu bar of macOS while the app is in front. What is not of the system goes to the
//! interface as an event, except quitting.

use crate::models::Language;
use crate::{MAIN, show};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager};

pub fn set(app: &AppHandle, language: Language) -> tauri::Result<()> {
    let t = |english: &'static str, spanish: &'static str| if language == Language::Spanish { spanish } else { english };
    let item = |id: &str, text: &str, keys: &str| MenuItem::with_id(app, id, text, true, Some(keys).filter(|k| !k.is_empty()));
    let line = || PredefinedMenuItem::separator(app);

    let main = Submenu::with_items(
        app,
        "Notes vlv",
        true,
        &[
            &item("about", t("About Notes vlv", "Acerca de Notes vlv"), "")?,
            &line()?,
            &item("settings", t("Settings…", "Ajustes…"), "Cmd+,")?,
            &line()?,
            &PredefinedMenuItem::hide(app, Some(t("Hide Notes vlv", "Ocultar Notes vlv")))?,
            &PredefinedMenuItem::hide_others(app, Some(t("Hide Others", "Ocultar otros")))?,
            &line()?,
            &item("quit", t("Quit Notes vlv", "Salir de Notes vlv"), "Cmd+Q")?,
        ],
    )?;
    let file = Submenu::with_items(
        app,
        t("File", "Archivo"),
        true,
        &[
            &item("new-note", t("New Note", "Nota nueva"), "Cmd+N")?,
            &item("new-folder", t("New Folder", "Carpeta nueva"), "Cmd+Shift+N")?,
            &line()?,
            &item("duplicate", t("Duplicate Note", "Duplicar nota"), "Cmd+D")?,
            &line()?,
            &PredefinedMenuItem::close_window(app, Some(t("Close Window", "Cerrar ventana")))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        t("Edit", "Edición"),
        true,
        &[
            &item("undo", t("Undo", "Deshacer"), "Cmd+Z")?,
            &item("redo", t("Redo", "Rehacer"), "Cmd+Shift+Z")?,
            &line()?,
            &PredefinedMenuItem::cut(app, Some(t("Cut", "Cortar")))?,
            &PredefinedMenuItem::copy(app, Some(t("Copy", "Copiar")))?,
            &PredefinedMenuItem::paste(app, Some(t("Paste", "Pegar")))?,
            &PredefinedMenuItem::select_all(app, Some(t("Select All", "Seleccionar todo")))?,
            &line()?,
            &item("search", t("Search Notes", "Buscar notas"), "Cmd+F")?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        t("View", "Visualización"),
        true,
        &[
            &item("code", t("Formatted or Code", "Formato o código"), "Cmd+E")?,
            &PredefinedMenuItem::fullscreen(app, Some(t("Full Screen", "Pantalla completa")))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        t("Window", "Ventana"),
        true,
        &[&PredefinedMenuItem::minimize(app, Some(t("Minimize", "Minimizar")))?],
    )?;
    app.set_menu(Menu::with_items(app, &[&main, &file, &edit, &view, &window])?)?;
    Ok(())
}

pub fn on_event(app: &AppHandle, id: &str) {
    let Some(window) = app.get_webview_window(MAIN) else { return };
    if id == "quit" {
        // The interface first saves what was just written, and then calls `quit`.
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(2));
            handle.exit(0);
        });
    } else {
        show(app);
    }
    let _ = window.emit("menu", id);
}
