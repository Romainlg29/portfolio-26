//! Which of several jets a bot goes for.
use super::helmet::as_taught;
use crate::picture::Track;
use crate::view::View;
use glam::Vec3;

/// Another one has to be so much easier to get at, or it would turn to and fro.
const WORTH_TURNING_SHARE: f32 = 0.6;
/// How much farther one right behind seems than one ahead.
const BEHIND_SEEMS: f32 = 2.0;

/// How far off a jet seems, with the turn that it takes to fly at it.
fn effort(view: &View, track: &Track) -> Option<f32> {
    let nose = view.you.motion.attitude * Vec3::NEG_Z;
    let behind = (1.0 - nose.dot(track.direction)) / 2.0;

    Some(track.range_meters? * (1.0 + behind * (BEHIND_SEEMS - 1.0)))
}

/// The number of a jet that is worth leaving its target for, if there is one. It stays
/// with one that it could launch at.
pub fn better_target(view: &View) -> Option<u32> {
    if as_taught(view).0 >= 1.0 || view.is_fire_held {
        return None;
    }

    let own = view.target_track().and_then(|track| effort(view, track)).unwrap_or(f32::INFINITY);

    view.sensors
        .tracks
        .iter()
        .filter(|track| Some(track.id) != view.sensors.target_id)
        .filter_map(|track| Some((effort(view, track)?, track.id)))
        .min_by(|(one, _), (two, _)| one.total_cmp(two))
        .filter(|(effort, _)| *effort < own * WORTH_TURNING_SHARE)
        .map(|(_, id)| id)
}
