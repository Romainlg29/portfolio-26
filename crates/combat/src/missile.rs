//! Missiles: they burn, coast, and turn with the line to their target, which bleeds
//! their speed. One that is outrun, out-turned or drawn off flies on straight.
use crate::air::{GRAVITY, relative_density};
use crate::fight::Side;
use crate::ground::Ground;
use crate::jet::Jet;
use crate::loadout::{MissileKind, Station};
use crate::random::Random;
use crate::sensors::{is_in_notch, is_within};
use glam::Vec3;

/// It goes off this near to its target.
const FUSE_METERS: f32 = 9.0;
/// It neither turns nor goes off until it is clear of its own jet.
const ARMS_AFTER_SECONDS: f32 = 0.5;
/// It is pushed down off its jet, and only burns once it is well below.
const EJECTED_METERS_PER_SECOND: f32 = 8.0;
const IGNITES_AFTER_SECONDS: f32 = 0.35;
/// How hard it turns with the line to its target.
const NAVIGATION: f32 = 4.0;
/// Slower than this it falls out of the fight.
const LEAST_SPEED: f32 = 260.0;
/// Below this its fins have less than all their force.
const FULL_FINS_SPEED: f32 = 550.0;
/// Metres a second lost for each that it turns.
const TURNING_COST: f32 = 0.12;
const DRAG_PER_METER: f32 = 6.5e-5;
/// Nearer than this a decoy can draw one off.
const DECOYED_WITHIN_METERS: f32 = 3_000.0;
/// How far off square to the line a jet may fly for chaff to look like it.
const NOTCH: f32 = 0.25;

pub struct Traits {
    pub least_meters: f32,
    pub most_meters: f32,
    /// How far off the nose the target may be for a launch
    pub cone_radians: f32,
    pub lock_seconds: f32,
    pub damage: f32,
    burn_seconds: f32,
    burn_acceleration: f32,
    most_load_factor: f32,
    seeker_radians: f32,
    /// Within this it finds its target by itself. Farther out its jet has to see it
    finds_within_meters: f32,
    lives_seconds: f32,
}

const LONG_RANGE: Traits = Traits {
    least_meters: 1_200.0,
    most_meters: 60_000.0,
    cone_radians: 0.6,
    lock_seconds: 1.6,
    damage: 70.0,
    burn_seconds: 5.0,
    burn_acceleration: 170.0,
    most_load_factor: 28.0,
    seeker_radians: 1.0,
    finds_within_meters: 10_000.0,
    lives_seconds: 120.0,
};

const SHORT_RANGE: Traits = Traits {
    least_meters: 300.0,
    most_meters: 5_000.0,
    cone_radians: 0.9,
    lock_seconds: 0.8,
    damage: 55.0,
    burn_seconds: 2.6,
    burn_acceleration: 230.0,
    most_load_factor: 38.0,
    seeker_radians: 1.3,
    finds_within_meters: f32::INFINITY,
    lives_seconds: 13.0,
};

impl MissileKind {
    pub fn traits(self) -> &'static Traits {
        match self {
            Self::LongRange => &LONG_RANGE,
            Self::ShortRange => &SHORT_RANGE,
        }
    }
}

/// What a jet lets go of to draw missiles off.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Decoy {
    Flare,
    Chaff,
}

impl Decoy {
    fn fools(self) -> MissileKind {
        match self {
            Self::Flare => MissileKind::ShortRange,
            Self::Chaff => MissileKind::LongRange,
        }
    }
}

pub struct Missile {
    pub id: u32,
    pub kind: MissileKind,
    pub by: Side,
    pub position: Vec3,
    pub velocity: Vec3,
    pub is_drawn_off: bool,
    /// Whether it turns after its target just now
    pub is_guided: bool,
    age_seconds: f32,
}

pub enum Fate {
    Flies,
    /// Going off so far from the middle of its target, in the world's directions
    Hits(Vec3),
    Ends,
}

impl Missile {
    pub fn launch(id: u32, kind: MissileKind, by: Side, jet: &Jet, from: impl Into<Station>) -> Self {
        let down = jet.attitude * Vec3::NEG_Y;

        Self {
            id,
            kind,
            by,
            position: jet.position + jet.attitude * from.into().place(),
            velocity: jet.velocity + down * EJECTED_METERS_PER_SECOND,
            is_drawn_off: false,
            is_guided: true,
            age_seconds: 0.0,
        }
    }

    /// Whether its motor runs, and leaves smoke.
    pub fn is_burning(&self) -> bool {
        let burned_out = IGNITES_AFTER_SECONDS + self.kind.traits().burn_seconds;

        (IGNITES_AFTER_SECONDS..burned_out).contains(&self.age_seconds)
    }

    /// Whether it is near enough to look for its target by itself.
    pub fn is_seeking(&self, target: &Jet) -> bool {
        self.position.distance(target.position) < self.kind.traits().finds_within_meters
    }

    /// Whether what guides it has the target: its jet, or its own seeker.
    fn has_found(&self, target: &Jet, is_target_seen: bool, ground: &Ground) -> bool {
        is_target_seen
            || self.is_seeking(target)
                && (self.kind == MissileKind::ShortRange || !is_in_notch(self.position, target, ground))
    }

    pub fn step(&mut self, target: &Jet, is_target_seen: bool, ground: &Ground, seconds: f32) -> Fate {
        let traits = self.kind.traits();
        let to_target = target.position - self.position;
        let along = self.velocity.normalize_or(Vec3::NEG_Z);
        let is_armed = self.age_seconds >= ARMS_AFTER_SECONDS;
        self.is_guided = !self.is_drawn_off
            && is_within(self.position, along, target.position, traits.seeker_radians)
            && ground.is_clear(self.position, target.position)
            && self.has_found(target, is_target_seen, ground);

        let speed = self.velocity.length();
        let turning = if self.is_guided && is_armed {
            let most = traits.most_load_factor * GRAVITY * (speed / FULL_FINS_SPEED).min(1.0);

            self.turn_to(to_target, target.velocity - self.velocity).clamp_length_max(most)
        } else {
            Vec3::ZERO
        };

        let burn = if self.is_burning() { traits.burn_acceleration } else { 0.0 };
        let drag = DRAG_PER_METER * relative_density(self.position.y) * speed * speed
            + TURNING_COST * turning.length();
        let before = self.position;
        self.velocity += (along * (burn - drag) + turning + Vec3::NEG_Y * GRAVITY) * seconds;
        self.position += self.velocity * seconds;
        self.age_seconds += seconds;

        let target_before = target.position - target.velocity * seconds;

        if is_armed
            && let Some(near) =
                nearest_pass(before - target_before, self.position - target.position, FUSE_METERS)
        {
            let along = (self.velocity - target.velocity).normalize_or_zero();

            // Its fuse waits until it is beside the jet
            return Fate::Hits(near - along * near.dot(along));
        }

        let is_spent = self.age_seconds > traits.burn_seconds && speed < LEAST_SPEED;

        if is_spent || self.age_seconds > traits.lives_seconds || ground.holds(self.position) {
            return Fate::Ends;
        }

        Fate::Flies
    }

    /// Proportional navigation: turns as fast as the line to the target does, times
    /// a few, and holds itself up against its weight.
    fn turn_to(&self, to_target: Vec3, closing: Vec3) -> Vec3 {
        let line_rate = to_target.cross(closing) / to_target.length_squared().max(1.0);

        closing.cross(line_rate) * NAVIGATION + Vec3::Y * GRAVITY
    }

    /// A decoy goes out beside its target, and may be what it flies after from now on.
    pub fn meet_decoy(&mut self, decoy: Decoy, target: &Jet, random: &mut Random) {
        let to_target = target.position - self.position;

        if decoy.fools() != self.kind
            || self.is_drawn_off
            || !self.is_guided
            || to_target.length() > DECOYED_WITHIN_METERS
        {
            return;
        }

        let chance = match self.kind {
            // Flares pale beside a reheat
            MissileKind::ShortRange if target.is_in_reheat() => 0.08,
            MissileKind::ShortRange => 0.3,
            // Chaff hangs still, as does, to a radar, a jet that flies square to it
            MissileKind::LongRange => {
                let along = to_target.normalize_or_zero().dot(target.velocity.normalize_or_zero());

                if along.abs() < NOTCH { 0.4 } else { 0.1 }
            }
        };

        self.is_drawn_off = random.happens(chance);
    }
}

/// How near something that moves from one place to another comes to the origin: the place,
/// if it is within so many metres.
pub fn nearest_pass(from: Vec3, to: Vec3, meters: f32) -> Option<Vec3> {
    let way = to - from;
    let share = (-from.dot(way) / way.length_squared().max(f32::EPSILON)).clamp(0.0, 1.0);
    let nearest = from + way * share;

    (nearest.length_squared() <= meters * meters).then_some(nearest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jet::{Burden, Controls};
    use crate::loadout::Hardpoint;
    use glam::Quat;

    const STEP: f32 = 1.0 / 60.0;
    const CLEAN: Burden = Burden { mass_kilograms: 19_000.0, drag_area_square_meters: 0.0 };

    /// Seconds until it hits, or nothing if it never does.
    fn chase(
        kind: MissileKind,
        meters: f32,
        controls: Controls,
        spoils: impl Fn(&mut Missile),
    ) -> Option<f32> {
        let shooter = Jet::new(Vec3::Y * 4000.0, Quat::IDENTITY, 280.0);
        let mut target = Jet::new(Vec3::new(0.0, 4000.0, -meters), Quat::IDENTITY, 280.0);
        let mut missile = Missile::launch(1, kind, Side::One, &shooter, Hardpoint::Bay2);
        spoils(&mut missile);

        for step in 0..60 * 150 {
            target.step(&controls, &CLEAN, STEP);

            match missile.step(&target, true, Ground::get(), STEP) {
                Fate::Flies => {}
                Fate::Hits(_) => return Some(step as f32 * STEP),
                Fate::Ends => return None,
            }
        }

        panic!("it never came down");
    }

    #[test]
    fn catches_a_jet_that_flies_straight_on() {
        let level = Controls { throttle: 0.8, ..Controls::default() };

        for (kind, meters) in [(MissileKind::ShortRange, 1500.0), (MissileKind::LongRange, 4000.0)] {
            let seconds = chase(kind, meters, level, |_| {});
            assert!(seconds.is_some_and(|seconds| (2.0..15.0).contains(&seconds)), "{kind:?} {seconds:?}");
        }
    }

    /// From a bay or a wing, straight on, in a hard turn or on its back: seen from its
    /// jet it goes down, and is never above it before it is well ahead.
    #[test]
    fn leaves_from_below_its_jet() {
        let far = Jet::new(Vec3::new(0.0, 4000.0, -9000.0), Quat::IDENTITY, 280.0);

        for from in [Hardpoint::Bay1, Hardpoint::Bay5, Hardpoint::LeftWing2] {
            for (pitch, roll) in [(0.0, 0.0), (1.0, 0.0), (0.6, 1.4), (0.0, 3.1)] {
                let mut jet = Jet::new(Vec3::Y * 4000.0, Quat::from_rotation_z(roll), 280.0);
                let controls = Controls { pitch, throttle: 1.0, ..Controls::default() };
                (0..60).for_each(|_| jet.step(&controls, &CLEAN, STEP));
                let mut missile = Missile::launch(1, MissileKind::ShortRange, Side::One, &jet, from);

                for step in 0..60 {
                    let seen = jet.attitude.inverse() * (missile.position - jet.position);
                    let is_ahead = seen.z < -30.0;
                    assert!(is_ahead || seen.y <= from.place().y + 1e-3, "{from:?} {roll} {step} {seen}");
                    assert!(!missile.is_burning() || is_ahead || seen.y < -2.0, "{from:?} {roll} {seen}");
                    jet.step(&controls, &CLEAN, STEP);
                    missile.step(&far, true, Ground::get(), STEP);
                }
            }
        }
    }

    /// Its smoke would else hang over the jet that flies after it.
    #[test]
    fn does_not_climb_over_the_line_to_its_target() {
        let shooter = Jet::new(Vec3::Y * 4000.0, Quat::IDENTITY, 280.0);
        let target = Jet::new(Vec3::new(0.0, 4000.0, -6000.0), Quat::IDENTITY, 0.0);
        let mut missile = Missile::launch(1, MissileKind::LongRange, Side::One, &shooter, Hardpoint::Bay2);

        while missile.position.z > -5500.0 {
            assert!(matches!(missile.step(&target, true, Ground::get(), STEP), Fate::Flies));
            assert!(missile.position.y < 4001.0, "{}", missile.position);
        }
    }

    #[test]
    fn is_outrun_from_far_enough() {
        let running = Controls { throttle: 1.1, ..Controls::default() };

        assert_eq!(chase(MissileKind::ShortRange, 6000.0, running, |_| {}), None);
        assert_eq!(chase(MissileKind::LongRange, 30_000.0, running, |_| {}), None);
    }

    #[test]
    fn misses_once_it_is_drawn_off() {
        let climbing = Controls { pitch: 0.3, throttle: 0.8, ..Controls::default() };

        assert!(chase(MissileKind::ShortRange, 1500.0, climbing, |_| {}).is_some());
        assert_eq!(
            chase(MissileKind::ShortRange, 1500.0, climbing, |missile| { missile.is_drawn_off = true }),
            None
        );
    }

    #[test]
    fn notices_what_it_passes_between_two_steps() {
        assert_eq!(
            nearest_pass(Vec3::new(-20.0, 5.0, 0.0), Vec3::new(20.0, 5.0, 0.0), 9.0),
            Some(Vec3::Y * 5.0)
        );
        assert_eq!(nearest_pass(Vec3::new(-20.0, 10.0, 0.0), Vec3::new(20.0, 10.0, 0.0), 9.0), None);
        assert_eq!(nearest_pass(Vec3::new(10.0, 0.0, 0.0), Vec3::new(50.0, 0.0, 0.0), 9.0), None);
    }

    /// Heat pales beside a flare and a radar's echo beside chaff, never the other way.
    #[test]
    fn each_decoy_draws_off_its_own_kind_of_missile() {
        let shooter = Jet::new(Vec3::Y * 4000.0, Quat::IDENTITY, 280.0);
        let target = Jet::new(Vec3::new(0.0, 4000.0, -2000.0), Quat::IDENTITY, 280.0);
        let is_drawn = |kind, decoy| {
            let mut missile = Missile::launch(1, kind, Side::One, &shooter, Hardpoint::Bay2);
            let mut random = Random::new(1);
            (0..200).for_each(|_| missile.meet_decoy(decoy, &target, &mut random));

            missile.is_drawn_off
        };

        assert!(is_drawn(MissileKind::ShortRange, Decoy::Flare));
        assert!(is_drawn(MissileKind::LongRange, Decoy::Chaff));
        assert!(!is_drawn(MissileKind::ShortRange, Decoy::Chaff));
        assert!(!is_drawn(MissileKind::LongRange, Decoy::Flare));
    }
}
