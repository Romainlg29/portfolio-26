//! Rings in the sky, to be flown through one after the other.
use super::moment::Moment;
use crate::ground::Ground;
use crate::view::rounded_vector;
use glam::Vec3;
use serde::Serialize;

const HIGHEST_METERS: f32 = 9_000.0;
/// A ring that was flown by so far comes back ahead of the jet.
const MISSED_METERS: f32 = 700.0;
/// At how many places the ground between two rings is looked at.
const WAY_SAMPLES: u8 = 8;
/// Of how high the rings are over it, how high the way between them is at least.
const WAY_CLEARANCE: f32 = 0.6;
/// The page is a few steps ahead of the word it goes by, and so is the ring it draws.
const SLACK_METERS: f32 = 6.0;
/// Straight ahead and level, so that the next try is an easier one.
const AGAIN: Step = Step { ahead: 2_000.0, right: 0.0, up: 0.0 };

/// Where a ring is from the one before, in metres, as the jet flies at first.
#[derive(Clone, Copy)]
pub(crate) struct Step {
    pub ahead: f32,
    pub right: f32,
    pub up: f32,
}

#[derive(Clone)]
pub struct GatePlan {
    pub(crate) steps: Vec<Step>,
    pub(crate) radius_meters: f32,
    /// Over the ground, at least
    pub(crate) lowest_meters: f32,
    /// Has each so high over the ground, whatever its step says
    pub(crate) hugs_ground: bool,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Gate {
    #[serde(serialize_with = "rounded_vector")]
    pub place: Vec3,
    /// The way through it, a unit vector
    #[serde(serialize_with = "rounded_vector")]
    pub way: Vec3,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Course {
    gates: Vec<Gate>,
    radius_meters: f32,
    passed: usize,
    /// None for rings that stay where they are
    #[serde(skip)]
    plan: Option<GatePlan>,
    #[serde(skip)]
    before: Vec3,
}

impl Course {
    pub(super) fn planned(plan: GatePlan, moment: &Moment) -> Self {
        let nowhere = Gate { place: Vec3::ZERO, way: Vec3::NEG_Z };
        let mut course = Self {
            gates: vec![nowhere; plan.steps.len()],
            radius_meters: plan.radius_meters,
            passed: 0,
            plan: Some(plan),
            before: moment.position,
        };
        course.lay(moment, None);

        course
    }

    pub(super) fn fixed(places: &[Vec3], radius_meters: f32, moment: &Moment) -> Self {
        let mut from = moment.position;
        let gates = places.iter().map(|&place| {
            let way = (place - from).normalize_or(Vec3::NEG_Z);
            from = place;

            Gate { place, way }
        });

        Self { gates: gates.collect(), radius_meters, passed: 0, plan: None, before: moment.position }
    }

    /// Follows the jet by a step. Returns how much of the course is flown, from 0 to 1.
    pub(super) fn advance(&mut self, moment: &Moment) -> f32 {
        if let Some(Gate { place, .. }) = self.gates.get(self.passed).copied() {
            let to_gate = place - moment.position;

            if distance_to_way(place, self.before, moment.position) <= self.radius_meters + SLACK_METERS {
                self.passed += 1;
            } else if to_gate.length() > MISSED_METERS && to_gate.dot(moment.heading) < 0.0 {
                self.lay(moment, Some(AGAIN));
            }
        }
        self.before = moment.position;

        self.passed as f32 / self.gates.len() as f32
    }

    /// Puts all that are left ahead of the jet, over the ground there.
    fn lay(&mut self, moment: &Moment, mut first: Option<Step>) {
        let Some(plan) = &self.plan else { return };
        let ahead = moment.heading;
        let right = ahead.cross(Vec3::Y).normalize_or(Vec3::X);
        let mut from = moment.position;

        for (gate, step) in self.gates.iter_mut().zip(&plan.steps).skip(self.passed) {
            let step = first.take().unwrap_or(*step);
            let mut place = from + ahead * step.ahead + right * step.right;
            let lowest = lowest_at(place, from, plan.lowest_meters);

            place.y =
                if plan.hugs_ground { lowest } else { (place.y + step.up).min(HIGHEST_METERS).max(lowest) };
            *gate = Gate { place, way: (place - from).normalize_or(ahead) };
            from = place;
        }
    }
}

/// How low a ring can be, for a straight way there that clears what lies between.
fn lowest_at(place: Vec3, from: Vec3, over: f32) -> f32 {
    let ground = Ground::get();
    let lowest = ground.height(place.x, place.z) + over;

    (1..WAY_SAMPLES).fold(lowest, |lowest, sample| {
        let share = f32::from(sample) / f32::from(WAY_SAMPLES);
        let at = from.lerp(place, share);
        let wanted = ground.height(at.x, at.z) + over * WAY_CLEARANCE;

        // By how much the end has to rise for the way to be that high here
        lowest.max((wanted - from.y * (1.0 - share)) / share)
    })
}

/// How near a straight way comes to a place.
fn distance_to_way(place: Vec3, from: Vec3, to: Vec3) -> f32 {
    let way = to - from;
    let share = ((place - from).dot(way) / way.length_squared().max(1e-6)).clamp(0.0, 1.0);

    place.distance(from + way * share)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(position: Vec3) -> Moment {
        Moment { position, ..Moment::new() }
    }

    fn plan() -> GatePlan {
        let step = Step { ahead: 1_500.0, right: 0.0, up: 0.0 };

        GatePlan { steps: vec![step; 2], radius_meters: 100.0, lowest_meters: 300.0, hugs_ground: false }
    }

    #[test]
    fn counts_the_rings_that_were_flown_through() {
        let start = Vec3::new(0.0, 6_000.0, 0.0);
        let mut course = Course::planned(plan(), &at(start));
        assert_eq!(course.advance(&at(start)), 0.0);
        // Between two steps, past the middle of it
        assert_eq!(course.advance(&at(start - Vec3::Z * 1_600.0)), 0.5);
        assert_eq!(course.advance(&at(start - Vec3::Z * 3_100.0)), 1.0);
    }

    #[test]
    fn has_a_missed_ring_come_back_ahead_unless_they_stay() {
        let start = Vec3::new(0.0, 6_000.0, 0.0);
        let places = [start - Vec3::Z * 1_500.0];
        let mut planned = Course::planned(plan(), &at(start));
        let mut fixed = Course::fixed(&places, 100.0, &at(start));
        let missed = start + Vec3::new(900.0, 0.0, -2_600.0);

        for course in [&mut planned, &mut fixed] {
            // By the side of it, and on
            course.advance(&at(start + Vec3::X * 900.0));
            assert_eq!(course.advance(&at(missed)), 0.0);
        }
        assert_eq!(planned.gates[0].place, missed - Vec3::Z * 2_000.0);
        assert_eq!(fixed.gates[0].place, places[0]);
    }
}
