//! What a pilot can know of the other jet: by eye, by radar, by its heat ahead (IRST) and
//! by the cameras all round (DAS). All else stays on the server, where no changed page can
//! read it. `picture.rs` makes of it what the page is told.
use crate::ground::Ground;
use crate::jet::Jet;
use crate::loadout::MissileKind;
use crate::rcs::{GivenAway, Rcs};
use crate::sky::Sky;
use glam::Vec3;
use libm::{cosf, powf};
use serde::Serialize;

/// Every number that a sensor is tuned by.
pub mod tuning {
    const RADIANS: f32 = std::f32::consts::PI / 180.0;

    /// How far off the nose the radar looks, each way: 140 degrees in all.
    pub const RADAR_REACH_RADIANS: f32 = 70.0 * RADIANS;
    /// How far its screen goes, which is also how far it sees `RADAR_SQUARE_METERS`.
    pub const RADAR_METERS: f32 = 120_000.0;
    /// The circle on the visor: how near to the head's direction the other jet has to
    /// be for the helmet to take it, each way.
    pub const HELMET_REACH_RADIANS: f32 = 8.0 * RADIANS;
    pub const RADAR_SQUARE_METERS: f32 = 1.0;
    /// A jet that comes or goes slower than this, along the beam, moves no more than the
    /// ground does, and a Doppler radar leaves it out with that.
    pub const NOTCH_METERS_PER_SECOND: f32 = 45.0;
    /// It only hides there if the ground is so near behind it.
    pub const CLUTTER_METERS: f32 = 15_000.0;
    /// So near that its echo stands out from any ground.
    pub const BURNS_THROUGH_METERS: f32 = 2_000.0;

    pub const INFRARED_REACH_RADIANS: f32 = 75.0 * RADIANS;
    /// Of a jet nose on and without reheat.
    pub const INFRARED_METERS: f32 = 45_000.0;
    /// Heat has a direction. Only within this does a laser say how far off it is.
    pub const LASER_METERS: f32 = 10_000.0;
    /// The same once its pilot has it send with all it has, which the other jet notices.
    pub const ARMED_LASER_METERS: f32 = 25_000.0;
    /// Of how far a radar finds a jet, what is left of it against one that jams.
    pub const JAMMED_SHARE: f32 = 0.6;
    /// Of its heat, what a jet has left once both engines have stopped.
    pub const COLD_SHARE: f32 = 0.35;
    /// How much farther the heat of a jet is seen in reheat, and from behind.
    pub const REHEAT_SCALE: f32 = 2.2;
    pub const TAIL_SCALE: f32 = 1.6;

    /// The cameras all round: a jet as above, a missile that burns, and one that coasts.
    pub const DAS_METERS: f32 = 15_000.0;
    pub const DAS_BURNING_METERS: f32 = 40_000.0;
    pub const DAS_COASTING_METERS: f32 = 8_000.0;

    /// How long a missile is still warned of when it seems to miss, for the warning not to
    /// come and go.
    pub const WARNING_LASTS_SECONDS: f32 = 0.4;

    /// A radar is heard from much farther off than it sees.
    pub const WARNED_WITHIN_METERS: f32 = 240_000.0;
    /// What the warning receiver tells directions and strengths in.
    pub const WARNING_STEP_RADIANS: f32 = 5.0 * RADIANS;
    pub const WARNING_STRENGTH_STEP: f32 = 0.1;

    /// How long a track goes on by itself after the last sensor lost it.
    pub const REMEMBERED_SECONDS: f32 = 10.0;
}

use tuning::*;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sight {
    pub eyes: bool,
    pub radar: bool,
    pub infrared: bool,
    pub das: bool,
    /// Whether any of them also tells how far off it is
    #[serde(skip)]
    pub has_range: bool,
}

impl Sight {
    pub fn is_any(self) -> bool {
        self.eyes || self.radar || self.infrared || self.das
    }

    /// Whether anything that can lock has the other jet.
    pub fn may_lock(self) -> bool {
        self.has(LockSensor::Radar) || self.has(LockSensor::Infrared)
    }

    /// Whether a sensor that can lock has the other jet.
    pub fn has(self, sensor: LockSensor) -> bool {
        match sensor {
            LockSensor::Radar => self.radar,
            // The one ahead sees far, the cameras all round
            LockSensor::Infrared => self.infrared || self.das,
        }
    }

    /// Whether a missile can be launched at what it has: a heat one by heat alone, and one
    /// that a radar guides by anything, as it is told the way over the datalink.
    pub fn is_seen_for(self, kind: MissileKind) -> bool {
        match kind {
            MissileKind::LongRange => self.is_any(),
            MissileKind::ShortRange => self.has(LockSensor::Infrared),
        }
    }

    /// Whether the helmet takes a lock on it with this missile chosen.
    pub fn may_lock_for(self, kind: MissileKind) -> bool {
        self.may_lock() || self.is_seen_for(kind)
    }
}

/// What locks a jet: a radar, which is heard by it, or its heat, which is silent: by the
/// infrared sensor ahead or by the cameras all round.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LockSensor {
    Radar,
    Infrared,
}

impl LockSensor {
    /// The one that a missile is aimed with.
    pub fn of(kind: MissileKind) -> Self {
        match kind {
            MissileKind::LongRange => Self::Radar,
            MissileKind::ShortRange => Self::Infrared,
        }
    }

    pub fn other(self) -> Self {
        match self {
            Self::Radar => Self::Infrared,
            Self::Infrared => Self::Radar,
        }
    }
}

/// Whether `target` lies within an angle of `ahead`, a unit vector at `from`.
pub fn is_within(from: Vec3, ahead: Vec3, target: Vec3, reach_radians: f32) -> bool {
    // A cosine that is rounded may be just under -1
    reach_radians >= std::f32::consts::PI
        || (target - from).normalize_or(ahead).dot(ahead) >= cosf(reach_radians)
}

/// Whether a radar at `from` takes a jet for the ground behind it: one that flies square
/// to the beam, below or in front of a mountain.
pub fn is_in_notch(from: Vec3, seen: &Jet, ground: &Ground) -> bool {
    let away = seen.position - from;
    let along = away.normalize_or(Vec3::NEG_Z);

    away.length() > BURNS_THROUGH_METERS
        && seen.velocity.dot(along).abs() < NOTCH_METERS_PER_SECOND
        && !ground.is_clear(seen.position, seen.position + along * CLUTTER_METERS)
}

/// The other jet, as a sensor meets it.
pub struct Seen<'a> {
    pub jet: &'a Jet,
    pub given_away: GivenAway,
    /// Whether nothing stands between the two
    pub is_in_clear: bool,
}

/// How far off a radar at `from` finds a jet, by the side that it shows.
fn radar_meters(from: Vec3, Seen { jet, given_away, .. }: &Seen) -> f32 {
    let towards = jet.attitude.inverse() * (from - jet.position);
    let square_meters = Rcs::get().square_meters(towards, *given_away);

    // An echo pales with the fourth power of the way
    let found = (RADAR_METERS * powf(square_meters / RADAR_SQUARE_METERS, 0.25)).min(RADAR_METERS);

    if jet.systems.is_jamming() { (found * JAMMED_SHARE).max(BURNS_THROUGH_METERS) } else { found }
}

/// How many times farther than nose on and without reheat a jet's heat is seen.
pub fn heat(from: Vec3, jet: &Jet) -> f32 {
    let from_behind = (jet.position - from).normalize_or(jet.nose()).dot(jet.nose()).max(0.0);
    let reheat = if jet.is_in_reheat() { REHEAT_SCALE } else { 1.0 };
    let warmth = 1.0 - (1.0 - COLD_SHARE) * (1.0 - jet.systems.warmth());

    warmth * reheat * (1.0 + (TAIL_SCALE - 1.0) * from_behind)
}

/// What `seer` has of the other jet, with its radar sending or silent. No sensor sees
/// through a mountain, and only radar through a storm's cloud.
pub fn look(seer: &Jet, is_radar_on: bool, seen: &Seen, ground: &Ground, sky: Sky) -> Sight {
    if !seen.is_in_clear {
        return Sight::default();
    }

    let meters = seer.position.distance(seen.jet.position);
    let (from, to) = (seer.position, seen.jet.position);
    let is_through_air = sky.is_clear(from, to);
    let heat = heat(from, seen.jet) * sky.heat_share(from, to);
    let is_ahead = |reach| is_within(seer.position, seer.nose(), seen.jet.position, reach);
    let eyes = is_through_air && meters < sky.eyes_meters(from, to, seen.jet.is_in_reheat());
    // On its battery alone a jet has no more than its pilot's eyes
    let has_power = seer.systems.has_main_power();
    let radar = is_radar_on
        && has_power
        && seer.airframe.has_radar()
        && is_ahead(RADAR_REACH_RADIANS)
        && meters < radar_meters(seer.position, seen) * seer.airframe.radar_share()
        && !is_in_notch(seer.position, seen.jet, ground);
    let infrared = is_through_air
        && has_power
        && meters < INFRARED_METERS * heat * seer.airframe.infrared_share()
        && is_ahead(INFRARED_REACH_RADIANS);

    let laser_meters = if seer.systems.has_laser() { ARMED_LASER_METERS } else { LASER_METERS };

    Sight {
        eyes,
        radar,
        infrared,
        das: is_through_air && has_power && meters < DAS_METERS * heat * seer.airframe.cameras_share(),
        has_range: eyes || radar || infrared && meters < laser_meters,
    }
}

/// Whether the cameras of a jet see a missile, wherever it comes from.
pub fn sees_missile(seer: &Jet, missile: Vec3, is_burning: bool, ground: &Ground, sky: Sky) -> bool {
    let from = seer.position;
    let most_meters = if is_burning { DAS_BURNING_METERS } else { DAS_COASTING_METERS };

    seer.systems.has_main_power()
        && from.distance(missile)
            < most_meters * sky.heat_share(from, missile) * seer.airframe.cameras_share()
        && sky.is_clear(from, missile)
        && ground.is_clear(from, missile)
}

/// Whether its pilot could see that missile from the cockpit, with no camera.
pub fn eyes_see_missile(seer: &Jet, missile: Vec3, is_burning: bool, ground: &Ground, sky: Sky) -> bool {
    let from = seer.position;

    from.distance(missile) < sky.eyes_meters(from, missile, is_burning)
        && sky.is_clear(from, missile)
        && ground.is_clear(from, missile)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::airframe::{Part, System};
    use glam::Quat;

    fn jet(z: f32, throttle: f32) -> Jet {
        Jet { throttle, ..Jet::new(Vec3::new(0.0, 4000.0, z), Quat::IDENTITY, 250.0) }
    }

    /// Turned to the right by so many degrees, at a height over the open sea.
    fn at(place: Vec3, degrees: f32) -> Jet {
        Jet::new(place, Quat::from_rotation_y(-degrees.to_radians()), 250.0)
    }

    fn see(seer: &Jet, jet: &Jet, given_away: GivenAway) -> Sight {
        see_under(Sky::Day, seer, jet, given_away)
    }

    fn see_under(sky: Sky, seer: &Jet, jet: &Jet, given_away: GivenAway) -> Sight {
        let ground = Ground::get();
        let is_in_clear = ground.is_clear(seer.position, jet.position);

        look(seer, true, &Seen { jet, given_away, is_in_clear }, ground, sky)
    }

    const CLEAN: GivenAway = GivenAway {
        pylon_share: 0.0,
        single_share: 0.0,
        rack_share: 0.0,
        heavy_share: 0.0,
        is_bay_open: false,
        is_torn: false,
    };
    /// Racks on every pylon, and the bay open
    const LOADED: GivenAway = GivenAway { pylon_share: 1.0, rack_share: 1.0, is_bay_open: true, ..CLEAN };

    const HIGH: Vec3 = Vec3::new(0.0, 9_000.0, 0.0);

    #[test]
    fn finds_a_loaded_jet_at_120_km_and_a_clean_one_much_later() {
        let facing = |kilometers: f32| at(HIGH + Vec3::NEG_Z * kilometers * 1_000.0, 180.0);
        let seer = at(HIGH, 0.0);

        assert!(see(&seer, &facing(119.0), LOADED).radar);
        assert!(!see(&seer, &facing(121.0), LOADED).radar);
        assert!(!see(&seer, &facing(80.0), CLEAN).radar);
        assert!(see(&seer, &facing(40.0), CLEAN).radar);
    }

    #[test]
    fn a_clean_jet_shows_itself_from_the_side() {
        let place = HIGH + Vec3::NEG_Z * 100_000.0;

        assert!(!see(&at(HIGH, 0.0), &at(place, 180.0), CLEAN).radar);
        assert!(see(&at(HIGH, 0.0), &at(place, 90.0), CLEAN).radar);
    }

    #[test]
    fn looks_120_degrees_wide_and_more() {
        let aside = |degrees: f32| {
            let way = Quat::from_rotation_y(-degrees.to_radians()) * Vec3::NEG_Z;

            see(&at(HIGH, 0.0), &at(HIGH + way * 30_000.0, 180.0 + degrees), LOADED)
        };

        assert!(aside(65.0).radar && aside(-65.0).radar);
        assert!(!aside(75.0).radar && !aside(180.0).radar);
    }

    #[test]
    fn a_silent_radar_finds_nothing_but_heat_still_shows() {
        let (seer, seen) = (at(HIGH, 0.0), at(HIGH + Vec3::NEG_Z * 30_000.0, 180.0));
        let sight = look(
            &seer,
            false,
            &Seen { jet: &seen, given_away: LOADED, is_in_clear: true },
            Ground::get(),
            Sky::Day,
        );

        assert!(!sight.radar && sight.infrared && !sight.has_range);
    }

    /// West of the gulf there is only the sea.
    #[test]
    fn hides_square_to_the_beam_only_with_the_ground_behind() {
        let sea = Vec3::new(-20_000.0, 0.0, 0.0);
        let seer = at(sea + Vec3::Y * 8_000.0, 0.0);
        let low = sea + Vec3::new(0.0, 1_000.0, -20_000.0);
        let level = low.with_y(8_000.0);

        assert!(!see(&seer, &at(low, 90.0), LOADED).radar, "square to it, over the sea");
        assert!(see(&seer, &at(low, 60.0), LOADED).radar, "it comes or goes too fast");
        assert!(see(&seer, &at(level, 90.0), LOADED).radar, "with the sky behind");
        assert!(see(&seer, &at(low.with_z(-1_000.0).with_y(7_000.0), 90.0), LOADED).radar, "too near");
        assert!(see(&seer, &at(low, 90.0), LOADED).infrared, "heat has no notch");
    }

    #[test]
    fn sees_a_reheat_from_farther_and_what_is_behind_only_nearby() {
        let seer = jet(0.0, 0.8);
        // From behind, which is the hottest side
        assert!(!see(&seer, &jet(-90_000.0, 0.8), CLEAN).infrared);
        assert!(see(&seer, &jet(-90_000.0, 1.1), CLEAN).infrared);

        let behind = see(&seer, &jet(9_000.0, 0.8), LOADED);
        assert!(behind.das && !behind.infrared && !behind.radar && !behind.has_range);
        assert!(see(&seer, &jet(3_000.0, 0.8), LOADED).eyes);
        assert!(!see(&seer, &jet(50_000.0, 1.1), LOADED).is_any());
    }

    #[test]
    fn only_radar_sees_through_a_storms_cloud() {
        let low = HIGH.with_y(4_000.0) + Vec3::NEG_Z * 8_000.0;
        let through = |sky| see_under(sky, &at(HIGH, 0.0), &at(low, 180.0), LOADED);

        assert!(through(Sky::Day).infrared && through(Sky::Day).das);
        let sight = through(Sky::Storm);
        assert!(sight.radar && !sight.infrared && !sight.das && !sight.eyes);
    }

    #[test]
    fn a_dark_jet_is_lost_to_the_eyes_at_night_until_it_lights_its_reheat() {
        let seer = jet(3_000.0, 0.8);

        assert!(see(&seer, &jet(0.0, 0.8), LOADED).eyes);
        assert!(!see_under(Sky::Night, &seer, &jet(0.0, 0.8), LOADED).eyes);
        assert!(see_under(Sky::Night, &seer, &jet(0.0, 1.1), LOADED).eyes);
    }

    #[test]
    fn a_struck_jet_sees_less_far() {
        let struck = |part: Option<Part>, system: Option<System>, share: f32| {
            let mut jet = at(HIGH, 0.0);
            part.into_iter().for_each(|part| jet.airframe.wear_part(part, share));
            system.into_iter().for_each(|system| jet.airframe.wear_system(system, share));

            jet
        };
        let ahead = |meters: f32| at(HIGH + Vec3::NEG_Z * meters, 180.0);
        let whole = at(HIGH, 0.0);
        let holed = struck(Some(Part::Nose), None, 0.6);
        assert!(see(&whole, &ahead(100_000.0), LOADED).radar);
        assert!(!see(&holed, &ahead(100_000.0), LOADED).radar && see(&holed, &ahead(50_000.0), LOADED).radar);

        let noseless = struck(Some(Part::Nose), None, 1.0);
        let near = see(&noseless, &ahead(6_000.0), CLEAN);
        assert!(!near.radar && near.infrared, "its missiles still find what is near");
        assert!(!see(&noseless, &ahead(30_000.0), CLEAN).infrared);

        let unread = struck(None, Some(System::Avionics), 1.0);
        assert!(!see(&unread, &ahead(6_000.0), CLEAN).das);
        let (ground, sky, missile) = (Ground::get(), Sky::Day, HIGH + Vec3::X * 3_000.0);
        assert!(!sees_missile(&unread, missile, true, ground, sky));
        assert!(eyes_see_missile(&unread, missile, true, ground, sky), "eyes need no camera");
    }

    #[test]
    fn a_missile_is_seen_from_less_far_in_the_rain() {
        let (seer, missile) = (jet(0.0, 0.8), Vec3::new(0.0, 4_000.0, 30_000.0));
        let sees = |sky| sees_missile(&seer, missile, true, Ground::get(), sky);

        assert!(sees(Sky::Day) && !sees(Sky::Storm));
    }

    #[test]
    fn sees_nothing_behind_a_ridge() {
        let low = |z: f32| Jet::new(Vec3::new(3_050.0, 700.0, z), Quat::IDENTITY, 250.0);
        let high = |z: f32| Jet::new(Vec3::new(3_050.0, 2_500.0, z), Quat::IDENTITY, 250.0);

        assert!(!see(&low(6_150.0), &low(150.0), LOADED).is_any());
        assert!(see(&high(6_150.0), &high(150.0), LOADED).radar);
    }
}
