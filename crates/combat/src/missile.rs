//! Missiles: they fall clear, burn, coast, and turn with the line to their target, which
//! bleeds their speed. One that is outrun, out-turned or drawn off flies on straight.
use crate::air::{GRAVITY, density, speed_of_sound};
use crate::fight::Side;
use crate::ground::Ground;
use crate::jet::Jet;
use crate::loadout::{MissileKind, Station};
use crate::random::Random;
use crate::sensors::{Sight, heat, is_in_notch, is_within};
use crate::sky::Sky;
use glam::Vec3;
use libm::{cosf, sinf};
use std::f32::consts::{FRAC_PI_2, PI};

/// It neither turns nor goes off until it is clear of its own jet.
const ARMS_AFTER_SECONDS: f32 = 0.5;
/// It turns round to what is behind its jet only once that is well behind it too.
const TURNS_IN_AFTER_SECONDS: f32 = 0.8;
/// How much nearer nothing can be launched at when it is straight behind: it would still be
/// turning round as that flew past. From square to the nose on, it is ever more of this.
const BEHIND_METERS: f32 = 2_200.0;
/// How fast it swings its nose round as it does.
const SWINGS_RADIANS_PER_SECOND: f32 = 5.0;
/// Within this of straight behind, it turns round to the side.
const RIGHT_BEHIND_RADIANS: f32 = 0.3;
/// Launched at what is farther off its way than this, it first turns there as hard as it can.
const TURNED_IN_RADIANS: f32 = 0.7;
/// The same for a long range missile is only for what is launched at farther off the nose
/// than this: nearer, it leads its target from the start.
const TURNS_IN_BEYOND_RADIANS: f32 = 1.05;
/// Told only which way its target lies, it flies this far past itself along that line, about
/// as far as its own seeker sees.
const AHEAD_ON_BEARING_METERS: f32 = 10_000.0;
/// It is pushed down off its jet, and its motor waits until it is well below.
const EJECTED_METERS_PER_SECOND: f32 = 8.0;
/// How hard it turns with the line to its target.
const NAVIGATION: f32 = 4.0;
/// Of its force sideways, what a turn costs in drag when it is all that its fins can give.
/// Half such a turn costs a quarter of that.
const TURNING_DRAG_SHARE: f32 = 0.6;
/// Of its most drag, which it has just past the speed of sound, what is left well below it
/// and at Mach 4.
const SLOW_DRAG_SHARE: f32 = 0.5;
const FAST_DRAG_SHARE: f32 = 0.5;
/// Nearer than this a decoy can draw one off.
const DECOYED_WITHIN_METERS: f32 = 3_000.0;
/// How far off square to the line a jet may fly for chaff to look like it.
const NOTCH: f32 = 0.25;

/// What a kind of missile is like. A server may change all but its seeker: see `arms.rs`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Traits {
    pub least_meters: f32,
    pub most_meters: f32,
    /// How far off the nose the target may be for a launch
    pub cone_radians: f32,
    pub lock_seconds: f32,
    /// Points that it takes from what it touches as it goes off
    pub damage: f32,
    /// It goes off where it is nearest to its target, if that is within so much
    pub fuse_meters: f32,
    /// How far its fragments still do harm
    pub lethal_meters: f32,
    /// At launch, with what it has to burn
    pub mass_kilograms: f32,
    pub propellant_kilograms: f32,
    /// How long it falls before its motor burns
    pub ignition_seconds: f32,
    pub boost_newtons: f32,
    pub boost_seconds: f32,
    /// A weaker burn that follows
    pub sustain_newtons: f32,
    pub sustain_seconds: f32,
    /// As a plate square to the wind, just past the speed of sound, where it is most
    pub drag_area_square_meters: f32,
    /// How many times its weight it can turn with at most, and how hard the air has to
    /// press on its fins for that. It turns less with less.
    pub most_load_factor: f32,
    pub full_turn_kilopascals: f32,
    /// How far off its way it can turn its nose, and its push with it, to come round to its
    /// target
    pub flip_radians: f32,
    /// Slower than this it falls out of the fight, once its motor is out
    least_speed: f32,
    /// How far its fins are behind what its guidance wants
    pub lag_seconds: f32,
    /// How long its battery lasts
    pub lives_seconds: f32,
    seeker_radians: f32,
    /// Within this it finds its target by itself: a jet nose on and without reheat, for one
    /// that goes by heat. Farther out its jet has to see it
    finds_within_meters: f32,
}

/// Of the class of an AMRAAM: 18 cm across, and a motor of some 135 kN s.
pub const LONG_RANGE: Traits = Traits {
    // Nearer, it hardly turns in time once it has fallen clear
    least_meters: 600.0,
    // About as far as it reaches a jet that flies at it, at 9,000 m
    most_meters: 70_000.0,
    // All round: its jet's datalink tells it where to turn, until its seeker has the target
    cone_radians: PI,
    lock_seconds: 1.6,
    damage: 260.0,
    fuse_meters: 10.0,
    lethal_meters: 14.0,
    mass_kilograms: 160.0,
    propellant_kilograms: 55.0,
    ignition_seconds: 0.35,
    boost_newtons: 25_000.0,
    boost_seconds: 4.0,
    sustain_newtons: 7_000.0,
    sustain_seconds: 5.0,
    drag_area_square_meters: 0.018,
    most_load_factor: 40.0,
    full_turn_kilopascals: 170.0,
    flip_radians: 0.0,
    least_speed: 260.0,
    lag_seconds: 0.12,
    lives_seconds: 80.0,
    // Past the cone, with room to spare for the other jet to move on
    seeker_radians: 1.25,
    finds_within_meters: 10_000.0,
};

/// Of the class of a Sidewinder: 13 cm across, and a motor of some 66 kN s.
pub const SHORT_RANGE: Traits = Traits {
    least_meters: 300.0,
    // What is said of an AIM-9X, and nearly what it reaches a jet from that flies at it, high up
    most_meters: 35_000.0,
    // All round: its jet's cameras tell it where to turn, until its seeker has the target
    cone_radians: PI,
    lock_seconds: 0.8,
    damage: 150.0,
    fuse_meters: 7.0,
    lethal_meters: 9.0,
    mass_kilograms: 90.0,
    propellant_kilograms: 27.0,
    ignition_seconds: 0.35,
    boost_newtons: 23_500.0,
    boost_seconds: 2.8,
    sustain_newtons: 0.0,
    sustain_seconds: 0.0,
    drag_area_square_meters: 0.011,
    most_load_factor: 50.0,
    full_turn_kilopascals: 130.0,
    // Vanes in its jet, as an AIM-9X or an IRIS-T has them
    flip_radians: FRAC_PI_2,
    // It is light, and has less far to go after such a turn
    least_speed: 180.0,
    lag_seconds: 0.08,
    lives_seconds: 40.0,
    seeker_radians: 1.3,
    finds_within_meters: 10_000.0,
};

impl Traits {
    /// The nearest launch at what is so far off the nose.
    pub fn least_meters_at(&self, off_nose_radians: f32) -> f32 {
        let behind = off_nose_radians / FRAC_PI_2 - 1.0;

        self.least_meters + BEHIND_METERS * behind.clamp(0.0, 1.0)
    }

    /// Its push after so many seconds of flight.
    fn thrust_newtons(&self, age_seconds: f32) -> f32 {
        let burning = age_seconds - self.ignition_seconds;

        if burning < 0.0 {
            0.0
        } else if burning < self.boost_seconds {
            self.boost_newtons
        } else if burning < self.boost_seconds + self.sustain_seconds {
            self.sustain_newtons
        } else {
            0.0
        }
    }

    /// What it still weighs then: it burns the faster the harder it pushes.
    fn mass_after(&self, age_seconds: f32) -> f32 {
        let burning = age_seconds - self.ignition_seconds;
        let pushed = self.boost_newtons * burning.clamp(0.0, self.boost_seconds)
            + self.sustain_newtons * (burning - self.boost_seconds).clamp(0.0, self.sustain_seconds);
        let all = self.boost_newtons * self.boost_seconds + self.sustain_newtons * self.sustain_seconds;

        self.mass_kilograms - self.propellant_kilograms * pushed / all
    }

    fn burned_out_seconds(&self) -> f32 {
        self.ignition_seconds + self.boost_seconds + self.sustain_seconds
    }
}

/// Of its most drag, what a missile has at a Mach number.
fn drag_share(mach: f32) -> f32 {
    let rise = ((mach - 0.8) / 0.3).clamp(0.0, 1.0);
    let fall = ((mach - 1.1) / 2.9).clamp(0.0, 1.0);

    SLOW_DRAG_SHARE + (1.0 - SLOW_DRAG_SHARE) * rise - (1.0 - FAST_DRAG_SHARE) * fall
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

/// What a long range missile has been told of where its target is, over the datalink. It
/// flies by that until its own seeker has it.
#[derive(Clone, Copy, Debug)]
enum Told {
    /// Where it was and how it flew, flown on since: inertial guidance
    Place { position: Vec3, velocity: Vec3 },
    /// Only which way it lies, from where it was seen
    Bearing { from: Vec3, way: Vec3 },
}

pub struct Missile {
    pub id: u32,
    pub kind: MissileKind,
    pub by: Side,
    /// The one that it was launched at, whoever its pilot turns to since
    pub target: Side,
    pub position: Vec3,
    pub velocity: Vec3,
    pub is_drawn_off: bool,
    /// Whether it turns after its target just now
    pub is_guided: bool,
    /// Whether it has yet flown nearly towards its target
    has_turned_in: bool,
    /// Where its nose points as it comes round to its target. Else that is its way
    pushes_to: Option<Vec3>,
    told: Option<Told>,
    pub traits: Traits,
    age_seconds: f32,
    /// What its fins do just now, in metres a second squared
    turning: Vec3,
    /// How the air there moves, as the fight says before each step
    pub wind: Vec3,
}

pub enum Fate {
    Flies,
    /// Going off so far from the middle of its target, in the world's directions: at the
    /// nearest that it came
    Hits(Vec3),
    Ends,
}

impl Missile {
    pub fn launch(
        id: u32,
        kind: MissileKind,
        by: Side,
        jet: &Jet,
        from: impl Into<Station>,
        traits: &Traits,
    ) -> Self {
        let down = jet.attitude * Vec3::NEG_Y;

        Self {
            id,
            kind,
            by,
            target: by.other(),
            position: jet.position + jet.attitude * from.into().place(),
            velocity: jet.velocity + down * EJECTED_METERS_PER_SECOND,
            is_drawn_off: false,
            is_guided: true,
            // A long range one only turns round when it is launched at what is far off
            has_turned_in: kind == MissileKind::LongRange,
            pushes_to: None,
            told: None,
            traits: *traits,
            age_seconds: 0.0,
            turning: Vec3::ZERO,
            wind: Vec3::ZERO,
        }
    }

    /// Has it turn round first, if it is a long range one that is launched at what is far
    /// beside or behind its jet.
    pub fn launched_at(&mut self, from: &Jet, target: Vec3) {
        if !is_within(from.position, from.nose(), target, TURNS_IN_BEYOND_RADIANS) {
            self.has_turned_in = false;
        }
    }

    /// Takes in what its jet has of the target just now, by any sensor. A short range
    /// missile has no use for it.
    pub fn link(&mut self, guide: &Jet, sight: Sight, target: &Jet) {
        if self.kind != MissileKind::LongRange || !sight.is_any() || !guide.systems.has_main_power() {
            return;
        }

        let from = guide.position;
        let way = (target.position - from).normalize_or(guide.nose());

        self.told = Some(match self.told {
            _ if sight.has_range => Told::Place { position: target.position, velocity: target.velocity },
            // What it has of the range and the speed still holds, only the way is new
            Some(Told::Place { position, velocity }) => {
                Told::Place { position: from + way * position.distance(from), velocity }
            }
            _ => Told::Bearing { from, way },
        });
    }

    /// Where its guidance takes its target to be, and how it flies there, if anything tells.
    fn aim(&self, target: &Jet, is_target_seen: bool, ground: &Ground, sky: Sky) -> Option<(Vec3, Vec3)> {
        let along = self.velocity.normalize_or(Vec3::NEG_Z);
        // Its own seeker only finds what it looks at
        let is_facing = is_within(self.position, along, target.position, self.traits.seeker_radians);
        let is_found = ground.is_clear(self.position, target.position)
            && (is_target_seen || is_facing)
            && self.has_found(target, is_target_seen, ground, sky);

        match self.told {
            _ if is_found => Some((target.position, target.velocity)),
            // Near enough to look for itself, it goes by what it finds and no longer by hearsay
            Some(told) if !(is_facing && self.is_seeking(target)) => Some(match told {
                Told::Place { position, velocity } => (position, velocity),
                Told::Bearing { from, way } => {
                    let along = self.position.distance(from) + AHEAD_ON_BEARING_METERS;

                    (from + way * along, Vec3::ZERO)
                }
            }),
            _ => None,
        }
    }

    /// Whether its motor runs, and leaves smoke.
    pub fn is_burning(&self) -> bool {
        self.traits.thrust_newtons(self.age_seconds) > 0.0
    }

    fn mass(&self) -> f32 {
        self.traits.mass_after(self.age_seconds)
    }

    /// Whether it is near enough to look for its target by itself.
    pub fn is_seeking(&self, target: &Jet) -> bool {
        self.position.distance(target.position) < self.traits.finds_within_meters
    }

    /// Whether it was launched at what is far beside or behind it, and has yet to turn there.
    fn is_turning_in(&self) -> bool {
        !self.has_turned_in
    }

    /// Whether its seeker has the heat of its target, if it is turned to it.
    fn has_heat(&self, target: &Jet, sky: Sky) -> bool {
        let (from, to) = (self.position, target.position);
        let finds_within = self.traits.finds_within_meters * heat(from, target) * sky.heat_share(from, to);

        from.distance(to) < finds_within && sky.is_clear(from, to)
    }

    /// Whether it may still get to a jet, by how it flies: that is ahead of its seeker, and
    /// comes nearer fast enough. One that has passed does not.
    pub fn may_reach(&self, target: &Jet) -> bool {
        let to_target = target.position - self.position;
        let along = self.velocity.normalize_or(Vec3::NEG_Z);
        let closing = (self.velocity - target.velocity).dot(to_target.normalize_or(along));
        let seconds_left = self.traits.lives_seconds - self.age_seconds;

        (self.is_turning_in() || is_within(self.position, along, target.position, self.traits.seeker_radians))
            // Its motor may still make it fast enough
            && (self.is_burning() || closing * seconds_left > to_target.length())
    }

    /// Whether what guides it has the target: its jet, or its own seeker.
    fn has_found(&self, target: &Jet, is_target_seen: bool, ground: &Ground, sky: Sky) -> bool {
        match self.kind {
            MissileKind::ShortRange => is_target_seen || self.has_heat(target, sky),
            MissileKind::LongRange => {
                // One that jams is a beacon, wherever it flies
                is_target_seen
                    || self.is_seeking(target)
                        && (target.systems.is_jamming() || !is_in_notch(self.position, target, ground))
            }
        }
    }

    pub fn step(
        &mut self,
        target: &Jet,
        is_target_seen: bool,
        ground: &Ground,
        sky: Sky,
        seconds: f32,
    ) -> Fate {
        let traits = self.traits;
        let along = self.velocity.normalize_or(Vec3::NEG_Z);
        let is_armed = self.is_armed();
        let aim = self.aim(target, is_target_seen, ground, sky);
        let is_facing =
            aim.is_some_and(|(place, _)| is_within(self.position, along, place, traits.seeker_radians));
        self.has_turned_in |=
            aim.is_some_and(|(place, _)| is_within(self.position, along, place, TURNED_IN_RADIANS));
        self.pushes_to = None;
        // Until its seeker faces the target, only its jet can tell it where to turn
        let is_led = self.is_turning_in() && (is_target_seen || self.told.is_some());
        let aim = aim.filter(|_| !self.is_drawn_off && (is_led || is_facing));
        self.is_guided = aim.is_some();

        let wanted = match aim {
            Some((place, velocity)) if is_armed => {
                self.steer(place - self.position, velocity - self.velocity)
            }
            _ => Vec3::ZERO,
        };

        if let Some(Told::Place { position, velocity }) = &mut self.told {
            *position += *velocity * seconds;
        }

        let before = self.position;
        let speed = self.fly(wanted, seconds);
        let target_before = target.position - target.velocity * seconds;

        if is_armed
            && let Some(near) =
                closest_pass(before - target_before, self.position - target.position, traits.fuse_meters)
        {
            return Fate::Hits(near);
        }

        if self.is_spent(speed) || ground.holds(self.position) {
            return Fate::Ends;
        }

        Fate::Flies
    }

    /// Whether it is too slow by now to fly on, or its battery is empty.
    pub(crate) fn is_spent(&self, speed: f32) -> bool {
        let is_slow = self.age_seconds > self.traits.burned_out_seconds() && speed < self.traits.least_speed;

        is_slow || self.age_seconds > self.traits.lives_seconds
    }

    pub(crate) fn is_armed(&self) -> bool {
        self.age_seconds >= ARMS_AFTER_SECONDS
    }

    /// Goes on for a step, and tells how fast it was. Its fins only push square to its way,
    /// as hard as the air lets them, and that slows it down.
    pub(crate) fn fly(&mut self, wanted: Vec3, seconds: f32) -> f32 {
        let traits = self.traits;
        let through_air = self.velocity - self.wind;
        let along = through_air.normalize_or(Vec3::NEG_Z);
        let speed = through_air.length();
        let altitude = self.position.y;
        let pascals = 0.5 * density(altitude) * speed * speed;
        let strongest = traits.most_load_factor * GRAVITY;
        // What the air would give it, were it as strong as that
        let to_be_had = strongest * pascals / (traits.full_turn_kilopascals * 1_000.0);
        let most = to_be_had.min(strongest);

        self.turning += (wanted - self.turning) * (seconds / traits.lag_seconds).min(1.0);
        self.turning = (self.turning - along * self.turning.dot(along)).clamp_length_max(most);

        let mass = self.mass();
        let push = self.pushes_to.unwrap_or(along) * traits.thrust_newtons(self.age_seconds) / mass;
        let mach = speed / speed_of_sound(altitude);
        let drag = pascals * traits.drag_area_square_meters * drag_share(mach) / mass
            + TURNING_DRAG_SHARE * self.turning.length_squared() / to_be_had.max(f32::EPSILON);

        self.velocity += (push - along * drag + self.turning + Vec3::NEG_Y * GRAVITY) * seconds;
        self.position += self.velocity * seconds;
        self.age_seconds += seconds;

        speed
    }

    /// Where its guidance wants it to turn: round to its target first, as hard as it can, and
    /// then after it.
    pub(crate) fn steer(&mut self, to_target: Vec3, closing: Vec3) -> Vec3 {
        self.pushes_to = None;
        let along = self.velocity.normalize_or(Vec3::NEG_Z);
        self.has_turned_in |= is_within(Vec3::ZERO, along, to_target, TURNED_IN_RADIANS);

        if !self.is_turning_in() {
            return self.turn_to(to_target, closing);
        }
        let is_facing = is_within(Vec3::ZERO, along, to_target, self.traits.seeker_radians);

        if !is_facing && self.age_seconds < TURNS_IN_AFTER_SECONDS {
            return Vec3::ZERO;
        }

        let aside = to_target - along * to_target.dot(along);
        let is_right_behind = is_within(Vec3::ZERO, -along, to_target, RIGHT_BEHIND_RADIANS);
        // Either side is as near then, and a dive or a climb would only cost it
        let aside = if is_right_behind { along.cross(Vec3::Y) } else { aside }.normalize_or(Vec3::X);
        // Its vanes swing it round far faster than its way comes round
        let swung = (self.age_seconds - ARMS_AFTER_SECONDS) * SWINGS_RADIANS_PER_SECOND;
        let off = to_target.angle_between(along).min(self.traits.flip_radians).min(swung);
        self.pushes_to = Some(along * cosf(off) + aside * sinf(off));

        aside * self.traits.most_load_factor * GRAVITY + Vec3::Y * GRAVITY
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

        let along = self.velocity.normalize_or(Vec3::NEG_Z);
        let is_facing = is_within(self.position, along, target.position, self.traits.seeker_radians);

        if decoy.fools() != self.kind
            || self.is_drawn_off
            || !self.is_guided
            // What it cannot see yet does not fool it
            || !is_facing
            || to_target.length() > DECOYED_WITHIN_METERS
        {
            return;
        }

        let chance = match self.kind {
            // Flares pale beside a reheat
            MissileKind::ShortRange if target.is_in_reheat() => 0.08,
            MissileKind::ShortRange => 0.3,
            MissileKind::LongRange if target.systems.is_jamming() => 0.03,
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

/// The same, but nothing while it still comes nearer: only once it has passed.
fn closest_pass(from: Vec3, to: Vec3, meters: f32) -> Option<Vec3> {
    nearest_pass(from, to, meters).filter(|_| to.dot(to - from) > 0.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jet::{Burden, Controls, Hung};
    use crate::loadout::Hardpoint;
    use glam::Quat;

    const STEP: f32 = 1.0 / 60.0;
    const CLEAN: Burden = Burden {
        mass_kilograms: 16_000.0,
        drag_area_square_meters: 0.0,
        internal_fuel_kilograms: 3_000.0,
        hung: Hung { kilograms: 0.0, swing: 0.0, lean: 0.0 },
        tanks: Hung { kilograms: 0.0, swing: 0.0, lean: 0.0 },
    };

    fn kind_traits(kind: MissileKind) -> &'static Traits {
        match kind {
            MissileKind::LongRange => &LONG_RANGE,
            MissileKind::ShortRange => &SHORT_RANGE,
        }
    }

    /// What a target does that keeps its speed and height.
    #[derive(Clone, Copy, Debug)]
    enum Way {
        Straight,
        /// Turns at so many g and never stops, once the missile is within so many metres
        Breaks(f32, f32),
        /// Turns at so many g from the launch on until it flies away, and goes on so
        Runs(f32),
    }

    /// A shot over the sea, both jets at one height and speed, the target seen all along.
    #[derive(Clone, Copy, Debug)]
    struct Shot {
        kind: MissileKind,
        altitude: f32,
        speed: f32,
        is_head_on: bool,
        way: Way,
    }

    struct Flown {
        burst: Option<Vec3>,
        seconds: f32,
        most_speed: f32,
        end_speed: f32,
        most_load: f32,
    }

    impl Shot {
        fn fire(self, meters: f32) -> Flown {
            let Self { kind, altitude, speed, is_head_on, way } = self;
            // West of the arena is only water
            let from = Vec3::new(-20_000.0, altitude, 0.0);
            let west = Quat::from_rotation_y(std::f32::consts::FRAC_PI_2);
            let shooter = Jet::new(from, west, speed);
            let mut target = Jet::new(from + Vec3::NEG_X * meters, west, speed);
            if is_head_on {
                target.velocity = -target.velocity;
            }
            let mut missile =
                Missile::launch(1, kind, Side::One, &shooter, Hardpoint::Bay2, kind_traits(kind));
            let mut flown =
                Flown { burst: None, seconds: 0.0, most_speed: 0.0, end_speed: 0.0, most_load: 0.0 };

            loop {
                let away = target.position.distance(missile.position);
                let load = match way {
                    Way::Breaks(load, within) if away < within => load,
                    Way::Runs(load) if target.velocity.z.abs() > 1.0 || target.velocity.x > 0.0 => load,
                    _ => 1.0,
                };
                // What is left of the load once it has carried the jet
                let rate = libm::sqrtf(load * load - 1.0) * GRAVITY / speed;
                target.velocity = Quat::from_rotation_y(rate * STEP) * target.velocity;
                if load == 1.0 && matches!(way, Way::Runs(_)) {
                    target.velocity = Vec3::NEG_X * speed;
                }
                target.position += target.velocity * STEP;

                let fate = missile.step(&target, true, Ground::get(), Sky::Day, STEP);
                flown.seconds += STEP;
                flown.end_speed = missile.velocity.length();
                flown.most_speed = flown.most_speed.max(flown.end_speed);
                flown.most_load = flown.most_load.max(missile.turning.length() / GRAVITY);

                match fate {
                    Fate::Flies => {}
                    Fate::Hits(at) => return Flown { burst: Some(at), ..flown },
                    Fate::Ends => return flown,
                }
            }
        }

        fn hits(self, meters: f32) -> bool {
            self.fire(meters).burst.is_some()
        }
    }

    /// Seconds until it hits, or nothing if it never does.
    fn chase(
        kind: MissileKind,
        meters: f32,
        controls: Controls,
        spoils: impl Fn(&mut Missile),
    ) -> Option<f32> {
        let shooter = Jet::new(Vec3::Y * 4000.0, Quat::IDENTITY, 280.0);
        let mut target = Jet::new(Vec3::new(0.0, 4000.0, -meters), Quat::IDENTITY, 280.0);
        let mut missile = Missile::launch(1, kind, Side::One, &shooter, Hardpoint::Bay2, kind_traits(kind));
        spoils(&mut missile);

        for step in 0..60 * 150 {
            target.step(&controls, &CLEAN, STEP);

            match missile.step(&target, true, Ground::get(), Sky::Day, STEP) {
                Fate::Flies => {}
                Fate::Hits(_) => return Some(step as f32 * STEP),
                Fate::Ends => return None,
            }
        }

        panic!("it never came down");
    }

    const KINDS: [MissileKind; 2] = [MissileKind::ShortRange, MissileKind::LongRange];

    /// The most that it turns with, in g, after a target square to its way.
    fn most_load(kind: MissileKind, altitude: f32, speed: f32) -> f32 {
        let jet = Jet::new(Vec3::new(-20_000.0, altitude, 0.0), Quat::IDENTITY, speed);
        let place = jet.position + Vec3::new(-1_000.0, 0.0, -1_000.0);
        let target = Jet::new(place, Quat::from_rotation_y(1.57), 300.0);
        let mut missile = Missile::launch(1, kind, Side::One, &jet, Hardpoint::Bay2, kind_traits(kind));
        // Burned out, so that its speed is what it was given
        missile.age_seconds = 20.0;
        let mut most: f32 = 0.0;

        for _ in 0..30 {
            missile.step(&target, true, Ground::get(), Sky::Day, STEP);
            most = most.max(missile.turning.length() / GRAVITY);
        }

        most
    }

    #[test]
    fn turns_hard_when_fast_and_weakly_when_slow_and_high() {
        for kind in KINDS {
            let fast = most_load(kind, 3_000.0, 1_000.0);
            let most = kind_traits(kind).most_load_factor;
            assert!((0.95 * most..=most + 0.01).contains(&fast), "{kind:?} {fast}");

            let slow = most_load(kind, 3_000.0, 350.0);
            let slow_and_high = most_load(kind, 11_000.0, 350.0);
            assert!(slow < 25.0 && slow_and_high < slow / 2.0, "{kind:?} {slow} {slow_and_high}");
        }
    }

    #[test]
    fn a_hard_turn_costs_it_speed() {
        let left_after = |load: f32| {
            let jet = Jet::new(Vec3::Y * 5_000.0, Quat::IDENTITY, 900.0);
            let mut missile =
                Missile::launch(1, MissileKind::ShortRange, Side::One, &jet, Hardpoint::Bay2, &SHORT_RANGE);
            missile.age_seconds = 20.0;

            for _ in 0..60 {
                let along = missile.velocity.normalize();
                missile.fly(along.cross(Vec3::Y) * load * GRAVITY, STEP);
            }

            missile.velocity.length()
        };

        let (straight, turning) = (left_after(0.0), left_after(40.0));
        assert!(straight > 840.0 && turning < straight - 80.0, "{straight} {turning}");
    }

    #[test]
    fn burns_out_and_then_only_slows_down() {
        for (kind, machs) in [(MissileKind::ShortRange, 2.9..3.6), (MissileKind::LongRange, 3.0..4.0)] {
            let jet = Jet::new(Vec3::Y * 5_000.0, Quat::IDENTITY, 250.0);
            let traits = kind_traits(kind);
            let mut missile = Missile::launch(1, kind, Side::One, &jet, Hardpoint::Bay2, traits);
            let mut fly = |seconds: f32| {
                for _ in 0..(seconds / STEP).round() as u32 {
                    missile.fly(Vec3::Y * GRAVITY, STEP);
                }

                (missile.is_burning(), missile.velocity.length(), missile.mass())
            };

            let (is_burning, dropped, _) = fly(traits.ignition_seconds - 2.0 * STEP);
            assert!(!is_burning && dropped < 260.0, "{kind:?} falls first: {dropped}");
            let (is_burning, ..) = fly(4.0 * STEP);
            assert!(is_burning);

            let (is_burning, fastest, mass) = fly(traits.boost_seconds + traits.sustain_seconds);
            assert!(
                !is_burning && machs.contains(&(fastest / speed_of_sound(5_000.0))),
                "{kind:?} {fastest}"
            );
            assert!((mass - (traits.mass_kilograms - traits.propellant_kilograms)).abs() < 0.1, "{mass}");
            let (_, later, _) = fly(10.0);
            assert!(later < 0.75 * fastest && later > 0.4 * fastest, "{kind:?} {fastest} {later}");
        }
    }

    /// Between two jets at 5,000 m and 250 m/s, one that turns away at 9 g as it comes near.
    #[test]
    fn catches_who_breaks_late_unless_it_has_come_too_far() {
        for (kind, near, far) in [
            (MissileKind::ShortRange, [1_500.0, 3_000.0, 5_000.0], 25_000.0),
            (MissileKind::LongRange, [2_500.0, 6_000.0, 12_000.0], 30_000.0),
        ] {
            for is_head_on in [true, false] {
                let way = Way::Breaks(9.0, 1_000.0);
                let shot = Shot { kind, altitude: 5_000.0, speed: 250.0, is_head_on, way };

                for meters in near {
                    assert!(shot.hits(meters), "{shot:?} {meters}");
                }

                let chase = Shot { is_head_on: false, ..shot };
                let flown = chase.fire(far);
                assert!(flown.burst.is_none() && flown.end_speed < 350.0, "{shot:?} {}", flown.end_speed);
            }
        }
    }

    /// Of its motor, mass and drag alone: nothing here says how far a jet may launch it.
    #[test]
    fn reaches_far_when_high_and_fast_and_not_when_low_or_from_behind() {
        let kind = MissileKind::LongRange;
        let high = Shot { kind, altitude: 12_000.0, speed: 420.0, is_head_on: true, way: Way::Straight };
        let low = Shot { altitude: 500.0, speed: 250.0, ..high };

        for (what, shot, reached, missed) in [
            ("head-on", high, 70_000.0, 110_000.0),
            (
                "head-on, as BVR begins",
                Shot { altitude: 9_000.0, speed: 300.0, ..high },
                LONG_RANGE.most_meters,
                80_000.0,
            ),
            ("who runs from it at once", Shot { way: Way::Runs(7.0), ..high }, 25_000.0, 45_000.0),
            ("from behind", Shot { is_head_on: false, ..high }, 20_000.0, 40_000.0),
            ("low", low, 20_000.0, 45_000.0),
            ("low, from behind", Shot { is_head_on: false, ..low }, 8_000.0, 15_000.0),
        ] {
            assert!(shot.hits(reached), "{what}: not from {reached} m");
            assert!(!shot.hits(missed), "{what}: even from {missed} m");
        }
    }

    #[test]
    fn goes_off_where_it_is_nearest() {
        for kind in KINDS {
            for (aside, is_near) in [(0.0, true), (4.0, true), (6.5, true), (10.5, false)] {
                let mut jet = Jet::new(Vec3::Y * 5_000.0, Quat::IDENTITY, 700.0);
                let mut missile =
                    Missile::launch(1, kind, Side::One, &jet, Hardpoint::Bay2, kind_traits(kind));
                // It flies straight on, armed, past one that stands still
                missile.is_drawn_off = true;
                missile.age_seconds = 20.0;
                missile.velocity = Vec3::NEG_Z * 700.0;
                jet.velocity = Vec3::ZERO;
                jet.position = missile.position + Vec3::new(aside, 0.0, -100.0);
                let burst =
                    (0..20).find_map(|_| match missile.step(&jet, true, Ground::get(), Sky::Day, STEP) {
                        Fate::Hits(at) => Some(at),
                        _ => None,
                    });

                assert_eq!(burst.is_some(), is_near, "{kind:?} {aside}");
                if let Some(at) = burst {
                    assert!(at.z.abs() < 0.1 && (at.length() - aside).abs() < 0.2, "{kind:?} {aside} {at}");
                }
            }
        }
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
                let mut missile =
                    Missile::launch(1, MissileKind::ShortRange, Side::One, &jet, from, &SHORT_RANGE);

                for step in 0..60 {
                    let seen = jet.attitude.inverse() * (missile.position - jet.position);
                    let is_ahead = seen.z < -30.0;
                    assert!(is_ahead || seen.y <= from.place().y + 1e-3, "{from:?} {roll} {step} {seen}");
                    assert!(!missile.is_burning() || is_ahead || seen.y < -2.0, "{from:?} {roll} {seen}");
                    jet.step(&controls, &CLEAN, STEP);
                    missile.step(&far, true, Ground::get(), Sky::Day, STEP);
                }
            }
        }
    }

    /// Its smoke would else hang over the jet that flies after it.
    #[test]
    fn does_not_climb_over_the_line_to_its_target() {
        let shooter = Jet::new(Vec3::Y * 4000.0, Quat::IDENTITY, 280.0);
        let target = Jet::new(Vec3::new(0.0, 4000.0, -6000.0), Quat::IDENTITY, 0.0);
        let mut missile =
            Missile::launch(1, MissileKind::LongRange, Side::One, &shooter, Hardpoint::Bay2, &LONG_RANGE);

        while missile.position.z > -5500.0 {
            assert!(matches!(missile.step(&target, true, Ground::get(), Sky::Day, STEP), Fate::Flies));
            assert!(missile.position.y < 4001.0, "{}", missile.position);
        }
    }

    /// Launched at what is behind, it goes by its jet's cameras until it has come round. No
    /// flare draws it off before its seeker looks there.
    #[test]
    fn turns_round_only_as_long_as_its_jet_sees_the_target() {
        let jet = Jet::new(Vec3::Y * 4_000.0, Quat::IDENTITY, 260.0);
        let behind = Jet::new(Vec3::new(0.0, 4_000.0, 2_900.0), Quat::IDENTITY, 260.0);
        let way_after = |is_seen: bool| {
            let mut missile =
                Missile::launch(1, MissileKind::ShortRange, Side::One, &jet, Hardpoint::Bay2, &SHORT_RANGE);
            missile.meet_decoy(Decoy::Flare, &behind, &mut Random::new(1));
            assert!(!missile.is_drawn_off);
            for step in 0..180 {
                missile.step(&behind, is_seen, Ground::get(), Sky::Day, STEP);
                assert!(step != 60 || missile.may_reach(&behind), "it is warned of as it turns");
            }

            missile.velocity.normalize().z
        };

        let (led, blind) = (way_after(true), way_after(false));
        assert!(led > 0.5 && blind < -0.9, "{led} {blind}");
    }

    /// A long range missile that was told where its target is, and then nothing more, flies
    /// to where that would be by now and looks there itself.
    #[test]
    fn flies_by_inertia_to_where_it_was_told_until_it_finds_the_target() {
        let jet = Jet::new(Vec3::new(-20_000.0, 9_000.0, 0.0), Quat::IDENTITY, 280.0);
        let aside = Quat::from_rotation_y(-0.4) * Vec3::NEG_Z;
        let across = Quat::from_rotation_y(FRAC_PI_2);
        let target = Jet::new(jet.position + aside * 30_000.0, across, 250.0);
        let sight = Sight { radar: true, has_range: true, ..Sight::default() };
        let hits = |is_told: bool, turns_at: u32| {
            let mut missile =
                Missile::launch(1, MissileKind::LongRange, Side::One, &jet, Hardpoint::Bay2, &LONG_RANGE);
            let mut target = target;

            if is_told {
                missile.link(&jet, sight, &target);
            }
            for step in 0..60 * 80 {
                if step == turns_at {
                    target.velocity = Quat::from_rotation_y(PI) * target.velocity;
                }
                target.position += target.velocity * STEP;

                match missile.step(&target, false, Ground::get(), Sky::Day, STEP) {
                    Fate::Flies => {}
                    Fate::Hits(_) => return true,
                    Fate::Ends => return false,
                }
            }

            false
        };

        assert!(hits(true, u32::MAX), "it gets there on what it was told");
        assert!(!hits(false, u32::MAX), "told nothing, it flies straight on");
        assert!(!hits(true, 1), "who turns away once it is no longer told is not there");
    }

    /// Farther off than its own seeker sees, it needs its jet to.
    #[test]
    fn finds_the_heat_of_a_reheat_from_farther() {
        let jet = Jet::new(Vec3::Y * 9_000.0, Quat::IDENTITY, 260.0);
        let is_guided_to = |meters: f32, throttle: f32, is_seen: bool| {
            let comes = Quat::from_rotation_y(PI);
            let target = Jet { throttle, ..Jet::new(jet.position + Vec3::NEG_Z * meters, comes, 260.0) };
            let mut missile =
                Missile::launch(1, MissileKind::ShortRange, Side::One, &jet, Hardpoint::Bay2, &SHORT_RANGE);
            missile.step(&target, is_seen, Ground::get(), Sky::Day, STEP);
            // Past its first turn, which only its jet leads
            missile.step(&target, is_seen, Ground::get(), Sky::Day, STEP);

            missile.is_guided
        };

        assert!(is_guided_to(9_000.0, 0.8, false) && !is_guided_to(15_000.0, 0.8, false));
        assert!(is_guided_to(15_000.0, 1.1, false) && is_guided_to(15_000.0, 0.8, true));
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
            let mut missile =
                Missile::launch(1, kind, Side::One, &shooter, Hardpoint::Bay2, kind_traits(kind));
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
