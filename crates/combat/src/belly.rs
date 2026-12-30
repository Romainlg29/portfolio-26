//! What a jet comes down on when it has no wheels there: its belly, a wing's tip, its nose or
//! its tail. That gives way a little, grinds itself away and slows the jet down. Only what
//! hits the ground too hard for that is a crash.
use crate::air::GRAVITY;
use crate::airframe::Part;
use crate::jet::Jet;
use crate::wheels::{Borne, Field, Wear};
use glam::Vec3;
use libm::sqrtf;

/// Somewhere that the skin meets the ground.
struct Skid {
    at: Vec3,
    /// How much weight presses it in as far as it rests, kilograms
    bears: f32,
    /// What it grinds away there
    part: Option<Part>,
}

const fn skid(at: [f32; 3], bears: f32, part: Option<Part>) -> Skid {
    Skid { at: Vec3::from_array(at), bears, part }
}

const SKIDS: [Skid; 7] = [
    skid([0.0, -0.85, -3.6], 5_000.0, None),
    skid([-1.2, -0.8, 2.6], 6_000.0, None),
    skid([1.2, -0.8, 2.6], 6_000.0, None),
    skid([0.0, -0.5, -8.0], 3_000.0, Some(Part::Nose)),
    skid([0.0, -0.55, 6.8], 5_000.0, None),
    skid([-6.5, -0.2, 5.5], 2_500.0, Some(Part::LeftWing)),
    skid([6.5, -0.2, 5.5], 2_500.0, Some(Part::RightWing)),
];

/// How far the skin gives way under that weight, and how far before all of it breaks up.
const RESTS_METERS: f32 = 0.06;
const BREAKS_METERS: f32 = 0.4;
/// Next to nothing of what it takes comes back.
const DAMPING_SHARE: f32 = 0.7;
/// Of what presses it down, what holds it back: on asphalt, and in the grass it digs up.
const SLIDES_WITH: f32 = 0.35;
const DIGS_WITH: f32 = 0.5;
const CREEPS_AT: f32 = 0.4;
/// What a slide at so many m/s takes from a part each second, pressed as it rests.
const GRINDS_AT: f32 = 60.0;
const GRINDS_SHARE: f32 = 0.12;
/// Of what it bears at rest, what a part bears before a blow dents it.
const DENTS_FROM: f32 = 4.0;
const DENTS_RATE: f32 = 0.8;

/// Adds what the ground does to all of the jet that has come down on it.
pub(crate) fn slide(
    jet: &Jet,
    turning: Vec3,
    field: &Field,
    seconds: f32,
    borne: &mut Borne,
    wear: &mut Wear,
) {
    let normal = field.normal(jet.position);

    for Skid { at, bears, part } in SKIDS {
        let place = jet.position + jet.attitude * at;
        let depth = field.depth(place) * normal.y;

        if depth <= 0.0 {
            continue;
        }

        let velocity = jet.velocity + jet.attitude * turning.cross(at);
        let sinks = -velocity.dot(normal);
        let damping = 2.0 * DAMPING_SHARE * sqrtf(GRAVITY / RESTS_METERS);
        let pressed = bears * (GRAVITY * depth / RESTS_METERS + damping * sinks).max(0.0);
        let along = velocity.reject_from_normalized(normal);
        let speed = along.length();
        let holds = if field.is_paved(place) { SLIDES_WITH } else { DIGS_WITH };
        let held = along * (-holds * pressed / speed.max(CREEPS_AT));

        borne.push(jet, at, normal * pressed + held, pressed);

        if let Some(part) = part {
            let load = pressed / (bears * GRAVITY);
            let ground_away = GRINDS_SHARE * load.min(DENTS_FROM) * speed / GRINDS_AT;
            let dented = DENTS_RATE * (load - DENTS_FROM).max(0.0);
            wear.parts[part as usize] += (ground_away + dented) * seconds;
        }
    }
}

/// Whether it came down so hard that nothing is left of it.
pub(crate) fn has_crashed(jet: &Jet) -> bool {
    Field::under(jet).is_some_and(|field| deepest(jet, &field) > BREAKS_METERS)
}

/// Whether it lies on its skin.
pub(crate) fn rests(jet: &Jet, field: &Field) -> bool {
    deepest(jet, field) > 0.0
}

fn deepest(jet: &Jet, field: &Field) -> f32 {
    SKIDS
        .into_iter()
        .map(|skid| field.depth(jet.position + jet.attitude * skid.at))
        .fold(f32::NEG_INFINITY, f32::max)
}
