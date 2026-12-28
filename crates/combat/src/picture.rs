//! What a pilot is told of others, from all sensors together: tracks, and warnings of
//! radars and missiles. It is made anew in each step, and only remembers a lost track.
use crate::fight::{Combatant, STEP_SECONDS, Side};
use crate::ground::Ground;
use crate::loadout::MissileKind;
use crate::missile::Missile;
use crate::sensors::{Sight, is_within, sees_missile, tuning};
use crate::view::{round, rounded, rounded_vector};
use glam::Vec3;
use libm::{atan2f, roundf};
use serde::{Serialize, Serializer};
use std::f32::consts::TAU;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RadarMode {
    /// Its pilot keeps it silent, so that nobody hears it
    Off,
    Search,
    /// It follows the target of a missile
    Track,
    Broken,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Radar {
    pub mode: RadarMode,
    pub range_meters: f32,
    /// Each way off the nose
    #[serde(serialize_with = "rounded")]
    pub reach_radians: f32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    Eyes,
    Radar,
    Infrared,
    Das,
}

/// Another jet, by all sensors that have it.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: u32,
    /// None, while it is only remembered
    pub sources: Vec<Source>,
    #[serde(serialize_with = "rounded_vector")]
    pub direction: Vec3,
    /// None while only its direction is known, as with the three below it
    #[serde(serialize_with = "rounded_if_any")]
    pub range_meters: Option<f32>,
    #[serde(serialize_with = "rounded_vector_if_any")]
    pub velocity: Option<Vec3>,
    /// Metres a second, positive while it comes nearer
    #[serde(serialize_with = "rounded_if_any")]
    pub closing_speed: Option<f32>,
    #[serde(serialize_with = "rounded")]
    pub age_seconds: f32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum WarningKind {
    Search,
    Track,
    /// A missile is guided this way, or looks for this jet by itself
    Launch,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RadarWarning {
    pub kind: WarningKind,
    /// Clockwise from north
    #[serde(serialize_with = "rounded")]
    pub bearing_radians: f32,
    /// From 0 to 1
    #[serde(serialize_with = "rounded")]
    pub strength: f32,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissileWarning {
    pub id: u32,
    #[serde(serialize_with = "rounded_vector")]
    pub direction: Vec3,
    pub is_burning: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Picture {
    pub radar: Radar,
    pub tracks: Vec<Track>,
    /// The track that a missile is locked on, or a lock is being built on
    pub selected_track_id: Option<u32>,
    pub radar_warnings: Vec<RadarWarning>,
    pub missile_warnings: Vec<MissileWarning>,
}

impl Default for Picture {
    fn default() -> Self {
        Self {
            radar: Radar {
                mode: RadarMode::Search,
                range_meters: tuning::RADAR_METERS,
                reach_radians: tuning::RADAR_REACH_RADIANS,
            },
            tracks: Vec::new(),
            selected_track_id: None,
            radar_warnings: Vec::new(),
            missile_warnings: Vec::new(),
        }
    }
}

impl Picture {
    /// Whether a radar follows this jet, and does not only search.
    pub fn is_tracked(&self) -> bool {
        self.radar_warnings.iter().any(|warning| warning.kind != WarningKind::Search)
    }

    pub fn has_warned_of(&self, missile: u32) -> bool {
        self.missile_warnings.iter().any(|warning| warning.id == missile)
    }
}

/// What `you` know in this step, after what was known in the one before.
pub(crate) fn picture(
    side: Side,
    you: &Combatant,
    foe: &Combatant,
    missiles: &[Missile],
    is_in_clear: bool,
    ground: &Ground,
) -> Picture {
    let tracks: Vec<Track> = track(side.other() as u32, you, foe).into_iter().collect();
    let is_locking = you.lock > 0.0;

    Picture {
        radar: Radar { mode: radar_mode(you), ..Picture::default().radar },
        selected_track_id: tracks.first().filter(|_| is_locking).map(|track| track.id),
        tracks,
        radar_warnings: radar_warnings(side, you, foe, missiles, is_in_clear),
        missile_warnings: missiles
            .iter()
            .filter(|missile| missile.by != side)
            .filter(|missile| sees_missile(you.jet.position, missile.position, missile.is_burning(), ground))
            .map(|missile| MissileWarning {
                id: missile.id,
                direction: (missile.position - you.jet.position).normalize_or_zero(),
                is_burning: missile.is_burning(),
            })
            .collect(),
    }
}

fn radar_mode(of: &Combatant) -> RadarMode {
    if !of.jet.airframe.has_radar() {
        RadarMode::Broken
    } else if !of.is_radar_on {
        RadarMode::Off
    } else if of.sight.radar && of.weapon == MissileKind::LongRange && of.lock > 0.0 {
        RadarMode::Track
    } else {
        RadarMode::Search
    }
}

fn sources(sight: Sight) -> Vec<Source> {
    [
        (sight.eyes, Source::Eyes),
        (sight.radar, Source::Radar),
        (sight.infrared, Source::Infrared),
        (sight.das, Source::Das),
    ]
    .into_iter()
    .filter_map(|(has_it, source)| has_it.then_some(source))
    .collect()
}

/// The other jet as the sensors have it, or as it would have flown on since.
fn track(id: u32, you: &Combatant, foe: &Combatant) -> Option<Track> {
    if !you.sight.is_any() {
        return remember(you);
    }

    let away = foe.jet.position - you.jet.position;
    let direction = away.normalize_or(you.jet.nose());
    let ranged = you.sight.has_range.then_some(());

    Some(Track {
        id,
        sources: sources(you.sight),
        direction,
        range_meters: ranged.map(|()| away.length()),
        velocity: ranged.map(|()| foe.jet.velocity),
        closing_speed: ranged.map(|()| (you.jet.velocity - foe.jet.velocity).dot(direction)),
        age_seconds: 0.0,
    })
}

fn remember(you: &Combatant) -> Option<Track> {
    let last = you.picture.tracks.first()?;
    let age_seconds = last.age_seconds + STEP_SECONDS;

    if age_seconds > tuning::REMEMBERED_SECONDS {
        return None;
    }

    let flown_on = last.range_meters.zip(last.velocity).map(|(meters, velocity)| {
        // Seen from where the own jet was a step ago
        let away = last.direction * meters + (velocity - you.jet.velocity) * STEP_SECONDS;
        let direction = away.normalize_or(last.direction);

        Track {
            direction,
            range_meters: Some(away.length()),
            closing_speed: Some((you.jet.velocity - velocity).dot(direction)),
            ..last.clone()
        }
    });

    Some(Track { sources: Vec::new(), age_seconds, ..flown_on.unwrap_or_else(|| last.clone()) })
}

fn radar_warnings(
    side: Side,
    you: &Combatant,
    foe: &Combatant,
    missiles: &[Missile],
    is_in_clear: bool,
) -> Vec<RadarWarning> {
    let own = &you.jet;
    let is_at_you = |missile: &&Missile| {
        missile.by != side && missile.kind == MissileKind::LongRange && missile.is_guided
    };
    let is_heard = is_in_clear
        && own.position.distance(foe.jet.position) < tuning::WARNED_WITHIN_METERS
        && is_within(foe.jet.position, foe.jet.nose(), own.position, tuning::RADAR_REACH_RADIANS);
    let is_guiding = || missiles.iter().filter(is_at_you).any(|missile| !missile.is_seeking(own));
    let kind = match radar_mode(foe) {
        _ if !is_heard => None,
        RadarMode::Off | RadarMode::Broken => None,
        _ if foe.sight.radar && is_guiding() => Some(WarningKind::Launch),
        RadarMode::Track => Some(WarningKind::Track),
        RadarMode::Search => Some(WarningKind::Search),
    };
    let seekers = missiles.iter().filter(is_at_you).filter(|missile| missile.is_seeking(own));

    kind.map(|kind| warning(kind, own.position, foe.jet.position))
        .into_iter()
        .chain(seekers.map(|missile| warning(WarningKind::Launch, own.position, missile.position)))
        .collect()
}

fn warning(kind: WarningKind, at: Vec3, from: Vec3) -> RadarWarning {
    let away = from - at;
    let bearing = atan2f(away.x, -away.z).rem_euclid(TAU);
    let strength = 1.0 - (away.length() / tuning::WARNED_WITHIN_METERS).min(1.0);

    RadarWarning {
        kind,
        bearing_radians: coarse(bearing, tuning::WARNING_STEP_RADIANS) % TAU,
        strength: coarse(strength, tuning::WARNING_STRENGTH_STEP),
    }
}

fn coarse(value: f32, step: f32) -> f32 {
    roundf(value / step) * step
}

fn rounded_if_any<S: Serializer>(value: &Option<f32>, serializer: S) -> Result<S::Ok, S::Error> {
    value.map(round).serialize(serializer)
}

fn rounded_vector_if_any<S: Serializer>(vector: &Option<Vec3>, serializer: S) -> Result<S::Ok, S::Error> {
    vector.map(|vector| vector.to_array().map(round)).serialize(serializer)
}
