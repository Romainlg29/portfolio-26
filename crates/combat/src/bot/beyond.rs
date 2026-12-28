//! How a bot flies while the other jet is beyond sight: towards what its sensors tell, off
//! to the side once its own missile is on the way, and square to one that comes.
use super::Skill;
use crate::fight::Side;
use crate::loadout::MissileKind;
use crate::view::{Motion, SeenMissile, View};
use glam::{Quat, Vec3};
use libm::{cosf, sinf};

/// Nearer than this it is a dogfight like any other.
const NEAR_METERS: f32 = 12_000.0;
const CRUISE_METERS: f32 = 9_000.0;
/// How far ahead it aims for that height: the farther, the gentler it climbs.
const CLIMBS_WITHIN_METERS: f32 = 12_000.0;
/// Off the line to the other jet, and still well within what the radar covers.
const CRANK_RADIANS: f32 = 0.87;
/// How steeply it goes down as it turns square, for the ground to be behind it.
const NOTCH_DIVE: f32 = 0.35;

pub(super) struct Habits {
    /// Of the farthest that a missile locks, from where it launches one
    pub launches_within_share: f32,
    pub seconds_between_launches: f32,
    /// Whether it turns off to the side while its missile flies
    cranks: bool,
    /// From where it turns square to a missile
    notches_within_meters: f32,
}

impl Skill {
    pub(super) fn habits(self) -> Habits {
        match self {
            Self::Rookie => Habits {
                launches_within_share: 0.95,
                seconds_between_launches: 30.0,
                cranks: false,
                notches_within_meters: 0.0,
            },
            Self::Veteran => Habits {
                launches_within_share: 0.7,
                seconds_between_launches: 24.0,
                cranks: true,
                notches_within_meters: 5_000.0,
            },
            Self::Ace | Self::Ai => Habits {
                launches_within_share: 0.55,
                seconds_between_launches: 18.0,
                cranks: true,
                notches_within_meters: 8_000.0,
            },
        }
    }
}

/// Where to fly, or nothing once it is near enough for a dogfight.
pub(super) fn course(view: &View, side: Side, habits: &Habits) -> Option<Vec3> {
    let own = &view.you.motion;
    let coming = view.missiles.iter().find(|missile| {
        !missile.is_yours
            && missile.kind == MissileKind::LongRange
            && missile.position.distance(own.position) < habits.notches_within_meters
    });

    if let Some(missile) = coming {
        return Some(notch(own, missile));
    }

    let Some(track) = view.sensors.tracks.first() else {
        return Some(cruise(own, search(view, side)));
    };

    if track.range_meters.is_some_and(|meters| meters < NEAR_METERS) {
        return None;
    }

    let is_guiding = view.missiles.iter().any(|missile| missile.is_yours && missile.is_guided == Some(true));

    if habits.cranks && is_guiding {
        return Some(cruise(own, crank(own, track.direction)));
    }

    Some(cruise(own, track.direction))
}

/// Where a radar is heard from, or else over to where the other side began.
fn search(view: &View, side: Side) -> Vec3 {
    if let Some(warning) = view.sensors.radar_warnings.first() {
        let bearing = warning.bearing_radians;

        return Vec3::new(sinf(bearing), 0.0, -cosf(bearing));
    }

    let towards = if side == Side::One { Vec3::NEG_Z } else { Vec3::Z };
    let from_middle = view.you.motion.position.with_y(0.0);

    // Past the middle there is nothing more ahead: it comes round again
    if from_middle.dot(towards) > NEAR_METERS { -from_middle } else { towards }
}

/// Level, but for what it takes to get back to its height.
fn cruise(own: &Motion, way: Vec3) -> Vec3 {
    let level = way.with_y(0.0).normalize_or(Vec3::NEG_Z);
    let climb = ((CRUISE_METERS - own.position.y) / CLIMBS_WITHIN_METERS).clamp(-0.4, 0.3);

    (level + Vec3::Y * climb).normalize()
}

/// To the side that it flies to already: the missile keeps its radar, and the other jet's
/// missile gets a longer way.
fn crank(own: &Motion, direction: Vec3) -> Vec3 {
    let is_right = direction.cross(Vec3::Y).dot(own.velocity) > 0.0;
    let turn = if is_right { -CRANK_RADIANS } else { CRANK_RADIANS };

    Quat::from_rotation_y(turn) * direction
}

fn notch(own: &Motion, missile: &SeenMissile) -> Vec3 {
    let along = own.position - missile.position;
    let across = along.cross(Vec3::Y).normalize_or(Vec3::X);
    let nearer = if across.dot(own.velocity) < 0.0 { -across } else { across };

    (nearer + Vec3::NEG_Y * NOTCH_DIVE).normalize()
}
