//! What a jet is made of, and what is left of it. A wing can break off, an engine stop,
//! the hydraulics run dry and the radar go blind, and the jet flies on by what it still
//! has. How a hit gets there is in `strikes.rs`, what burns after it in `tanks.rs`, and
//! what runs dry or tears itself apart in `innards.rs`.
//!
//! Places are in the jet's own frame, as the site's model has them: x to the right, y up,
//! and the nose towards -z.
use crate::jet::MAXIMUM_THROTTLE;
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

    /// The damage that it takes to have it break off or stop. A round does some 28.
    pub(crate) fn toughness(self) -> f32 {
        match self {
            Self::LeftWing | Self::RightWing => 62.0,
            Self::LeftEngine | Self::RightEngine => 44.0,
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

    pub(crate) fn toughness(self) -> f32 {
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

/// What is left of a part under this holds nothing any more.
const LEAST_WHOLENESS: f32 = 0.01;
/// Of its lift, what a wing has once it broke off outside of its root.
const STUMP_LIFT: f32 = 0.5;
/// Of its lift, what holes take from a wing that is about to break.
const HOLED_LIFT_LOSS: f32 = 0.3;
/// How whole a wing is when its tip breaks away, and then a piece of its leading edge, and
/// what of its lift goes at once with each. The page shows them go: its `pieces.ts` has the
/// same numbers.
const TIP_GOES_AT: f32 = 0.65;
const TIP_LIFT: f32 = 0.05;
const EDGE_GOES_AT: f32 = 0.35;
const EDGE_LIFT: f32 = 0.05;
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
        if self.has_lost(wing) {
            return STUMP_LIFT;
        }

        let left = self.of(wing);
        let tip = if left <= TIP_GOES_AT { TIP_LIFT } else { 0.0 };
        let edge = if left <= EDGE_GOES_AT { EDGE_LIFT } else { 0.0 };

        1.0 - HOLED_LIFT_LOSS * (1.0 - left) - tip - edge
    }

    /// Of all their force, what the hydraulics still give the surfaces.
    pub fn authority(&self) -> f32 {
        DRY_AUTHORITY + (1.0 - DRY_AUTHORITY) * self.of_system(System::Hydraulics)
    }

    /// Of its force on a roll, what the elevons still have.
    pub fn roll_share(&self) -> f32 {
        let [left, right] = self.elevons();

        // The canards and the rudder still roll it a little
        ((left + right) / 2.0).max(0.15) * self.authority()
    }

    /// Of its force on a roll, what each elevon still has. One that is gone does nothing.
    fn elevons(&self) -> [f32; 2] {
        [(Part::LeftWing, System::LeftElevon), (Part::RightWing, System::RightElevon)].map(
            |(wing, elevon)| {
                let holed = if self.has_lost(wing) {
                    STUMP_ROLL
                } else {
                    1.0 - HOLED_ROLL_LOSS * (1.0 - self.of(wing))
                };

                holed.min(self.of_system(elevon))
            },
        )
    }

    /// How much more the right elevon does than the left one, as a share of what a whole pair
    /// does. They go the same way for a pull, and against each other for a roll: with one
    /// alone, the one brings some of the other.
    pub fn unpaired(&self) -> f32 {
        let [left, right] = self.elevons();

        (right - left) / 2.0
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

    #[test]
    fn a_wing_carries_less_at_once_as_its_tip_goes_and_then_its_edge() {
        let lean = |lost: f32| {
            let mut airframe = Airframe::default();
            airframe.wear_part(Part::RightWing, lost);

            airframe.lean()
        };

        for goes_at in [TIP_GOES_AT, EDGE_GOES_AT] {
            let lost = 1.0 - goes_at;

            assert!(lean(lost + 0.005) - lean(lost - 0.005) > 0.04, "at {goes_at}");
        }
        assert!(lean(0.2) - lean(0.19) < 0.01, "a hole alone is no step");
    }

    #[test]
    fn an_elevon_that_is_gone_does_nothing_and_leaves_the_other_one_unpaired() {
        let mut airframe = Airframe::default();
        assert_eq!(airframe.unpaired(), 0.0);

        airframe.wear_system(System::LeftElevon, 1.0);
        assert_eq!(airframe.elevons(), [0.0, 1.0]);
        assert_eq!(airframe.unpaired(), 0.5);

        airframe.wear_system(System::RightElevon, 1.0);
        assert_eq!(airframe.unpaired(), 0.0, "none is left to roll it");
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
