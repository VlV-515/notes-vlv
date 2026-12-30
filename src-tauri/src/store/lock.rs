//! Locked notes: their text, history, undo steps and images are encrypted. The title stays readable.

use super::body::Stored;
use super::{Store, now};
use crate::error::{AppError, Result};
use crate::models::Time;
use crate::vault::Lock;
use rusqlite::{OptionalExtension, params};

impl Store {
    pub(super) fn lock(&self) -> Result<Option<Lock>> {
        let json: Option<String> = self.conn.query_row("SELECT json FROM lock", [], |row| row.get(0)).optional()?;
        Ok(json.map(|json| serde_json::from_str(&json)).transpose()?)
    }

    fn need_lock(&self) -> Result<Lock> {
        self.lock()?.ok_or_else(|| AppError::new("no_password", ""))
    }

    pub(super) fn save_lock(&self, lock: &Lock) -> Result<()> {
        let json = serde_json::to_string(lock)?;
        self.conn.execute("INSERT INTO lock VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET json = ?1", [json])?;
        Ok(())
    }

    /// The first password. Returns the recovery key, to show it once.
    pub fn create_password(&mut self, password: &str) -> Result<String> {
        if self.lock()?.is_some() {
            return Err(AppError::new("has_password", ""));
        }
        let (lock, key, recovery) = Lock::new(password)?;
        self.save_lock(&lock)?;
        (self.key, self.used) = (Some(key), now());
        Ok(recovery)
    }

    /// Opens the locked notes, with the password or the recovery key.
    pub fn open_vault(&mut self, secret: &str) -> Result<()> {
        self.key = Some(self.need_lock()?.open(secret)?);
        self.used = now();
        Ok(())
    }

    pub fn close_vault(&mut self) {
        self.key = None;
    }

    pub fn is_open(&self) -> bool {
        self.key.is_some()
    }

    pub fn touch(&mut self) {
        self.used = now();
    }

    /// Closes the notes if nobody used them for a while. Says whether it did.
    pub fn close_if_idle(&mut self, now: Time) -> Result<bool> {
        let after = Time::from(self.settings()?.lock_after) * 60_000;
        let idle = self.is_open() && after > 0 && (now - self.used >= after || now < self.used - 60_000);
        if idle {
            self.close_vault();
        }
        Ok(idle)
    }

    /// `secret` is the password or the recovery key: being open is not enough.
    pub fn change_password(&mut self, secret: &str, password: &str) -> Result<()> {
        let mut lock = self.need_lock()?;
        let key = lock.open(secret)?;
        lock.set_password(&key, password)?;
        self.save_lock(&lock)?;
        // The old password must not open what stays there.
        self.forget_readable()?;
        (self.key, self.used) = (Some(key), now());
        Ok(())
    }

    pub fn renew_recovery(&mut self, password: &str) -> Result<String> {
        let mut lock = self.need_lock()?;
        let recovery = lock.renew_recovery(&lock.open(password)?)?;
        self.save_lock(&lock)?;
        self.forget_readable()?;
        Ok(recovery)
    }

    /// Encrypts notes, or stops encrypting them. All of them or none.
    pub fn set_locked(&self, ids: &[String], locked: bool) -> Result<()> {
        self.need_lock()?;
        self.key()?;
        self.whole(|| ids.iter().try_for_each(|id| self.set_locked_one(id, locked)))?;
        if locked {
            self.forget_readable()?;
        }
        Ok(())
    }

    /// The file that SQLite writes first still has what was there before.
    pub(super) fn forget_readable(&self) -> Result<()> {
        self.conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
        Ok(())
    }

    pub(super) fn set_locked_one(&self, id: &str, locked: bool) -> Result<()> {
        let mut row = self.row(id)?;
        if row.locked == locked {
            return Ok(());
        }
        let text = self.text(id)?;
        for (table, about, name) in [("versions", "version", "id"), ("steps", "steps", "note")] {
            let sql = format!("SELECT {name}, text, secret FROM {table} WHERE note = ?1");
            let mut query = self.conn.prepare(&sql)?;
            let read = |row: &rusqlite::Row| Ok((row.get::<_, rusqlite::types::Value>(0)?, (row.get(1)?, row.get(2)?)));
            let all = query.query_map([id], read)?.collect::<rusqlite::Result<Vec<(_, Stored)>>>()?;
            for (key, stored) in all {
                let (plain, secret) = self.wrap(locked, about, &self.unwrap(stored, about)?)?;
                self.conn.execute(&format!("UPDATE {table} SET text = ?2, secret = ?3 WHERE {name} = ?1"), params![key, plain, secret])?;
            }
        }
        let mut query = self.conn.prepare("SELECT id FROM images WHERE note = ?1")?;
        for image in query.query_map([id], |row| row.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()? {
            let data = self.image(id, &image)?;
            let sealed = if locked { self.key()?.seal(&data, "image")? } else { data };
            self.conn.execute("UPDATE images SET data = ?3, locked = ?4 WHERE note = ?1 AND id = ?2", params![id, image, sealed, locked])?;
        }
        row.locked = locked;
        self.conn.execute("UPDATE notes SET locked = ?2 WHERE id = ?1", params![id, locked])?;
        let never_written = row.edited == row.created;
        self.put_text(&row, &text, row.edited)?;
        if never_written && !locked {
            self.conn.execute("UPDATE notes SET edited = created WHERE id = ?1", [id])?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::super::images::tests::PNG;
    use super::super::tests::{add, open, titles};
    use super::*;
    use crate::models::{Place, Settings, Vault};

    const PASSWORD: &str = "fictional one";

    #[test]
    fn nothing_of_a_locked_note_stays_readable() {
        let (dir, mut store) = open();
        let id = add(&store, &Place::All, "Safe\nfirst-secret #tagsecret [[linksecret]]");
        let image = store.add_image(&id, PNG).unwrap();
        store.save_note_at(&id, "Safe\nsecond-secret", Some("steps-secret"), now() + 600_000).unwrap();
        assert_eq!(store.set_locked(std::slice::from_ref(&id), true).unwrap_err().code, "no_password");
        store.create_password(PASSWORD).unwrap();
        store.set_locked(std::slice::from_ref(&id), true).unwrap();

        let found = |words: &str| {
            std::fs::read_dir(dir.path()).unwrap().any(|file| {
                let bytes = std::fs::read(file.unwrap().path()).unwrap();
                bytes.windows(words.len()).any(|part| part == words.as_bytes())
            })
        };
        assert!(found("Safe"), "the title stays");
        for words in ["-secret", "tagsecret", "linksecret", "fictional picture", PASSWORD] {
            assert!(!found(words), "{words} can be read");
        }

        // Open, it is a note like any other.
        assert_eq!(titles(&store, Place::All, "SECOND"), ["Safe"]);
        let note = store.note(&id).unwrap();
        assert_eq!((note.text.as_str(), note.steps.as_deref(), note.closed), ("Safe\nsecond-secret", Some("steps-secret"), false));
        store.save_note_at(&id, "Safe\nthird-secret", None, now() + 1_300_000).unwrap();
        assert_eq!(store.versions(&id).unwrap().len(), 2);
        assert!(!found("-secret"));

        store.close_vault();
        let note = store.note(&id).unwrap();
        assert!(note.closed && note.text.is_empty() && note.steps.is_none() && note.row.preview.is_empty());
        assert!(titles(&store, Place::All, "third").is_empty() && titles(&store, Place::All, "safe").len() == 1);
        for error in [
            store.save_note(&id, "x", None).unwrap_err(),
            store.versions(&id).unwrap_err(),
            store.image(&id, &image).unwrap_err(),
            store.set_locked(std::slice::from_ref(&id), false).unwrap_err(),
        ] {
            assert_eq!(error.code, "locked");
        }
        drop(store);

        let mut store = Store::open(dir.path()).unwrap();
        assert_eq!(store.view(Place::All, "").unwrap().vault, Vault::Closed);
        assert_eq!(store.open_vault("fictional two").unwrap_err().code, "password");
        store.open_vault(PASSWORD).unwrap();
        assert_eq!(store.image(&id, &image).unwrap(), PNG);
        store.set_locked(std::slice::from_ref(&id), false).unwrap();
        store.close_vault();
        assert_eq!(store.note(&id).unwrap().text, "Safe\nthird-secret");
        assert_eq!((store.versions(&id).unwrap().len(), store.image(&id, &image).unwrap().as_slice()), (2, PNG));
    }

    #[test]
    fn it_closes_on_its_own() {
        let (_dir, mut store) = open();
        store.create_password(PASSWORD).unwrap();
        assert!(!store.close_if_idle(now() + 4 * 60_000).unwrap());
        assert!(store.close_if_idle(now() + 6 * 60_000).unwrap() && !store.is_open());
        store.open_vault(PASSWORD).unwrap();
        store.save_settings(&Settings { lock_after: 0, ..Settings::default() }).unwrap();
        assert!(!store.close_if_idle(now() + 600 * 60_000).unwrap());
    }

    #[test]
    fn the_password_changes_without_losing_a_note() {
        let (_dir, mut store) = open();
        let recovery = store.create_password(PASSWORD).unwrap();
        let id = add(&store, &Place::All, "Safe\ntext");
        store.set_locked(std::slice::from_ref(&id), true).unwrap();
        assert_eq!(store.change_password("nope nope", "fictional two").unwrap_err().code, "password");
        store.close_vault();
        store.change_password(&recovery, "fictional two").unwrap();
        store.close_vault();
        assert!(store.open_vault(PASSWORD).is_err());
        store.open_vault("fictional two").unwrap();
        assert_eq!(store.note(&id).unwrap().text, "Safe\ntext");
        let copy = store.duplicate_notes(std::slice::from_ref(&id)).unwrap().remove(0);
        assert_eq!(store.note(&copy).unwrap().text, "Safe\ntext");
        assert!(store.create_password("fictional three").is_err());
    }
}
