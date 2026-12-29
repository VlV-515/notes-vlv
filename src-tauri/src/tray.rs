//! The icon in the menu bar. Its menu shares the actions of the menu of the app.

use crate::error::Result;
use crate::models::{Language, Settings};
use crate::update;
use tauri::AppHandle;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::TrayIconBuilder;

const ID: &str = "main";

/// Adds, changes or removes the icon to match the settings. Must run on the main thread.
pub fn update(app: &AppHandle, settings: &Settings) -> Result<()> {
    if !settings.menu_bar {
        app.remove_tray_by_id(ID);
        return Ok(());
    }
    let t = |english: &str, spanish: &str| (if settings.language == Language::Spanish { spanish } else { english }).to_owned();
    let item = |id: &str, text: String| MenuItemBuilder::with_id(id, text).build(app);
    let mut menu = MenuBuilder::new(app)
        .item(&item("quick", t("Quick Note", "Nota rápida"))?)
        .item(&item("open", t("Open Notes vlv", "Abrir Notes vlv"))?)
        .separator();
    if let Some(version) = update::version(app) {
        menu = menu.item(&item("updates", t(&format!("Update to {version}…"), &format!("Actualizar a {version}…")))?);
    }
    let menu = menu
        .item(&item("settings", t("Settings…", "Ajustes…"))?)
        .item(&item("quit", t("Quit Notes vlv", "Salir de Notes vlv"))?)
        .build()?;
    match app.tray_by_id(ID) {
        Some(tray) => tray.set_menu(Some(menu))?,
        None => {
            let icon = tauri::include_image!("icons/tray.png");
            TrayIconBuilder::with_id(ID).icon_templated(icon).tooltip("Notes vlv").menu(&menu).build(app)?;
        }
    }
    Ok(())
}
