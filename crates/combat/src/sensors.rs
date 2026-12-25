//! What a pilot can know of the other jet: by eye, by radar and by its heat. All
//! else stays on the server, where no changed page can read it.
use crate::ground::Ground;
use crate::jet::Jet;
use crate::loadout::MissileKind;
use glam::Vec3;
use libm::cosf;
use serde::Serialize;

const EYES_METERS: f32 = 5_000.0;
/// As in the site's `sensors/tracks.ts`, each way off the nose.
const RADAR_REACH_RADIANS: f32 = 60.0 * RADIANS;
const INFRARED_REACH_RADIANS: f32 = 75.0 * RADIANS;
/// Ranges are those of a small arena, not of the site's radar page.
const RADAR_METERS: f32 = 16_000.0;
const RADAR_STEALTH_METERS: f32 = 7_000.0;
const INFRARED_METERS: f32 = 4_500.0;
/// How much farther the heat of a jet is seen in reheat, and from behind.
const REHEAT_SCALE: f32 = 2.2;
const TAIL_SCALE: f32 = 1.6;

const RADIANS: f32 = std::f32::consts::PI / 180.0;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sight {
    pub eyes: bool,
    pub radar: bool,
    pub infrared: bool,
}

impl Sight {
    pub fn is_any(self) -> bool {
        self.eyes || self.radar || self.infrared
    }

    /// Whether the sensor that a missile is aimed with has the other jet.
    pub fn is_seen_for(self, kind: MissileKind) -> bool {
        match kind {
            MissileKind::LongRange => self.radar,
            MissileKind::ShortRange => self.infrared,
        }
    }
}

/// Whether `target` lies within an angle of `ahead`, a unit vector at `from`.
pub fn is_within(from: Vec3, ahead: Vec3, target: Vec3, reach_radians: f32) -> bool {
    (target - from).normalize_or(ahead).dot(ahead) >= cosf(reach_radians)
}

/// What `seer` sees of `seen`, whose stores or open bay may give it away. No sensor sees
/// through a mountain.
pub fn look(seer: &Jet, seen: &Jet, is_stealthy: bool, ground: &Ground) -> Sight {
    if !ground.is_clear(seer.position, seen.position) {
        return Sight::default();
    }

    let meters = seer.position.distance(seen.position);
    let radar_meters = if is_stealthy { RADAR_STEALTH_METERS } else { RADAR_METERS };
    let away = (seen.position - seer.position).normalize_or(seer.nose());
    let from_behind = away.dot(seen.nose()).max(0.0);
    let heat = if seen.is_in_reheat() { REHEAT_SCALE } else { 1.0 };
    let infrared_meters = INFRARED_METERS * heat * (1.0 + (TAIL_SCALE - 1.0) * from_behind);
    let is_ahead = |reach| is_within(seer.position, seer.nose(), seen.position, reach);

    Sight {
        eyes: meters < EYES_METERS,
        radar: seer.airframe.has_radar() && meters < radar_meters && is_ahead(RADAR_REACH_RADIANS),
        infrared: meters < infrared_meters && is_ahead(INFRARED_REACH_RADIANS),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Quat;

    fn jet(z: f32, throttle: f32) -> Jet {
        Jet { throttle, ..Jet::new(Vec3::new(0.0, 4000.0, z), Quat::IDENTITY, 250.0) }
    }

    #[test]
    fn sees_a_jet_with_pylons_from_farther_off() {
        let (seer, seen) = (jet(0.0, 0.8), jet(-12_000.0, 0.8));

        assert!(look(&seer, &seen, false, Ground::get()).radar);
        assert!(!look(&seer, &seen, true, Ground::get()).is_any());
    }

    #[test]
    fn sees_the_heat_of_a_reheat_and_nothing_behind_itself() {
        let seer = jet(0.0, 0.8);

        assert!(!look(&seer, &jet(-9_000.0, 0.8), true, Ground::get()).infrared);
        assert!(look(&seer, &jet(-9_000.0, 1.1), true, Ground::get()).infrared);
        assert!(!look(&seer, &jet(9_000.0, 1.1), false, Ground::get()).is_any());
        assert_eq!(
            look(&seer, &jet(3_000.0, 1.1), false, Ground::get()),
            Sight { eyes: true, ..Sight::default() }
        );
    }

    #[test]
    fn sees_nothing_behind_a_ridge() {
        let low = |z: f32| Jet::new(Vec3::new(3_050.0, 700.0, z), Quat::IDENTITY, 250.0);
        let high = |z: f32| Jet::new(Vec3::new(3_050.0, 2_500.0, z), Quat::IDENTITY, 250.0);

        assert!(!look(&low(6_150.0), &low(150.0), false, Ground::get()).is_any());
        assert!(look(&high(6_150.0), &high(150.0), false, Ground::get()).radar);
    }
}
