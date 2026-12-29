//! Tags, and links between notes. Those of a locked note are not stored: they would tell what it says.

use super::{Store, now};
use crate::error::Result;
use crate::models::{Row, Tag, Time, Title};
use crate::text::{fold, mentions, summary};
use rusqlite::{OptionalExtension, params};

const SUGGESTED: usize = 20;
/// A title that stood this long is finished.
const FINISHED: Time = 60_000;

impl Store {
    pub(super) fn index_all(&self) -> Result<()> {
        let ids = self.conn.prepare("SELECT id FROM notes WHERE NOT locked")?.query_map([], |row| row.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
        self.whole(|| ids.iter().try_for_each(|id| self.index(id, &self.text(id)?)))
    }

    /// Reads the tags and links of a note again.
    pub(super) fn index(&self, note: &str, text: &str) -> Result<()> {
        let found = mentions(text);
        self.conn.prepare_cached("DELETE FROM tags WHERE note = ?1")?.execute([note])?;
        for name in &found.tags {
            self.conn.prepare_cached("INSERT OR IGNORE INTO tags VALUES (?1, ?2, ?3)")?.execute([note, &fold(name), name])?;
        }
        let mut old = self.conn.prepare_cached("SELECT title FROM links WHERE note = ?1")?;
        let old = old.query_map([note], |row| row.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
        let titles: Vec<String> = found.links.iter().map(|title| fold(title)).collect();
        for title in old.iter().filter(|title| !titles.contains(title)) {
            self.conn.execute("DELETE FROM links WHERE note = ?1 AND title = ?2", [note, title])?;
        }
        for title in titles.iter().filter(|title| !old.contains(title)) {
            self.conn.execute("INSERT OR IGNORE INTO links VALUES (?1, ?2, NULL)", [note, title])?;
        }
        Ok(())
    }

    /// Right before a note changes: links to its title stay with it, even with another title.
    pub(super) fn hold_links(&self, note: &Row, now: Time) -> Result<()> {
        if now - note.edited > FINISHED && !note.title.is_empty() && self.by_title(&note.title)?.as_ref() == Some(&note.id) {
            self.conn.execute("UPDATE links SET target = ?1 WHERE target IS NULL AND title = ?2", [&note.id, &fold(&note.title)])?;
        }
        Ok(())
    }

    fn by_title(&self, title: &str) -> Result<Option<String>> {
        let mut query = self.conn.prepare_cached("SELECT id FROM notes WHERE deleted IS NULL AND fold(title) = ?1 ORDER BY edited DESC")?;
        Ok(query.query_row([fold(title)], |row| row.get(0)).optional()?)
    }

    pub(super) fn tags(&self) -> Result<Vec<Tag>> {
        let mut query = self.conn.prepare_cached(
            "SELECT tags.id, min(tags.name), count(*) FROM tags JOIN notes ON notes.id = tags.note
             WHERE deleted IS NULL GROUP BY tags.id ORDER BY tags.id",
        )?;
        let read = |row: &rusqlite::Row| Ok(Tag { id: row.get(0)?, name: row.get(1)?, count: row.get(2)? });
        Ok(query.query_map([], read)?.collect::<rusqlite::Result<_>>()?)
    }

    /// The note that a link opens, if there is one.
    pub fn follow(&self, note: &str, title: &str) -> Result<Option<String>> {
        let sql = "SELECT target FROM links JOIN notes ON notes.id = target WHERE note = ?1 AND links.title = ?2 AND deleted IS NULL";
        let held: Option<String> = self.conn.query_row(sql, [note, &fold(title)], |row| row.get(0)).optional()?;
        held.map_or_else(|| self.by_title(title), |id| Ok(Some(id)))
    }

    /// The notes that link to this one.
    pub fn linked(&self, id: &str) -> Result<Vec<Title>> {
        let title = fold(&self.row(id)?.title);
        let mut query = self.conn.prepare_cached(
            "SELECT DISTINCT notes.id, notes.title FROM links JOIN notes ON notes.id = links.note
             WHERE (target = ?1 OR (target IS NULL AND links.title = ?2)) AND deleted IS NULL AND notes.id <> ?1 ORDER BY fold(notes.title)",
        )?;
        let read = |row: &rusqlite::Row| Ok(Title { id: row.get(0)?, title: row.get(1)? });
        Ok(query.query_map([id, &title], read)?.collect::<rusqlite::Result<_>>()?)
    }

    /// Titles to finish a link while it is written.
    pub fn titles(&self, search: &str) -> Result<Vec<Title>> {
        let mut query = self.conn.prepare_cached(
            "SELECT id, title FROM notes WHERE deleted IS NULL AND title <> '' AND instr(fold(title), ?1) > 0
             ORDER BY instr(fold(title), ?1), edited DESC LIMIT ?2",
        )?;
        let read = |row: &rusqlite::Row| Ok(Title { id: row.get(0)?, title: row.get(1)? });
        Ok(query.query_map(params![fold(search.trim()), SUGGESTED], read)?.collect::<rusqlite::Result<_>>()?)
    }

    /// A note with this text, in no folder.
    pub fn write_new(&self, text: &str) -> Result<String> {
        let id = self.create_note(&crate::models::Place::All)?;
        let row = self.row(&id)?;
        debug_assert!(!summary(text).0.is_empty());
        self.whole(|| self.put_text(&row, text, now()))?;
        Ok(id)
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::{add, open, titles};
    use super::*;
    use crate::models::Place;

    #[test]
    fn a_tag_is_a_place() {
        let (_dir, mut store) = open();
        let one = add(&store, &Place::All, "One #Viajes");
        add(&store, &Place::All, "Two #viajes #casa");
        let tags = store.view(Place::All, "").unwrap().tags;
        assert_eq!(tags.iter().map(|tag| (tag.id.as_str(), tag.count)).collect::<Vec<_>>(), [("casa", 1), ("viajes", 2)]);
        assert_eq!(titles(&store, Place::Tag("viajes".into()), "").len(), 2);
        store.delete_notes(std::slice::from_ref(&one)).unwrap();
        assert_eq!(titles(&store, Place::Tag("viajes".into()), ""), ["Two #viajes #casa"]);
        assert_eq!(store.view(Place::Tag("gone".into()), "").unwrap().place, Place::All);
    }

    #[test]
    fn links_follow_a_note_that_changes_its_title() {
        let (_dir, mut store) = open();
        let plan = add(&store, &Place::All, "# Plan");
        let other = add(&store, &Place::All, "See [[plan]] and [[Missing]]");
        assert_eq!(store.follow(&other, "PLAN").unwrap().as_ref(), Some(&plan));
        assert_eq!(store.follow(&other, "Missing").unwrap(), None);
        store.save_note_at(&plan, "# Plan 2027", None, now() + 2 * FINISHED).unwrap();
        assert_eq!(store.follow(&other, "plan").unwrap().as_ref(), Some(&plan));
        assert_eq!(store.linked(&plan).unwrap()[0].id, other);
        store.save_note(&other, "See [[plan]] later", None).unwrap();
        assert_eq!(store.note(&plan).unwrap().linked, 1);
        store.delete_notes(std::slice::from_ref(&plan)).unwrap();
        assert_eq!(store.follow(&other, "plan").unwrap(), None);
        store.restore_notes(std::slice::from_ref(&plan)).unwrap();
        assert_eq!(store.follow(&other, "plan").unwrap(), Some(plan));
        assert_eq!(store.titles("2027").unwrap().len(), 1);
    }
}
