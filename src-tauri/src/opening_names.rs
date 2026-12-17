//! Eine Schreibweise je Eröffnung.
//!
//! chess.com liefert den Namen nur als URL-Slug („Caro-Kann-Defense-Advance…"
//! wird zu „Caro Kann Defense Advance Variation", „Queens Pawn", „Van t
//! Kruijs"), Lichess den Namen aus lichess-org/chess-openings. Ohne
//! Angleichung zerfällt dieselbe Eröffnung in der Statistik in zwei Zeilen,
//! und die Suche nach der einen Schreibweise verfehlt die andere.
//!
//! Maßgeblich sind die Lichess-Namen aus `src/data/opening-names.json` · das
//! Frontend (`canonicalOpening` in `src/lib/openings.ts`) rechnet dieselbe
//! Regel beim Import.

use std::collections::HashMap;
use std::sync::OnceLock;

use rusqlite::{params, Connection};

/// Vergleichsschlüssel: nur Buchstaben und Ziffern, klein geschrieben.
/// „Caro-Kann", „Caro Kann" und „caro kann" sind derselbe Schlüssel.
pub fn opening_key(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

/// Stellungsschlüssel (EPD, wie `chess::fen_key`) → Lichess-Name.
fn by_position() -> &'static HashMap<String, String> {
    static POSITIONS: OnceLock<HashMap<String, String>> = OnceLock::new();
    POSITIONS.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/data/opening-names.json")).unwrap_or_default()
    })
}

fn canonical_names() -> &'static HashMap<String, String> {
    static NAMES: OnceLock<HashMap<String, String>> = OnceLock::new();
    NAMES.get_or_init(|| {
        let mut out = HashMap::new();
        for name in by_position().values() {
            // Auch Familie und Zwischenstufen („Caro-Kann Defense",
            // „Caro-Kann Defense: Advance Variation") sind gültige Namen.
            let mut cut = Vec::new();
            for (index, ch) in name.char_indices() {
                if ch == ':' || ch == ',' {
                    cut.push(index);
                }
            }
            for end in cut.into_iter().chain(std::iter::once(name.len())) {
                let part = name[..end].trim();
                out.entry(opening_key(part))
                    .or_insert_with(|| part.to_string());
            }
        }
        out
    })
}

/// Der Lichess-Name zu einer Schreibweise. Passt der ganze Name nicht, wird
/// der längste passende Anfang ersetzt und der Rest angehängt; ohne jeden
/// Treffer bleibt der Name, wie er ist.
pub fn canonical_opening(name: &str) -> String {
    let names = canonical_names();
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Some(found) = names.get(&opening_key(trimmed)) {
        return found.clone();
    }
    let words: Vec<&str> = trimmed.split_whitespace().collect();
    for len in (1..words.len()).rev() {
        if let Some(found) = names.get(&opening_key(&words[..len].join(" "))) {
            let rest = words[len..].join(" ");
            let glue = if found.contains(':') { ", " } else { ": " };
            return format!("{found}{glue}{rest}");
        }
    }
    trimmed.to_string()
}

/// Name der zuletzt erreichten benannten Stellung einer SAN-Zugfolge · wie
/// `openingName` im Frontend und wie Lichess selbst benennt.
pub fn opening_by_moves(moves: &str) -> Option<String> {
    let positions = by_position();
    let head: Vec<&str> = moves.split_whitespace().take(60).collect();
    crate::chess::walk_sans(&head.join(" "))
        .iter()
        .rev()
        .find_map(|mv| positions.get(&mv.key_after).cloned())
}

const MIGRATED_KEY: &str = "opening_names_v1";

/// Bestehende Partien einmalig auf die Lichess-Schreibweise bringen.
pub fn canonicalize_stored(conn: &Connection) -> Result<(), String> {
    if crate::db::meta_get(conn, MIGRATED_KEY).is_some() {
        return Ok(());
    }
    // chess.com nennt seine Eröffnungen anders als Lichess („Giuoco Piano
    // Game", „Kings Pawn Opening Kings Knight Variation") · die Zugfolge gibt
    // den Namen, den Lichess derselben Partie gäbe.
    let chesscom: Vec<(i64, String, String)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, opening, moves FROM games
                 WHERE source = 'chess.com' AND variant != 'chess960' AND start_fen = ''",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?
    };
    for (id, opening, moves) in chesscom {
        if let Some(name) = opening_by_moves(&moves) {
            if name != opening {
                conn.execute(
                    "UPDATE games SET opening = ?1 WHERE id = ?2",
                    params![name, id],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }
    let openings: Vec<String> = {
        let mut stmt = conn
            .prepare("SELECT DISTINCT opening FROM games WHERE opening != ''")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?
    };
    for opening in openings {
        let canonical = canonical_opening(&opening);
        if canonical != opening {
            conn.execute(
                "UPDATE games SET opening = ?1 WHERE opening = ?2",
                params![canonical, opening],
            )
            .map_err(|e| e.to_string())?;
        }
    }
    crate::db::meta_set(conn, MIGRATED_KEY, "1")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spellings_from_both_sources_meet() {
        assert_eq!(
            opening_key("Caro-Kann Defense"),
            opening_key("Caro Kann Defense")
        );
        assert_eq!(canonical_opening("Caro Kann Defense"), "Caro-Kann Defense");
        assert_eq!(
            canonical_opening("Van t Kruijs Opening"),
            "Van't Kruijs Opening"
        );
        assert_eq!(
            canonical_opening("Caro Kann Defense Advance Variation"),
            "Caro-Kann Defense: Advance Variation"
        );
        assert_eq!(
            canonical_opening("Queens Pawn Opening"),
            canonical_opening("Queen's Pawn Opening")
        );
        assert_eq!(canonical_opening("Völlig Unbekannt"), "Völlig Unbekannt");
        assert_eq!(canonical_opening(""), "");
    }

    #[test]
    fn moves_give_the_lichess_name() {
        assert_eq!(
            opening_by_moves("e4 c6 d4 d5 e5 Bf5")
                .as_deref()
                .map(|n| n.starts_with("Caro-Kann Defense: Advance")),
            Some(true)
        );
        assert_eq!(opening_by_moves(""), None);
    }
}
