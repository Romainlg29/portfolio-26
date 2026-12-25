//! A pilot for whoever finds nobody to fight. It reads the same view as a player, so
//! it knows no more, and holds the same stick.
use crate::fight::{ARENA_METERS, Fight, Side};
use crate::gun::MUZZLE_METERS_PER_SECOND;
use crate::jet::Controls;
use crate::loadout::MissileKind;
use crate::random::Random;
use crate::view::{PhaseName, View};
use glam::Vec3;
use libm::{acosf, atan2f, cosf};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Skill {
    #[default]
    Rookie,
    Veteran,
    Ace,
}

struct Traits {
    /// How far it pulls the stick
    most_pitch: f32,
    /// How often it thinks again where to go, in steps
    steps_between_thoughts: u32,
    seconds_between_launches: f32,
    /// How likely it is, each step with a missile near, to let a decoy go
    decoy_chance: f32,
    gun_meters: f32,
    /// How far beside its mark it fires already
    gun_radians: f32,
}

impl Skill {
    fn traits(self) -> Traits {
        match self {
            Self::Rookie => Traits {
                most_pitch: 0.5,
                steps_between_thoughts: 40,
                seconds_between_launches: 14.0,
                decoy_chance: 0.008,
                gun_meters: 600.0,
                gun_radians: 0.05,
            },
            Self::Veteran => Traits {
                most_pitch: 0.75,
                steps_between_thoughts: 18,
                seconds_between_launches: 8.0,
                decoy_chance: 0.02,
                gun_meters: 800.0,
                gun_radians: 0.03,
            },
            Self::Ace => Traits {
                most_pitch: 1.0,
                steps_between_thoughts: 6,
                seconds_between_launches: 5.0,
                decoy_chance: 0.05,
                gun_meters: 1_000.0,
                gun_radians: 0.015,
            },
        }
    }
}

const LOWEST_METERS: f32 = 900.0;
/// How far ahead it minds the ground.
const LOOKS_AHEAD_SECONDS: f32 = 6.0;
const SHORT_RANGE_WITHIN_METERS: f32 = 3_500.0;
const FEARS_MISSILES_WITHIN_METERS: f32 = 3_000.0;
const CORNER_SPEED: f32 = 190.0;

pub struct Bot {
    side: Side,
    traits: Traits,
    random: Random,
    /// Where it wants to go, a unit vector
    course: Vec3,
    steps_to_thought: u32,
    seconds_to_launch: f32,
    /// Where it last saw the other one
    last_seen: Vec3,
}

impl Bot {
    pub fn new(side: Side, skill: Skill, seed: u64) -> Self {
        Self {
            side,
            traits: skill.traits(),
            random: Random::new(seed),
            course: Vec3::ZERO,
            steps_to_thought: 0,
            seconds_to_launch: 2.0,
            last_seen: Vec3::Y * 4_000.0,
        }
    }

    /// Does its part, before each step of the fight.
    pub fn act(&mut self, fight: &mut Fight) {
        let view = fight.view(self.side);

        match view.phase {
            PhaseName::Waiting => return fight.be_ready(self.side),
            PhaseName::Live => {}
            _ => return,
        }

        if self.steps_to_thought == 0 {
            self.course = self.think(&view);
            self.steps_to_thought = self.traits.steps_between_thoughts;
        }

        self.steps_to_thought -= 1;
        fight.control(self.side, view.step, self.fly(&view));
        self.use_missiles(&view, fight);

        if self.is_hunted(&view) && self.random.happens(self.traits.decoy_chance) {
            fight.release_decoy(self.side);
        }
    }

    fn think(&mut self, view: &View) -> Vec3 {
        let own = &view.you.motion;

        if let Some(foe) = &view.foe {
            self.last_seen = foe.motion.position;
        }

        let from_middle = own.position.with_y(0.0);
        let is_near_edge = from_middle.length() > ARENA_METERS * 0.85;
        let level = if is_near_edge { -from_middle } else { own.velocity.with_y(0.0) };
        let level = level.normalize_or(Vec3::NEG_Z);

        if own.position.y + own.velocity.y * LOOKS_AHEAD_SECONDS < LOWEST_METERS {
            return (level + Vec3::Y).normalize();
        }

        if is_near_edge {
            return level;
        }

        // Square to a missile that is nearly there, which is hardest to follow
        if let Some(missile) = view.missiles.iter().find(|missile| !missile.is_yours)
            && missile.position.distance(own.position) < FEARS_MISSILES_WITHIN_METERS
        {
            let across = missile.velocity.cross(Vec3::Y).normalize_or(Vec3::X);
            let nearer = if across.dot(own.velocity) < 0.0 { -across } else { across };

            return nearer;
        }

        match &view.foe {
            Some(foe) => {
                let away = foe.motion.position - own.position;
                let seconds = away.length() / (MUZZLE_METERS_PER_SECOND + own.velocity.length());

                (away + foe.motion.velocity * seconds).normalize_or(Vec3::NEG_Z)
            }
            None => (self.last_seen - own.position).normalize_or(Vec3::NEG_Z),
        }
    }

    /// Rolls until the course lies above the canopy, and pulls.
    fn fly(&self, view: &View) -> Controls {
        let own = &view.you.motion;
        let to_course = own.attitude.inverse() * self.course;
        let off_nose = acosf((-to_course.z).clamp(-1.0, 1.0));
        let speed = own.velocity.length();
        let throttle = if off_nose > 0.5 && speed > CORNER_SPEED * 1.4 { 0.7 } else { 1.05 };
        let is_firing = view.foe.as_ref().is_some_and(|foe| {
            foe.motion.position.distance(own.position) < self.traits.gun_meters
                && off_nose < self.traits.gun_radians
        });

        // So near to it that a roll would only throw it off
        if off_nose < 0.06 {
            let (pitch, yaw) = (to_course.y * 6.0, to_course.x * 6.0);
            let level = own.attitude.inverse() * Vec3::Y;

            return Controls { pitch, yaw, roll: level.x * 0.3, throttle, airbrake: 0.0, is_firing };
        }

        let bank_off = atan2f(to_course.x, to_course.y);
        let pull = (off_nose * 2.5).min(1.0) * cosf(bank_off).max(0.0);

        Controls {
            pitch: pull * self.traits.most_pitch,
            roll: (bank_off * 1.4).clamp(-1.0, 1.0),
            yaw: 0.0,
            throttle,
            airbrake: 0.0,
            is_firing,
        }
    }

    fn use_missiles(&mut self, view: &View, fight: &mut Fight) {
        self.seconds_to_launch -= crate::fight::STEP_SECONDS;
        let Some(foe) = &view.foe else { return };
        let has = |kind: MissileKind| fight.combatants[self.side as usize].loadout.has(kind);
        let meters = foe.motion.position.distance(view.you.motion.position);
        let nearby =
            if meters < SHORT_RANGE_WITHIN_METERS { MissileKind::ShortRange } else { MissileKind::LongRange };
        let wanted = if has(nearby) { nearby } else { nearby.other() };

        if wanted != view.you.weapon {
            fight.switch_weapon(self.side);
        } else if view.you.lock >= 1.0 && self.seconds_to_launch <= 0.0 {
            fight.launch(self.side);
            self.seconds_to_launch = self.traits.seconds_between_launches;
        }
    }

    fn is_hunted(&self, view: &View) -> bool {
        view.missiles.iter().any(|missile| {
            !missile.is_yours
                && missile.position.distance(view.you.motion.position) < FEARS_MISSILES_WITHIN_METERS
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fight::{Ending, Outcome, STEPS_PER_SECOND};
    use glam::Quat;
    use std::collections::BTreeMap;

    fn play(skills: [Skill; 2], seed: u64) -> (Outcome, u32) {
        let mut fight = Fight::new(Default::default(), seed);
        let mut bots =
            [Bot::new(Side::One, skills[0], seed * 2), Bot::new(Side::Two, skills[1], seed * 2 + 1)];

        loop {
            bots.iter_mut().for_each(|bot| bot.act(&mut fight));
            fight.step();

            for combatant in &fight.combatants {
                assert!(combatant.jet.position.is_finite() && combatant.jet.attitude.is_normalized());
            }

            if let Some(outcome) = fight.outcome() {
                return (outcome, fight.steps() / STEPS_PER_SECOND);
            }
        }
    }

    #[test]
    fn fights_come_to_an_end_worth_watching() {
        let mut endings = BTreeMap::new();
        let mut seconds = Vec::new();

        for seed in 0..60 {
            let (outcome, length) = play([Skill::Veteran; 2], seed);
            *endings.entry(format!("{:?}", outcome.ending)).or_insert(0) += 1;
            seconds.push(length);
        }

        seconds.sort_unstable();
        println!("{endings:?}, half are over after {} s", seconds[30]);
        assert!(endings.get("ShotDown").is_some_and(|times| *times > 40), "{endings:?}");
        assert!(seconds[30] > 20, "{seconds:?}");
    }

    #[test]
    fn the_better_pilot_wins_from_either_side() {
        let mut wins = [0; 2];

        for seed in 0..60 {
            let is_swapped = seed % 2 == 1;
            let skills = if is_swapped { [Skill::Rookie, Skill::Ace] } else { [Skill::Ace, Skill::Rookie] };
            let ace = if is_swapped { Side::Two } else { Side::One };

            if let Some(winner) = play(skills, seed).0.winner {
                wins[usize::from(winner != ace)] += 1;
            }
        }

        println!("ace {}, rookie {}", wins[0], wins[1]);
        assert!(wins[0] > wins[1] * 2, "{wins:?}");
    }

    #[test]
    fn goes_the_same_way_from_the_same_seed() {
        assert_eq!(play([Skill::Ace; 2], 3), play([Skill::Ace; 2], 3));
    }

    #[test]
    fn minds_the_ground() {
        for seed in 0..20 {
            assert_ne!(play([Skill::Rookie; 2], seed).0.ending, Ending::Crashed);
        }
    }

    #[test]
    fn turns_towards_what_lies_behind() {
        let bot = Bot { course: Vec3::Z, ..Bot::new(Side::One, Skill::Ace, 1) };
        let view = Fight::new(Default::default(), 1).view(Side::One);
        assert_eq!(view.you.motion.attitude, Quat::IDENTITY);
        assert!(bot.fly(&view).pitch.abs() + bot.fly(&view).roll.abs() > 0.5);
    }
}
