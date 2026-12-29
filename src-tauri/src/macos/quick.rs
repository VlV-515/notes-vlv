//! The quick note: a small panel over any app. It takes the keyboard without activating Notes vlv,
//! so the app where the user was stays in front.

use tauri::{AppHandle, Emitter, Manager, WebviewUrl};
use tauri_nspanel::{CollectionBehavior, ManagerExt, PanelBuilder, PanelLevel, StyleMask};

pub const LABEL: &str = "quick";
const WIDTH: f64 = 420.0;
const HEIGHT: f64 = 300.0;

/// Apart, because the macro brings its own imports.
mod class {
    tauri_nspanel::tauri_panel! {
        panel!(QuickPanel {
            config: {
                can_become_key_window: true,
                can_become_main_window: false,
                is_floating_panel: true
            }
        })
    }
}
use class::QuickPanel;

/// Must run on the main thread.
fn build(app: &AppHandle) -> tauri::Result<()> {
    PanelBuilder::<_, QuickPanel>::new(app, LABEL)
        .url(WebviewUrl::App("index.html?quick".into()))
        .title("Notes vlv")
        .level(PanelLevel::Floating)
        .style_mask(StyleMask::empty().borderless().nonactivating_panel())
        .collection_behavior(CollectionBehavior::new().can_join_all_spaces().full_screen_auxiliary())
        .hides_on_deactivate(false)
        .released_when_closed(false)
        .has_shadow(true)
        .transparent(true)
        .no_activate(true)
        .with_window(|window| {
            let window = window.decorations(false).transparent(true).visible(false).resizable(false);
            window.accept_first_mouse(true).inner_size(WIDTH, HEIGHT).center()
        })
        .build()?;
    Ok(())
}

pub fn is_visible(app: &AppHandle) -> bool {
    app.get_webview_panel(LABEL).is_ok_and(|panel| panel.is_visible())
}

/// Built the first time it is used. Must run on the main thread.
pub fn show(app: &AppHandle) {
    if app.get_webview_window(LABEL).is_none() && build(app).is_err() {
        return;
    }
    let Ok(panel) = app.get_webview_panel(LABEL) else { return };
    panel.show_and_make_key();
    let _ = app.emit_to(LABEL, "quick-shown", ());
}

/// Must run on the main thread.
pub fn hide(app: &AppHandle) {
    if let Ok(panel) = app.get_webview_panel(LABEL) {
        panel.hide();
    }
}
