//! What a jet is made of, and what is left of it. A hit goes where it strikes: a wing
//! can break off, an engine stop and the radar go blind, and the jet flies on by what
//! it still has.
//!
//! Places are in the jet's own frame, as the site's model has them.
use crate::jet::MAXIMUM_THROTTLE;
use glam::Vec3;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Part {
    LeftWing,
    RightWing,
    LeftEngine,
    RightEngine,
    /// With the radar in it
    Nose,
}

impl Part {
    pub const ALL: [Self; PARTS] =
        [Self::LeftWing, Self::RightWing, Self::LeftEngine, Self::RightEngine, Self::Nose];

    /// The damage that it takes to have it break off or stop.
    fn toughness(self) -> f32 {
        match self {
            Self::LeftWing | Self::RightWing => 36.0,
            Self::LeftEngine | Self::RightEngine => 34.0,
            Self::Nose => 27.0,
        }
    }

    /// How much of a round that strikes it the whole jet feels.
    fn hull_share(self) -> f32 {
        match self {
            Self::LeftWing | Self::RightWing => 0.5,
            Self::LeftEngine | Self::RightEngine => 0.7,
            Self::Nose => 0.8,
        }
    }
}

pub const PARTS: usize = 5;

/// A ball that fills some of the jet: whose it is, where, and its radius in metres.
type Ball = (Option<Part>, Vec3, f32);

/// The jet, roughly. What is of no part is the fuselage, which holds the rest together.
const BALLS: [Ball; 15] = [
    (Some(Part::LeftWing), Vec3::new(-3.3, 0.0, 1.8), 1.4),
    (Some(Part::LeftWing), Vec3::new(-3.6, -0.1, 4.6), 1.6),
    (Some(Part::LeftWing), Vec3::new(-5.6, -0.2, 5.2), 1.2),
    (Some(Part::RightWing), Vec3::new(3.3, 0.0, 1.8), 1.4),
    (Some(Part::RightWing), Vec3::new(3.6, -0.1, 4.6), 1.6),
    (Some(Part::RightWing), Vec3::new(5.6, -0.2, 5.2), 1.2),
    (Some(Part::LeftEngine), Vec3::new(-0.75, 0.0, 6.0), 0.9),
    (Some(Part::LeftEngine), Vec3::new(-0.75, 0.0, 4.0), 0.9),
    (Some(Part::RightEngine), Vec3::new(0.75, 0.0, 6.0), 0.9),
    (Some(Part::RightEngine), Vec3::new(0.75, 0.0, 4.0), 0.9),
    (Some(Part::Nose), Vec3::new(0.0, 0.0, -8.0), 0.8),
    (Some(Part::Nose), Vec3::new(0.0, 0.0, -6.6), 0.9),
    (None, Vec3::new(0.0, 0.1, -4.2), 1.2),
    (None, Vec3::new(0.0, 0.1, -1.8), 1.6),
    (None, Vec3::new(0.0, 0.0, 1.0), 1.6),
];

/// From this far off, a missile's blast no longer breaks a part.
const BLAST_METERS: f32 = 6.0;
/// What is left of a part under this holds nothing any more.
const LEAST_WHOLENESS: f32 = 0.01;

/// Of its lift, what a wing has once it broke off outside of its root.
const STUMP_LIFT: f32 = 0.5;
/// Of its lift, what holes take from a wing that is about to break.
const HOLED_LIFT_LOSS: f32 = 0.3;
/// Of its force on a roll, what is left with the outer elevon gone, and what holes take.
const STUMP_ROLL: f32 = 0.3;
const HOLED_ROLL_LOSS: f32 = 0.35;
/// Of the load that it may pull, what the computer keeps from a wing that is broken.
const WEAK_WING_LOAD_LOSS: f32 = 0.45;
/// Of how fast it pitches and how soon it answers, what a broken wing and nose take.
const WEAK_WING_PITCH_LOSS: f32 = 0.4;
const NOSE_PITCH_LOSS: f32 = 0.15;
/// Of its thrust, what an engine about to stop has lost.
const HOLED_THRUST_LOSS: f32 = 0.4;
/// Under this an engine lights no reheat.
const REHEAT_WHOLENESS: f32 = 0.5;
/// What each part that is torn open adds to the drag.
const TORN_DRAG: f32 = 0.022;

/// How whole each part is, from 1 to 0, in the order of `Part::ALL`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Airframe(pub [f32; PARTS]);

impl Default for Airframe {
    fn default() -> Self {
        Self([1.0; PARTS])
    }
}

/// What a round or a missile did.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Strike {
    /// None for the fuselage
    pub part: Option<Part>,
    /// What the whole jet feels of it
    pub hull_damage: f32,
}

impl Airframe {
    pub fn of(&self, part: Part) -> f32 {
        self.0[part as usize]
    }

    pub fn has_lost(&self, part: Part) -> bool {
        self.of(part) <= 0.0
    }

    /// Takes a round that goes by the jet's middle from one place to another.
    pub fn shoot(&mut self, from: Vec3, to: Vec3, damage: f32) -> Strike {
        let along = (to - from).normalize_or(Vec3::NEG_Z);
        // How far beside the ball it goes, and how far along its way that is
        let pass = |(_, place, radius): &Ball| {
            let away = *place - from;
            let meters = away.dot(along);

            ((away - along * meters).length() - radius, meters)
        };
        let is_there = |(part, ..): &&Ball| part.is_none_or(|part| !self.has_lost(part));
        let first = BALLS
            .iter()
            .filter(is_there)
            .filter(|ball| pass(ball).0 <= 0.0)
            .min_by(|one, two| pass(one).1.total_cmp(&pass(two).1));
        let struck = first
            .or_else(|| BALLS.iter().filter(is_there).min_by(|one, two| pass(one).0.total_cmp(&pass(two).0)));

        match struck.and_then(|(part, ..)| *part) {
            Some(part) => {
                self.wear(part, damage);

                Strike { part: Some(part), hull_damage: damage * part.hull_share() }
            }
            None => Strike { part: None, hull_damage: damage },
        }
    }

    /// Takes a missile that goes off somewhere near the jet: more on what is nearer.
    pub fn blast(&mut self, at: Vec3, damage: f32) -> Strike {
        let gap = |(_, place, radius): &Ball| (place.distance(at) - radius).max(0.0);
        let nearest = BALLS.iter().min_by(|one, two| gap(one).total_cmp(&gap(two)));

        for part in Part::ALL {
            let meters =
                BALLS.iter().filter(|ball| ball.0 == Some(part)).map(gap).fold(BLAST_METERS, f32::min);

            self.wear(part, damage * (1.0 - meters / BLAST_METERS));
        }

        Strike { part: nearest.and_then(|(part, ..)| *part), hull_damage: damage }
    }

    fn wear(&mut self, part: Part, damage: f32) {
        let left = self.of(part) - damage / part.toughness();

        self.0[part as usize] = if left < LEAST_WHOLENESS { 0.0 } else { left };
    }

    /// Nothing flies on two stumps.
    pub fn can_fly(&self) -> bool {
        !(self.has_lost(Part::LeftWing) && self.has_lost(Part::RightWing))
    }

    pub fn has_radar(&self) -> bool {
        !self.has_lost(Part::Nose)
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
        self.wing_lift(Part::LeftWing) - self.wing_lift(Part::RightWing)
    }

    fn wing_lift(&self, wing: Part) -> f32 {
        if self.has_lost(wing) { STUMP_LIFT } else { 1.0 - HOLED_LIFT_LOSS * (1.0 - self.of(wing)) }
    }

    /// Of its force on a roll, what the elevons still have.
    pub fn roll_share(&self) -> f32 {
        let of = |wing: Part| {
            if self.has_lost(wing) { STUMP_ROLL } else { 1.0 - HOLED_ROLL_LOSS * (1.0 - self.of(wing)) }
        };

        (of(Part::LeftWing) + of(Part::RightWing)) / 2.0
    }

    /// Of the load that a whole jet may pull, what the computer still allows.
    pub fn load_share(&self) -> f32 {
        let weaker = self.of(Part::LeftWing).min(self.of(Part::RightWing));

        1.0 - WEAK_WING_LOAD_LOSS * (1.0 - weaker)
    }

    /// Of how fast a whole jet pitches and answers the stick, what is left.
    pub fn pitch_share(&self) -> f32 {
        let weaker = self.of(Part::LeftWing).min(self.of(Part::RightWing));

        1.0 - WEAK_WING_PITCH_LOSS * (1.0 - weaker) - NOSE_PITCH_LOSS * (1.0 - self.of(Part::Nose))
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
        TORN_DRAG * self.0.iter().map(|wholeness| 1.0 - wholeness).sum::<f32>()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A round from behind, so far beside the middle.
    fn from_behind(airframe: &mut Airframe, x: f32) -> Strike {
        airframe.shoot(Vec3::new(x, 0.0, 10.0), Vec3::new(x, 0.0, -10.0), 9.0)
    }

    #[test]
    fn a_round_strikes_what_it_meets_first() {
        let mut airframe = Airframe::default();
        assert_eq!(from_behind(&mut airframe, -5.0).part, Some(Part::LeftWing));
        assert_eq!(from_behind(&mut airframe, 5.0).part, Some(Part::RightWing));
        assert_eq!(from_behind(&mut airframe, 0.7).part, Some(Part::RightEngine));

        let head_on = airframe.shoot(Vec3::new(0.0, 0.0, -20.0), Vec3::Z, 9.0);
        assert_eq!(head_on.part, Some(Part::Nose));
        let from_above = airframe.shoot(Vec3::new(0.0, 9.0, -2.0), Vec3::new(0.0, -9.0, -2.0), 9.0);
        assert_eq!(from_above, Strike { part: None, hull_damage: 9.0 });
    }

    #[test]
    fn a_wing_breaks_off_and_is_not_struck_again() {
        let mut airframe = Airframe::default();
        let hull: f32 = (0..4).map(|_| from_behind(&mut airframe, -5.0).hull_damage).sum();
        assert!(airframe.has_lost(Part::LeftWing) && airframe.can_fly(), "{airframe:?}");
        assert!(hull < 25.0, "the jet itself goes on: {hull}");
        assert_ne!(from_behind(&mut airframe, -5.0).part, Some(Part::LeftWing));

        for _ in 0..4 {
            from_behind(&mut airframe, 5.0);
        }
        assert!(!airframe.can_fly());
    }

    #[test]
    fn a_blast_breaks_what_is_near() {
        let mut airframe = Airframe::default();
        let strike = airframe.blast(Vec3::new(-8.0, 0.0, 5.0), 55.0);
        assert_eq!(strike, Strike { part: Some(Part::LeftWing), hull_damage: 55.0 });
        assert!(airframe.has_lost(Part::LeftWing), "{airframe:?}");
        assert!(airframe.of(Part::RightWing) > 0.9 && airframe.of(Part::Nose) == 1.0, "{airframe:?}");
        assert!(airframe.of(Part::LeftEngine) > 0.0, "{airframe:?}");
    }
}
