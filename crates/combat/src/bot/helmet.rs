//! A bot's head. A lock comes by itself all over the sensor's cone, and a bot that made use
//! of that at once would be better than its skill. So it points the jet, or looks over at
//! what is far beside the nose and takes it with the helmet, as long as somebody needs to.
use super::Bot;
use crate::fight::{Fight, LaunchRefusal, LockBy, STEP_SECONDS};
use crate::loadout::MissileKind;
use crate::picture::Source;
use crate::sensors::is_within;
use crate::view::{SeenJet, View};
use glam::Vec3;

/// Farther beside the nose than this it does not count as pointed at.
const POINTED_RADIANS: f32 = 0.9;
/// The same for the long range missile, which it launches at nothing else.
const POINTED_LONG_RANGE_RADIANS: f32 = 0.6;
/// Farther off the nose than this no bot launches it at all.
const LONG_RANGE_LAUNCH_RADIANS: f32 = 1.05;

fn is_pointed_at(view: &View, foe: &SeenJet, radians: f32) -> bool {
    let own = &view.you.motion;

    is_within(own.position, own.attitude * Vec3::NEG_Z, foe.motion.position, radians)
}

fn has_taken(view: &View) -> bool {
    view.you.lock_on.is_some_and(|lock| lock.by == LockBy::Helmet)
}

/// Whether it would launch at what is locked, by where that is.
pub(super) fn is_aimed(view: &View, foe: &SeenJet) -> bool {
    match view.you.weapon {
        MissileKind::LongRange => is_pointed_at(view, foe, POINTED_LONG_RANGE_RADIANS),
        MissileKind::ShortRange => has_taken(view) || is_pointed_at(view, foe, POINTED_RADIANS),
    }
}

/// The lock and the refusal as a bot goes by them. It was taught to launch a long range
/// missile only by its radar and near its nose, and keeps to that, whatever else it may do.
pub(super) fn as_taught(view: &View) -> (f32, Option<LaunchRefusal>) {
    use LaunchRefusal::{FireHeld, NoLock, NoMissile, NoRadar, OffAxis, TooClose, TooFar};
    let refusal = view.you.launch_refusal;

    if view.you.weapon != MissileKind::LongRange || matches!(refusal, Some(NoMissile | FireHeld)) {
        return (view.you.lock, refusal);
    }

    let by_radar = view.target_track().filter(|track| track.sources.contains(&Source::Radar));
    let Some(track) = by_radar else { return (0.0, Some(NoRadar)) };
    let nose = view.you.motion.attitude * Vec3::NEG_Z;
    let lock = view.you.radar_lock;

    match refusal {
        Some(TooClose | TooFar) => (0.0, refusal),
        _ if nose.angle_between(track.direction) > LONG_RANGE_LAUNCH_RADIANS => (0.0, Some(OffAxis)),
        None if lock < 1.0 => (lock, Some(NoLock)),
        _ => (lock, refusal),
    }
}

impl Bot {
    /// Whether its level lets it launch at one who is there. A pilot's own jet has no
    /// such limit: a missile locks and leaves all round.
    pub(super) fn may_launch_at(&self, view: &View, foe: &SeenJet) -> bool {
        is_pointed_at(view, foe, self.traits.launch_radians)
    }

    pub(super) fn use_helmet(&mut self, view: &View, fight: &mut Fight) {
        use LaunchRefusal::{NoLock, OffAxis, Reloading};
        let is_in_reach = view.you.weapon == MissileKind::ShortRange
            && matches!(view.you.launch_refusal, None | Some(NoLock | OffAxis | Reloading));
        let beside = view.foe.as_ref().filter(|foe| is_in_reach && !is_aimed(view, foe));
        let (Some(foe), Some(seconds)) = (beside, self.traits.seconds_to_helmet_lock) else {
            self.seconds_looking = 0.0;

            return;
        };

        self.seconds_looking += STEP_SECONDS;

        if self.seconds_looking >= seconds {
            let towards = foe.motion.position - view.you.motion.position;
            fight.helmet_lock(self.side, Some(towards.to_array()));
            self.seconds_looking = 0.0;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::Skill;
    use super::*;
    use crate::fight::{STEPS_PER_SECOND, Side};
    use crate::jet::Jet;
    use glam::Quat;

    /// How long until it has launched at one who stays 1.5 km off, 60 degrees beside its
    /// nose. None if it has not after eight seconds.
    fn launches_after(skill: Skill) -> Option<f32> {
        let mut fight = Fight::new(Default::default(), 1).with_fire_free();
        let mut bot = Bot::new(Side::One, skill, 1);
        Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));

        while !fight.is_live() {
            fight.step();
        }

        for step in 0..STEPS_PER_SECOND * 8 {
            let own = fight.combatants[0].jet;
            let way = own.attitude * (Quat::from_rotation_y(-60.0_f32.to_radians()) * Vec3::NEG_Z);
            fight.combatants[1].jet = Jet { position: own.position + way * 1_500.0, ..own };
            fight.step();
            let view = fight.view(Side::One);
            bot.use_helmet(&view, &mut fight);
            bot.use_missiles(&view, &mut fight);

            if !fight.missiles.is_empty() {
                return Some(step as f32 * STEP_SECONDS);
            }
        }

        None
    }

    #[test]
    fn the_better_pilot_is_quicker_with_the_helmet_and_a_rookie_has_none() {
        let [ace, veteran] = [Skill::Ace, Skill::Veteran].map(|skill| launches_after(skill).unwrap());

        assert!(ace < veteran && ace > 1.0, "{ace} {veteran}");
        assert_eq!(launches_after(Skill::Rookie), None);
    }

    /// Whether each level would launch at one who is so far off its nose.
    fn launches_at(degrees: f32) -> [bool; 3] {
        let mut fight = Fight::new(Default::default(), 1).with_fire_free();
        Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));

        while !fight.is_live() {
            fight.step();
        }

        let own = fight.combatants[0].jet;
        let way = own.attitude * (Quat::from_rotation_y(-degrees.to_radians()) * Vec3::NEG_Z);
        fight.combatants[1].jet = Jet { position: own.position + way * 1_500.0, ..own };
        fight.step();
        let view = fight.view(Side::One);
        let foe = view.foe.as_ref().expect("its cameras see all round");

        [Skill::Rookie, Skill::Veteran, Skill::Ace]
            .map(|skill| Bot::new(Side::One, skill, 1).may_launch_at(&view, foe))
    }

    #[test]
    fn the_better_pilot_launches_farther_off_its_nose() {
        assert_eq!(launches_at(30.0), [true, true, true]);
        assert_eq!(launches_at(80.0), [false, true, true]);
        assert_eq!(launches_at(170.0), [false, false, true]);
    }
}
