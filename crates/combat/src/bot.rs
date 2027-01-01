//! A pilot for whoever finds nobody to fight. It reads the same view as a player, so
//! it knows no more, and holds the same stick.
use crate::airframe::{Airframe, Part};
use crate::battle::{Battle, Terms};
use crate::fight::{Fight, Side};
use crate::ground::Ground;
use crate::gun::MUZZLE_METERS_PER_SECOND;
use crate::jet::{Controls, MAXIMUM_THROTTLE};
use crate::loadout::MissileKind;
use crate::overspeed::Exposed;
use crate::random::Random;
use crate::view::{Damage, Motion, PhaseName, View};
use glam::Vec3;
use libm::{acosf, atan2f, cosf};
use serde::{Deserialize, Serialize};
use std::f32::consts::PI;

mod beyond;
mod gunner;
mod helmet;
mod network;
mod neural;
mod target;

use gunner::{Gunner, Marksmanship};

pub use beyond::Habits;
pub use network::{INTERFACE, Layer, MEMORY, Memory, ModelError, Network, was_taught};
pub use neural::{
    CONTACTS, Choice, FEATURES, HEADS, LOGITS, OBSERVATIONS, OWN, Reflexes, STEPS_BETWEEN_CHOICES,
};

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
    /// How hard an engine burns before it is given up. A rookie never thinks of it
    bears_fire: f32,
    /// How long it takes to turn its head and take with the helmet what is off its nose.
    /// None for one who only points the jet
    seconds_to_helmet_lock: Option<f32>,
    /// How far off its nose, each way, the other one may be as it launches a missile
    launch_radians: f32,
    gun_meters: f32,
    /// How far beside its mark it fires already
    gun_radians: f32,
    /// How it shoots where there are only guns
    marksmanship: Marksmanship,
    /// What it knows to do beside pointing at the other one
    moves: &'static [Move],
}

/// What a trained pilot does at some moments, in place of flying at the other one.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Move {
    /// Turns across whoever is behind it, which spoils their aim
    Break,
    /// Brakes hard in that turn, for one who comes in too fast to shoot past
    Brake,
    /// Goes up over a turn that it is too fast to follow, and comes down behind it
    YoYo,
    /// Lets the nose down for speed, as nothing turns without it
    Dive,
}

impl Skill {
    /// How a bot of this skill flies beyond sight.
    pub fn long_range_habits(self) -> Habits {
        self.habits()
    }

    fn traits(self) -> Traits {
        match self {
            Self::Rookie => Traits {
                most_pitch: 0.5,
                steps_between_thoughts: 40,
                seconds_between_launches: 14.0,
                decoy_chance: 0.008,
                bears_fire: 1.1,
                seconds_to_helmet_lock: None,
                launch_radians: PI / 4.0,
                gun_meters: 600.0,
                gun_radians: 0.05,
                marksmanship: Marksmanship {
                    minds_turns: 0.4,
                    fires_within_radians: 0.03,
                    fires_within_meters: 800.0,
                    turns_at_speed: 280.0,
                },
                moves: &[],
            },
            Self::Veteran => Traits {
                most_pitch: 0.75,
                steps_between_thoughts: 18,
                seconds_between_launches: 8.0,
                decoy_chance: 0.02,
                bears_fire: 0.7,
                seconds_to_helmet_lock: Some(2.3),
                launch_radians: PI * 5.0 / 9.0,
                gun_meters: 800.0,
                gun_radians: 0.03,
                marksmanship: Marksmanship {
                    minds_turns: 0.8,
                    fires_within_radians: 0.02,
                    fires_within_meters: 950.0,
                    turns_at_speed: 240.0,
                },
                moves: &[Move::Break, Move::Dive],
            },
            Self::Ace => Traits {
                most_pitch: 1.0,
                steps_between_thoughts: 6,
                seconds_between_launches: 5.0,
                decoy_chance: 0.05,
                bears_fire: 0.4,
                seconds_to_helmet_lock: Some(1.5),
                launch_radians: PI,
                gun_meters: 1_000.0,
                gun_radians: 0.015,
                marksmanship: Marksmanship {
                    minds_turns: 1.0,
                    fires_within_radians: 0.015,
                    fires_within_meters: 1_100.0,
                    turns_at_speed: 215.0,
                },
                moves: &[Move::Brake, Move::Break, Move::Dive, Move::YoYo],
            },
        }
    }
}

impl Move {
    /// Whether this is the moment for it.
    fn is_due(self, own: &Motion, foe: &Motion) -> bool {
        let away = foe.position - own.position;
        let meters = away.length();
        let to_foe = away.normalize_or(Vec3::NEG_Z);
        let (own_nose, foe_nose) = (own.attitude * Vec3::NEG_Z, foe.attitude * Vec3::NEG_Z);
        // It is behind, and looks this way
        let is_chased = own_nose.dot(to_foe) < -0.3 && foe_nose.dot(-to_foe) > 0.85;
        let closing = (own.velocity - foe.velocity).dot(to_foe);

        match self {
            Self::Brake => is_chased && meters < PASSED_WITHIN_METERS && closing > 15.0,
            Self::Break => is_chased && meters < CHASED_WITHIN_METERS,
            Self::Dive => {
                own.velocity.length() < SLOW_SPEED
                    && own.position.y > lowest_meters(own) + LEAST_DIVE_METERS
                    && meters > 600.0
            }
            Self::YoYo => {
                let is_crossing = foe_nose.dot(to_foe).abs() < 0.7;

                closing > 90.0 && meters < YO_YO_WITHIN_METERS && is_crossing && own_nose.dot(to_foe) > 0.5
            }
        }
    }

    /// Where it leads, a unit vector.
    fn course(self, own: &Motion, foe: &Motion) -> Vec3 {
        let to_foe = (foe.position - own.position).normalize_or(Vec3::NEG_Z);
        let level = own.velocity.with_y(0.0).normalize_or(Vec3::NEG_Z);
        let course = match self {
            // The side that its wings already lean to: rolling over takes too long
            Self::Break | Self::Brake => {
                let lift = own.attitude * Vec3::Y;
                let across = lift - to_foe * lift.dot(to_foe);

                across.normalize_or(level) + to_foe * 0.4 + Vec3::NEG_Y * 0.15
            }
            // Behind it, and over it
            Self::YoYo => to_foe - foe.velocity.normalize_or(Vec3::ZERO) * 0.35 + Vec3::Y * 0.55,
            Self::Dive => to_foe.with_y(0.0).normalize_or(level) + Vec3::NEG_Y * 0.35,
        };

        course.normalize_or(level)
    }
}

/// Over the ground that it flies towards.
const LOWEST_METERS: f32 = 500.0;
/// How far ahead it minds that ground, and how soon it would be too low.
const LOOKS_AHEAD_SECONDS: f32 = 14.0;
const SINKS_SECONDS: f32 = 9.0;
const LEAST_DIVE_METERS: f32 = 900.0;
const SHORT_RANGE_WITHIN_METERS: f32 = 3_500.0;
const FEARS_MISSILES_WITHIN_METERS: f32 = 3_000.0;
const CORNER_SPEED: f32 = 190.0;
/// With less than this it saves its reheat.
const FUEL_FOR_REHEAT_KILOGRAMS: f32 = 500.0;
/// Slower than this it has to dive to turn at all.
const SLOW_SPEED: f32 = 135.0;
/// Somebody behind is a threat within this, and so near that they may shoot past.
const CHASED_WITHIN_METERS: f32 = 1_800.0;
const PASSED_WITHIN_METERS: f32 = 550.0;
const YO_YO_WITHIN_METERS: f32 = 1_200.0;

/// How low it goes with what lies ahead, in metres over the sea.
fn lowest_meters(own: &Motion) -> f32 {
    Ground::get().highest_ahead(own.position, own.velocity, LOOKS_AHEAD_SECONDS) + LOWEST_METERS
}

/// Where to fly to stay off the ground and inside of the arena, or nothing while neither
/// is near.
fn safety(view: &View, battle: Battle) -> Option<Vec3> {
    let Terms { arena_meters, .. } = battle.terms();
    let own = &view.you.motion;
    let from_middle = own.position.with_y(0.0);
    let is_crippled = is_crippled(&view.you.frame());
    let edge_share = if is_crippled { NEAR_EDGE_CRIPPLED_SHARE } else { NEAR_EDGE_SHARE };
    let is_near_edge = from_middle.length() > arena_meters * edge_share;
    let level = if is_near_edge { -from_middle } else { own.velocity.with_y(0.0) };
    let level = level.normalize_or(Vec3::NEG_Z);
    let sinks_seconds = if is_crippled { SINKS_SECONDS * CRIPPLED_CARE } else { SINKS_SECONDS };

    if own.position.y + own.velocity.y * sinks_seconds < lowest_meters(own) {
        return Some((level + Vec3::Y).normalize());
    }

    is_near_edge.then_some(level)
}

/// How far it pulls the stick at most with a wing gone: the other one soon rolls it over.
const MOST_TORN_PITCH: f32 = 0.6;
/// Of the arena, from where it turns back, and from where with a jet that turns badly.
const NEAR_EDGE_SHARE: f32 = 0.85;
const NEAR_EDGE_CRIPPLED_SHARE: f32 = 0.7;
/// How much sooner a jet that climbs badly minds the ground.
const CRIPPLED_CARE: f32 = 1.5;

/// With this much left of itself it pulls as hard as it likes, and with this little no
/// harder than it can rest at. In between, the less it has, the more it holds back.
const PACED_STAMINA: [f32; 2] = [0.15, 0.8];
/// The same with somebody behind it, or a missile: it gives nearly all, but never faints.
const PRESSED_STAMINA: [f32; 2] = [0.1, 0.3];
/// Some four and a half g, at which it rests.
const RESTING_PITCH: f32 = 0.45;

/// Of how a whole jet answers the stick, what is little enough to fly it with care.
const BADLY_TURNING: f32 = 0.6;

/// Whether it turns or climbs far worse than a whole jet.
fn is_crippled(airframe: &Airframe) -> bool {
    airframe.is_torn()
        || [Part::LeftEngine, Part::RightEngine].into_iter().any(|part| airframe.has_lost(part))
        || airframe.pitch_share() < BADLY_TURNING
        || airframe.roll_share() < BADLY_TURNING
}

/// How far beside the other one it passes while fire is held.
const PASSES_ASIDE_METERS: f32 = 250.0;

/// Square to the way to the other one, on the side that it flies to already.
fn aside(own: &Motion, away: Vec3) -> Vec3 {
    let right = away.cross(Vec3::Y).normalize_or(Vec3::X);

    if right.dot(own.velocity) < 0.0 { -right } else { right }
}

/// Of the speed that its wings bear, from where it takes the power off, and from where it
/// brakes too: whatever it is after, it is not worth a wing.
const EASES_OFF_FROM: f32 = 0.96;
const BRAKES_FROM: f32 = 0.99;

/// Holds the jet to what it bears.
fn within_speed(view: &View, controls: Controls) -> Controls {
    let share = view.you.motion.rush().share_of(Exposed::Airframe);

    Controls {
        throttle: if share > EASES_OFF_FROM { 0.0 } else { controls.throttle },
        airbrake: if share > BRAKES_FROM { 1.0 } else { controls.airbrake },
        ..controls
    }
}

pub struct Bot {
    side: Side,
    skill: Skill,
    /// How it flies beyond sight
    habits: beyond::Habits,
    traits: Traits,
    random: Random,
    /// Where it wants to go, a unit vector
    course: Vec3,
    /// The move that it is in, if it is in one
    in_move: Option<Move>,
    steps_to_thought: u32,
    seconds_to_launch: f32,
    /// How long it has had a jet off its nose that the helmet could take
    seconds_looking: f32,
    /// Where it last saw the other one
    last_seen: Option<Vec3>,
    /// Whether it uses its gun and missiles: a target does not
    is_armed: bool,
    gunner: Gunner,
    /// What a trained pilot keeps in its head, and none for the others
    mind: Option<Box<neural::Mind>>,
}

impl Bot {
    pub fn new(side: Side, skill: Skill, seed: u64) -> Self {
        Self {
            side,
            skill,
            habits: skill.habits(),
            traits: skill.traits(),
            random: Random::new(seed),
            course: Vec3::ZERO,
            in_move: None,
            steps_to_thought: 0,
            seconds_to_launch: 2.0,
            seconds_looking: 0.0,
            last_seen: None,
            is_armed: true,
            gunner: Gunner::default(),
            mind: None,
        }
    }

    /// A target that flies and dodges as a trained pilot does, and never shoots.
    pub fn bandit(side: Side, seed: u64) -> Self {
        Self { is_armed: false, ..Self::new(side, Skill::Veteran, seed) }
    }

    /// One for a lesson: it chases as a rookie does, with nothing but its gun.
    pub fn chaser(side: Side, seed: u64) -> Self {
        Self::new(side, Skill::Rookie, seed)
    }

    /// Another, which only has missiles to shoot with.
    pub fn launcher(side: Side, seed: u64) -> Self {
        let mut bot = Self::new(side, Skill::Rookie, seed);
        bot.traits.gun_meters = 0.0;
        bot.traits.seconds_between_launches = 9.0;

        bot
    }

    /// And one that comes on and never shoots.
    pub fn trespasser(side: Side, seed: u64) -> Self {
        Self { is_armed: false, ..Self::new(side, Skill::Rookie, seed) }
    }

    /// A bot with habits of its own, some way off those of its skill or of its network, so
    /// that a pilot that is trained against it cannot learn it by heart. Give it the network
    /// first, if it is to have one.
    pub fn varied(mut self) -> Self {
        let mut around = |value: f32| value * (0.7 + 0.6 * self.random.share());
        let traits = &mut self.traits;
        traits.most_pitch = around(traits.most_pitch).min(1.0);
        traits.steps_between_thoughts = around(traits.steps_between_thoughts as f32).max(1.0) as u32;
        traits.seconds_between_launches = around(traits.seconds_between_launches);
        traits.decoy_chance = around(traits.decoy_chance);
        traits.bears_fire = around(traits.bears_fire);
        traits.gun_meters = around(traits.gun_meters);
        traits.gun_radians = around(traits.gun_radians);
        // How it fights beyond sight
        let habits = &mut self.habits;
        habits.launches_within_share = around(habits.launches_within_share).min(0.95);
        habits.seconds_between_launches = around(habits.seconds_between_launches);
        habits.crank_radians = around(habits.crank_radians);
        habits.notches_within_meters = around(habits.notches_within_meters);
        habits.cruise_meters = around(habits.cruise_meters);

        // And within sight, where a network flies it: some are slow to answer, some gentle,
        // some patient with their missiles
        if let Some(mind) = &mut self.mind {
            let reflexes = &mut mind.reflexes;
            let slower = 1 + (self.random.share() * self.random.share() * 4.0) as u32;
            reflexes.steps_between_choices *= slower;
            reflexes.most_pitch = (reflexes.most_pitch * (0.65 + 0.45 * self.random.share())).min(1.0);
            reflexes.seconds_between_launches *= 0.6 + 2.0 * self.random.share();
            reflexes.launch_scale *= 0.7 + 0.5 * self.random.share();
            reflexes.gun_meters *= 0.7 + 0.45 * self.random.share();
            reflexes.uses_decoys = reflexes.uses_decoys && self.random.happens(0.9);
        }

        self
    }

    /// The same pilot, but twice as quick to answer and sooner to launch again, for
    /// another to learn against.
    pub fn hastened(mut self) -> Self {
        let half = |steps: u32| (steps / 2).max(1);
        self.traits.steps_between_thoughts = half(self.traits.steps_between_thoughts);
        self.traits.seconds_between_launches *= 0.6;
        self.habits.seconds_between_launches *= 0.6;

        if let Some(mind) = &mut self.mind {
            mind.reflexes.steps_between_choices = half(mind.reflexes.steps_between_choices);
            mind.reflexes.seconds_between_launches *= 0.6;
        }

        self
    }

    /// Gives a trained pilot other reflexes, to find out which are best. Others are left
    /// as they are.
    pub fn with_reflexes(mut self, reflexes: Reflexes) -> Self {
        if let Some(mind) = &mut self.mind {
            mind.reflexes = reflexes;
        }

        self
    }

    /// Flies beyond sight as told, to find out what is best there.
    pub fn with_habits(mut self, habits: Habits) -> Self {
        self.habits = habits;

        self
    }

    /// Does its part, before each step of the fight.
    pub fn act(&mut self, fight: &mut Fight) {
        let view = fight.view(self.side);

        match view.phase {
            PhaseName::Waiting => return fight.be_ready(self.side),
            PhaseName::Live => {}
            _ => return,
        }

        if let Some(mind) = &mut self.mind {
            mind.remember(&view);

            if !neural::is_beyond_sight(&view, fight.battle(), mind.reflexes.near_meters) {
                return self.fly_by_choice(&view, fight);
            }
        }

        if self.steps_to_thought == 0 {
            if let Some(target) = target::better_target(&view) {
                fight.select(self.side, target);
            }
            self.course = self.think(&view, fight.battle(), fight.middle());
            self.steps_to_thought = self.traits.steps_between_thoughts;
        }

        self.steps_to_thought -= 1;
        let mut controls = if fight.battle() == Battle::Guns {
            self.fly_for_guns(&view, fight.battle())
        } else {
            self.fly(&view)
        };
        controls.is_firing &= self.is_armed;
        fight.control(self.side, view.step, within_speed(&view, controls));

        if self.is_armed {
            self.use_helmet(&view, fight);
            self.use_missiles(&view, fight);
        }

        self.put_out_fires(&view, fight);

        if self.is_hunted(&view) && self.random.happens(self.traits.decoy_chance) {
            fight.release_decoy(self.side);
            fight.release_chaff(self.side);
        }
    }

    fn put_out_fires(&self, view: &View, fight: &mut Fight) {
        if view
            .you
            .damage
            .is_some_and(|Damage { fires: [left, right, _], .. }| left.max(right) > self.traits.bears_fire)
        {
            fight.put_out_fire(self.side);
        }
    }

    fn think(&mut self, view: &View, battle: Battle, middle: Vec3) -> Vec3 {
        let own = &view.you.motion;
        self.in_move = None;

        if let Some(foe) = &view.foe {
            self.last_seen = Some(foe.motion.position);
        }

        if let Some(course) = safety(view, battle) {
            return course;
        }

        if battle == Battle::Bvr
            && let Some(course) = beyond::course(view, middle, &self.habits)
        {
            return course;
        }

        // Square to a missile that is nearly there, which is hardest to follow
        if let Some(missile) = view.missiles.iter().find(|missile| !missile.is_yours && !missile.is_friend)
            && missile.position.distance(own.position) < FEARS_MISSILES_WITHIN_METERS
        {
            let across = missile.velocity.cross(Vec3::Y).normalize_or(Vec3::X);
            let nearer = if across.dot(own.velocity) < 0.0 { -across } else { across };

            return nearer;
        }

        match &view.foe {
            Some(foe) => {
                self.in_move =
                    self.traits.moves.iter().copied().find(|a_move| a_move.is_due(own, &foe.motion));

                if let Some(a_move) = self.in_move {
                    return a_move.course(own, &foe.motion);
                }

                let away = foe.motion.position - own.position;

                // There is nothing to aim yet, and they would run into each other
                if view.is_fire_held {
                    return (away + aside(own, away) * PASSES_ASIDE_METERS).normalize_or(Vec3::NEG_Z);
                }

                let seconds = away.length() / (MUZZLE_METERS_PER_SECOND + own.velocity.length());

                (away + foe.motion.velocity * seconds).normalize_or(Vec3::NEG_Z)
            }
            None => (self.last_seen.unwrap_or(middle + Vec3::Y * 4_000.0) - own.position)
                .normalize_or(Vec3::NEG_Z),
        }
    }

    /// Rolls until the course lies above the canopy, and pulls.
    fn fly(&self, view: &View) -> Controls {
        let own = &view.you.motion;
        let to_course = own.attitude.inverse() * self.course;
        let off_nose = acosf((-to_course.z).clamp(-1.0, 1.0));
        let speed = own.velocity.length();
        let is_braking = self.in_move == Some(Move::Brake);
        let airbrake = f32::from(is_braking);
        // What it still has to pull and to roll with
        let airframe = view.you.frame();
        let most_pitch = if airframe.is_torn() {
            self.traits.most_pitch.min(MOST_TORN_PITCH)
        } else {
            self.traits.most_pitch
        };
        let is_pressed = self.in_move == Some(Move::Break) || is_braking || self.is_hunted(view);
        let [spent, fit] = if is_pressed { PRESSED_STAMINA } else { PACED_STAMINA };
        let freshness = ((view.you.stamina - spent) / (fit - spent)).clamp(0.0, 1.0);
        let most_pitch = most_pitch.min(RESTING_PITCH + (1.0 - RESTING_PITCH) * freshness);
        let throttle = match () {
            // One engine alone has none to spare
            () if airframe.has_lost(Part::LeftEngine) || airframe.has_lost(Part::RightEngine) => {
                MAXIMUM_THROTTLE
            }
            () if is_braking => 0.0,
            () if off_nose > 0.5 && speed > CORNER_SPEED * 1.4 => 0.7,
            // The reheat would leave none to fly home with
            () if view.you.fuel_kilograms < FUEL_FOR_REHEAT_KILOGRAMS => 1.0,
            () => 1.05,
        };
        let is_firing = view.foe.as_ref().is_some_and(|foe| {
            foe.motion.position.distance(own.position) < self.traits.gun_meters
                && off_nose < self.traits.gun_radians
        });

        // What a torn jet rolls by itself, held against as a pilot would
        let trim = airframe.roll_trim();

        // So near to it that a roll would only throw it off
        if off_nose < 0.06 {
            let (pitch, yaw) = (to_course.y * 6.0, to_course.x * 6.0);
            let level = own.attitude.inverse() * Vec3::Y;

            return Controls {
                pitch,
                yaw,
                roll: (level.x * 0.3 + trim).clamp(-1.0, 1.0),
                throttle,
                airbrake,
                is_firing,
                ..Controls::default()
            };
        }

        let bank_off = atan2f(to_course.x, to_course.y);
        let pull = (off_nose * 2.5).min(1.0) * cosf(bank_off).max(0.0);

        Controls {
            pitch: pull * most_pitch,
            roll: (bank_off * 1.4 + trim).clamp(-1.0, 1.0),
            yaw: 0.0,
            throttle,
            airbrake,
            is_firing,
            ..Controls::default()
        }
    }

    /// Switches to the missile that suits how far off the other one is. Returns whether
    /// that was the chosen one already.
    /// Takes the missile that is asked for, or the one that suits how far off the other one
    /// is. Whether that one is then chosen.
    fn choose_weapon(&self, view: &View, fight: &mut Fight, asked: Option<MissileKind>) -> bool {
        let Some(foe) = &view.foe else { return true };
        let has = |kind: MissileKind| fight.combatants[self.side as usize].loadout.has(kind);
        let meters = foe.motion.position.distance(view.you.motion.position);
        let nearby =
            if meters < SHORT_RANGE_WITHIN_METERS { MissileKind::ShortRange } else { MissileKind::LongRange };
        // A radar that is gone locks nothing any more
        let is_of_use = |kind| has(kind) && (kind == MissileKind::ShortRange || view.you.frame().has_radar());
        let first = asked.unwrap_or(nearby);
        let wanted = if is_of_use(first) { first } else { first.other() };

        if wanted != view.you.weapon {
            fight.switch_weapon(self.side);
        }

        wanted == view.you.weapon
    }

    fn use_missiles(&mut self, view: &View, fight: &mut Fight) {
        self.seconds_to_launch -= crate::fight::STEP_SECONDS;
        let is_chosen = self.choose_weapon(view, fight, None);
        let Some(foe) = &view.foe else { return };
        let meters = foe.motion.position.distance(view.you.motion.position);
        let wanted = view.you.weapon;
        let habits = self.habits;

        if is_chosen
            && !view.is_fire_held
            && helmet::as_taught(view).0 >= 1.0
            && helmet::is_aimed(view, foe)
            && self.may_launch_at(view, foe)
            && self.seconds_to_launch <= 0.0
            && meters < fight.arms().traits(wanted).most_meters * habits.launches_within_share
        {
            fight.launch(self.side);
            let is_far = meters >= SHORT_RANGE_WITHIN_METERS;
            self.seconds_to_launch = if fight.battle() == Battle::Bvr && is_far {
                habits.seconds_between_launches
            } else {
                self.traits.seconds_between_launches
            };
        }
    }

    fn is_hunted(&self, view: &View) -> bool {
        view.missiles.iter().any(|missile| {
            !missile.is_yours
                && !missile.is_friend
                && missile.position.distance(view.you.motion.position) < FEARS_MISSILES_WITHIN_METERS
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fight::{Outcome, STEPS_PER_SECOND};
    use crate::sensors::Sight;
    use crate::sky::Sky;
    use glam::Quat;
    use std::collections::BTreeMap;

    fn play(skills: [Skill; 2], seed: u64) -> (Outcome, u32) {
        play_in(Battle::Dogfight, Sky::Day, skills, seed)
    }

    fn play_in(battle: Battle, sky: Sky, skills: [Skill; 2], seed: u64) -> (Outcome, u32) {
        let mut fight = Fight::of(battle, Default::default(), seed).under(sky).in_wind();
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
    fn fights_with_guns_only_and_the_better_pilot_wins() {
        for lesser in [Skill::Rookie, Skill::Veteran] {
            let mut wins = [0; 2];
            let mut endings = BTreeMap::new();

            for seed in 0..20 {
                let is_swapped = seed % 2 == 1;
                let skills = if is_swapped { [lesser, Skill::Ace] } else { [Skill::Ace, lesser] };
                let ace = if is_swapped { Side::Two } else { Side::One };
                let (outcome, _) = play_in(Battle::Guns, Sky::Day, skills, seed);
                *endings.entry(format!("{:?}", outcome.ending)).or_insert(0) += 1;

                if let Some(winner) = outcome.winner {
                    wins[usize::from(winner != ace)] += 1;
                }
            }

            println!("ace {}, {lesser:?} {}, {endings:?}", wins[0], wins[1]);
            assert!(wins[0] > wins[1] * 2, "{wins:?}");
            assert!(endings.get("ShotDown").is_some_and(|times| *times > 10), "{endings:?}");
            assert!(endings.get("Collided").is_none_or(|times| *times < 4), "{endings:?}");
        }
    }

    #[test]
    fn fights_beyond_sight_and_the_better_pilot_wins() {
        let mut wins = [0; 2];
        let mut endings = BTreeMap::new();
        let mut seconds = Vec::new();

        for seed in 0..40 {
            let is_swapped = seed % 2 == 1;
            let skills = if is_swapped { [Skill::Rookie, Skill::Ace] } else { [Skill::Ace, Skill::Rookie] };
            let ace = if is_swapped { Side::Two } else { Side::One };
            let (outcome, length) = play_in(Battle::Bvr, Sky::Day, skills, seed);
            *endings.entry(format!("{:?}", outcome.ending)).or_insert(0) += 1;
            seconds.push(length);

            if let Some(winner) = outcome.winner {
                wins[usize::from(winner != ace)] += 1;
            }
        }

        seconds.sort_unstable();
        println!("ace {}, rookie {}, {endings:?}, {seconds:?}", wins[0], wins[1]);
        assert!(wins[0] > wins[1] * 2, "{wins:?}");
        assert!(endings.get("ShotDown").is_some_and(|times| *times > 25), "{endings:?}");
    }

    #[test]
    fn fights_under_every_sky() {
        for battle in [Battle::Dogfight, Battle::Bvr] {
            for sky in [Sky::Night, Sky::Storm, Sky::NightStorm] {
                let mut endings = BTreeMap::new();

                for seed in 0..16 {
                    let (outcome, _) = play_in(battle, sky, [Skill::Veteran, Skill::Ace], seed);
                    *endings.entry(format!("{:?}", outcome.ending)).or_insert(0) += 1;
                }

                println!("{battle:?} {sky:?}: {endings:?}");
                assert!(
                    endings.get("ShotDown").is_some_and(|times| *times >= 8),
                    "{battle:?} {sky:?}: {endings:?}"
                );
            }
        }
    }

    #[test]
    fn passes_by_while_fire_is_held() {
        let skills = [Skill::Rookie, Skill::Veteran, Skill::Ace];

        for (one, two, seed) in skills
            .into_iter()
            .flat_map(|one| skills.into_iter().flat_map(move |two| (0..20).map(move |seed| (one, two, seed))))
        {
            let mut fight = Fight::new(Default::default(), seed);
            let mut bots = [Bot::new(Side::One, one, seed * 2), Bot::new(Side::Two, two, seed * 2 + 1)];

            // Nothing frees their fire but the pass itself
            while fight.is_fire_held() {
                bots.iter_mut().for_each(|bot| bot.act(&mut fight));
                fight.step();
                assert_eq!(fight.outcome(), None, "never passed: {one:?}, {two:?}, {seed}");
            }
        }
    }

    #[test]
    fn goes_to_the_merge_with_one_who_circles_at_home() {
        for (skill, seed) in [Skill::Rookie, Skill::Veteran, Skill::Ace]
            .into_iter()
            .flat_map(|skill| (0..10).map(move |seed| (skill, seed)))
        {
            let mut fight = Fight::new(Default::default(), seed);
            let mut bot = Bot::new(Side::Two, skill, seed);
            fight.be_ready(Side::One);

            while fight.is_fire_held() {
                let jet = fight.combatants[0].jet;
                // A level turn at 60 degrees of bank
                let roll = (((jet.attitude * Vec3::X).y + 0.87) * 3.0).clamp(-1.0, 1.0);
                let pitch = 0.18 + (4_500.0 - jet.position.y) * 0.0005 - jet.velocity.y * 0.004;
                let controls = Controls { pitch, roll, throttle: 0.5, ..Controls::default() };
                fight.control(Side::One, fight.steps(), controls.within_reach());
                bot.act(&mut fight);
                fight.step();
                assert_eq!(fight.outcome(), None, "never passed: {skill:?}, {seed}");
            }
        }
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
    fn a_trained_pilot_beats_one_who_only_points() {
        let mut wins = [0; 2];

        for seed in 0..80 {
            let is_swapped = seed % 2 == 1;
            let skills = if is_swapped { [Skill::Veteran, Skill::Ace] } else { [Skill::Ace, Skill::Veteran] };
            let ace = if is_swapped { Side::Two } else { Side::One };

            if let Some(winner) = play(skills, seed).0.winner {
                wins[usize::from(winner != ace)] += 1;
            }
        }

        println!("ace {}, veteran {}", wins[0], wins[1]);
        assert!(wins[0] > wins[1] * 5 / 4, "{wins:?}");
    }

    /// A jet at 4 km that flies the way it points.
    fn flying(place: Vec3, nose: Vec3, speed: f32) -> Motion {
        Motion {
            position: place + Vec3::Y * 4_000.0,
            velocity: nose * speed,
            attitude: Quat::from_rotation_arc(Vec3::NEG_Z, nose),
            throttle: 1.0,
            surfaces: Default::default(),
        }
    }

    #[test]
    fn knows_the_moment_for_each_move() {
        let own = flying(Vec3::ZERO, Vec3::NEG_Z, 220.0);
        let due = |own: &Motion, foe: Motion| {
            Skill::Ace.traits().moves.iter().copied().find(|a_move| a_move.is_due(own, &foe))
        };
        let behind = |meters: f32, speed: f32| flying(Vec3::Z * meters, Vec3::NEG_Z, speed);

        assert_eq!(due(&own, behind(1_000.0, 230.0)), Some(Move::Break));
        assert_eq!(due(&own, behind(300.0, 280.0)), Some(Move::Brake));
        assert_eq!(due(&own, flying(Vec3::NEG_Z * 800.0, Vec3::X, 180.0)), Some(Move::YoYo));
        assert_eq!(due(&own, flying(Vec3::NEG_Z * 2_500.0, Vec3::Z, 220.0)), None);

        let slow = flying(Vec3::ZERO, Vec3::NEG_Z, 110.0);
        assert_eq!(due(&slow, flying(Vec3::NEG_Z * 2_500.0, Vec3::Z, 220.0)), Some(Move::Dive));
        assert!(Move::Dive.course(&slow, &behind(3_000.0, 200.0)).y < 0.0);
        assert!(Move::YoYo.course(&own, &flying(Vec3::NEG_Z * 800.0, Vec3::X, 180.0)).y > 0.2);
    }

    #[test]
    fn goes_the_same_way_from_the_same_seed() {
        assert_eq!(play([Skill::Ace; 2], 3), play([Skill::Ace; 2], 3));
    }

    #[test]
    fn eases_off_before_its_wings_give_way() {
        let mut view = Fight::new(Default::default(), 1).view(Side::One);
        view.you.motion.position = Vec3::Y * 1_000.0;
        let mut flown = |speed: f32| {
            view.you.motion.velocity = Vec3::NEG_Z * speed;
            let Controls { throttle, airbrake, .. } =
                within_speed(&view, Controls { throttle: 1.1, ..Controls::default() });

            (throttle, airbrake)
        };

        assert_eq!(flown(390.0), (1.1, 0.0));
        assert_eq!(flown(420.0), (0.0, 0.0));
        assert_eq!(flown(440.0), (0.0, 1.0));
    }

    #[test]
    fn minds_the_ground() {
        for seed in 0..20 {
            let mut fight = Fight::new(Default::default(), seed);
            let mut bots =
                [Side::One, Side::Two].map(|side| Bot::new(side, Skill::Rookie, seed * 2 + side as u64));

            while fight.outcome().is_none() {
                bots.iter_mut().for_each(|bot| bot.act(&mut fight));
                fight.step();
            }

            // A wreck may go down: a jet that still flies well may not
            for combatant in &fight.combatants {
                let jet = combatant.jet;
                let has_crashed = Ground::get().holds(jet.position);

                assert!(!has_crashed || is_crippled(&jet.airframe), "{seed}: {jet:?}");
            }
        }
    }

    #[test]
    fn leaves_a_blind_radar_and_goes_by_heat() {
        let mut fight = Fight::new(Default::default(), 1);
        let mut bot = Bot::new(Side::One, Skill::Ace, 1);
        let mut chosen_for = |fight: &mut Fight| {
            bot.use_missiles(&fight.view(Side::One), fight);

            fight.view(Side::One).you.weapon
        };
        // Near enough to be seen, and too far for heat
        fight.combatants[1].jet.position = fight.combatants[0].jet.position + Vec3::NEG_Z * 4_500.0;
        fight.combatants[0].sight = Sight { eyes: true, has_range: true, ..Sight::default() };
        assert_eq!(chosen_for(&mut fight), MissileKind::LongRange);

        fight.combatants[0].jet.airframe.0[Part::Nose as usize] = 0.0;
        assert_eq!(chosen_for(&mut fight), MissileKind::ShortRange);
    }

    #[test]
    fn turns_towards_what_lies_behind() {
        let bot = Bot { course: Vec3::Z, ..Bot::new(Side::One, Skill::Ace, 1) };
        let view = Fight::new(Default::default(), 1).view(Side::One);
        assert_eq!(view.you.motion.attitude, Quat::IDENTITY);
        assert!(bot.fly(&view).pitch.abs() + bot.fly(&view).roll.abs() > 0.5);
    }
}
