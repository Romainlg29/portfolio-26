//! What carries a jet on an airfield: three wheels on legs that give way, spring back, roll,
//! brake and steer, and break one by one. Once a leg is gone or none is out, the jet comes
//! down on its body: `belly.rs`. It is worked out anew at every step from where the jet is,
//! so that nothing but what broke has to be kept.
use crate::air::GRAVITY;
use crate::airfield::Airfield;
use crate::airframe::PARTS;
use crate::belly;
use crate::ground::Ground;
use crate::jet::{Controls, Jet, smooth_step};
use crate::systems::LOCKED;
use glam::{Quat, Vec3};
use libm::{asinf, atanf, cosf, sinf, sqrtf, tanf};

/// Where the wheels meet the ground when the jet stands, in its own frame, as its model has
/// them: the nose wheel, then the left and the right one.
const FEET: [Vec3; 3] =
    [Vec3::new(0.0, -2.426, -6.35), Vec3::new(-1.44, -2.426, 2.55), Vec3::new(1.44, -2.426, 2.55)];
const WHEELBASE_METERS: f32 = 8.9;
/// How far behind the middle of its mass the main wheels bear it. That lies behind the middle
/// of the model, or no elevon could lift the nose.
const BEARS_BEHIND_METERS: f32 = 1.0;
/// Of its weight, what each of them bears when it stands.
const BEARS: [f32; 3] = [0.136, 0.432, 0.432];
/// What it weighs then, and how far the legs give way under that.
const STANDING_KILOGRAMS: f32 = 18_000.0;
const GIVES_WAY_METERS: [f32; 3] = [0.05, 0.15, 0.15];
/// How far they go in before they break: at some 6.5 m/s straight down.
const STROKE_METERS: f32 = 0.5;
/// How much harder the gas in them gets as it is pressed together.
const HARDENS: f32 = 0.4;
/// How much of the bounce they take out: less of a hard one, which throws the jet back up.
const SOFT_DAMPING: f32 = 0.6;
const HARD_DAMPING: f32 = 0.1;
const SOFT_UNDER: f32 = 0.4;
const HARD_OVER: f32 = 1.6;

/// Of what it bears when it stands, what bursts a tyre at once, and how fast more does. The
/// nose wheel bears little then, and is made for a nose that falls on it.
const BURSTS_FROM: [f32; 3] = [35.0, 10.0, 10.0];
const BURSTS_RATE: f32 = 15.0;
/// What wears a tyre each second for each m/s over these: aside, and ahead.
const SKIDS_FROM: f32 = 3.0;
const SKID_WEARS: f32 = 0.05;
const TOO_FAST_FOR_TYRES: f32 = 105.0;
const SPEED_WEARS: f32 = 0.02;
/// And a leg: pushed over aside, or rattled by rough ground.
const FOLDS_ASIDE_FROM: f32 = 9.0;
const FOLDING_WEARS: f32 = 0.1;
const RATTLES_FROM: f32 = 45.0;
const RATTLING_WEARS: f32 = 0.004;
/// How fast the nose leg goes once it alone holds up a jet that slides on its belly.
const LEFT_ALONE_WEARS: f32 = 0.8;
/// How much lower a wheel stands on its rim, and how that holds, rolls and brakes.
const TYRE_METERS: f32 = 0.12;
const RIM: Surface = Surface { grip: 0.35, rolls_with: 0.15, brakes_with: 0.18 };

/// How far one pulls the jet aside: of what the pedals can do, and at most.
const RIM_PULLS_SHARE: f32 = 0.35;
const RIM_PULLS_RADIANS: f32 = 0.02;

/// Of what presses a wheel down, what it holds aside, and what it loses rolling.
const GRIP: f32 = 0.8;
const ROLLS_WITH: f32 = 0.015;
const BRAKES_WITH: f32 = 0.45;
/// And on grass.
const GRASS_GRIP: f32 = 0.5;
const GRASS_ROLLS_WITH: f32 = 0.06;
const GRASS_BRAKES_WITH: f32 = 0.3;
/// How far aside it goes before it holds all it can: metres a second, and of its speed.
const SLIPS_AT: f32 = 0.7;
const SLIPS_SHARE: f32 = 0.12;
/// Slower than this, brakes and tyres come to a stop softly.
const CREEPS_AT: f32 = 0.4;

/// How far the nose wheel turns, and how hard the jet may corner on it, m/s².
const MOST_STEER_RADIANS: f32 = 0.8;
const CORNERS_AT: f32 = 2.5;
/// A lever this near to its stop brakes, as nobody lands to roll on.
const IDLE_THROTTLE: f32 = 0.03;
/// How far a full stick lifts the nose before the jet leaves the ground.
const LIFTS_NOSE_RADIANS: f32 = 0.2;
const LIFTS_NOSE_GAIN: f32 = 2.0;
const LIFTS_NOSE_RATE: f32 = 0.3;
/// Of its weight, from where on what presses on the jet is a blow, in which its nose stays.
const BLOW_FROM: f32 = 1.4;
/// How fast the computer lets it down.
const LOWERS_NOSE_RATE: f32 = 0.12;
/// Of what the main wheels bear at rest, up to how much of a blow turns the nose down. The
/// computer holds it against more, or no jet would ever bounce.
const TURNS_WITH_UP_TO: f32 = 1.2;
/// Of its weight, what the wheels bear when the flight computer goes by them alone.
const GOES_BY_WHEELS: f32 = 0.4;
/// No part of a jet is farther than this from its middle.
const REACHES_DOWN_METERS: f32 = 12.0;
/// As low as this over the runway, with its lever at idle, a jet is to come down: the slower
/// it sinks, the more of its lift the computer takes, up to this share of its weight.
const EASES_UNDER_METERS: f32 = 7.0;
const EASED_TO: f32 = 1.2;
const EASES_SHARE: f32 = 0.2;
/// Slower than this it stands.
const STANDS_AT: f32 = 1.0;

/// Of each thing, what a step on the ground takes away.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Wear {
    /// The nose one, then the left and the right one
    pub legs: [f32; 3],
    pub tyres: [f32; 3],
    /// As `Part` counts them
    pub parts: [f32; PARTS],
}

/// What the ground does to a jet that rolls or slides on it.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Rolling {
    /// Newtons
    pub force: Vec3,
    /// About the jet's own axes: right, up and back. Newton metres
    pub moment: Vec3,
    /// How far the flight computer goes by the wheels, from 0 to 1
    pub share: f32,
    /// How fast the pilot wants it to turn, about the same axes
    pub wanted: Vec3,
    pub wear: Wear,
}

/// The airfield that a jet is right over.
pub(crate) struct Field {
    airfield: &'static Airfield,
    ground: &'static Ground,
}

/// What presses on the jet from below, all together.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Borne {
    pub force: Vec3,
    pub moment: Vec3,
    pub pressed: f32,
}

impl Borne {
    /// Adds a push at a place of the jet.
    pub fn push(&mut self, jet: &Jet, at: Vec3, pushed: Vec3, pressed: f32) {
        self.force += pushed;
        self.moment += at.cross(jet.attitude.inverse() * pushed);
        self.pressed += pressed;
    }

    /// Adds what a wheel does. Of a blow, the most goes through the middle of the mass.
    fn push_wheel(&mut self, jet: &Jet, index: usize, pushed: Vec3, load: f32) {
        let foot = borne_at(FEET[index]);
        let held = if index == 0 { 1.0 } else { (TURNS_WITH_UP_TO / load.max(1e-3)).min(1.0).powi(2) };

        self.push(
            jet,
            foot.with_z(foot.z * held),
            pushed,
            load * BEARS[index] * STANDING_KILOGRAMS * GRAVITY,
        );
    }
}

/// How far a wheel goes in and what holds it, on what it rolls on.
struct Surface {
    grip: f32,
    rolls_with: f32,
    brakes_with: f32,
}

fn surface(is_paved: bool) -> Surface {
    if is_paved {
        Surface { grip: GRIP, rolls_with: ROLLS_WITH, brakes_with: BRAKES_WITH }
    } else {
        Surface { grip: GRASS_GRIP, rolls_with: GRASS_ROLLS_WITH, brakes_with: GRASS_BRAKES_WITH }
    }
}

impl Field {
    /// None in flight, which is nearly always.
    pub fn under(jet: &Jet) -> Option<Self> {
        let airfield = Airfield::at(jet.position)?;
        let field = Self { airfield, ground: Ground::get() };

        (field.depth(jet.position) > -REACHES_DOWN_METERS).then_some(field)
    }

    /// How deep in the ground a place is, and in none where the sea is.
    pub fn depth(&self, place: Vec3) -> f32 {
        let height = self.ground.height(place.x, place.z);

        if height > 0.0 { height - place.y } else { f32::NEG_INFINITY }
    }

    /// The way up from the ground there.
    pub fn normal(&self, place: Vec3) -> Vec3 {
        let height = |east: f32, south: f32| self.ground.height(place.x + east, place.z + south);

        Vec3::new(height(-1.0, 0.0) - height(1.0, 0.0), 2.0, height(0.0, -1.0) - height(0.0, 1.0)).normalize()
    }

    pub fn is_paved(&self, place: Vec3) -> bool {
        self.airfield.is_paved(self.airfield.spot(place.x, place.z))
    }
}

/// The feet when nothing presses on them.
fn let_down() -> [Vec3; 3] {
    std::array::from_fn(|index| FEET[index] - Vec3::Y * GIVES_WAY_METERS[index])
}

/// Where what holds a wheel turns the jet.
fn borne_at(foot: Vec3) -> Vec3 {
    foot.with_z(foot.z.min(BEARS_BEHIND_METERS))
}

/// How far the nose wheel is turned to the right: less the faster it goes. A main wheel on its
/// rim pulls the jet to its side, against which a pilot has to steer.
fn steered(jet: &Jet, controls: &Controls) -> f32 {
    let speed_squared = jet.velocity.length_squared().max(1.0);
    let most = atanf(WHEELBASE_METERS * CORNERS_AT / speed_squared).min(MOST_STEER_RADIANS);
    let drags = |index: usize| f32::from(u8::from(jet.systems.has_burst(index)));
    let pulled = (drags(2) - drags(1)) * (RIM_PULLS_SHARE * most).min(RIM_PULLS_RADIANS);

    // Who has no pedals leans the stick
    (controls.yaw + controls.roll).clamp(-1.0, 1.0) * most + pulled
}

/// How hard a leg pushes back, newtons: `bears` kilograms press it in by `rests` metres.
fn sprung(bears: f32, rests: f32, depth: f32, sinks: f32) -> f32 {
    let share = depth / rests;
    let spring = share * (1.0 + HARDENS * share * share) / (1.0 + HARDENS);
    let is_hard = smooth_step((sinks.abs() - SOFT_UNDER) / (HARD_OVER - SOFT_UNDER));
    let damping = SOFT_DAMPING + (HARD_DAMPING - SOFT_DAMPING) * is_hard;

    bears * (GRAVITY * spring + 2.0 * damping * sqrtf(GRAVITY / rests) * sinks).max(0.0)
}

/// What wheels do to a jet, and what that does to them.
struct Wheels {
    borne: Borne,
    wear: Wear,
}

/// What a wheel goes through in a step.
struct Trodden {
    /// Of what it bears when it stands
    load: f32,
    rolling: f32,
    slipping: f32,
    is_paved: bool,
}

impl Trodden {
    /// What a step takes from a tyre.
    fn wears_tyre(&self, bears_most: f32, seconds: f32) -> f32 {
        let burst = (self.load - bears_most).max(0.0) * BURSTS_RATE;
        let skid = (self.slipping.abs() - SKIDS_FROM).max(0.0) * SKID_WEARS * self.load;
        let speed = (self.rolling.abs() - TOO_FAST_FOR_TYRES).max(0.0) * SPEED_WEARS;

        (burst + skid + speed) * seconds
    }

    /// And from a leg.
    fn wears_leg(&self, seconds: f32) -> f32 {
        let folding = (self.slipping.abs() - FOLDS_ASIDE_FROM).max(0.0) * FOLDING_WEARS * self.load;
        let rattling = if self.is_paved { 0.0 } else { self.rolling.abs() - RATTLES_FROM };

        (folding + rattling.max(0.0) * RATTLING_WEARS) * seconds
    }
}

fn press_wheels(jet: &Jet, controls: &Controls, turning: Vec3, field: &Field, seconds: f32) -> Wheels {
    let mut wheels = Wheels { borne: Borne::default(), wear: Wear::default() };
    if jet.systems.gear < LOCKED {
        return wheels;
    }

    let normal = field.normal(jet.position);
    let steer = steered(jet, controls);
    let brake = if controls.throttle < IDLE_THROTTLE { 1.0 } else { controls.airbrake };

    for (index, foot) in let_down().into_iter().enumerate() {
        if jet.systems.has_lost_leg(index) {
            continue;
        }

        let is_burst = jet.systems.has_burst(index);
        let place = jet.position + jet.attitude * foot;
        let depth = field.depth(place) * normal.y - if is_burst { TYRE_METERS } else { 0.0 };

        if depth <= 0.0 {
            continue;
        }
        if depth > STROKE_METERS {
            wheels.wear.legs[index] = 1.0;
            continue;
        }

        let velocity = jet.velocity + jet.attitude * turning.cross(foot);
        let bears = BEARS[index] * STANDING_KILOGRAMS;
        let pressed = sprung(bears, GIVES_WAY_METERS[index], depth, -velocity.dot(normal));
        let is_paved = field.is_paved(place);

        let Surface { grip, rolls_with, brakes_with } = if is_burst { RIM } else { surface(is_paved) };
        let turned = if index == 0 { steer } else { 0.0 };
        let ahead = jet.attitude * Vec3::new(sinf(turned), 0.0, -cosf(turned));
        let ahead = ahead.reject_from_normalized(normal).normalize_or_zero();
        let aside = ahead.cross(normal);
        let (rolling, slipping) = (velocity.dot(ahead), velocity.dot(aside));
        let load = pressed / (bears * GRAVITY);
        // What keeps the brakes from locking lets go in a blow
        let braked = brakes_with * brake * (TURNS_WITH_UP_TO / load.max(1e-3)).min(1.0);
        let held_back = rolls_with + if index == 0 { 0.0 } else { braked };
        let held = ahead * -held_back * (rolling / CREEPS_AT).clamp(-1.0, 1.0)
            - aside * grip * (slipping / (SLIPS_AT + SLIPS_SHARE * rolling.abs())).clamp(-1.0, 1.0);
        let pushed = normal * pressed + held.clamp_length_max(grip) * pressed;
        let trodden = Trodden { load, rolling, slipping, is_paved };

        wheels.wear.legs[index] = trodden.wears_leg(seconds);
        wheels.wear.tyres[index] = trodden.wears_tyre(BURSTS_FROM[index], seconds);
        wheels.borne.push_wheel(jet, index, pushed, trodden.load);
    }

    wheels
}

/// What the ground does to a jet, if any of it touches an airfield.
pub(crate) fn roll(
    jet: &Jet,
    controls: &Controls,
    turning: Vec3,
    weight: f32,
    seconds: f32,
) -> Option<Rolling> {
    let field = Field::under(jet)?;
    let Wheels { mut borne, mut wear } = press_wheels(jet, controls, turning, &field, seconds);
    if jet.systems.has_lost_leg(1) && jet.systems.has_lost_leg(2) {
        wear.legs[0] += LEFT_ALONE_WEARS * seconds;
    }
    belly::slide(jet, turning, &field, seconds, &mut borne, &mut wear);

    if borne.pressed <= 0.0 && wear.legs == [0.0; 3] {
        return None;
    }

    Some(Rolling {
        force: borne.force,
        moment: borne.moment,
        share: (borne.pressed / (GOES_BY_WHEELS * weight)).min(1.0),
        wanted: wanted_by(jet, controls, field.normal(jet.position), borne.pressed > BLOW_FROM * weight),
        wear,
    })
}

/// How fast a jet on its wheels is to turn. With a leg gone it only holds itself up, for as
/// long as the air helps.
fn wanted_by(jet: &Jet, controls: &Controls, normal: Vec3, is_blow: bool) -> Vec3 {
    let speed = jet.velocity.dot(jet.nose());
    let raised = asinf(jet.nose().dot(normal).clamp(-1.0, 1.0));
    let lifting = LIFTS_NOSE_GAIN * (controls.pitch.max(0.0) * LIFTS_NOSE_RADIANS - raised);
    let turning = -speed * tanf(steered(jet, controls)) / WHEELBASE_METERS;
    let has_lost_nose = jet.systems.has_lost_leg(0);

    Vec3::new(
        if has_lost_nose {
            0.0
        } else {
            lifting.clamp(if is_blow { 0.0 } else { -LOWERS_NOSE_RATE }, LIFTS_NOSE_RATE)
        },
        if has_lost_nose { 0.0 } else { turning },
        0.0,
    )
}

/// Of its weight, what the computer no longer holds up of a jet that is about to land. A stick
/// let go holds the path, so a jet that bounced would fly off again.
pub(crate) fn eased(jet: &Jet, controls: &Controls) -> f32 {
    if jet.systems.gear < LOCKED || controls.throttle >= IDLE_THROTTLE {
        return 0.0;
    }

    Field::under(jet).filter(|field| -field.depth(jet.position) < EASES_UNDER_METERS).map_or(0.0, |_| {
        let sinks = -jet.velocity.y;

        EASES_SHARE * ((EASED_TO - sinks) / EASED_TO).clamp(0.0, 1.0)
    })
}

/// Stands a jet on legs that are whole again, as cranes and jacks do.
pub(crate) fn set_upright(jet: &mut Jet) {
    let Some(field) = Field::under(jet) else { return };
    let ahead = jet.nose().with_y(0.0).normalize_or(Vec3::NEG_Z);

    jet.systems.gear = 1.0;
    jet.velocity = Vec3::ZERO;
    (jet.pitch_rate, jet.roll_rate, jet.yaw_rate) = (0.0, 0.0, 0.0);
    jet.attitude = Quat::from_rotation_arc(Vec3::NEG_Z, ahead);
    jet.position.y += field.depth(jet.position) - FEET[0].y;
}

/// The airfield that a jet stands on, with its lever at idle.
pub(crate) fn parked_at(jet: &Jet, controls: &Controls) -> Option<&'static Airfield> {
    let field = Field::under(jet).filter(|_| {
        jet.velocity.length_squared() < STANDS_AT * STANDS_AT && controls.throttle < IDLE_THROTTLE
    })?;
    let is_down = |foot: Vec3| field.depth(jet.position + jet.attitude * foot) > 0.0;
    let stands = jet.systems.gear >= LOCKED && let_down().into_iter().all(is_down);

    (stands || belly::rests(jet, &field)).then_some(field.airfield)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::airframe::Part;
    use crate::jet::Burden;
    use crate::loadout::Loadout;
    use crate::systems::Switches;
    use crate::wind::Breeze;

    const STEP: f32 = 1.0 / 60.0;

    fn burden() -> Burden {
        Loadout::default().burden(3_000.0)
    }

    /// So far along the runway from its first end, on its middle line and heading down it.
    fn over(airfield: &Airfield, along: f32, height: f32, speed: f32) -> Jet {
        let place = airfield.ends[0].place() + airfield.way() * along;
        let ahead = Vec3::new(airfield.way().x, 0.0, airfield.way().y);
        let ground = Ground::get().height(place.x, place.y);
        let turn = Quat::from_rotation_arc(Vec3::NEG_Z, ahead);
        let mut jet = Jet::new(Vec3::new(place.x, ground + height, place.y), turn, speed);
        jet.systems.gear = 1.0;

        jet
    }

    fn down(throttle: f32) -> Controls {
        Controls { throttle, switches: Switches::GEAR_DOWN, ..Controls::default() }
    }

    /// Flies until it has crashed or the time is over, and tells whether it is whole.
    fn go_on(jet: &mut Jet, controls: &Controls, seconds: f32) -> bool {
        (0..(seconds / STEP) as u32).all(|_| {
            jet.step(controls, &burden(), STEP);

            !belly::has_crashed(jet)
        })
    }

    #[test]
    fn stands_still_on_every_airfield() {
        for airfield in Airfield::all() {
            let mut jet = over(airfield, 600.0, 2.5, 0.0);
            assert!(go_on(&mut jet, &down(0.0), 3.0));
            let place = jet.position;
            assert!(go_on(&mut jet, &down(0.0), 20.0));

            assert!(jet.position.distance(place) < 1.5, "{} {}", airfield.name, jet.position.distance(place));
            assert!(jet.nose().angle_between((jet.nose()).with_y(0.0)) < 0.04, "{jet:?}");
            assert!((jet.load_factor - 1.0).abs() < 0.05, "{jet:?}");
            assert_eq!(parked_at(&jet, &down(0.0)).map(|found| &found.name), Some(&airfield.name));
            assert!(parked_at(&jet, &down(0.5)).is_none());
        }
    }

    /// A wind from behind comes at a wing from nowhere it could fly: that is no stall.
    #[test]
    fn stands_in_any_wind_without_a_stall() {
        for turned in 0..8 {
            let mut jet = over(&Airfield::all()[0], 600.0, 2.5, 0.0);
            let way = Quat::from_rotation_y(turned as f32 * std::f32::consts::FRAC_PI_4);
            let breeze = Breeze { wind: way * Vec3::new(0.0, 0.3, -13.0), ..Breeze::default() };

            for step in 0..60 * 10 {
                jet.step_in(&breeze, &down(0.0), &burden(), STEP);
                assert!(!belly::has_crashed(&jet));
                assert!(step < 180 || jet.angle_of_attack_radians.abs() < 0.02, "{turned} {jet:?}");
            }
            assert!(jet.velocity.length() < 0.5, "{turned} {jet:?}");
        }
    }

    #[test]
    fn takes_off_by_a_pull_and_folds_its_wheels() {
        for airfield in Airfield::all() {
            for pull in [0.3, 1.0] {
                let mut jet = over(airfield, 100.0, 2.42, 0.0);
                assert!(go_on(&mut jet, &down(1.0), 6.0));
                let (mut rolled, mut speed) = (0.0, 0.0);
                while roll(&jet, &down(1.0), Vec3::ZERO, 2e5, STEP).is_some() {
                    let is_fast = jet.velocity.length() > 70.0;
                    let controls = Controls { pitch: if is_fast { pull } else { 0.0 }, ..down(1.0) };
                    assert!(go_on(&mut jet, &controls, STEP * 1.5), "{} {jet:?}", airfield.name);
                    rolled += jet.velocity.length() * STEP;
                    speed = jet.velocity.length();
                }
                assert!(go_on(&mut jet, &Controls { pitch: 0.2, ..down(1.0) }, 3.0), "{jet:?}");
                assert!(rolled < 1_500.0, "{} {rolled} m, {speed} m/s", airfield.name);
                let up = Controls { switches: Switches::default(), throttle: 1.0, ..Controls::default() };
                assert!(go_on(&mut jet, &up, 5.0));
                assert_eq!(jet.systems.gear, 0.0);
            }
        }
    }

    #[test]
    fn lands_without_a_flare_and_stops_on_the_runway() {
        for airfield in Airfield::all() {
            let mut jet = over(airfield, -400.0, 28.0, 85.0);
            jet.velocity.y = -3.5;

            for step in 0..60 * 45 {
                let throttle = if jet.velocity.length() < 78.0 && step < 600 { 0.5 } else { 0.0 };
                assert!(go_on(&mut jet, &down(throttle), STEP * 1.5), "{} {jet:?}", airfield.name);
            }
            assert!(parked_at(&jet, &down(0.0)).is_some());
        }
    }

    #[test]
    fn steers_to_the_right_by_either_foot_or_hand() {
        for controls in [Controls { yaw: 1.0, ..down(0.3) }, Controls { roll: 1.0, ..down(0.3) }] {
            let airfield = &Airfield::all()[0];
            let mut jet = over(airfield, 600.0, 2.42, 8.0);
            let right = jet.attitude * Vec3::X;
            assert!(go_on(&mut jet, &controls, 4.0), "{jet:?}");

            assert!(jet.nose().dot(right) > 0.4, "{jet:?}");
            assert!((jet.attitude * Vec3::X).y.abs() < 0.1, "{jet:?}");
        }
    }

    #[test]
    fn carries_nothing_without_its_gear_or_off_an_airfield() {
        let airfield = &Airfield::all()[0];
        let mut jet = over(airfield, 600.0, 2.0, 60.0);
        jet.systems.gear = 0.5;
        assert!(roll(&jet, &down(0.0), Vec3::ZERO, 2e5, STEP).is_none(), "half out");

        let mut jet = over(airfield, 600.0, 2.0, 60.0);
        jet.position.x += 3_000.0;
        jet.position.y = Ground::get().height(jet.position.x, jet.position.z) + 2.0;
        assert!(roll(&jet, &down(0.0), Vec3::ZERO, 2e5, STEP).is_none(), "in the fields");
    }

    /// Comes down with its nose up and its lever at idle, and tells how high it is thrown back.
    fn bounce(sinks: f32) -> (Jet, f32) {
        let mut jet = over(&Airfield::all()[0], 400.0, 3.2, 72.0);
        jet.velocity.y = -sinks;
        jet.attitude *= Quat::from_rotation_x(0.15);
        let (mut has_touched, mut highest) = (false, 0.0f32);

        for _ in 0..60 * 12 {
            if !go_on(&mut jet, &down(0.0), STEP * 1.5) {
                break;
            }
            let height = jet.position.y - Ground::get().height(jet.position.x, jet.position.z);
            let is_up = roll(&jet, &down(0.0), Vec3::ZERO, 2e5, STEP).is_none();
            has_touched |= !is_up;
            highest = if has_touched && is_up { highest.max(height - 2.6) } else { highest };
        }

        (jet, highest)
    }

    #[test]
    fn bounces_higher_the_harder_it_comes_down_and_stays_down_in_the_end() {
        let [(_, soft), (_, firm), (jet, hard)] = [0.7, 2.0, 3.5].map(bounce);

        assert!(soft < 0.4 && firm < hard && hard > 0.5 && hard < 4.0, "{soft} {firm} {hard}");
        assert_eq!((jet.systems.legs, jet.systems.tyres), ([1.0; 3], [1.0; 3]));
        assert!(jet.nose().y.abs() < 0.03 && jet.velocity.length() < 60.0, "{jet:?}");
    }

    #[test]
    fn bursts_its_tyres_then_loses_its_legs_then_is_no_more() {
        let [(burst, _), (broken, _), (gone, _)] = [6.0, 7.5, 14.0].map(bounce);

        assert!(burst.systems.legs == [1.0; 3] && burst.systems.has_burst(1), "{burst:?}");
        assert!(!belly::has_crashed(&burst) && !belly::has_crashed(&broken));
        assert_eq!(broken.systems.legs, [0.0; 3], "the nose leg goes last");
        assert!(broken.velocity.length() < 50.0, "it slides to a stop: {broken:?}");
        assert!(belly::has_crashed(&gone));
    }

    /// Coming down at a gentle pace after something has been changed.
    fn lands_after(change: impl Fn(&mut Jet), controls: &Controls, height: f32) -> (Jet, f32) {
        let mut jet = over(&Airfield::all()[0], 400.0, height, 68.0);
        jet.velocity.y = -1.2;
        jet.attitude *= Quat::from_rotation_x(0.1);
        change(&mut jet);
        let (from, right) = (jet.position, jet.attitude * Vec3::X);
        assert!(go_on(&mut jet, controls, 40.0), "{jet:?}");

        (jet, (jet.position - from).dot(right))
    }

    #[test]
    fn slides_on_its_belly_without_its_gear() {
        let up = Controls { throttle: 0.0, ..Controls::default() };
        let (jet, _) = lands_after(|jet| jet.systems.gear = 0.0, &up, 1.6);

        assert!(jet.velocity.length() < 0.2 && jet.airframe.can_fly(), "{jet:?}");
        assert!(parked_at(&jet, &up).is_some(), "the crew comes to it");
    }

    #[test]
    fn leans_on_the_wing_whose_leg_is_gone() {
        let (jet, _) = lands_after(|jet| jet.systems.legs[1] = 0.0, &down(0.0), 2.8);

        assert!(jet.airframe.of(Part::LeftWing) < 0.8, "{jet:?}");
        assert!(jet.velocity.length() < 0.2, "{jet:?}");
    }

    #[test]
    fn a_burst_tyre_pulls_to_its_side() {
        let aside = |index: usize| lands_after(|jet| jet.systems.tyres[index] = 0.0, &down(0.0), 2.8).1;

        assert!(aside(1) < -4.0 && aside(2) > 4.0, "{} {}", aside(1), aside(2));
    }

    #[test]
    fn a_landing_aslant_wears_tyres_and_legs() {
        let turned = |jet: &mut Jet| jet.attitude = Quat::from_rotation_y(0.3) * jet.attitude;
        let (jet, _) = lands_after(turned, &down(0.0), 2.8);

        assert!(jet.systems.tyres[1..].iter().any(|left| *left < 1.0), "{jet:?}");
        assert!(jet.systems.legs[1..].iter().any(|left| *left < 1.0), "{jet:?}");
    }

    #[test]
    fn stands_up_again_once_it_is_mended() {
        let (mut jet, _) = bounce(7.5);
        jet.velocity = Vec3::ZERO;
        set_upright(&mut jet);
        jet.systems.mend();
        assert!(go_on(&mut jet, &down(0.0), 5.0));

        assert!(jet.systems.legs == [1.0; 3] && (jet.load_factor - 1.0).abs() < 0.1, "{jet:?}");
    }

    #[test]
    fn a_wing_driven_into_the_ground_is_a_crash() {
        let mut jet = over(&Airfield::all()[0], 600.0, 2.42, 60.0);
        assert!(!belly::has_crashed(&jet));
        jet.attitude *= Quat::from_rotation_z(-0.6);
        assert!(belly::has_crashed(&jet));
    }
}
