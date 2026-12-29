//! What needs AppKit. The only place with `unsafe`.
#![allow(unsafe_code)]

pub mod login_item;
pub mod quick;

/// A loose binary, as in development, cannot open at login or replace itself.
pub fn is_packaged() -> bool {
    std::env::current_exe().is_ok_and(|path| path.to_string_lossy().contains(".app/Contents/MacOS/"))
}
