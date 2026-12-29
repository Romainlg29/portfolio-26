//! How a scripted bot fights where there are only guns: it reckons where the other jet will
//! be when the rounds are there, and flies its nose on along with that.
use super::{Bot, Move, safety};
use crate::air::GRAVITY;
use crate::battle::Battle;
use crate::fight::STEP_SECONDS;
use crate::gun::MUZZLE_METERS_PER_SECOND;
use crate::jet::Controls;
use crate::view::{Motion, View};
use glam::Vec3;
use libm::{acosf, expf};

/// How well a bot shoots.
#[derive(Clone, Copy, Debug)]
pub(super) struct Marksmanship {
    /// How much it reckons with a turn of the other one, from 0 to 1
    pub minds_turns: f32,
    /// How far beside its mark it fires already
    pub fires_within_radians: f32,
    pub fires_within_meters: f32,
    /// Faster than this it takes power off to turn in less room
    pub turns_at_speed: f32,
}

/// What it has seen of the other jet's way so far.
#[derive(Clone, Copy, Debug, Default)]
pub(super) struct Gunner {
    /// The other one's velocity, and the mark, a step ago
    last: Option<(Vec3, Vec3)>,
    foe_acceleration: Vec3,
    /// How fast the mark goes round, in radians a second
    mark_turn: Vec3,
}

/// Where the gunner has the bot go.
pub(super) struct Aim {
    pub course: Vec3,
    pub is_firing: bool,
}

/// From here on the nose goes for the mark, and no longer for a place to shoot from.
const AIMS_WITHIN_METERS: f32 = 1_500.0;
const AIMS_WITHIN_RADIANS: f32 = 0.9;
/// How far ahead of a mark that moves it flies, for its nose to be on it and not behind.
const LEADS_SECONDS: f32 = 0.9;
/// How long it takes to see that the other one turns otherwise.
const NOTICES_SECONDS: f32 = 0.12;
/// It swerves for a jet that it would pass this near, so soon.
const SWERVES_WITHIN_METERS: f32 = 30.0;
const SWERVES_WITHIN_SECONDS: f32 = 1.7;
/// Nearer than this there is no saying on which side it would pass.
const PASSES_ANYWHERE_METERS: f32 = 12.0;

/// Off the other one's way, if they are about to run into each other.
fn swerve(own: &Motion, foe: &Motion) -> Option<Vec3> {
    let away = foe.position - own.position;
    let drift = foe.velocity - own.velocity;
    let seconds = -away.dot(drift) / drift.length_squared().max(1.0);
    let pass = away + drift * seconds;

    if !(0.0..SWERVES_WITHIN_SECONDS).contains(&seconds) || pass.length() > SWERVES_WITHIN_METERS {
        return None;
    }

    // Farther to the side that it passes on already. From dead ahead each goes to its own
    // right, and so away from the other
    let ahead = own.velocity.normalize_or(Vec3::NEG_Z);
    let aside = (-pass).reject_from_normalized(ahead);
    let clear = if aside.length() > PASSES_ANYWHERE_METERS {
        aside.normalize()
    } else {
        ahead.cross(Vec3::Y).normalize_or(own.attitude * Vec3::X)
    };

    Some((ahead + clear).normalize_or(ahead))
}

impl Gunner {
    /// Looks at the other jet, once each step. Returns where to go for a shot at it, or
    /// nothing while there is none to be had.
    pub fn look(&mut self, view: &View, skill: Marksmanship) -> Option<Aim> {
        let own = &view.you.motion;
        let Some(foe) = view.foe.as_ref().map(|foe| &foe.motion) else {
            *self = Self::default();

            return None;
        };

        let away = foe.position - own.position;
        let meters = away.length();
        let seconds = meters / MUZZLE_METERS_PER_SECOND;
        let bend = self.foe_acceleration * skill.minds_turns + Vec3::Y * GRAVITY;
        let mark = (away + (foe.velocity - own.velocity) * seconds + bend * (seconds * seconds / 2.0))
            .normalize_or(own.attitude * Vec3::NEG_Z);

        if let Some((velocity, last_mark)) = self.last {
            let share = 1.0 - expf(-STEP_SECONDS / NOTICES_SECONDS);
            let felt = (foe.velocity - velocity) / STEP_SECONDS;
            let turned = (mark - last_mark) / STEP_SECONDS;
            self.foe_acceleration += (felt - self.foe_acceleration) * share;
            self.mark_turn += (turned - self.mark_turn) * share;
        }
        self.last = Some((foe.velocity, mark));

        if let Some(course) = swerve(own, foe) {
            return Some(Aim { course, is_firing: false });
        }

        let off_nose = acosf((own.attitude * Vec3::NEG_Z).dot(mark).clamp(-1.0, 1.0));

        (!view.is_fire_held && meters < AIMS_WITHIN_METERS && off_nose < AIMS_WITHIN_RADIANS).then(|| Aim {
            course: (mark + self.mark_turn * LEADS_SECONDS).normalize_or(mark),
            is_firing: meters < skill.fires_within_meters && off_nose < skill.fires_within_radians,
        })
    }
}

/// With its mark this far off the nose it is speed that keeps it from getting round.
const TURNS_FROM_RADIANS: f32 = 0.35;
const TURNING_THROTTLE: f32 = 0.35;
/// So much faster than it wants to be, it brakes as well.
const BRAKES_FROM: f32 = 1.2;
/// This near behind the other one it takes care not to shoot past.
const FOLLOWS_WITHIN_METERS: f32 = 900.0;
/// How fast it may still come up, for each metre between them.
const CLOSES_A_SECOND: f32 = 0.09;

impl Bot {
    /// Has the gunner lead for this step, unless there is something that matters more.
    pub(super) fn fly_for_guns(&mut self, view: &View, battle: Battle) -> Controls {
        // Staying off the ground comes first, and shaking off who is behind
        let is_free =
            safety(view, battle).is_none() && !matches!(self.in_move, Some(Move::Break | Move::Brake));
        let aim = self.gunner.look(view, self.traits.marksmanship).filter(|_| is_free);

        if let Some(Aim { course, .. }) = aim {
            self.course = course;
            self.in_move = None;
        }

        let mut controls = self.fly(view);
        controls.is_firing = aim.is_some_and(|aim| aim.is_firing);

        if is_free {
            self.mind_speed(view, &mut controls);
        }

        controls
    }

    /// Slow enough to turn in little room, and not to shoot past who is ahead.
    fn mind_speed(&self, view: &View, controls: &mut Controls) {
        let own = &view.you.motion;
        let nose = own.attitude * Vec3::NEG_Z;
        let speed = own.velocity.length();
        let off_nose = acosf(nose.dot(self.course).clamp(-1.0, 1.0));

        if off_nose > TURNS_FROM_RADIANS && speed > self.traits.marksmanship.turns_at_speed {
            controls.throttle = controls.throttle.min(TURNING_THROTTLE);
            controls.airbrake = f32::from(speed > self.traits.marksmanship.turns_at_speed * BRAKES_FROM);
        }

        let Some(foe) = view.foe.as_ref().map(|foe| &foe.motion) else { return };
        let away = foe.position - own.position;
        let meters = away.length();
        let closing = (own.velocity - foe.velocity).dot(away.normalize_or(nose));
        let is_behind = foe.velocity.dot(away) > 0.0 && nose.dot(away) > 0.0;

        if is_behind && meters < FOLLOWS_WITHIN_METERS && closing > meters * CLOSES_A_SECOND {
            controls.throttle = 0.0;
            controls.airbrake = 1.0;
        }
    }
}
