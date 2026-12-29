//! The menu bar of macOS while the app is in front. What is not of the system goes to the
//! interface as an event. The icon in the menu bar uses the same actions.

use crate::macos::quick;
use crate::models::Language;
use crate::{MAIN, show};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter};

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
            &item("quick", t("Quick Note", "Nota rápida"), "")?,
            &item("duplicate", t("Duplicate Note", "Duplicar nota"), "Cmd+D")?,
            &line()?,
            &item("import", t("Import…", "Importar…"), "Cmd+Shift+I")?,
            &item("export", t("Export…", "Exportar…"), "Cmd+Shift+E")?,
            &item("print", t("Print or Save as PDF…", "Imprimir o guardar como PDF…"), "Cmd+P")?,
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
            &item("history", t("History", "Historial"), "Cmd+Shift+H")?,
            &line()?,
            &item("lock-now", t("Close Locked Notes", "Cerrar notas bloqueadas"), "Cmd+Ctrl+L")?,
            &line()?,
            &PredefinedMenuItem::fullscreen(app, Some(t("Full Screen", "Pantalla completa")))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        t("Window", "Ventana"),
        true,
        &[&PredefinedMenuItem::minimize(app, Some(t("Minimize", "Minimizar")))?],
    )?;
    let cheatsheet = item("cheatsheet", t("Cheat Sheet", "Guía rápida"), "Cmd+Shift+/")?;
    let help = Submenu::with_items(app, t("Help", "Ayuda"), true, &[&cheatsheet])?;
    app.set_menu(Menu::with_items(app, &[&main, &file, &edit, &view, &window, &help])?)?;
    Ok(())
}

pub fn on_event(app: &AppHandle, id: &str) {
    if id == "quick" {
        return quick::show(app);
    }
    if id == "quit" {
        // It may also have something to save.
        let _ = app.emit_to(quick::LABEL, "quick-save", ());
        // The interface first saves what was just written, and then calls `quit`.
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(2));
            handle.exit(0);
        });
    } else {
        show(app);
    }
    let _ = app.emit_to(MAIN, "menu", id);
}
