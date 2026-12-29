//! What travels between the store and the interface.

use serde::{Deserialize, Serialize};

/// Milliseconds since 1970.
pub type Time = i64;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Sort {
    #[default]
    Edited,
    Created,
    Title,
    /// The order the user gives by hand.
    Custom,
}

impl Sort {
    pub fn name(self) -> &'static str {
        match self {
            Self::Edited => "edited",
            Self::Created => "created",
            Self::Title => "title",
            Self::Custom => "custom",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        [Self::Edited, Self::Created, Self::Title, Self::Custom].into_iter().find(|sort| sort.name() == name)
    }
}

/// The part of the notes on screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind", content = "id")]
pub enum Place {
    All,
    Folder(String),
    /// Without its `#`, case and accents.
    Tag(String),
    Deleted,
}

#[derive(Debug, Clone, Serialize)]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub parent: Option<String>,
    /// With those of the folders inside.
    pub count: usize,
}

/// A note as the list shows it.
#[derive(Debug, Clone, Serialize)]
pub struct Row {
    pub id: String,
    pub title: String,
    pub preview: String,
    pub folder: Option<String>,
    pub pinned: bool,
    pub created: Time,
    pub edited: Time,
    pub deleted: Option<Time>,
    /// Its text is encrypted. The title is not.
    pub locked: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Note {
    #[serde(flatten)]
    pub row: Row,
    /// Empty while `closed`.
    pub text: String,
    /// The undo steps of the editor, as it wrote them. Only those of this same text.
    pub steps: Option<String>,
    /// Locked, and the password was not given.
    pub closed: bool,
    /// How many notes link here.
    pub linked: usize,
}

/// What a note said before.
#[derive(Debug, Clone, Serialize)]
pub struct Version {
    pub id: i64,
    /// When it was written.
    pub time: Time,
}

#[derive(Debug, Clone, Serialize)]
pub struct Tag {
    /// As in `Place::Tag`.
    pub id: String,
    pub name: String,
    pub count: usize,
}

/// A note by its title, to link it.
#[derive(Debug, Clone, Serialize)]
pub struct Title {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Vault {
    /// There is no password yet.
    None,
    Closed,
    Open,
}

/// Everything the sidebar shows.
#[derive(Debug, Clone, Serialize)]
pub struct View {
    pub place: Place,
    pub folders: Vec<Folder>,
    pub tags: Vec<Tag>,
    pub total: usize,
    pub deleted: usize,
    pub sort: Sort,
    /// The folder has an order of its own.
    pub own_sort: bool,
    pub notes: Vec<Row>,
    pub vault: Vault,
    /// How many notes are locked.
    pub locked: usize,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Language {
    #[default]
    #[serde(rename = "en")]
    English,
    #[serde(rename = "es")]
    Spanish,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Theme {
    #[default]
    System,
    Dark,
    Light,
}

/// How long what a note said before is kept.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Keep {
    Day,
    #[default]
    Week,
    TwoWeeks,
    Month,
}

impl Keep {
    pub fn time(self) -> Time {
        86_400_000
            * match self {
                Self::Day => 1,
                Self::Week => 7,
                Self::TwoWeeks => 14,
                Self::Month => 30,
            }
    }
}

/// `keys` is what the system registers; `label` is what people read, which depends on the keyboard.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Shortcut {
    pub keys: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub language: Language,
    pub theme: Theme,
    /// For the folders without an order of their own.
    pub sort: Sort,
    pub keep: Keep,
    /// Minutes without use until the locked notes close. 0 is only when quitting.
    pub lock_after: u32,
    pub menu_bar: bool,
    /// Opens the quick note. `None` is off.
    pub shortcut: Option<Shortcut>,
    pub auto_update: bool,
    /// The cheat sheet was offered once. It is not written again on its own.
    pub welcomed: bool,
    pub cheatsheet: Option<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: Language::default(),
            theme: Theme::default(),
            sort: Sort::default(),
            keep: Keep::default(),
            lock_after: 5,
            menu_bar: true,
            shortcut: Some(Shortcut { keys: "control+alt+KeyN".into(), label: "⌃⌥N".into() }),
            auto_update: true,
            welcomed: false,
            cheatsheet: None,
        }
    }
}
