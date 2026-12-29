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
}

#[derive(Debug, Clone, Serialize)]
pub struct Note {
    #[serde(flatten)]
    pub row: Row,
    pub text: String,
}

/// Everything the sidebar shows.
#[derive(Debug, Clone, Serialize)]
pub struct View {
    pub place: Place,
    pub folders: Vec<Folder>,
    pub total: usize,
    pub deleted: usize,
    pub sort: Sort,
    /// The folder has an order of its own.
    pub own_sort: bool,
    pub notes: Vec<Row>,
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

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub language: Language,
    pub theme: Theme,
    /// For the folders without an order of their own.
    pub sort: Sort,
}
