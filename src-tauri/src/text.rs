//! What the list shows of a note, taken from its Markdown.

use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

const TITLE: usize = 120;
const PREVIEW: usize = 160;
/// A part that folds, after `> `. Obsidian reads it too.
pub const TOGGLE_OPEN: &str = "[!toggle]+";
pub const TOGGLE_CLOSED: &str = "[!toggle]-";

/// Searches and order ignore case and accents.
pub fn fold(text: &str) -> String {
    if text.is_ascii() {
        return text.to_ascii_lowercase();
    }
    text.nfd().filter(|c| !is_combining_mark(*c)).flat_map(char::to_lowercase).collect()
}

/// Title and preview: the first line with text, and what follows.
pub fn summary(text: &str) -> (String, String) {
    let mut lines = text.lines().map(plain).filter(|line| !line.is_empty());
    let title = lines.next().unwrap_or_default().chars().take(TITLE).collect();
    let mut preview = String::new();
    for line in lines {
        if !preview.is_empty() {
            preview.push(' ');
        }
        preview.push_str(&line);
        if preview.chars().count() >= PREVIEW {
            break;
        }
    }
    (title, preview.chars().take(PREVIEW).collect())
}

/// A line without the signs of Markdown.
fn plain(line: &str) -> String {
    let mut line = line.trim();
    if line.starts_with("```") || (line.len() >= 3 && line.chars().all(|c| matches!(c, '-' | '*' | '_' | ' '))) {
        return String::new();
    }
    while let Some(rest) = line.strip_prefix('>') {
        line = rest.trim_start();
    }
    for mark in [TOGGLE_OPEN, TOGGLE_CLOSED] {
        line = line.strip_prefix(mark).unwrap_or(line).trim_start();
    }
    if line.starts_with('|') {
        let cells = line.trim_matches('|').split('|').map(str::trim).filter(|cell| !cell.is_empty());
        let cells: Vec<_> = cells.filter(|cell| !cell.chars().all(|c| matches!(c, '-' | ':'))).collect();
        return if cells.is_empty() { String::new() } else { plain(&cells.join(" ")) };
    }
    let heading = line.trim_start_matches('#');
    if heading.len() < line.len() && (heading.is_empty() || heading.starts_with(' ')) {
        line = heading.trim_start();
    }
    for mark in ["- ", "* ", "+ "] {
        line = line.strip_prefix(mark).unwrap_or(line);
    }
    for mark in ["[ ]", "[x]", "[X]"] {
        line = line.strip_prefix(mark).unwrap_or(line).trim_start();
    }
    unmark(&unlink(line).replace("[[", "").replace("]]", "").replace("**", "").replace("~~", "").replace('`', "")).trim().to_owned()
}

/// Without the `*` and `_` around words. The ones between spaces or letters stay: `2 * 3`, `a_b`.
fn unmark(line: &str) -> String {
    let letters: Vec<char> = line.chars().collect();
    let edge = |at: Option<usize>| at.and_then(|at| letters.get(at)).is_none_or(|c| !c.is_alphanumeric());
    let space = |at: Option<usize>| at.and_then(|at| letters.get(at)).is_none_or(|c| c.is_whitespace());
    let mark = |at: usize| {
        let (before, after) = (at.checked_sub(1), Some(at + 1));
        matches!(letters[at], '*' | '_') && ((edge(before) && !space(after)) || (edge(after) && !space(before)))
    };
    (0..letters.len()).filter(|at| !mark(*at)).map(|at| letters[at]).collect()
}

/// `[text](address)` becomes `text`, and an image becomes nothing but its description.
fn unlink(line: &str) -> String {
    let line = line.replace("![", "[");
    let mut out = String::new();
    let mut rest = line.as_str();
    while let Some(start) = rest.find('[') {
        let inside = &rest[start + 1..];
        let link = inside.find("](").and_then(|close| Some((close, close + 2 + inside[close + 2..].find(')')?)));
        match link {
            Some((close, end)) => {
                out.push_str(&rest[..start]);
                out.push_str(&inside[..close]);
                rest = &inside[end + 1..];
            }
            None => break,
        }
    }
    out + rest
}

/// What a note mentions, outside of code.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Mentions {
    /// Without `#`, as they were written the first time.
    pub tags: Vec<String>,
    /// Titles of other notes.
    pub links: Vec<String>,
}

pub fn mentions(text: &str) -> Mentions {
    let mut found = Mentions::default();
    let mut fence: Option<&str> = None;
    for line in text.lines() {
        let start = line.trim_start_matches([' ', '>']);
        let mark = ["```", "~~~"].into_iter().find(|mark| start.starts_with(mark));
        match (fence, mark) {
            (None, Some(mark)) => fence = Some(mark),
            (Some(open), Some(mark)) if open == mark => fence = None,
            (None, None) => in_line(line, &mut found),
            _ => {}
        }
    }
    found
}

fn in_line(line: &str, found: &mut Mentions) {
    // Every second part of a line cut at the quotes of code is code, if it is closed.
    let parts: Vec<&str> = line.split('`').collect();
    for (i, part) in parts.iter().enumerate() {
        if i % 2 == 1 && i + 1 < parts.len() {
            continue;
        }
        let mut rest = *part;
        while let Some((_, after)) = rest.split_once("[[") {
            let Some((inside, after)) = after.split_once("]]") else { break };
            let title = inside.split('|').next().unwrap_or_default().trim();
            if !title.is_empty() && !inside.contains("[[") {
                add(&mut found.links, title);
            }
            rest = after;
        }
        let mut before = if i == 0 { ' ' } else { '`' };
        for (at, c) in part.char_indices() {
            if c == '#' && (before.is_whitespace() || before == '(') {
                let name: String = part[at + 1..].chars().take_while(|c| c.is_alphanumeric() || matches!(c, '_' | '-' | '/')).collect();
                let name = name.trim_end_matches(['-', '/']);
                if name.chars().any(char::is_alphabetic) && name.chars().count() <= 60 {
                    add(&mut found.tags, name);
                }
            }
            before = c;
        }
    }
}

fn add(list: &mut Vec<String>, one: &str) {
    if !list.iter().any(|other| fold(other) == fold(one)) {
        list.push(one.to_owned());
    }
}

/// Ids of the images of a text: `![](image:ID)`.
pub fn images(text: &str) -> Vec<String> {
    let mut found: Vec<String> = Vec::new();
    for (at, mark) in text.match_indices("image:") {
        if let Some(id) = text.get(at + mark.len()..at + mark.len() + 36)
            && uuid::Uuid::try_parse(id).is_ok()
            && !found.iter().any(|one| one == id)
        {
            found.push(id.to_owned());
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tags_and_links_are_found_outside_of_code() {
        let text = "# Title\n#Viajes and #viajes (#a/b-) a#no #123 #\n[[Plan]] [[ Other |shown]] [[]] `#no [[No]]` `open #yes\n```\n#no\n[[No]]\n```\n> #dentro";
        let found = mentions(text);
        assert_eq!(found.tags, ["Viajes", "a/b", "yes", "dentro"]);
        assert_eq!(found.links, ["Plan", "Other"]);
    }

    #[test]
    fn images_need_a_whole_id() {
        let id = "0b6fc0f4-3f0c-4a39-9b1c-1f4f3f1f0a11";
        assert_eq!(images(&format!("![a](image:{id}) image:{id} image:ñoño image:")), [id]);
    }

    #[test]
    fn the_list_understands_tables_toggles_and_images() {
        let text = "> [!toggle]- Budget\n> | Item | Cost |\n> | --- | :-: |\n![Map](image:x) [[Plan]]";
        assert_eq!(summary(text), ("Budget".into(), "Item Cost Map Plan".into()));
    }

    #[test]
    fn the_list_shows_no_markdown() {
        let text = "\n# Trip to **Oaxaca**\n\n---\n- [x] Book the [hotel](https://example.com)\n> `Four` days\n";
        assert_eq!(summary(text), ("Trip to Oaxaca".into(), "Book the hotel Four days".into()));
        assert_eq!(summary("#travel [draft"), ("#travel [draft".into(), String::new()));
        assert_eq!(summary(" \n"), (String::new(), String::new()));
        assert_eq!(summary(&"ñ".repeat(500)).0.chars().count(), TITLE);
    }

    #[test]
    fn searches_ignore_accents() {
        assert_eq!(fold("Canción ÁRBOL"), "cancion arbol");
    }
}
