//! A bot's head. It goes by the same word as a pilot: the short range missile is off axis,
//! so it looks over, and takes the jet with the helmet. It takes as long over that as
//! somebody has to.
use super::Bot;
use crate::fight::{Fight, LaunchRefusal, LockBy, STEP_SECONDS};
use crate::loadout::MissileKind;
use crate::view::View;

impl Bot {
    pub(super) fn use_helmet(&mut self, view: &View, fight: &mut Fight) {
        let has_taken = view.you.lock_on.is_some_and(|lock| lock.by == LockBy::Helmet);
        let is_off_axis = view.you.weapon == MissileKind::ShortRange
            && view.you.launch_refusal == Some(LaunchRefusal::OffAxis);
        let (Some(foe), Some(seconds), false, true) =
            (&view.foe, self.traits.seconds_to_helmet_lock, has_taken, is_off_axis)
        else {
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
    use glam::{Quat, Vec3};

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
}
