//! Images inside notes. Each note has its own copy, so it can be locked, exported or deleted alone.

use super::{Store, missing, new_id, now};
use crate::error::{AppError, Result};
use crate::models::{Row, Time};
use crate::text;
use rusqlite::{OptionalExtension, params};

pub const LARGEST: usize = 25 << 20;
/// A new image may not be in the saved text yet.
const FRESH: Time = 3_600_000;

/// By its first bytes, never by its name.
pub fn kind(data: &[u8]) -> Option<&'static str> {
    match data {
        [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, ..] => Some("png"),
        [0xff, 0xd8, 0xff, ..] => Some("jpeg"),
        [b'G', b'I', b'F', b'8', b'7' | b'9', b'a', ..] => Some("gif"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("webp"),
        [_, _, _, _, b'f', b't', b'y', b'p', b'h', b'e', b'i', b'c' | b'x', ..] => Some("heic"),
        _ => None,
    }
}

impl Store {
    pub fn add_image(&self, note: &str, data: &[u8]) -> Result<String> {
        let row = self.row(note)?;
        if row.deleted.is_some() {
            return Err(AppError::new("deleted", ""));
        }
        let id = new_id();
        self.put_image(&row, &id, data)?;
        Ok(id)
    }

    pub(super) fn put_image(&self, note: &Row, id: &str, data: &[u8]) -> Result<()> {
        if data.len() > LARGEST {
            return Err(AppError::new("image_size", ""));
        }
        let kind = kind(data).ok_or_else(|| AppError::new("image", ""))?;
        let sealed = if note.locked { Some(self.key()?.seal(data, "image")?) } else { None };
        self.conn.execute(
            "INSERT OR IGNORE INTO images (note, id, kind, added, locked, data) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![note.id, id, kind, now(), note.locked, sealed.as_deref().unwrap_or(data)],
        )?;
        Ok(())
    }

    pub fn image(&self, note: &str, id: &str) -> Result<Vec<u8>> {
        let mut query = self.conn.prepare_cached("SELECT data, locked FROM images WHERE note = ?1 AND id = ?2")?;
        let (data, locked): (Vec<u8>, bool) = query.query_row([note, id], |row| Ok((row.get(0)?, row.get(1)?))).optional()?.ok_or_else(missing)?;
        if locked { Ok(self.key()?.open(&data, "image")?.to_vec()) } else { Ok(data) }
    }

    /// Text copied from another note can bring its images: this note gets its own.
    pub(super) fn bring_images(&self, note: &Row, text: &str) -> Result<()> {
        for id in text::images(text) {
            let mut query = self.conn.prepare_cached("SELECT note FROM images WHERE id = ?1 ORDER BY note = ?2 DESC, locked")?;
            let owner: Option<String> = query.query_row([&id, &note.id], |row| row.get(0)).optional()?;
            if let Some(owner) = owner.filter(|owner| *owner != note.id)
                // From a locked note that is closed there is nothing to bring.
                && let Ok(data) = self.image(&owner, &id)
            {
                self.put_image(note, &id, &data)?;
            }
        }
        Ok(())
    }

    /// Removes images that neither the text, nor its history, nor its undo steps mention.
    pub(super) fn tidy_images(&self, now: Time) -> Result<()> {
        let mut query = self.conn.prepare("SELECT note, id FROM images WHERE added < ?1 ORDER BY note")?;
        let all = query.query_map([now - FRESH], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<rusqlite::Result<Vec<(String, String)>>>()?;
        let mut last: Option<(String, Option<String>)> = None;
        for (note, id) in all {
            if last.as_ref().is_none_or(|(one, _)| *one != note) {
                // Of a closed note nothing is known, so nothing goes.
                last = Some((note.clone(), self.everything_said(&note).ok()));
            }
            if let Some((_, Some(said))) = &last
                && !said.contains(&id)
            {
                self.conn.execute("DELETE FROM images WHERE note = ?1 AND id = ?2", [note, id])?;
            }
        }
        Ok(())
    }

    fn everything_said(&self, note: &str) -> Result<String> {
        let mut said = self.text(note)?;
        for (_, text) in self.version_texts(note)? {
            said += &text;
        }
        Ok(said + &self.steps(note)?.unwrap_or_default())
    }
}

#[cfg(test)]
pub mod tests {
    use super::super::tests::{add, open};
    use super::*;
    use crate::models::Place;

    pub const PNG: &[u8] = b"\x89PNG\r\n\x1a\nfictional picture";

    #[test]
    fn an_image_lives_while_something_mentions_it() {
        let (_dir, store) = open();
        let note = add(&store, &Place::All, "one");
        let id = store.add_image(&note, PNG).unwrap();
        store.save_note(&note, &format!("![](image:{id})"), None).unwrap();
        let later = now() + 2 * FRESH;
        store.tidy_images(later).unwrap();
        assert_eq!(store.image(&note, &id).unwrap(), PNG);
        store.save_note_at(&note, "gone", None, later).unwrap();
        store.tidy_images(later).unwrap();
        assert!(store.image(&note, &id).is_ok(), "the history still has it");
        store.conn.execute("DELETE FROM versions", []).unwrap();
        store.tidy_images(later).unwrap();
        assert_eq!(store.image(&note, &id).unwrap_err().code, "missing");
    }

    #[test]
    fn copied_text_brings_its_images() {
        let (_dir, mut store) = open();
        let first = add(&store, &Place::All, "one");
        let id = store.add_image(&first, PNG).unwrap();
        let second = add(&store, &Place::All, &format!("![](image:{id})"));
        store.delete_notes(std::slice::from_ref(&first)).unwrap();
        store.erase_notes(&[first]).unwrap();
        assert_eq!(store.image(&second, &id).unwrap(), PNG);
    }

    #[test]
    fn only_images() {
        let (_dir, store) = open();
        let note = add(&store, &Place::All, "one");
        assert_eq!(store.add_image(&note, b"<svg onload=alert(1)>").unwrap_err().code, "image");
        assert!(store.add_image("other", PNG).is_err());
    }
}
