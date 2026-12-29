//! What says that a move is done, or how much of it.
use super::course::GatePlan;
use super::moment::{Foe, Moment};
use crate::fight::STEP_SECONDS;
use glam::Vec3;

pub(crate) type Test = Box<dyn Fn(&Moment) -> bool>;

/// Follows a move by a step. Returns how much of it is done, from 0 to 1.
pub(super) type Judge = Box<dyn FnMut(&Moment) -> f32>;

/// Makes a new judge as the move begins, from how the jet flies then.
pub enum JudgeMaker {
    By(Box<dyn Fn(&Moment) -> Judge>),
    /// Rings that are laid ahead of the jet
    Gates(GatePlan),
    /// Rings that stay where they are, also when one is missed
    Rings {
        places: Vec<Vec3>,
        radius_meters: f32,
    },
}

fn by(make: impl Fn(&Moment) -> Judge + 'static) -> JudgeMaker {
    JudgeMaker::By(Box::new(make))
}

fn share(done: f32, wanted: f32) -> f32 {
    (done / wanted).min(1.0)
}

/// Done as soon as something is so.
pub(super) fn once(test: impl Fn(&Moment) -> bool + Clone + 'static) -> JudgeMaker {
    by(move |_| {
        let test = test.clone();

        Box::new(move |moment| f32::from(u8::from(test(moment))))
    })
}

/// The same, while the jet is no more than so far under where the move began.
pub(super) fn once_not_below(meters: f32, test: impl Fn(&Moment) -> bool + Clone + 'static) -> JudgeMaker {
    by(move |start| {
        let (test, lowest) = (test.clone(), start.position.y - meters);

        Box::new(move |moment| f32::from(u8::from(test(moment) && moment.position.y > lowest)))
    })
}

/// Done once something was so for long enough, with breaks or without.
pub(super) fn hold_for(seconds: f32, test: impl Fn(&Moment) -> bool + Clone + 'static) -> JudgeMaker {
    by(move |_| {
        let test = test.clone();
        let mut held = 0;

        Box::new(move |moment| {
            held += u32::from(test(moment));

            share(held as f32 * STEP_SECONDS, seconds)
        })
    })
}

/// Done once the jet has turned so far, counted only while it is so.
pub(super) fn turn_by(degrees: f32, test: impl Fn(&Moment) -> bool + Clone + 'static) -> JudgeMaker {
    turn(degrees, move |_, moment| test(moment))
}

#[derive(Clone, Copy)]
pub(super) enum Way {
    Left,
    Right,
}

/// The same for a turn to one side only. Whatever goes the other way does not count.
pub(super) fn turn_to(
    way: Way,
    degrees: f32,
    test: impl Fn(&Moment) -> bool + Clone + 'static,
) -> JudgeMaker {
    turn(degrees, move |before, moment| {
        let to_left = before.cross(moment.heading).y;
        let is_this_way = match way {
            Way::Left => to_left > 0.0,
            Way::Right => to_left < 0.0,
        };

        is_this_way && test(moment)
    })
}

fn turn(degrees: f32, counts: impl Fn(Vec3, &Moment) -> bool + Clone + 'static) -> JudgeMaker {
    by(move |start| {
        let counts = counts.clone();
        let mut before = start.heading;
        let mut turned = 0.0;

        Box::new(move |moment| {
            if counts(before, moment) {
                turned += angle_between(before, moment.heading);
            }
            before = moment.heading;

            share(turned, degrees.to_radians())
        })
    })
}

/// Between two steps a jet turns by very little, where a cosine says nothing any more.
fn angle_between(one: Vec3, other: Vec3) -> f32 {
    libm::atan2f(one.cross(other).length(), one.dot(other))
}

/// Leans this far over, as a share of on edge, before it counts as a turn that way.
const LEANS: f32 = 0.5;

/// Done once the jet has pulled to one side and then the other so many times.
pub(super) fn reverse(times: u32, load: f32) -> JudgeMaker {
    by(move |_| {
        let mut lean = 0.0;
        let mut reversed = 0;

        Box::new(move |moment| {
            let side = moment.heading.cross(Vec3::Y).dot(moment.up);

            if side.abs() > LEANS && moment.load_factor >= load {
                reversed += u32::from(side.signum() == -lean);
                lean = side.signum();
            }

            share(reversed as f32, times as f32)
        })
    })
}

/// Done once the jet has rolled so far, counted only while it is so.
pub(super) fn roll_by(degrees: f32, test: impl Fn(&Moment) -> bool + Clone + 'static) -> JudgeMaker {
    by(move |start| {
        let test = test.clone();
        let mut before = start.up;
        let mut rolled = 0.0;

        Box::new(move |moment| {
            if test(moment) {
                // Only what goes about the nose: a pull tips the canopy as well
                rolled += before.cross(moment.up).dot(moment.nose).abs();
            }
            before = moment.up;

            share(rolled, degrees.to_radians())
        })
    })
}

/// Done once something has happened so many times since the move began.
pub(crate) fn count(wanted: u32, read: fn(&Moment) -> u32) -> JudgeMaker {
    by(move |start| {
        let before = read(start);

        Box::new(move |moment| share((read(moment) - before) as f32, wanted as f32))
    })
}

/// Only the end of the fight itself says that it is done.
pub(super) fn until_won() -> JudgeMaker {
    by(|_| Box::new(|_| 0.0))
}

pub(super) fn is_pulling(load: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| moment.load_factor >= load
}

fn climbs_over(moment: &Moment, degrees: f32) -> bool {
    moment.climb_radians > degrees.to_radians()
}

pub(super) fn climbs_steeply(moment: &Moment) -> bool {
    climbs_over(moment, 55.0)
}

pub(super) fn dives_steeply(moment: &Moment) -> bool {
    moment.climb_radians < -55.0_f32.to_radians()
}

pub(super) fn is_level(moment: &Moment) -> bool {
    moment.climb_radians.abs() < 20.0_f32.to_radians() && moment.up.y > 0.7
}

/// On its back, and flying about level.
pub(super) fn is_inverted(moment: &Moment) -> bool {
    moment.climb_radians.abs() < 35.0_f32.to_radians() && moment.up.y < -0.5
}

/// Turned back up before it went down, so no half loop comes of it.
pub(super) fn is_upright_again(moment: &Moment) -> bool {
    climbs_over(moment, -35.0) && moment.up.y > 0.0
}

/// So near the other jet.
pub(super) fn is_within(meters: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| moment.foe.is_some_and(|foe| foe.to.length() < meters)
}

/// Whether the nose is on the other jet, and that is so near.
pub(super) fn is_on_foe(meters: f32, degrees: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| {
        is_within(meters)(moment)
            && moment.foe.is_some_and(|foe| angle_between(moment.nose, foe.to) < degrees.to_radians())
    }
}

/// Whether the other jet is behind this one.
pub(super) fn is_foe_behind(moment: &Moment) -> bool {
    moment.foe.is_some_and(|foe| foe.to.dot(moment.nose) < 0.0)
}

pub(super) fn is_foe_ahead(meters: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| is_within(meters)(moment) && !is_foe_behind(moment)
}

/// Whether both have flown by each other, near enough to call it a merge.
pub(super) fn has_passed(meters: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| is_within(meters)(moment) && is_foe_behind(moment)
}

/// Nobody behind has their nose on this jet.
pub(super) fn is_shaken(moment: &Moment) -> bool {
    let is_on_us = |Foe { to, velocity }: Foe| angle_between(velocity, -to) <= 35.0_f32.to_radians();

    !is_foe_behind(moment) || !moment.foe.is_some_and(is_on_us)
}

/// So far over the other jet, and not far away.
pub(super) fn is_over_foe(over: f32, meters: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| is_within(meters)(moment) && moment.foe.is_some_and(|foe| -foe.to.y >= over)
}

/// The same from below.
pub(super) fn is_under_foe(under: f32, meters: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| is_within(meters)(moment) && moment.foe.is_some_and(|foe| foe.to.y >= under)
}

/// What is to be minded, a missile or the other jet, is so far off the way that is flown.
pub(super) fn is_off_path(from: f32, to: f32) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| {
        moment.to_threat.is_some_and(|threat| {
            let off = angle_between(threat.with_y(0.0), moment.heading).to_degrees();

            (from..=to).contains(&off)
        })
    }
}

/// What has struck the other jet. One that is down counts for a whole burst.
pub(super) fn hits_of(moment: &Moment) -> u32 {
    moment.tally.hits_on_foe + moment.tally.downed * 3
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Quat;

    fn begin(maker: &JudgeMaker, moment: &Moment) -> Judge {
        let JudgeMaker::By(make) = maker else { panic!("it has rings") };

        make(moment)
    }

    #[test]
    fn holds_with_breaks() {
        let mut moment = Moment::new();
        let mut judge = begin(&hold_for(1.0, is_pulling(5.0)), &moment);

        for step in 0..120 {
            moment.load_factor = if step % 2 == 0 { 6.0 } else { 1.0 };
            let done = judge(&moment);
            assert!(step > 116 || done < 1.0, "step {step}");
        }
        assert!(judge(&moment) > 0.99);
    }

    #[test]
    fn a_turn_counts_to_its_side_only() {
        let turned = |maker: JudgeMaker| {
            let mut moment = Moment::new();
            let mut judge = begin(&maker, &moment);
            let mut done = 0.0;

            for degree in 0..90 {
                moment.heading = Quat::from_rotation_y((degree as f32).to_radians()) * Vec3::NEG_Z;
                done = judge(&moment);
            }

            done
        };

        assert!((turned(turn_by(180.0, |_| true)) - 0.5).abs() < 0.02);
        assert!((turned(turn_to(Way::Left, 180.0, |_| true)) - 0.5).abs() < 0.02);
        assert_eq!(turned(turn_to(Way::Right, 180.0, |_| true)), 0.0);
        assert_eq!(turned(turn_by(180.0, |_| false)), 0.0);
    }

    #[test]
    fn whoever_is_behind_and_points_elsewhere_is_shaken_off() {
        let behind = |velocity| Moment { foe: Some(Foe { to: Vec3::Z * 900.0, velocity }), ..Moment::new() };

        assert!(is_shaken(&Moment::new()));
        assert!(!is_shaken(&behind(Vec3::NEG_Z * 200.0)));
        assert!(is_shaken(&behind(Vec3::X * 200.0)));
    }
}
