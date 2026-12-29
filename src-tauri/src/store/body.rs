//! Reading and writing texts, encrypted or not. The rest of the store does not see the difference.

use super::{Store, missing};
use crate::error::{AppError, Result};
use crate::vault::Key;
use rusqlite::OptionalExtension;

/// A text as it is stored: one of the two is empty.
pub(super) type Stored = (String, Option<Vec<u8>>);

impl Store {
    pub(super) fn key(&self) -> Result<&Key> {
        self.key.as_ref().ok_or_else(|| AppError::new("locked", ""))
    }

    pub(super) fn wrap(&self, locked: bool, about: &str, text: &str) -> Result<Stored> {
        if !locked {
            return Ok((text.to_owned(), None));
        }
        Ok((String::new(), Some(self.key()?.seal(text.as_bytes(), about)?)))
    }

    pub(super) fn unwrap(&self, (text, secret): Stored, about: &str) -> Result<String> {
        let Some(secret) = secret else { return Ok(text) };
        let plain = self.key()?.open(&secret, about)?;
        String::from_utf8(plain.to_vec()).map_err(|_| AppError::new("damaged", ""))
    }

    pub(super) fn text(&self, id: &str) -> Result<String> {
        let mut query = self.conn.prepare_cached("SELECT text, secret FROM notes WHERE id = ?1")?;
        let stored = query.query_row([id], |row| Ok((row.get(0)?, row.get(1)?))).optional()?.ok_or_else(missing)?;
        self.unwrap(stored, "text")
    }
}
