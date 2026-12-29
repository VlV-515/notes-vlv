//! What each note said before. A version is kept when a new session of writing starts, every so
//! often while writing without a pause, and before much of the text goes away.

use super::body::Stored;
use super::{Store, missing, now};
use crate::error::{AppError, Result};
use crate::models::{Row, Time, Version};
use rusqlite::{OptionalExtension, params};

const MINUTE: Time = 60_000;
/// After this long without writing, what was there is a version.
const PAUSE: Time = 2 * MINUTE;
/// While writing without a pause, one version this often.
const EVERY: Time = 10 * MINUTE;
/// This many letters that go away at once are worth a version.
const MUCH: usize = 80;
/// Longer than this, the undo steps are not stored: the versions still are.
const LONGEST_STEPS: usize = 4 << 20;

impl Store {
    /// The time counts since the text was replaced, not since it was written: a note from last year
    /// that changes today can also come back.
    pub(super) fn purge_history(&self, now: Time) -> Result<()> {
        let oldest = now - self.settings()?.keep.time();
        self.conn.prepare_cached("DELETE FROM versions WHERE replaced < ?1")?.execute([oldest])?;
        self.conn.prepare_cached("DELETE FROM steps WHERE saved < ?1")?.execute([oldest])?;
        Ok(())
    }

    /// Decides whether the text that is about to be replaced becomes a version.
    pub(super) fn keep_before(&self, note: &Row, old: &str, new: &str, now: Time) -> Result<()> {
        let last: Option<Time> = self.conn.query_row("SELECT max(replaced) FROM versions WHERE note = ?1", [&note.id], |row| row.get(0))?;
        let due = now - note.edited > PAUSE || now - last.unwrap_or(note.created) > EVERY || lost(old, new) >= MUCH;
        if due { self.keep_version(note, old, now) } else { Ok(()) }
    }

    pub(super) fn keep_version(&self, note: &Row, text: &str, now: Time) -> Result<()> {
        if text.trim().is_empty() {
            return Ok(());
        }
        // The same text is one version, with the last date.
        for (id, same) in self.version_texts(&note.id)? {
            if same == text {
                self.conn.execute("UPDATE versions SET time = ?2, replaced = ?3 WHERE id = ?1", params![id, note.edited, now])?;
                return Ok(());
            }
        }
        let (plain, secret) = self.wrap(note.locked, "version", text)?;
        self.conn.execute(
            "INSERT INTO versions (note, time, replaced, text, secret) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![note.id, note.edited, now, plain, secret],
        )?;
        Ok(())
    }

    pub(super) fn version_texts(&self, note: &str) -> Result<Vec<(i64, String)>> {
        let mut query = self.conn.prepare_cached("SELECT id, text, secret FROM versions WHERE note = ?1")?;
        let rows = query.query_map([note], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?))))?;
        let stored = rows.collect::<rusqlite::Result<Vec<(i64, Stored)>>>()?;
        stored.into_iter().map(|(id, one)| Ok((id, self.unwrap(one, "version")?))).collect()
    }

    /// From the oldest to the newest. The current text is not one of them.
    pub fn versions(&self, note: &str) -> Result<Vec<Version>> {
        if self.row(note)?.locked {
            self.key()?;
        }
        let current = self.text(note)?;
        let same: Vec<i64> = self.version_texts(note)?.into_iter().filter(|(_, text)| *text == current).map(|(id, _)| id).collect();
        let mut query = self.conn.prepare_cached("SELECT id, time FROM versions WHERE note = ?1 ORDER BY time, id")?;
        let all = query.query_map([note], |row| Ok(Version { id: row.get(0)?, time: row.get(1)? }))?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(all.into_iter().filter(|version| !same.contains(&version.id)).collect())
    }

    pub fn version(&self, note: &str, version: i64) -> Result<String> {
        let mut query = self.conn.prepare_cached("SELECT text, secret FROM versions WHERE note = ?1 AND id = ?2")?;
        let stored = query.query_row(params![note, version], |row| Ok((row.get(0)?, row.get(1)?))).optional()?.ok_or_else(missing)?;
        self.unwrap(stored, "version")
    }

    /// What was there becomes a version first, so this can be undone. Returns the text.
    pub fn restore_version(&self, note: &str, version: i64) -> Result<String> {
        let now = now();
        self.whole(|| {
            let row = self.row(note)?;
            if row.deleted.is_some() {
                return Err(AppError::new("deleted", ""));
            }
            let text = self.version(note, version)?;
            self.keep_version(&row, &self.text(note)?, now)?;
            self.put_text(&row, &text, now)?;
            self.save_steps(&row, None, now)?;
            Ok(text)
        })
    }

    /// How many versions would go away with a shorter time.
    pub fn older_than(&self, time: Time) -> Result<usize> {
        Ok(self.conn.query_row("SELECT count(*) FROM versions WHERE replaced < ?1", [now() - time], |row| row.get(0))?)
    }

    pub(super) fn save_steps(&self, note: &Row, steps: Option<&str>, now: Time) -> Result<()> {
        let Some(steps) = steps.filter(|steps| steps.len() <= LONGEST_STEPS) else {
            self.conn.prepare_cached("DELETE FROM steps WHERE note = ?1")?.execute([&note.id])?;
            return Ok(());
        };
        let (plain, secret) = self.wrap(note.locked, "steps", steps)?;
        let sql = "INSERT INTO steps VALUES (?1, ?2, ?3, ?4) ON CONFLICT (note) DO UPDATE SET saved = ?2, text = ?3, secret = ?4";
        self.conn.prepare_cached(sql)?.execute(params![note.id, now, plain, secret])?;
        Ok(())
    }

    pub(super) fn steps(&self, note: &str) -> Result<Option<String>> {
        let mut query = self.conn.prepare_cached("SELECT text, secret FROM steps WHERE note = ?1")?;
        let stored = query.query_row([note], |row| Ok((row.get(0)?, row.get(1)?))).optional()?;
        stored.map(|stored| self.unwrap(stored, "steps")).transpose()
    }
}

/// How many letters of `old` are not in `new`, when one thing changed.
fn lost(old: &str, new: &str) -> usize {
    let start = old.chars().zip(new.chars()).take_while(|(a, b)| a == b).count();
    let (old, new): (Vec<_>, Vec<_>) = (old.chars().skip(start).collect(), new.chars().skip(start).collect());
    let end = old.iter().rev().zip(new.iter().rev()).take_while(|(a, b)| a == b).count();
    old.len() - end
}

#[cfg(test)]
mod tests {
    use super::super::tests::{add, open};
    use super::*;
    use crate::models::{Keep, Place, Settings};

    fn texts(store: &Store, id: &str) -> Vec<String> {
        store.versions(id).unwrap().iter().map(|one| store.version(id, one.id).unwrap()).collect()
    }

    #[test]
    fn versions_are_kept_at_pauses_and_before_a_loss() {
        let (_dir, store) = open();
        let id = store.create_note(&Place::All).unwrap();
        let start = now();
        let save = |text: &str, after: Time| store.save_note_at(&id, text, None, start + after).unwrap();
        save("one", 1000);
        save("one two", 2000);
        assert!(texts(&store, &id).is_empty());
        save("one two three", 2000 + PAUSE + 1000);
        assert_eq!(texts(&store, &id), ["one two"]);
        let long = "ñ".repeat(200);
        save(&long, 2000 + PAUSE + 2000);
        assert_eq!(texts(&store, &id).len(), 1);
        save("", 2000 + PAUSE + 3000);
        assert_eq!(texts(&store, &id), ["one two".to_owned(), long.clone()]);
        // Writing without a pause.
        for minute in 3..30 {
            save(&"a".repeat(minute), minute as Time * MINUTE);
        }
        assert!((4..=5).contains(&texts(&store, &id).len()), "{}", texts(&store, &id).len());
    }

    #[test]
    fn restoring_can_be_undone() {
        let (_dir, store) = open();
        let id = add(&store, &Place::All, "before");
        store.save_note_at(&id, "after", Some("[1]"), now() + PAUSE * 2).unwrap();
        let version = store.versions(&id).unwrap()[0].id;
        assert_eq!(store.restore_version(&id, version).unwrap(), "before");
        let note = store.note(&id).unwrap();
        assert_eq!((note.text.as_str(), note.steps), ("before", None));
        // The one that is now on screen is not offered twice.
        assert_eq!(texts(&store, &id), ["after"]);
    }

    #[test]
    fn time_counts_since_the_text_was_replaced() {
        let (_dir, store) = open();
        let id = add(&store, &Place::All, "from last year");
        store.conn.execute("UPDATE notes SET created = 1, edited = 2", []).unwrap();
        store.save_note(&id, "today", Some("[1]")).unwrap();
        store.purge(now()).unwrap();
        assert_eq!(texts(&store, &id), ["from last year"]);
        let day = Keep::Day.time();
        store.purge(now() + 2 * day).unwrap();
        assert_eq!(texts(&store, &id).len(), 1);
        store.save_settings(&Settings { keep: Keep::Day, ..Settings::default() }).unwrap();
        store.purge(now() + 2 * day).unwrap();
        assert!(texts(&store, &id).is_empty() && store.note(&id).unwrap().steps.is_none());
        assert_eq!(store.note(&id).unwrap().text, "today");
    }

    #[test]
    fn steps_belong_to_their_text_and_survive() {
        let (dir, store) = open();
        let id = add(&store, &Place::All, "one");
        store.save_note(&id, "two", Some("[\"steps\"]")).unwrap();
        drop(store);
        let store = Store::open(dir.path()).unwrap();
        assert_eq!(store.note(&id).unwrap().steps.as_deref(), Some("[\"steps\"]"));
        store.save_note(&id, "three", None).unwrap();
        assert_eq!(store.note(&id).unwrap().steps, None);
    }

    #[test]
    fn folding_is_not_writing() {
        let (_dir, store) = open();
        let id = add(&store, &Place::All, "> [!toggle]+ A\n> b");
        let before = store.note(&id).unwrap().row.edited;
        store.save_note_at(&id, "> [!toggle]- A\n> b", None, now() + PAUSE * 2).unwrap();
        let note = store.note(&id).unwrap();
        assert_eq!((note.row.edited, note.text.as_str()), (before, "> [!toggle]- A\n> b"));
        assert!(texts(&store, &id).is_empty());
    }

    #[test]
    fn letters_lost() {
        assert_eq!([lost("abcd", "ad"), lost("añb", "añb"), lost("aa", "aaa"), lost("abc", "")], [2, 0, 0, 3]);
    }
}
