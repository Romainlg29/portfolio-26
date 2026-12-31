//! How far off a jet can be for a missile to get to it: the launch zone that a pilot is
//! shown. Nothing is looked up. The missile itself is flown, coarsely, from one distance
//! after another.
use crate::air::GRAVITY;
use crate::arms::Arms;
use crate::fight::Side;
use crate::jet::Jet;
use crate::loadout::{Hardpoint, MissileKind};
use crate::missile::{Missile, Traits, nearest_pass};
use glam::{Quat, Vec3};

/// Longer than a step of the fight: it is worked out while the page draws.
const STEP_SECONDS: f32 = 1.0 / 20.0;
/// But as long as one of those where it comes down to metres.
const LAST_STEP_SECONDS: f32 = 1.0 / 60.0;
const LAST_METERS: f32 = 2_000.0;
/// How hard a jet turns away that runs from the launch on.
const RUNS_WITH_LOAD_FACTOR: f32 = 7.0;
/// It is found well enough once what is left to doubt is such a share of it.
const DOUBT_SHARE: f32 = 0.02;

/// Two jets as they fly just now.
#[derive(Clone, Copy, Debug)]
pub struct Shot {
    pub from: Vec3,
    pub velocity: Vec3,
    pub target: Vec3,
    pub target_velocity: Vec3,
}

/// From how far a missile gets to its target, in metres. 0 where it does from nowhere.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Reach {
    /// One that flies on as it does
    pub most_meters: f32,
    /// One that turns away at the launch and runs
    pub no_escape_meters: f32,
}

/// What the target does from the launch on.
#[derive(Clone, Copy, Eq, PartialEq)]
enum Way {
    Straight,
    Runs,
}

/// Closes in on the farthest distance that hits, by one try after another.
struct Search {
    least: f32,
    /// The farthest that hit, and the nearest that did not
    hit: Option<f32>,
    missed: Option<f32>,
    limit: f32,
}

impl Search {
    fn new(least: f32, limit: f32) -> Self {
        Self { least, hit: None, missed: None, limit }
    }

    /// Where to try next, or what was found.
    fn next(&self) -> Result<f32, f32> {
        match (self.hit, self.missed) {
            _ if self.limit < self.least => Err(0.0),
            (None, None) => Ok(self.limit),
            (Some(hit), None) => Err(hit),
            // Point-blank says little: some targets cross too fast there
            (None, Some(missed)) if missed / 2.0 < self.least => Err(0.0),
            (None, Some(missed)) => Ok(missed / 2.0),
            (Some(hit), Some(missed)) if missed - hit < missed * DOUBT_SHARE => Err(hit),
            (Some(hit), Some(missed)) => Ok((hit + missed) / 2.0),
        }
    }

    fn learn(&mut self, meters: f32, is_hit: bool) {
        *(if is_hit { &mut self.hit } else { &mut self.missed }) = Some(meters);
    }
}

/// Works out the reach of a missile a little at a time, for no frame to wait for it.
pub struct ReachFinder {
    shot: Shot,
    kind: MissileKind,
    traits: Traits,
    most_meters: Option<f32>,
    search: Search,
}

impl ReachFinder {
    pub fn new(shot: Shot, kind: MissileKind, arms: &Arms) -> Self {
        let traits = *arms.traits(kind);
        let search = Search::new(traits.least_meters, traits.most_meters);

        Self { shot, kind, traits, most_meters: None, search }
    }

    /// Flies one missile. Returns what was found, once it is.
    pub fn advance(&mut self) -> Option<Reach> {
        match (self.search.next(), self.most_meters) {
            (Ok(meters), most) => {
                let way = if most.is_none() { Way::Straight } else { Way::Runs };
                let is_hit = self.shot.gets_there(self.kind, &self.traits, way, meters);

                self.search.learn(meters, is_hit);

                None
            }
            (Err(most_meters), None) => {
                self.most_meters = Some(most_meters);
                self.search = Search::new(self.traits.least_meters, most_meters);

                None
            }
            (Err(no_escape_meters), Some(most_meters)) => Some(Reach { most_meters, no_escape_meters }),
        }
    }
}

impl Shot {
    /// The same two jets at their heights, but so far apart.
    fn target_at(&self, meters: f32) -> Vec3 {
        let away = self.target - self.from;
        let level = Vec3::new(away.x, 0.0, away.z).normalize_or(Vec3::NEG_Z);
        let level_meters = libm::sqrtf((meters * meters - away.y * away.y).max(0.0));

        self.from + level * level_meters + Vec3::Y * away.y
    }

    fn gets_there(&self, kind: MissileKind, traits: &Traits, way: Way, meters: f32) -> bool {
        let speed = self.velocity.length();
        let attitude = Quat::from_rotation_arc(Vec3::NEG_Z, self.velocity.normalize_or(Vec3::NEG_Z));
        let mut jet = Jet::new(self.from, attitude, speed);
        jet.velocity = self.velocity;

        let mut missile = Missile::launch(0, kind, Side::One, &jet, Hardpoint::Bay2, traits);
        let mut target = Target::new(self.target_at(meters), self.target_velocity);
        missile.launched_at(&jet, target.position);
        let away = (target.position - self.from).with_y(0.0).normalize_or(Vec3::NEG_Z);

        loop {
            let is_near = target.position.distance_squared(missile.position) < LAST_METERS * LAST_METERS;
            let seconds = if is_near { LAST_STEP_SECONDS } else { STEP_SECONDS };
            let to_target = target.position - missile.position;
            let wanted = if missile.is_armed() {
                missile.steer(to_target, target.velocity - missile.velocity)
            } else {
                Vec3::ZERO
            };
            let speed = missile.fly(wanted, seconds);

            if way == Way::Runs {
                target.turn_to(away, seconds);
            }
            target.position += target.velocity * seconds;

            let now = target.position - missile.position;

            if missile.is_armed() && nearest_pass(-to_target, -now, traits.fuse_meters).is_some() {
                return true;
            }
            if missile.is_spent(speed) || missile.position.y < 0.0 {
                return false;
            }
        }
    }
}

/// The other jet, which keeps its speed and its height.
struct Target {
    position: Vec3,
    velocity: Vec3,
}

impl Target {
    fn new(position: Vec3, velocity: Vec3) -> Self {
        let level = velocity.with_y(0.0).normalize_or_zero();

        Self { position, velocity: level * velocity.length() }
    }

    /// Turns for a step, the short way round, until it flies along a level way.
    fn turn_to(&mut self, along: Vec3, seconds: f32) {
        let speed = self.velocity.length();
        // What is left of the load once it has carried the jet
        let sideways = libm::sqrtf(RUNS_WITH_LOAD_FACTOR * RUNS_WITH_LOAD_FACTOR - 1.0) * GRAVITY;
        let most = sideways / speed.max(1.0) * seconds;
        let across = self.velocity.cross(along).y;
        let left = libm::atan2f(across, self.velocity.dot(along));

        self.velocity = Quat::from_rotation_y(left.clamp(-most, most)) * self.velocity;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ground::Ground;
    use crate::missile::Fate;
    use crate::sky::Sky;

    const COMES: Vec3 = Vec3::Z;
    const CROSSES: Vec3 = Vec3::X;
    const GOES: Vec3 = Vec3::NEG_Z;

    /// Over the sea west of the island, both at one height and speed.
    fn shot(altitude: f32, speed: f32, target_way: Vec3) -> Shot {
        let from = Vec3::new(-150_000.0, altitude, 0.0);

        Shot {
            from,
            velocity: Vec3::NEG_Z * speed,
            target: from + Vec3::NEG_Z * 20_000.0,
            target_velocity: target_way * speed,
        }
    }

    fn reach_by(shot: Shot, kind: MissileKind, arms: &Arms) -> (Reach, u32) {
        let mut finder = ReachFinder::new(shot, kind, arms);

        (1..200).find_map(|count| finder.advance().map(|reach| (reach, count))).expect("it ends")
    }

    /// Far more than a jet may launch from, to see what the missile itself can do.
    fn unbound() -> Arms {
        let mut arms = Arms::default();
        arms.long_range.most_meters = 150_000.0;
        arms.short_range.most_meters = 150_000.0;

        arms
    }

    /// Whether a missile of the fight itself hits, by all of its own rules.
    fn hits(shot: Shot, kind: MissileKind, way: Way, meters: f32) -> bool {
        const STEP: f32 = crate::fight::STEP_SECONDS;
        let jet = Jet::new(shot.from, Quat::IDENTITY, shot.velocity.length());
        let mut missile =
            Missile::launch(1, kind, Side::One, &jet, Hardpoint::Bay2, Arms::default().traits(kind));
        let mut target = Target::new(shot.target_at(meters), shot.target_velocity);
        let mut seen = Jet::new(target.position, Quat::IDENTITY, 0.0);

        loop {
            if way == Way::Runs {
                target.turn_to(Vec3::NEG_Z, STEP);
            }
            target.position += target.velocity * STEP;
            seen.position = target.position;
            seen.velocity = target.velocity;

            match missile.step(&seen, true, Ground::get(), Sky::Day, STEP) {
                Fate::Flies => {}
                Fate::Hits(_) => return true,
                Fate::Ends => return false,
            }
        }
    }

    #[test]
    fn says_what_the_missiles_of_the_fight_do() {
        for kind in [MissileKind::LongRange, MissileKind::ShortRange] {
            for (altitude, speed) in [(12_000.0, 420.0), (9_000.0, 300.0), (4_000.0, 250.0), (500.0, 250.0)] {
                for way in [COMES, CROSSES, GOES] {
                    let shot = shot(altitude, speed, way);
                    let (Reach { most_meters, no_escape_meters }, count) = reach_by(shot, kind, &unbound());

                    assert!(count < 30, "{count}");
                    for (way, meters) in [(Way::Straight, most_meters), (Way::Runs, no_escape_meters)] {
                        assert!(hits(shot, kind, way, 0.93 * meters), "{kind:?} {shot:?} {meters}");
                        assert!(!hits(shot, kind, way, 1.07 * meters), "{kind:?} {shot:?} {meters}");
                    }
                }
            }
        }
    }

    #[test]
    fn goes_no_farther_than_a_jet_may_launch() {
        let (Reach { most_meters, no_escape_meters }, _) =
            reach_by(shot(9_000.0, 300.0, COMES), MissileKind::ShortRange, &Arms::default());

        assert_eq!(most_meters, 35_000.0);
        assert!((18_000.0..24_000.0).contains(&no_escape_meters), "{no_escape_meters}");
    }

    /// The turn takes most of what its motor gives.
    #[test]
    fn gets_far_less_far_to_what_is_behind() {
        for (altitude, speed) in [(4_500.0, 260.0), (500.0, 250.0)] {
            let ahead = shot(altitude, speed, COMES);
            let behind =
                Shot { target: ahead.from + Vec3::Z * 20_000.0, target_velocity: GOES * speed, ..ahead };
            let [ahead, behind] =
                [ahead, behind].map(|shot| reach_by(shot, MissileKind::ShortRange, &unbound()).0);
            assert!(behind.no_escape_meters > 3_500.0, "{behind:?}");
            assert!(behind.most_meters < 0.8 * ahead.most_meters, "{ahead:?} {behind:?}");
            assert!(behind.no_escape_meters < 0.45 * ahead.no_escape_meters, "{ahead:?} {behind:?}");
        }
    }

    /// A target that is far above or below has no level way to it that is as short.
    #[test]
    fn finds_an_end_for_any_two_jets() {
        for target in [Vec3::ZERO, Vec3::Y * 8_000.0, Vec3::new(0.0, -8_000.0, 1.0)] {
            for target_velocity in [Vec3::ZERO, Vec3::Y * 300.0, COMES * 900.0] {
                let from = Vec3::Y * 9_000.0;
                let shot = Shot { from, velocity: Vec3::ZERO, target: from + target, target_velocity };
                let (reach, _) = reach_by(shot, MissileKind::LongRange, &Arms::default());

                assert!(reach.no_escape_meters <= reach.most_meters, "{shot:?} {reach:?}");
                assert!(reach.most_meters.is_finite(), "{shot:?} {reach:?}");
            }
        }
    }
}
