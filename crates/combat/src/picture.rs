//! What a pilot is told of others, from all sensors together: tracks, and warnings of
//! radars and missiles. It is made anew in each step, and only remembers a lost track.
use crate::fight::{Combatant, MOST_JETS, STEP_SECONDS, Side};
use crate::ground::Ground;
use crate::jet::Jet;
use crate::loadout::MissileKind;
use crate::missile::Missile;
use crate::sensors::{LockSensor, Sight, eyes_see_missile, is_within, sees_missile, tuning};
use crate::sky::Sky;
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
    /// How long it still lasts, unless the missile comes again
    #[serde(skip)]
    seconds_left: f32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Picture {
    pub radar: Radar,
    /// One for each jet of the other teams, by the number of its side
    pub tracks: Vec<Track>,
    /// The track that the pilot goes for, whether or not a lock is being built
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_id: Option<u32>,
    /// The track that a missile is locked on, or a lock is being built on
    pub selected_track_id: Option<u32>,
    pub radar_warnings: Vec<RadarWarning>,
    /// Those that may still reach this jet
    pub missile_warnings: Vec<MissileWarning>,
    /// All that the cameras or the pilot see, those that have passed too
    #[serde(skip)]
    missiles_in_sight: Vec<u32>,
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
            target_id: None,
            selected_track_id: None,
            radar_warnings: Vec::new(),
            missile_warnings: Vec::new(),
            missiles_in_sight: Vec::new(),
        }
    }
}

impl Picture {
    /// What a pilot knows with nobody else in the air: only how the own radar does.
    pub(crate) fn of_nobody(you: &Combatant) -> Self {
        Self { radar: radar_of(you), ..Self::default() }
    }

    /// Whether a radar follows this jet, and does not only search.
    pub fn is_tracked(&self) -> bool {
        self.radar_warnings.iter().any(|warning| warning.kind != WarningKind::Search)
    }

    pub fn has_in_sight(&self, missile: u32) -> bool {
        self.missiles_in_sight.contains(&missile)
    }
}

/// Between which jets nothing stands, by the numbers of their sides.
pub(crate) type Clear = [[bool; MOST_JETS]; MOST_JETS];

/// All that there is to be known about.
pub(crate) struct Surroundings<'a> {
    pub combatants: &'a [Combatant],
    pub missiles: &'a [Missile],
    /// Whether nothing stands between this jet and each of them
    pub clear: &'a [bool; MOST_JETS],
    pub ground: &'a Ground,
    pub sky: Sky,
}

impl Surroundings<'_> {
    /// Those of other teams that still fly.
    fn enemies(&self, side: Side) -> impl Iterator<Item = (Side, &Combatant)> {
        let team = self.combatants[side as usize].team;

        Side::ALL
            .into_iter()
            .zip(self.combatants)
            .filter(move |(_, other)| other.team != team && other.fallen.is_none())
    }
}

/// What the pilot of `side` knows in this step, after what was known in the one before.
pub(crate) fn picture(side: Side, around: &Surroundings) -> Picture {
    let Surroundings { combatants, missiles, ground, sky, .. } = *around;
    let you = &combatants[side as usize];
    let tracks: Vec<Track> = around.enemies(side).filter_map(|(enemy, foe)| track(enemy, you, foe)).collect();
    let target_id = tracks.iter().map(|track| track.id).find(|id| *id == you.target as u32);
    let is_locking = you.lock > 0.0 || you.is_helmet_locked;
    let sees = |by: fn(&Jet, Vec3, bool, &Ground, Sky) -> bool| -> Vec<&Missile> {
        missiles
            .iter()
            .filter(|missile| combatants[missile.by as usize].team != you.team)
            .filter(|missile| by(&you.jet, missile.position, missile.is_burning(), ground, sky))
            .collect()
    };
    // Eyes find one that the cameras do not, but nothing warns of it
    let (filmed, eyed) = (sees(sees_missile), sees(eyes_see_missile));

    Picture {
        radar: radar_of(you),
        selected_track_id: target_id.filter(|_| is_locking),
        target_id,
        tracks,
        radar_warnings: radar_warnings(side, around),
        missiles_in_sight: filmed.iter().chain(&eyed).map(|missile| missile.id).collect(),
        missile_warnings: filmed.into_iter().filter_map(|missile| missile_warning(you, missile)).collect(),
    }
}

fn missile_warning(you: &Combatant, missile: &Missile) -> Option<MissileWarning> {
    let seconds_left = if missile.may_reach(&you.jet) {
        tuning::WARNING_LASTS_SECONDS
    } else {
        let before = you.picture.missile_warnings.iter().find(|warning| warning.id == missile.id)?;
        before.seconds_left - STEP_SECONDS
    };

    (seconds_left > 0.0).then(|| MissileWarning {
        id: missile.id,
        direction: (missile.position - you.jet.position).normalize_or_zero(),
        is_burning: missile.is_burning(),
        seconds_left,
    })
}

fn radar_of(you: &Combatant) -> Radar {
    let radar = Picture::default().radar;
    let share = you.jet.airframe.radar_share();
    // One that is broken has no range to tell: its mode says all
    let range_meters = if share > 0.0 { roundf(radar.range_meters * share) } else { radar.range_meters };

    Radar { mode: radar_mode(you), range_meters, ..radar }
}

fn radar_mode(of: &Combatant) -> RadarMode {
    if !of.jet.airframe.has_radar() {
        RadarMode::Broken
    } else if !of.is_radar_on || !of.jet.systems.has_main_power() {
        RadarMode::Off
    } else if of.sight.radar && of.lock_by == LockSensor::Radar && of.lock > 0.0 {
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
fn track(enemy: Side, you: &Combatant, foe: &Combatant) -> Option<Track> {
    let (id, sight) = (enemy as u32, you.sights[enemy as usize]);

    if !sight.is_any() {
        return remember(id, you);
    }

    let away = foe.jet.position - you.jet.position;
    let direction = away.normalize_or(you.jet.nose());
    let ranged = sight.has_range.then_some(());

    Some(Track {
        id,
        sources: sources(sight),
        direction,
        range_meters: ranged.map(|()| away.length()),
        velocity: ranged.map(|()| foe.jet.velocity),
        closing_speed: ranged.map(|()| (you.jet.velocity - foe.jet.velocity).dot(direction)),
        age_seconds: 0.0,
    })
}

fn remember(id: u32, you: &Combatant) -> Option<Track> {
    let last = you.picture.tracks.iter().find(|track| track.id == id)?;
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

/// Every radar that is heard, and then the seekers of missiles.
fn radar_warnings(side: Side, around: &Surroundings) -> Vec<RadarWarning> {
    let own = &around.combatants[side as usize].jet;
    let seekers = around
        .missiles
        .iter()
        .filter(|missile| is_radar_guided_at(side, missile) && missile.is_seeking(own))
        .map(|missile| warning(WarningKind::Launch, own.position, missile.position));

    around
        .enemies(side)
        .filter_map(|(enemy, foe)| {
            let kind = heard(side, enemy, around)?;

            Some(warning(kind, own.position, foe.jet.position))
        })
        .chain(seekers)
        .collect()
}

fn is_radar_guided_at(side: Side, missile: &Missile) -> bool {
    missile.target == side && missile.kind == MissileKind::LongRange && missile.is_guided
}

/// What the radar of one enemy sounds like here, if it is heard.
fn heard(side: Side, enemy: Side, around: &Surroundings) -> Option<WarningKind> {
    let [own, foe] = [side, enemy].map(|side| &around.combatants[side as usize]);
    let own = &own.jet;
    let is_in_clear = around.clear[enemy as usize];
    let is_near = is_in_clear && own.position.distance(foe.jet.position) < tuning::WARNED_WITHIN_METERS;
    let is_heard =
        is_near && is_within(foe.jet.position, foe.jet.nose(), own.position, tuning::RADAR_REACH_RADIANS);
    let is_guiding = || {
        around.missiles.iter().any(|missile| {
            missile.by == enemy && is_radar_guided_at(side, missile) && !missile.is_seeking(own)
        })
    };

    let is_jamming = foe.jet.systems.is_jamming();
    let is_lit = foe.target == side
        && foe.jet.systems.has_laser()
        && foe.sights[side as usize].infrared
        && own.position.distance(foe.jet.position) < tuning::ARMED_LASER_METERS;

    let mode = radar_mode(foe);
    let is_sending = is_heard && matches!(mode, RadarMode::Search | RadarMode::Track);

    if is_sending && foe.sights[side as usize].radar && is_guiding() {
        Some(WarningKind::Launch)
    } else if is_lit || is_sending && mode == RadarMode::Track && foe.target == side {
        Some(WarningKind::Track)
    } else if is_sending || is_near && is_jamming {
        // What jams is heard all round it
        Some(WarningKind::Search)
    } else {
        None
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::Battle;
    use crate::fight::Fight;
    use crate::jet::Controls;
    use crate::systems::Switches;
    use glam::Quat;

    /// Both high over the gulf and nose to nose, so many metres apart.
    fn facing(meters: f32) -> Fight {
        let mut fight = Fight::of(Battle::Bvr, Default::default(), 1);
        Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));

        while !fight.is_live() {
            fight.step();
        }

        for (combatant, towards) in fight.combatants.iter_mut().zip([1.0, -1.0]) {
            combatant.jet.position = Vec3::new(0.0, 9_000.0, meters / 2.0 * towards);
        }

        fight.step();

        fight
    }

    fn run(fight: &mut Fight, seconds: f32) {
        (0..(seconds / STEP_SECONDS) as u32).for_each(|_| fight.step());
    }

    fn switch(fight: &mut Fight, side: Side, switches: Switches) {
        fight.control(side, 1, Controls { throttle: 0.8, switches, ..Controls::default() });
        fight.step();
    }

    #[test]
    fn a_jammer_hides_how_far_a_jet_is_and_tells_that_it_is_there() {
        let mut fight = facing(50_000.0);
        let has = |fight: &Fight| fight.combatants[0].sight.radar;
        assert!(has(&fight));

        switch(&mut fight, Side::Two, Switches::JAMS);
        assert!(!has(&fight), "not from here");
        fight.switch_radar(Side::Two);
        fight.step();
        let warnings = &known(&fight, Side::One).radar_warnings;
        assert_eq!(warnings.len(), 1, "and heard, with its radar silent: {warnings:?}");

        let mut near = facing(20_000.0);
        switch(&mut near, Side::Two, Switches::JAMS);
        assert!(has(&near), "a radar burns through nearer by");
    }

    #[test]
    fn a_laser_tells_the_range_of_what_is_only_warm_and_is_noticed() {
        let mut fight = facing(20_000.0);
        fight.switch_radar(Side::One);
        fight.step();
        let range = |fight: &Fight| known(fight, Side::One).tracks[0].range_meters;
        assert_eq!(range(&fight), None);

        switch(&mut fight, Side::One, Switches::LASER_ON);
        fight.step();
        assert!(range(&fight).is_some());
        assert!(known(&fight, Side::Two).is_tracked());
    }

    fn known(fight: &Fight, side: Side) -> &Picture {
        &fight.combatants[side as usize].picture
    }

    fn kinds(fight: &Fight, side: Side) -> Vec<WarningKind> {
        known(fight, side).radar_warnings.iter().map(|warning| warning.kind).collect()
    }

    /// Has the first one launch as soon as it is locked on.
    fn launch(fight: &mut Fight) {
        if fight.combatants[0].weapon != MissileKind::LongRange {
            fight.switch_weapon(Side::One);
        }

        run(fight, 3.0);
        fight.launch(Side::One);

        // Its bay opens first
        while fight.missiles.is_empty() {
            fight.step();
            assert!(fight.is_live(), "it was not locked on");
        }

        fight.step();
    }

    #[test]
    fn a_radar_is_heard_before_it_finds_anything() {
        let fight = facing(100_000.0);
        let heard = known(&fight, Side::Two).radar_warnings[0];

        assert!(known(&fight, Side::One).tracks.is_empty() && fight.view(Side::One).foe.is_none());
        assert_eq!(heard.kind, WarningKind::Search);
        // Side one is in the south
        assert!((heard.bearing_radians - TAU / 2.0).abs() < 1e-3, "{heard:?}");
        assert!(!known(&fight, Side::Two).is_tracked());
    }

    #[test]
    fn who_is_silent_is_not_heard() {
        let mut fight = facing(100_000.0);
        fight.switch_radar(Side::One);
        fight.step();

        assert!(known(&fight, Side::Two).radar_warnings.is_empty());
        assert_eq!(known(&fight, Side::One).radar.mode, RadarMode::Off);
    }

    #[test]
    fn heat_tells_a_direction_and_never_where_it_is() {
        let mut fight = facing(35_000.0);
        fight.switch_radar(Side::One);
        fight.step();
        let track = &known(&fight, Side::One).tracks[0];

        assert_eq!(track.sources, [Source::Infrared]);
        assert!(track.direction.z < -0.99);
        assert!(track.range_meters.is_none() && track.velocity.is_none() && track.closing_speed.is_none());

        let told = serde_json::to_value(fight.view(Side::One)).unwrap();
        assert!(told["foe"].is_null(), "{told}");
    }

    #[test]
    fn warns_of_the_lock_then_of_the_launch() {
        let mut fight = facing(40_000.0);

        launch(&mut fight);
        assert_eq!(kinds(&fight, Side::Two), [WarningKind::Launch]);
        assert_eq!(known(&fight, Side::One).radar.mode, RadarMode::Track);
        assert_eq!(known(&fight, Side::One).selected_track_id, Some(1));
        assert!(known(&fight, Side::Two).is_tracked());

        run(&mut fight, 1.0);
        let warning = known(&fight, Side::Two).missile_warnings[0];
        assert!(warning.is_burning && warning.direction.z > 0.9, "{warning:?}");
        let told = fight.view(Side::Two);
        assert!(told.missiles.is_empty(), "only whence it comes, and not where it is");
    }

    /// It is still drawn, and heard of when it ends, but no longer warned of.
    #[test]
    fn warns_of_a_missile_only_until_it_has_passed() {
        let mut fight = facing(9_000.0);
        launch(&mut fight);
        run(&mut fight, 1.0);
        assert_eq!(known(&fight, Side::Two).missile_warnings.len(), 1);

        let jet = fight.combatants[1].jet;
        let beside = Vec3::X * 300.0;
        fight.missiles[0].is_drawn_off = true;
        fight.missiles[0].velocity = Vec3::Z * -900.0;
        fight.missiles[0].position = jet.position + beside + Vec3::Z * 1_500.0;
        fight.step();
        assert_eq!(known(&fight, Side::Two).missile_warnings.len(), 1, "nobody can tell that it was fooled");

        fight.missiles[0].position = jet.position + beside - Vec3::Z * 1_500.0;
        fight.step();
        assert_eq!(known(&fight, Side::Two).missile_warnings.len(), 1, "it does not come and go");
        run(&mut fight, 0.5);
        let told = fight.view(Side::Two);
        assert!(told.sensors.missile_warnings.is_empty(), "{:?}", told.sensors);
        assert!(!told.sensors.radar_warnings.iter().any(|warning| warning.kind == WarningKind::Launch));
        assert_eq!(told.missiles.len(), 1, "it is still there to be seen");
    }

    /// Once it finds its target by itself, it needs no radar of its jet's.
    #[test]
    fn a_missile_that_seeks_by_itself_is_heard_without_its_jet() {
        let mut fight = facing(9_000.0);

        launch(&mut fight);
        fight.switch_radar(Side::One);
        fight.step();
        assert_eq!(kinds(&fight, Side::Two), [WarningKind::Launch]);
    }

    #[test]
    fn remembers_a_lost_track_for_a_while() {
        let mut fight = facing(40_000.0);
        let before = known(&fight, Side::One).tracks[0].clone();
        assert_eq!(before.age_seconds, 0.0);
        // Out of every sensor's reach, and silent
        fight.combatants[1].jet = Jet::new(Vec3::new(0.0, 9_000.0, 55_000.0), Quat::IDENTITY, 200.0);
        run(&mut fight, 5.0);
        let after = &known(&fight, Side::One).tracks[0];

        assert!(after.sources.is_empty() && (4.9..5.1).contains(&after.age_seconds), "{after:?}");
        assert!(after.range_meters < before.range_meters, "it flew on as it came");
        assert!(fight.view(Side::One).foe.is_none());

        run(&mut fight, tuning::REMEMBERED_SECONDS);
        assert!(known(&fight, Side::One).tracks.is_empty());
    }

    #[test]
    fn says_it_in_the_words_that_the_page_reads() {
        let mut fight = facing(40_000.0);
        launch(&mut fight);
        run(&mut fight, 1.0);
        let one = serde_json::to_value(known(&fight, Side::One)).unwrap();
        let two = serde_json::to_value(known(&fight, Side::Two)).unwrap();

        assert_eq!(one["radar"]["mode"], "track");
        assert_eq!(one["radar"]["rangeMeters"], 120_000.0);
        assert_eq!(one["tracks"][0]["sources"], serde_json::json!(["radar", "infrared"]));
        assert_eq!(one["selectedTrackId"], 1);
        assert!(one["tracks"][0]["closingSpeed"].as_f64().unwrap() > 400.0);
        assert_eq!(two["radarWarnings"][0]["kind"], "launch");
        assert_eq!(two["missileWarnings"][0]["isBurning"], true);
    }
}
