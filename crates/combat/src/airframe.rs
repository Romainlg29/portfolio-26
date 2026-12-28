//! What a jet is made of, and what is left of it. A hit goes where it strikes: through
//! the skin and into what lies behind it. A wing can break off, an engine stop, the
//! hydraulics run dry and the radar go blind, and the jet flies on by what it still has.
//! What burns and leaks after that is in `tanks.rs`.
//!
//! Places are in the jet's own frame, as the site's model has them: x to the right, y up,
//! and the nose towards -z.
use crate::jet::MAXIMUM_THROTTLE;
use crate::random::Random;
use glam::Vec3;

/// What holds the jet up, drives it and sees for it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Part {
    LeftWing,
    RightWing,
    LeftEngine,
    RightEngine,
    /// With the radar in it
    Nose,
}

pub const PARTS: usize = 5;

impl Part {
    pub const ALL: [Self; PARTS] =
        [Self::LeftWing, Self::RightWing, Self::LeftEngine, Self::RightEngine, Self::Nose];

    /// The damage that it takes to have it break off or stop. A round does some 14.
    fn toughness(self) -> f32 {
        match self {
            Self::LeftWing | Self::RightWing => 62.0,
            Self::LeftEngine | Self::RightEngine => 34.0,
            Self::Nose => 27.0,
        }
    }
}

/// What moves, or lies inside.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum System {
    LeftElevon,
    RightElevon,
    /// The split rudders at the wings' tips, as this jet has no fin
    Rudders,
    LeftTank,
    RightTank,
    BodyTank,
    Hydraulics,
    /// The flight computers, and what reads the radar
    Avionics,
    Pilot,
}

pub const SYSTEMS: usize = 9;

impl System {
    pub const ALL: [Self; SYSTEMS] = [
        Self::LeftElevon,
        Self::RightElevon,
        Self::Rudders,
        Self::LeftTank,
        Self::RightTank,
        Self::BodyTank,
        Self::Hydraulics,
        Self::Avionics,
        Self::Pilot,
    ];

    fn toughness(self) -> f32 {
        match self {
            Self::LeftElevon | Self::RightElevon => 26.0,
            Self::Rudders => 45.0,
            Self::LeftTank | Self::RightTank => 40.0,
            Self::BodyTank => 60.0,
            Self::Hydraulics | Self::Avionics => 24.0,
            Self::Pilot => 14.0,
        }
    }
}

/// Whose a volume is.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Piece {
    /// Holds the rest together
    Fuselage,
    Part(Part),
    System(System),
}

/// An ellipsoid that fills some of the jet: whose it is, its middle, and how far it
/// reaches each way, in metres.
struct Volume {
    piece: Piece,
    middle: Vec3,
    reach: Vec3,
}

const fn volume(piece: Piece, middle: [f32; 3], reach: [f32; 3]) -> Volume {
    Volume { piece, middle: Vec3::from_array(middle), reach: Vec3::from_array(reach) }
}

/// The jet, roughly: 15 m long and 11 m across.
const VOLUMES: [Volume; 19] = [
    volume(Piece::Fuselage, [0.0, 0.1, -1.5], [1.25, 1.0, 6.0]),
    volume(Piece::Part(Part::Nose), [0.0, 0.0, -7.1], [0.55, 0.5, 1.3]),
    volume(Piece::Part(Part::LeftEngine), [-0.75, 0.0, 5.0], [0.65, 0.65, 2.6]),
    volume(Piece::Part(Part::RightEngine), [0.75, 0.0, 5.0], [0.65, 0.65, 2.6]),
    volume(Piece::Part(Part::LeftWing), [-2.6, -0.1, 2.6], [1.7, 0.25, 3.2]),
    volume(Piece::Part(Part::LeftWing), [-4.4, -0.1, 4.0], [1.3, 0.18, 1.5]),
    volume(Piece::Part(Part::RightWing), [2.6, -0.1, 2.6], [1.7, 0.25, 3.2]),
    volume(Piece::Part(Part::RightWing), [4.4, -0.1, 4.0], [1.3, 0.18, 1.5]),
    volume(Piece::System(System::LeftElevon), [-3.2, -0.1, 5.75], [1.9, 0.16, 0.77]),
    volume(Piece::System(System::RightElevon), [3.2, -0.1, 5.75], [1.9, 0.16, 0.77]),
    volume(Piece::System(System::Rudders), [-5.65, -0.15, 6.2], [0.8, 0.12, 0.75]),
    volume(Piece::System(System::Rudders), [5.65, -0.15, 6.2], [0.8, 0.12, 0.75]),
    volume(Piece::System(System::LeftTank), [-2.5, -0.1, 2.4], [1.1, 0.2, 1.8]),
    volume(Piece::System(System::RightTank), [2.5, -0.1, 2.4], [1.1, 0.2, 1.8]),
    volume(Piece::System(System::BodyTank), [0.0, 0.1, -0.5], [0.95, 0.7, 2.4]),
    volume(Piece::System(System::Hydraulics), [0.0, -0.4, 3.0], [0.6, 0.3, 1.4]),
    volume(Piece::System(System::Avionics), [0.0, 0.0, -5.6], [0.5, 0.4, 0.9]),
    volume(Piece::System(System::Pilot), [0.0, 0.75, -4.4], [0.4, 0.5, 0.6]),
    // The spine behind the canopy
    volume(Piece::Fuselage, [0.0, 0.9, -1.5], [0.5, 0.6, 3.0]),
];

impl Volume {
    /// How far along a line it goes in, if it does. `along` is a unit long.
    fn entry(&self, from: Vec3, along: Vec3) -> Option<f32> {
        // Squeezed until the ellipsoid is a ball of radius one
        let (from, along) = ((from - self.middle) / self.reach, along / self.reach);
        let (square, half, rest) = (along.length_squared(), from.dot(along), from.length_squared() - 1.0);
        let within = half * half - square * rest;

        (within >= 0.0).then(|| (-half - within.sqrt()) / square)
    }

    /// About how far a place is from its skin, metres.
    fn gap(&self, place: Vec3) -> f32 {
        let away = place - self.middle;
        let share = (away / self.reach).length();

        if share <= 1.0 { 0.0 } else { away.length() * (1.0 - 1.0 / share) }
    }
}

/// How far a round and its splinters go on inside, and what each thing that they go
/// through leaves of them. An engine leaves next to nothing.
const PIERCES_METERS: f32 = 3.0;
const LEFT_BEHIND_SKIN: f32 = 0.65;
const LEFT_BEHIND_ENGINE: f32 = 0.2;
/// What each thing in between leaves of a warhead's fragments.
const LEFT_IN_COVER: f32 = 0.6;
/// How much luck there is in where the fragments of a warhead go, each way.
const FRAGMENT_LUCK: f32 = 0.35;
/// What is left of a part under this holds nothing any more.
const LEAST_WHOLENESS: f32 = 0.01;
/// Of a strike on the outside, what the whole jet feels of it.
const FUSELAGE_HULL_SHARE: f32 = 1.0;
const PART_HULL_SHARE: f32 = 0.35;

/// Of its lift, what a wing has once it broke off outside of its root.
const STUMP_LIFT: f32 = 0.5;
/// Of its lift, what holes take from a wing that is about to break.
const HOLED_LIFT_LOSS: f32 = 0.3;
/// What an elevon that is gone does to the balance, as a share of a wing's lift.
const ELEVON_LIFT: f32 = 0.12;
/// Of its force on a roll, what is left with the outer elevon gone, and what holes in the
/// wing take.
const STUMP_ROLL: f32 = 0.3;
const HOLED_ROLL_LOSS: f32 = 0.35;
/// Of the load that it may pull, what the computer keeps from a wing that is broken, and
/// what a pilot who bleeds no longer stands.
const WEAK_WING_LOAD_LOSS: f32 = 0.45;
const WOUNDED_LOAD_LOSS: f32 = 0.4;
/// Of how fast it pitches and how soon it answers, what each of these takes.
const WEAK_WING_PITCH_LOSS: f32 = 0.4;
const NOSE_PITCH_LOSS: f32 = 0.15;
const ELEVON_PITCH_LOSS: f32 = 0.6;
const AVIONICS_PITCH_LOSS: f32 = 0.25;
/// Of all that moves the surfaces, what is left once the hydraulics are dry: a small
/// pump of its own, which is just enough to go home by.
const DRY_AUTHORITY: f32 = 0.22;
/// Of what keeps the nose into the wind, what is left without the rudders.
const RUDDERLESS_YAW: f32 = 0.2;
/// Of its thrust, what an engine about to stop has lost.
const HOLED_THRUST_LOSS: f32 = 0.4;
/// Under this an engine lights no reheat.
const REHEAT_WHOLENESS: f32 = 0.5;
/// Of how far it sees, what holes in the nose take from the radar and from the infrared
/// camera, and what weak avionics take from whatever they read.
const HOLED_RADAR_LOSS: f32 = 0.65;
const HOLED_INFRARED_LOSS: f32 = 0.5;
const WEAK_READING_LOSS: f32 = 0.4;
/// Of what the infrared camera sees, what the seekers of the missiles do.
const SEEKERS_SHARE: f32 = 0.2;
/// The load that a wing bears which is about to break, how much more one does with
/// hardly a hole, and what each g past that takes from it each second.
const HOLED_WING_BEARS: f32 = 5.5;
const WHOLENESS_BEARS: f32 = 7.5;
/// One without a hole: more than the pilot can ask for, but a jet out of control may.
const WHOLE_WING_BEARS: f32 = 16.0;
const TEARS_PER_SECOND: f32 = 0.25;
/// What each part that is torn open adds to the drag, and each surface.
const TORN_DRAG: f32 = 0.022;
const TORN_SURFACE_DRAG: f32 = 0.008;

/// How whole each part and each system is, from 1 to 0, in the order of `Part::ALL` and
/// of `System::ALL`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Airframe(pub [f32; PARTS], pub [f32; SYSTEMS]);

impl Default for Airframe {
    fn default() -> Self {
        Self([1.0; PARTS], [1.0; SYSTEMS])
    }
}

/// What a round or a missile did, besides what it wore.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Strike {
    /// Where on the jet
    pub place: Vec3,
    /// What the whole jet feels of it
    pub hull_damage: f32,
}

impl Airframe {
    pub fn of(&self, part: Part) -> f32 {
        self.0[part as usize]
    }

    pub fn of_system(&self, system: System) -> f32 {
        self.1[system as usize]
    }

    pub fn has_lost(&self, part: Part) -> bool {
        self.of(part) <= 0.0
    }

    /// Takes a round that flies by from one place towards another. It may well go through
    /// just over a wing, and strike nothing.
    pub fn shoot(&mut self, from: Vec3, to: Vec3, damage: f32) -> Option<Strike> {
        let along = (to - from).normalize_or(Vec3::NEG_Z);
        let mut pierced: Vec<(f32, Piece)> = VOLUMES
            .iter()
            .filter(|volume| self.is_there(volume))
            .filter_map(|volume| Some((volume.entry(from, along)?, volume.piece)))
            .collect();
        pierced.sort_by(|one, two| one.0.total_cmp(&two.0));

        let skin = pierced.first()?.0;
        let mut left = damage;
        let mut hull_damage = 0.0;

        for (meters, piece) in pierced {
            if meters - skin > PIERCES_METERS {
                break;
            }

            hull_damage += self.wear(piece, left);
            left *= match piece {
                Piece::Part(Part::LeftEngine | Part::RightEngine) => LEFT_BEHIND_ENGINE,
                _ => LEFT_BEHIND_SKIN,
            };
        }

        Some(Strike { place: from + along * skin, hull_damage })
    }

    /// Takes the fragments of a warhead that goes off somewhere near: more on what is
    /// nearer, less on what something else covers, and nothing beyond `lethal_meters`.
    pub fn blast(&mut self, at: Vec3, damage: f32, lethal_meters: f32, random: &mut Random) -> Strike {
        let whole = *self;
        let mut place = Vec3::ZERO;
        let mut nearest = f32::MAX;
        let mut hull_damage = 0.0;

        for volume in VOLUMES.iter().filter(|volume| whole.is_there(volume)) {
            let gap = volume.gap(at);
            let luck = 1.0 + random.either_way() * FRAGMENT_LUCK;

            if gap < nearest {
                nearest = gap;
                place = volume.middle;
            }
            if gap >= lethal_meters {
                continue;
            }

            // The farther they are, the more thinly the fragments are spread
            let near = 1.0 - gap / lethal_meters;
            let cover = whole.cover(at, volume);

            hull_damage += self.wear(volume.piece, damage * near * near * cover * luck);
        }

        Strike { place, hull_damage }
    }

    /// What gets to a volume of what goes off at a place, through all that lies between.
    fn cover(&self, at: Vec3, covered: &Volume) -> f32 {
        let way = covered.middle - at;
        let along = way.normalize_or(Vec3::NEG_Z);
        let end = covered.entry(at, along).unwrap_or_else(|| way.length());

        VOLUMES
            .iter()
            .filter(|volume| volume.piece != covered.piece && self.is_there(volume))
            .filter(|volume| volume.entry(at, along).is_some_and(|meters| (0.0..end).contains(&meters)))
            .fold(1.0, |left, _| left * LEFT_IN_COVER)
    }

    /// Nothing strikes what has fallen off. What stopped is still in the way.
    fn is_there(&self, volume: &Volume) -> bool {
        use System::{LeftElevon, LeftTank, RightElevon, RightTank, Rudders};

        match volume.piece {
            Piece::System(Rudders) => {
                !self.has_lost(if volume.middle.x < 0.0 { Part::LeftWing } else { Part::RightWing })
            }
            Piece::Part(wing @ (Part::LeftWing | Part::RightWing)) => !self.has_lost(wing),
            Piece::System(LeftElevon | LeftTank) => !self.has_lost(Part::LeftWing),
            Piece::System(RightElevon | RightTank) => !self.has_lost(Part::RightWing),
            _ => true,
        }
    }

    /// Returns what the whole jet feels of it.
    fn wear(&mut self, piece: Piece, damage: f32) -> f32 {
        match piece {
            Piece::Fuselage => damage * FUSELAGE_HULL_SHARE,
            Piece::Part(part) => {
                self.wear_part(part, damage / part.toughness());

                damage * PART_HULL_SHARE
            }
            Piece::System(system) => {
                self.wear_system(system, damage / system.toughness());

                0.0
            }
        }
    }

    /// Takes a share of a part away.
    pub(crate) fn wear_part(&mut self, part: Part, share: f32) {
        let left = less(self.of(part), share);
        self.0[part as usize] = left;

        // The tank in it is torn open, and most of the elevon goes along
        if left == 0.0 {
            match part {
                Part::LeftWing => self.lose_with_wing(System::LeftTank, System::LeftElevon),
                Part::RightWing => self.lose_with_wing(System::RightTank, System::RightElevon),
                _ => {}
            }
        }
    }

    fn lose_with_wing(&mut self, tank: System, elevon: System) {
        self.1[tank as usize] = 0.0;
        self.1[elevon as usize] = self.of_system(elevon).min(STUMP_ROLL);
        // One of the two is at that wing's tip
        self.wear_system(System::Rudders, 0.5);
    }

    pub(crate) fn wear_system(&mut self, system: System, share: f32) {
        self.1[system as usize] = less(self.of_system(system), share);
    }

    /// Nothing flies on two stumps, nor with nobody at the stick.
    pub fn can_fly(&self) -> bool {
        !(self.has_lost(Part::LeftWing) && self.has_lost(Part::RightWing))
            && self.of_system(System::Pilot) > 0.0
    }

    pub fn has_radar(&self) -> bool {
        !self.has_lost(Part::Nose) && self.of_system(System::Avionics) > 0.0
    }

    /// Of how far a whole radar sees, what is left. Nothing, once it is broken.
    pub fn radar_share(&self) -> f32 {
        if !self.has_radar() {
            return 0.0;
        }

        (1.0 - HOLED_RADAR_LOSS * (1.0 - self.of(Part::Nose)))
            * (1.0 - WEAK_READING_LOSS * (1.0 - self.of_system(System::Avionics)))
    }

    /// The same for the infrared camera, which looks out of the nose. Without it the
    /// missiles' own seekers still find what is hot and near.
    pub fn infrared_share(&self) -> f32 {
        if self.has_lost(Part::Nose) {
            SEEKERS_SHARE
        } else {
            1.0 - HOLED_INFRARED_LOSS * (1.0 - self.of(Part::Nose))
        }
    }

    /// The same for the cameras all round, which only the avionics can read.
    pub fn cameras_share(&self) -> f32 {
        let avionics = self.of_system(System::Avionics);

        if avionics > 0.0 { 1.0 - WEAK_READING_LOSS * (1.0 - avionics) } else { 0.0 }
    }

    /// A wing with holes bears less than a whole one: a pull past that tears it on, a step
    /// at a time. The computer never asks for so much, but a pilot without its limiter does.
    pub fn strain(&mut self, load_factor: f32, seconds: f32) {
        for wing in [Part::LeftWing, Part::RightWing] {
            let left = self.of(wing);

            if left <= 0.0 {
                continue;
            }

            let bears = if left < 1.0 { HOLED_WING_BEARS + WHOLENESS_BEARS * left } else { WHOLE_WING_BEARS };
            let past = load_factor.abs() - bears;

            if past > 0.0 {
                self.wear_part(wing, past * TEARS_PER_SECOND * seconds);
            }
        }
    }

    /// Whether a wing broke off, whose stump a radar sees well.
    pub fn is_torn(&self) -> bool {
        self.has_lost(Part::LeftWing) || self.has_lost(Part::RightWing)
    }

    /// Of all its lift, what the wings still have.
    pub fn lift_share(&self) -> f32 {
        (self.wing_lift(Part::LeftWing) + self.wing_lift(Part::RightWing)) / 2.0
    }

    /// How much more the left wing carries than the right one, which rolls the jet right.
    pub fn lean(&self) -> f32 {
        let of = |wing, elevon| {
            // On a stump it is of no weight any more
            let elevon = if self.has_lost(wing) { 1.0 } else { self.of_system(elevon) };

            self.wing_lift(wing) - ELEVON_LIFT * (1.0 - elevon)
        };

        of(Part::LeftWing, System::LeftElevon) - of(Part::RightWing, System::RightElevon)
    }

    fn wing_lift(&self, wing: Part) -> f32 {
        if self.has_lost(wing) { STUMP_LIFT } else { 1.0 - HOLED_LIFT_LOSS * (1.0 - self.of(wing)) }
    }

    /// Of all their force, what the hydraulics still give the surfaces.
    fn authority(&self) -> f32 {
        DRY_AUTHORITY + (1.0 - DRY_AUTHORITY) * self.of_system(System::Hydraulics)
    }

    /// Of its force on a roll, what the elevons still have.
    pub fn roll_share(&self) -> f32 {
        let of = |wing: Part, elevon: System| {
            let holed =
                if self.has_lost(wing) { STUMP_ROLL } else { 1.0 - HOLED_ROLL_LOSS * (1.0 - self.of(wing)) };

            holed.min(self.of_system(elevon))
        };
        let elevons = of(Part::LeftWing, System::LeftElevon) + of(Part::RightWing, System::RightElevon);

        // The canards and the rudder still roll it a little
        (elevons / 2.0).max(0.15) * self.authority()
    }

    /// Of the load that a whole jet may pull, what the computer still allows.
    pub fn load_share(&self) -> f32 {
        let weaker = self.of(Part::LeftWing).min(self.of(Part::RightWing));

        (1.0 - WEAK_WING_LOAD_LOSS * (1.0 - weaker))
            * (1.0 - WOUNDED_LOAD_LOSS * (1.0 - self.of_system(System::Pilot)))
            * (0.5 + 0.5 * self.authority())
    }

    /// Of how fast a whole jet pitches and answers the stick, what is left.
    pub fn pitch_share(&self) -> f32 {
        let weaker = self.of(Part::LeftWing).min(self.of(Part::RightWing));
        // What the wing took along counts as the wing's
        let elevon = |wing, elevon| if self.has_lost(wing) { 1.0 } else { self.of_system(elevon) };
        let elevons =
            (elevon(Part::LeftWing, System::LeftElevon) + elevon(Part::RightWing, System::RightElevon)) / 2.0;
        let left = 1.0
            - WEAK_WING_PITCH_LOSS * (1.0 - weaker)
            - NOSE_PITCH_LOSS * (1.0 - self.of(Part::Nose))
            - ELEVON_PITCH_LOSS * (1.0 - elevons)
            - AVIONICS_PITCH_LOSS * (1.0 - self.of_system(System::Avionics));

        left.max(0.1) * self.authority()
    }

    /// Of what turns the nose into the wind, and of the pedals, what the rudders still have.
    pub fn yaw_share(&self) -> f32 {
        RUDDERLESS_YAW + (1.0 - RUDDERLESS_YAW) * self.of_system(System::Rudders)
    }

    /// How much of the rudders is gone.
    pub fn rudder_loss(&self) -> f32 {
        1.0 - self.of_system(System::Rudders)
    }

    /// Of what turns a whole jet about its right, its up and its back, what is left.
    pub fn turning_shares(&self) -> Vec3 {
        Vec3::new(self.pitch_share(), self.yaw_share() * self.authority(), self.roll_share())
    }

    /// Of its thrust, what one engine still has.
    pub fn thrust_share(&self, engine: Part) -> f32 {
        if self.has_lost(engine) { 0.0 } else { 1.0 - HOLED_THRUST_LOSS * (1.0 - self.of(engine)) }
    }

    /// The most that one engine makes of the lever.
    pub fn most_throttle(&self, engine: Part) -> f32 {
        if self.of(engine) > REHEAT_WHOLENESS { MAXIMUM_THROTTLE } else { 1.0 }
    }

    pub fn has_reheat(&self) -> bool {
        [Part::LeftEngine, Part::RightEngine].into_iter().any(|engine| self.most_throttle(engine) > 1.0)
    }

    pub fn torn_drag(&self) -> f32 {
        let surfaces = [System::LeftElevon, System::RightElevon, System::Rudders];
        let parts = self.0.iter().map(|wholeness| 1.0 - wholeness).sum::<f32>();

        TORN_DRAG * parts
            + TORN_SURFACE_DRAG * surfaces.map(|surface| 1.0 - self.of_system(surface)).iter().sum::<f32>()
    }
}

/// What is left once a share is taken away.
fn less(wholeness: f32, share: f32) -> f32 {
    let left = wholeness - share;

    if left < LEAST_WHOLENESS { 0.0 } else { left }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROUND: f32 = 14.0;

    fn shoot(airframe: &mut Airframe, from: [f32; 3], to: [f32; 3]) -> Option<Strike> {
        airframe.shoot(from.into(), to.into(), ROUND)
    }

    /// What one round wears, named, from the first that it strikes in either list.
    fn worn(from: [f32; 3], to: [f32; 3]) -> (Vec<Part>, Vec<System>) {
        let mut airframe = Airframe::default();
        shoot(&mut airframe, from, to);

        (
            Part::ALL.into_iter().filter(|part| airframe.of(*part) < 1.0).collect(),
            System::ALL.into_iter().filter(|system| airframe.of_system(*system) < 1.0).collect(),
        )
    }

    #[test]
    fn a_round_strikes_what_lies_in_its_way() {
        let behind = |x: f32, y: f32| worn([x, y, 20.0], [x, y, 0.0]);

        assert_eq!(behind(0.75, 0.0), (vec![Part::RightEngine], vec![]), "the engine stops it");
        assert_eq!(behind(-4.8, -0.1), (vec![Part::LeftWing], vec![System::LeftElevon]));
        assert_eq!(behind(5.6, -0.15).1, [System::Rudders]);
        assert_eq!(behind(0.0, 2.5), (vec![], vec![]), "it has no fin");

        let head_on = worn([0.0, 0.0, -20.0], [0.0, 0.0, 0.0]);
        assert_eq!(head_on, (vec![Part::Nose], vec![System::Avionics]));

        let above = |x: f32, z: f32| worn([x, 9.0, z], [x, 0.0, z]);
        assert_eq!(above(0.0, -4.4).1, [System::Pilot]);
        assert_eq!(above(0.0, 0.0).1, [System::BodyTank]);
        assert_eq!(above(2.5, 2.4), (vec![Part::RightWing], vec![System::RightTank]));
    }

    #[test]
    fn a_round_that_passes_beside_strikes_nothing() {
        let mut airframe = Airframe::default();

        for from in [[3.0, 1.5, 20.0], [0.0, -1.5, 20.0], [-6.5, 0.0, 20.0]] {
            let [x, y, _] = from;
            assert_eq!(shoot(&mut airframe, from, [x, y, 0.0]), None, "{from:?}");
        }

        assert_eq!(airframe, Airframe::default());
    }

    #[test]
    fn a_few_rounds_do_heavy_damage() {
        let mut airframe = Airframe::default();
        (0..3).for_each(|_| _ = shoot(&mut airframe, [0.75, 0.0, 20.0], [0.75, 0.0, 0.0]));
        assert!(airframe.has_lost(Part::RightEngine), "three stop an engine: {airframe:?}");

        let mut airframe = Airframe::default();
        (0..5).for_each(|_| _ = shoot(&mut airframe, [-3.0, 9.0, 3.0], [-3.0, 0.0, 3.0]));
        assert!(airframe.has_lost(Part::LeftWing), "five break a wing: {airframe:?}");
        assert!(airframe.can_fly() && airframe.is_torn());

        let mut airframe = Airframe::default();
        (0..2).for_each(|_| _ = shoot(&mut airframe, [0.0, 9.0, -4.4], [0.0, 0.0, -4.4]));
        assert!(!airframe.can_fly(), "two in the cockpit: {airframe:?}");
    }

    #[test]
    fn sensors_grow_short_sighted_before_they_go_blind() {
        let with = |nose: f32, avionics: f32| {
            let mut airframe = Airframe::default();
            airframe.wear_part(Part::Nose, 1.0 - nose);
            airframe.wear_system(System::Avionics, 1.0 - avionics);

            [airframe.radar_share(), airframe.infrared_share(), airframe.cameras_share()]
        };

        assert_eq!(with(1.0, 1.0), [1.0; 3]);
        let [radar, infrared, cameras] = with(0.4, 1.0);
        assert!((0.5..0.8).contains(&radar) && (0.6..0.9).contains(&infrared) && cameras == 1.0);
        let [radar, infrared, cameras] = with(1.0, 0.0);
        assert_eq!([radar, cameras], [0.0; 2], "nobody reads them");
        assert_eq!(infrared, 1.0);
        let [radar, infrared, _] = with(0.0, 1.0);
        assert!(radar == 0.0 && infrared > 0.0, "the missiles still see by themselves");
    }

    #[test]
    fn a_holed_wing_breaks_under_a_load_that_a_whole_one_bears() {
        let after = |wholeness: f32, load_factor: f32| {
            let mut airframe = Airframe::default();
            airframe.wear_part(Part::LeftWing, 1.0 - wholeness);
            (0..180).for_each(|_| airframe.strain(load_factor, 1.0 / 60.0));

            airframe.of(Part::LeftWing)
        };

        assert_eq!(after(1.0, 15.5), 1.0);
        assert_eq!(after(0.5, 11.0), 0.0);

        // What the computer still allows never tears it, however little of it is left
        for step in 1..20 {
            let mut airframe = Airframe::default();
            airframe.wear_part(Part::LeftWing, step as f32 / 20.0);
            let before = airframe;
            airframe.strain(9.0 * airframe.load_share(), 1.0);
            assert_eq!(airframe, before);
        }
    }

    #[test]
    fn what_broke_off_is_not_struck_again() {
        let mut airframe = Airframe::default();
        airframe.wear_part(Part::LeftWing, 1.0);
        assert_eq!(airframe.of_system(System::LeftTank), 0.0, "its tank is open");
        assert_eq!(shoot(&mut airframe, [-4.8, 9.0, 4.0], [-4.8, 0.0, 4.0]), None);
    }

    #[test]
    fn a_blast_breaks_what_is_near_and_spares_what_is_covered() {
        let mut airframe = Airframe::default();
        let strike = airframe.blast(Vec3::new(-7.0, 0.0, 4.0), 150.0, 9.0, &mut Random::new(1));
        assert!(strike.place.x < -2.0, "{strike:?}");
        assert!(airframe.has_lost(Part::LeftWing), "{airframe:?}");
        assert!(airframe.of(Part::RightWing) > 0.8 && airframe.of(Part::Nose) > 0.9, "{airframe:?}");
        assert!(airframe.of(Part::RightEngine) > airframe.of(Part::LeftEngine), "{airframe:?}");

        let mut airframe = Airframe::default();
        let far = airframe.blast(Vec3::Y * 15.0, 150.0, 9.0, &mut Random::new(1));
        assert_eq!((airframe, far.hull_damage), (Airframe::default(), 0.0));
    }

    #[test]
    fn a_warhead_beside_the_jet_ends_it() {
        for seed in 0..20 {
            let mut airframe = Airframe::default();
            let strike = airframe.blast(Vec3::new(0.0, -1.8, 0.0), 150.0, 9.0, &mut Random::new(seed));
            assert!(strike.hull_damage >= 100.0 || !airframe.can_fly(), "{seed}: {strike:?} {airframe:?}");
        }
    }

    #[test]
    fn each_thing_that_breaks_is_felt_where_it_matters() {
        let without = |system: System| {
            let mut airframe = Airframe::default();
            airframe.wear_system(system, 1.0);

            airframe
        };

        let dry = without(System::Hydraulics);
        assert!(dry.roll_share() < 0.3 && dry.pitch_share() < 0.3, "{dry:?}");
        assert!(without(System::LeftElevon).lean() < 0.0 && without(System::RightElevon).lean() > 0.0);
        assert!(without(System::LeftElevon).roll_share() < 0.6);
        assert!(without(System::Rudders).yaw_share() < 0.3);
        assert!(!without(System::Avionics).has_radar());

        for tank in [System::LeftTank, System::RightTank, System::BodyTank] {
            let holed = without(tank);
            let shares = [holed.roll_share(), holed.pitch_share(), holed.load_share(), holed.lift_share()];
            assert!(shares.iter().all(|share| *share > 0.99), "a tank only leaks: {shares:?}");
            assert_eq!(holed.torn_drag(), 0.0);
        }
    }
}
