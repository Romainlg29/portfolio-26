//! What an account may be called. Everybody sees it, so it has to be plain, polite and not
//! to be mistaken for somebody else's.
use std::ops::RangeInclusive;

const LENGTH: RangeInclusive<usize> = 3..=20;

/// Nobody may look like the site itself or like a bot. As `likeness` writes them.
const RESERVED: [&str; 24] = [
    "account",
    "admin",
    "administrator",
    "anonymous",
    "bot",
    "combat",
    "deleted",
    "deletedpilot",
    "everyone",
    "guest",
    "help",
    "moderator",
    "nobody",
    "null",
    "official",
    "owner",
    "pilot",
    "root",
    "server",
    "simulator",
    "staff",
    "support",
    "system",
    "undefined",
];

/// Refused wherever they are in a name, in English and French. As `spoken` writes them. Only
/// such as are in no harmless word: the rest is for `combat rename-account`.
const RUDE: [&str; 27] = [
    "asshole", "bastard", "bitch", "bougnoul", "connard", "connasse", "encule", "faggot", "fuck", "hitler",
    "jihad", "kike", "nazi", "negre", "nigga", "nigger", "niquer", "pedophil", "petasse", "porn", "pussy",
    "rapist", "salope", "siegheil", "slut", "tranny", "whore",
];

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Username(String);

impl Username {
    /// None for what nobody may be called.
    pub fn read(text: &str) -> Option<Self> {
        let is_plain = text.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-_".contains(&byte));
        let is_named = text.bytes().filter(u8::is_ascii_alphabetic).count() >= 2;
        let spoken = spoken(text);
        let likeness = likeness(text);
        let is_reserved = RESERVED.iter().any(|name| self::likeness(name) == likeness);
        let is_rude = RUDE.iter().any(|word| spoken.contains(word));

        (LENGTH.contains(&text.len()) && is_plain && is_named && !is_reserved && !is_rude)
            .then(|| Self(text.into()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The same for all names that a glance could mistake for each other.
    pub fn likeness(&self) -> String {
        likeness(&self.0)
    }
}

fn likeness(name: &str) -> String {
    name.chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|letter| match letter.to_ascii_lowercase() {
            '0' => 'o',
            '1' | 'i' => 'l',
            letter => letter,
        })
        .collect()
}

/// As it is read out where digits stand for letters.
fn spoken(name: &str) -> String {
    name.chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|letter| match letter.to_ascii_lowercase() {
            '0' => 'o',
            '1' => 'i',
            '3' => 'e',
            '4' => 'a',
            '5' => 's',
            '7' => 't',
            letter => letter,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_plain_names_only() {
        for name in ["Romain", "le_gall-29", "Ace", "x1y", "Scunthorpe", "Botanist", "Essex"] {
            assert!(Username::read(name).is_some(), "{name}");
        }

        let long = "a".repeat(21);
        // The third has a Cyrillic letter
        for name in ["", "ab", "R\u{43e}main", "a b c", "é-clair", "a\u{200b}bc", "123", "---", "<b>", &long]
        {
            assert!(Username::read(name).is_none(), "{name}");
        }
    }

    #[test]
    fn refuses_who_poses_as_somebody_and_who_is_rude() {
        for name in ["admin", "Adm1n", "M0derator", "s-e-r-v-e-r", "b0t", "xXfuckXx", "f_u_c_k", "N4zi"] {
            assert!(Username::read(name).is_none(), "{name}");
        }
    }

    #[test]
    fn sees_which_names_look_alike() {
        let likeness = |name| Username::read(name).unwrap().likeness();

        assert_eq!(likeness("Romain_L"), likeness("r0ma1nl"));
        assert_ne!(likeness("Romain"), likeness("Romane"));
    }
}
