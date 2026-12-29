//! What the list shows of a note, taken from its Markdown.

use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

const TITLE: usize = 120;
const PREVIEW: usize = 160;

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
    unlink(line).replace("**", "").replace("~~", "").replace('`', "").trim_matches(['*', '_']).trim().to_owned()
}

/// `[text](address)` becomes `text`.
fn unlink(line: &str) -> String {
    let mut out = String::new();
    let mut rest = line;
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

#[cfg(test)]
mod tests {
    use super::*;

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
