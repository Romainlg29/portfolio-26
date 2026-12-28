//! The guns and missiles of a fight. A server may change numbers of them, as JSON that
//! names only those: `{ "shortRange": { "mostLoadFactor": 60 } }`.
pub use crate::gun::GunSettings;
use crate::loadout::MissileKind;
pub use crate::missile::Traits;
use crate::missile::{LONG_RANGE, SHORT_RANGE};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::ops::RangeInclusive;

/// Of its mass, what a missile can burn at most.
const MOST_PROPELLANT_SHARE: f32 = 0.8;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "Changes", into = "Changes")]
pub struct Arms {
    pub gun: GunSettings,
    pub long_range: Traits,
    pub short_range: Traits,
}

impl Default for Arms {
    fn default() -> Self {
        Self { gun: GunSettings::default(), long_range: LONG_RANGE, short_range: SHORT_RANGE }
    }
}

impl Arms {
    pub fn traits(&self, kind: MissileKind) -> &Traits {
        match kind {
            MissileKind::LongRange => &self.long_range,
            MissileKind::ShortRange => &self.short_range,
        }
    }
}

/// New numbers by the names of their settings, by what they are of.
type Changes = BTreeMap<String, BTreeMap<String, f32>>;

impl TryFrom<Changes> for Arms {
    type Error = String;

    /// The defaults with these changes, or what is wrong with the first bad one.
    fn try_from(changes: Changes) -> Result<Self, String> {
        let mut arms = Self::default();

        for (of, numbers) in changes {
            match of.as_str() {
                "gun" => change(&of, &mut gun_settings(&mut arms.gun), numbers)?,
                "longRange" => change_missile(&of, &mut arms.long_range, numbers)?,
                "shortRange" => change_missile(&of, &mut arms.short_range, numbers)?,
                _ => return Err(format!("there is no \"{of}\", only gun, longRange and shortRange")),
            }
        }

        Ok(arms)
    }
}

impl From<Arms> for Changes {
    /// Only what differs from the defaults.
    fn from(mut arms: Arms) -> Self {
        let mut usual = Arms::default();

        [
            ("gun", changed(&gun_settings(&mut arms.gun), &gun_settings(&mut usual.gun))),
            (
                "longRange",
                changed(&missile_settings(&mut arms.long_range), &missile_settings(&mut usual.long_range)),
            ),
            (
                "shortRange",
                changed(&missile_settings(&mut arms.short_range), &missile_settings(&mut usual.short_range)),
            ),
        ]
        .into_iter()
        .filter(|(_, numbers)| !numbers.is_empty())
        .map(|(of, numbers)| (of.into(), numbers))
        .collect()
    }
}

fn changed(settings: &[Setting], usual: &[Setting]) -> BTreeMap<String, f32> {
    settings
        .iter()
        .zip(usual)
        .filter(|(setting, usual)| setting.number != usual.number)
        .map(|(setting, _)| (setting.name.into(), *setting.number))
        .collect()
}

struct Setting<'a> {
    name: &'static str,
    number: &'a mut f32,
    within: RangeInclusive<f32>,
}

fn setting<'a>(name: &'static str, number: &'a mut f32, within: RangeInclusive<f32>) -> Setting<'a> {
    Setting { name, number, within }
}

fn gun_settings(gun: &mut GunSettings) -> [Setting<'_>; 3] {
    [
        // One a step at most
        setting("roundsPerSecond", &mut gun.rounds_per_second, 1.0..=60.0),
        setting("spreadRadians", &mut gun.spread_radians, 0.0..=0.05),
        setting("damage", &mut gun.damage, 0.0..=1_000.0),
    ]
}

/// All but what its seeker does.
fn missile_settings(missile: &mut Traits) -> [Setting<'_>; 18] {
    [
        setting("leastMeters", &mut missile.least_meters, 0.0..=10_000.0),
        setting("mostMeters", &mut missile.most_meters, 500.0..=100_000.0),
        setting("damage", &mut missile.damage, 0.0..=5_000.0),
        setting("fuseMeters", &mut missile.fuse_meters, 1.0..=50.0),
        setting("lethalMeters", &mut missile.lethal_meters, 1.0..=100.0),
        setting("massKilograms", &mut missile.mass_kilograms, 20.0..=1_000.0),
        setting("propellantKilograms", &mut missile.propellant_kilograms, 1.0..=800.0),
        // Sooner, and it would burn its own jet
        setting("ignitionSeconds", &mut missile.ignition_seconds, 0.3..=3.0),
        setting("boostNewtons", &mut missile.boost_newtons, 1_000.0..=200_000.0),
        setting("boostSeconds", &mut missile.boost_seconds, 0.5..=20.0),
        setting("sustainNewtons", &mut missile.sustain_newtons, 0.0..=100_000.0),
        setting("sustainSeconds", &mut missile.sustain_seconds, 0.0..=60.0),
        setting("dragAreaSquareMeters", &mut missile.drag_area_square_meters, 0.001..=0.1),
        setting("mostLoadFactor", &mut missile.most_load_factor, 5.0..=80.0),
        setting("fullTurnKilopascals", &mut missile.full_turn_kilopascals, 10.0..=1_000.0),
        setting("flipRadians", &mut missile.flip_radians, 0.0..=std::f32::consts::PI),
        setting("lagSeconds", &mut missile.lag_seconds, 0.02..=1.0),
        setting("livesSeconds", &mut missile.lives_seconds, 5.0..=120.0),
    ]
}

fn change(of: &str, settings: &mut [Setting], numbers: BTreeMap<String, f32>) -> Result<(), String> {
    for (name, number) in numbers {
        let Some(setting) = settings.iter_mut().find(|setting| setting.name == name) else {
            let names: Vec<_> = settings.iter().map(|setting| setting.name).collect();

            return Err(format!("there is no {of}.{name}, only {}", names.join(", ")));
        };

        // NaN is in no range either
        if !setting.within.contains(&number) {
            let (least, most) = (setting.within.start(), setting.within.end());

            return Err(format!("{of}.{name} must be between {least} and {most}, not {number}"));
        }

        *setting.number = number;
    }

    Ok(())
}

fn change_missile(of: &str, missile: &mut Traits, numbers: BTreeMap<String, f32>) -> Result<(), String> {
    change(of, &mut missile_settings(missile), numbers)?;

    let Traits { least_meters, most_meters, fuse_meters, lethal_meters, .. } = *missile;
    let most_propellant = missile.mass_kilograms * MOST_PROPELLANT_SHARE;
    let propellant = missile.propellant_kilograms;

    if least_meters >= most_meters {
        return Err(format!("{of}.leastMeters must be less than mostMeters: {least_meters}, {most_meters}"));
    }
    if fuse_meters > lethal_meters {
        return Err(format!(
            "{of}.fuseMeters must not be more than lethalMeters, or it goes off in vain: \
             {fuse_meters}, {lethal_meters}"
        ));
    }
    if propellant > most_propellant {
        return Err(format!(
            "{of}.propellantKilograms must be at most {most_propellant}, four fifths of \
             massKilograms, not {propellant}"
        ));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(json: &str) -> Result<Arms, String> {
        serde_json::from_str(json).map_err(|error| error.to_string())
    }

    #[test]
    fn changes_only_what_is_named() {
        assert_eq!(read("{}"), Ok(Arms::default()));

        let arms = read(r#"{ "longRange": { "mostLoadFactor": 45 }, "gun": { "damage": 20.5 } }"#).unwrap();
        let mut wanted = Arms::default();
        wanted.long_range.most_load_factor = 45.0;
        wanted.gun.damage = 20.5;
        assert_eq!(arms, wanted);

        let written = serde_json::to_string(&arms).unwrap();
        assert_eq!(written, r#"{"gun":{"damage":20.5},"longRange":{"mostLoadFactor":45.0}}"#);
        assert_eq!(read(&written), Ok(arms));
    }

    #[test]
    fn says_plainly_what_is_wrong() {
        for (json, wrong) in [
            (
                r#"{ "shortRange": { "mostLoadFactor": 900 } }"#,
                "shortRange.mostLoadFactor must be between 5 and 80, not 900",
            ),
            (r#"{ "gun": { "roundsPerSecond": 0 } }"#, "gun.roundsPerSecond must be between 1 and 60, not 0"),
            (r#"{ "gun": { "damage": -1 } }"#, "gun.damage must be between 0 and 1000, not -1"),
            // More than such a number can hold
            (r#"{ "gun": { "damage": 1e60 } }"#, "gun.damage must be between 0 and 1000, not inf"),
            (
                r#"{ "gun": { "muzzleSpeed": 900 } }"#,
                "there is no gun.muzzleSpeed, only roundsPerSecond, spreadRadians, damage",
            ),
            (r#"{ "laser": {} }"#, r#"there is no "laser", only gun, longRange and shortRange"#),
            (
                r#"{ "shortRange": { "leastMeters": 9000, "mostMeters": 8000 } }"#,
                "shortRange.leastMeters must be less than mostMeters: 9000, 8000",
            ),
            (
                r#"{ "longRange": { "fuseMeters": 20 } }"#,
                "longRange.fuseMeters must not be more than lethalMeters, or it goes off in vain: 20, 14",
            ),
            (
                r#"{ "longRange": { "massKilograms": 50 } }"#,
                "longRange.propellantKilograms must be at most 40, four fifths of massKilograms, not 55",
            ),
        ] {
            assert_eq!(read(json), Err(wrong.into()));
        }

        for json in ["", "[]", r#"{ "gun": { "damage": "much" } }"#, r#"{ "gun": 3 }"#] {
            assert!(read(json).is_err(), "{json}");
        }
    }

    #[test]
    fn allows_what_it_begins_with() {
        let mut arms = Arms::default();
        let all = gun_settings(&mut arms.gun)
            .into_iter()
            .chain(missile_settings(&mut arms.long_range))
            .chain(missile_settings(&mut arms.short_range));

        for Setting { name, number, within } in all {
            assert!(within.contains(number), "{name} {number}");
        }
    }
}
