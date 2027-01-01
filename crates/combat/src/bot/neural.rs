//! The trained pilot. Its network chooses what to do, a few times a second: which way to
//! go, how fast, how hard to pull, and whether to launch or let decoys go. The stick, the
//! gun, the helmet and staying off the ground are the same hands as the other bots have.
//! It reads nothing but its view, so it knows no more than a player.
//!
//! What it is told is in two parts: some numbers about itself and the one it goes for, and
//! a list of contacts, one for each other jet, missile and warning. The network reads each
//! contact by the same layers and takes the most of each, so that it takes any number of
//! them, in any order: a duel and a fight of eight are the same to it.
//!
//! It keeps a memory from one choice to the next. Beyond sight it does not choose, and
//! flies as the ace does: in training it never learned to break away from a missile that it
//! cannot see.
use super::helmet::as_taught;
use super::network::Network;
use super::{Bot, Habits, Move, Skill, target};
use crate::airframe::SYSTEMS;
use crate::battle::{Battle, Terms};
use crate::fight::{Fight, LaunchRefusal, STEP_SECONDS, Side};
use crate::gun::{self, MUZZLE_METERS_PER_SECOND};
use crate::jet::Controls;
use crate::loadout::MissileKind;
use crate::picture::WarningKind;
use crate::random::Random;
use crate::view::{PhaseName, SeenJet, SeenMissile, View};
use glam::Vec3;
use libm::{asinf, cosf, expf, sinf};
use std::f32::consts::{FRAC_PI_2, PI};
use std::sync::Arc;

/// How many numbers about itself and the one it goes for.
pub const OWN: usize = PLAIN_OWN + LOOKS.len() * LOOK_METERS.len();
/// Of those, the ones before the look at the ground round about.
pub(super) const PLAIN_OWN: usize = 128;
/// The last of the plain ones, which tell more of a missile that comes. Models of before
/// were told nothing there.
pub(super) const MORE_OF_COMING: usize = 3;
/// Which ways it looks at the ground, in radians to the left of its heading, and how far.
const LOOKS: [f32; 8] = [0.0, 0.44, -0.44, 1.05, -1.05, 1.92, -1.92, PI];
const LOOK_METERS: [f32; 3] = [1_500.0, 4_000.0, 10_000.0];
/// The most contacts it is told of.
pub const CONTACTS: usize = 12;
/// The numbers of each contact, the first of which tells that there is one.
pub const FEATURES: usize = 28;
/// How many numbers it is told.
pub const OBSERVATIONS: usize = OWN + CONTACTS * FEATURES;
/// How many ways each of its choices can go: the turn, the climb, what the turn is from,
/// the power, the pull, how far off it launches, which decoys it lets go, and which jet it goes for.
pub const HEADS: [usize; 10] = [15, 9, 4, 5, 6, 5, 4, 3, 3, 3];
/// One number for each way of each choice.
pub const LOGITS: usize = 15 + 9 + 4 + 5 + 6 + 5 + 4 + 3 + 3 + 3;
/// It chooses again after this many steps, five times a second.
pub const STEPS_BETWEEN_CHOICES: u32 = 12;

/// Beside the way to the other one, or to what comes, in radians, to the left.
const TURNS: [f32; 15] =
    [-PI, -2.36, -FRAC_PI_2, -1.22, -0.87, -0.35, -0.17, 0.0, 0.17, 0.35, 0.87, 1.22, FRAC_PI_2, 2.36, PI];
/// How steeply, in radians. The middle one is the way to the mark itself.
const CLIMBS: [f32; 9] = [-1.3, -0.9, -0.6, -0.2, 0.0, 0.2, 0.6, 0.9, 1.3];
/// The lever and the air brake.
const POWERS: [(f32, f32); 5] = [(0.0, 1.0), (0.4, 0.0), (0.75, 0.0), (1.0, 0.0), (1.05, 0.0)];
/// How far it pulls the stick. The last is all the way, with the limiter off, which lets
/// the nose go past where the wing stalls.
const PULLS: [f32; 6] = [0.3, 0.45, 0.7, 0.85, 1.0, 1.0];
const LIMITER_OFF: usize = 5;
/// What it flies at: ahead of the other one as its gun would, away from what comes, behind
/// the other one, or straight at it.
const MARK_THREAT: usize = 1;
const MARK_BEHIND: usize = 2;
const MARK_AT: usize = 3;
/// Behind by what the other one flies in this long.
const BEHIND_SECONDS: f32 = 1.0;
/// Which missile: as the other bots choose, or one of the two.
const MISSILES: [Option<MissileKind>; 3] =
    [None, Some(MissileKind::ShortRange), Some(MissileKind::LongRange)];
/// The gun: as its reflexes have it, held, or fired at what is not yet so well aimed.
const GUN_HELD: usize = 1;
const GUN_FREE: usize = 2;
const GUN_FREE_RADIANS: f32 = 0.06;
/// From how far off it launches once it has a lock, as a share of the farthest that the
/// missile locks from. The first holds fire.
const LAUNCHES_WITHIN: [f32; 5] = [0.0, 0.4, 0.6, 0.8, 0.95];

/// In a melee an ace's choices are drawn less sharply than its network has them, so that it
/// is harder to foresee for the many who shoot at it: this is what its logits are taken by.
/// In a duel the exact choice counts for more.
const MELEE_SHARPNESS: f32 = 0.5;

/// With guns only, where aiming asks for the exact choice, the model of an ace is instead
/// drawn more sharply than it was taught, however many there are.
const GUNS_SHARPNESS: f32 = 2.5;

/// Until the two have met, a pilot of the game flies at the other one and passes it on the
/// right, by this much. The network is left to fly from there: how it was taught, it would
/// dive away as soon as a fight began, and the two would never cross.
const PASS_ASIDE_METERS: f32 = 150.0;
/// They have met once they are this near, or draw apart again by so much.
const MERGED_METERS: f32 = 600.0;
const DRAWN_APART_METERS: f32 = 100.0;

/// What it does by reflex, beside what its network chooses.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Reflexes {
    /// It waits this long after a launch, to see what comes of it
    pub seconds_between_launches: f32,
    /// How much farther or nearer than what it chose it launches
    pub launch_scale: f32,
    /// How near it has to be to fire the gun, and how far beside its mark it fires already
    pub gun_meters: f32,
    pub gun_radians: f32,
    /// From where a fight beyond sight becomes one like any other, which the network flies
    pub near_meters: f32,
    /// How often it makes up its mind: the longer it waits, the later it answers
    pub steps_between_choices: u32,
    /// The hardest that it pulls, whatever it chose
    pub most_pitch: f32,
    /// Whether it lets go of flares and chaff
    pub uses_decoys: bool,
}

/// What `trainer tune-reflexes` found to win most, against aces.
impl Default for Reflexes {
    fn default() -> Self {
        Self {
            seconds_between_launches: 8.5,
            launch_scale: 1.09,
            gun_meters: 1_080.0,
            gun_radians: 0.0175,
            near_meters: 12_200.0,
            steps_between_choices: STEPS_BETWEEN_CHOICES,
            most_pitch: 1.0,
            uses_decoys: true,
        }
    }
}

impl Reflexes {
    /// The network is far better than the script of the easier levels, so it is dulled for
    /// them until it wins about as often as that script against itself: it makes up its mind
    /// late, pulls less hard, launches late and from near, and shoots as they do.
    fn of(skill: Skill) -> Self {
        match skill {
            Skill::Rookie => Self {
                steps_between_choices: 150,
                most_pitch: 0.28,
                seconds_between_launches: 33.0,
                launch_scale: 0.66,
                gun_meters: 600.0,
                gun_radians: 0.05,
                uses_decoys: false,
                ..Self::default()
            },
            Skill::Veteran => Self {
                steps_between_choices: 90,
                most_pitch: 0.38,
                seconds_between_launches: 32.0,
                launch_scale: 0.78,
                gun_meters: 700.0,
                gun_radians: 0.04,
                ..Self::default()
            },
            Skill::Ace => Self::default(),
        }
    }

    /// The same with guns only, where another model flies and is weighed by itself.
    fn of_guns(skill: Skill) -> Self {
        let held = Self::of(skill);
        let (steps_between_choices, most_pitch, gun_meters, gun_radians) = match skill {
            Skill::Rookie => (60, 0.45, 600.0, 0.05),
            Skill::Veteran => (41, 0.65, 830.0, 0.029),
            Skill::Ace => return held,
        };

        Self { steps_between_choices, most_pitch, gun_meters, gun_radians, ..held }
    }
}

/// What it chose, one place for each of `HEADS`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Choice(pub [usize; HEADS.len()]);

impl Default for Choice {
    /// Straight at the other one, at full power.
    fn default() -> Self {
        Self([7, 4, 0, 4, 4, 0, 0, 0, 0, 0])
    }
}

impl Choice {
    /// Drawn by how much the network favours each way.
    pub fn draw(logits: &[f32], random: &mut Random) -> Self {
        let mut at = 0;

        Self(HEADS.map(|ways| {
            let logits = &logits[at..at + ways];
            at += ways;
            let most = logits.iter().copied().fold(f32::MIN, f32::max);
            let total: f32 = logits.iter().map(|logit| expf(logit - most)).sum();
            let mut left = random.share() * total;

            logits
                .iter()
                .position(|logit| {
                    left -= expf(logit - most);
                    left <= 0.0
                })
                .unwrap_or(ways - 1)
        }))
    }
}

/// What it keeps in its head.
pub(super) struct Mind {
    pub(super) reflexes: Reflexes,
    /// Nobody, while it is trained and told what to choose
    network: Option<Arc<Network>>,
    /// What the network's memory holds
    memory: Vec<f32>,
    choice: Choice,
    steps_to_choice: u32,
    /// While it has yet to meet the other one, the nearest that they have been
    opening: Option<f32>,
    /// The choice is new, so that whom it goes for is still to be done
    is_fresh: bool,
    /// Where the other one last was, and how it moved, if it was ever seen
    seen: Option<(Vec3, Vec3)>,
    seconds_since_seen: f32,
    seconds_since_launch: f32,
}

impl Mind {
    pub(super) fn new(network: Option<Arc<Network>>) -> Self {
        Self {
            reflexes: Reflexes::default(),
            network,
            memory: Vec::new(),
            choice: Choice::default(),
            steps_to_choice: 0,
            opening: None,
            is_fresh: false,
            seen: None,
            seconds_since_seen: 0.0,
            seconds_since_launch: 60.0,
        }
    }

    pub(super) fn remember(&mut self, view: &View) {
        if let Some(foe) = &view.foe {
            self.seen = Some((foe.motion.position, foe.motion.velocity));
            self.seconds_since_seen = 0.0;
        } else {
            self.seconds_since_seen += STEP_SECONDS;
        }

        self.seconds_since_launch += STEP_SECONDS;
    }

    /// The way to the other one, by the best that there is to go by.
    fn to_foe(&self, view: &View, middle: Vec3) -> Vec3 {
        let own = &view.you.motion;

        if let Some(foe) = &view.foe {
            return (foe.motion.position - own.position).normalize_or(Vec3::NEG_Z);
        }

        if let Some(track) = view.target_track() {
            return track.direction.normalize_or(Vec3::NEG_Z);
        }

        if let Some(warning) = view.sensors.radar_warnings.first() {
            let bearing = warning.bearing_radians;

            return Vec3::new(sinf(bearing), 0.0, -cosf(bearing));
        }

        match self.seen {
            Some((place, velocity)) => {
                (place + velocity * self.seconds_since_seen - own.position).normalize_or(Vec3::NEG_Z)
            }
            None => {
                let away = (middle - own.position).with_y(0.0);
                // Over where they were to meet it goes on as it flies, and comes round again
                let way = if away.length() > 12_000.0 { away } else { own.velocity.with_y(0.0) };

                way.normalize_or(Vec3::NEG_Z)
            }
        }
    }

    /// The course of one that has yet to meet the other one, and nothing once it has, or
    /// once a missile comes.
    fn opening_course(&mut self, view: &View, middle: Vec3) -> Option<Vec3> {
        let nearest = self.opening?;
        let meters = match &view.foe {
            Some(foe) => Some(foe.motion.position.distance(view.you.motion.position)),
            None => view.target_track().and_then(|track| track.range_meters),
        };
        let has_met =
            meters.is_some_and(|meters| meters < MERGED_METERS || meters > nearest + DRAWN_APART_METERS);

        if has_met || threat(view).is_some() {
            self.opening = None;

            return None;
        }

        let way = self.to_foe(view, middle);
        let Some(meters) = meters else { return Some(way) };
        self.opening = Some(nearest.min(meters));

        Some((way * meters + way.cross(Vec3::Y).normalize_or_zero() * PASS_ASIDE_METERS).normalize_or(way))
    }

    /// Where the gun has to point, while the other one is near enough to tell.
    fn lead(view: &View) -> Option<Vec3> {
        let own = &view.you.motion;
        let foe = view.foe.as_ref()?;
        let away = foe.motion.position - own.position;
        let seconds = away.length() / (MUZZLE_METERS_PER_SECOND + own.velocity.length());

        Some((away + foe.motion.velocity * seconds).normalize_or(Vec3::NEG_Z))
    }
}

/// Whether the other one is still so far off that the trained pilot leaves the flying to
/// the ace's habits.
pub(super) fn is_beyond_sight(view: &View, battle: Battle, near_meters: f32) -> bool {
    let meters = match &view.foe {
        Some(foe) => Some(foe.motion.position.distance(view.you.motion.position)),
        None => view.target_track().and_then(|track| track.range_meters),
    };

    battle == Battle::Bvr && meters.is_none_or(|meters| meters >= near_meters)
}

/// Whether the warning says that this one can reach the own jet, and so is not after another.
fn is_after_own(view: &View, missile: &SeenMissile) -> bool {
    view.sensors.missile_warnings.iter().any(|warning| warning.id == missile.id)
}

/// The missile that comes, or whence one does: the nearest of those that are after the own
/// jet, and else the nearest of all.
fn coming(view: &View) -> Option<&SeenMissile> {
    let own = view.you.motion.position;

    view.missiles
        .iter()
        .filter(|missile| !missile.is_yours && !missile.is_friend)
        // One that has gone by is no more to be feared
        .filter(|missile| (missile.velocity - view.you.motion.velocity).dot(own - missile.position) > 0.0)
        .min_by(|a, b| {
            let distance = |missile: &SeenMissile| missile.position.distance_squared(own);

            (!is_after_own(view, a)).cmp(&!is_after_own(view, b)).then(distance(a).total_cmp(&distance(b)))
        })
}

fn threat(view: &View) -> Option<Vec3> {
    coming(view)
        .map(|missile| (missile.position - view.you.motion.position).normalize_or(Vec3::NEG_Z))
        .or_else(|| view.sensors.missile_warnings.first().map(|warning| warning.direction))
        .or_else(|| {
            // All that is known of one from far off is whose radar guides it
            view.sensors
                .radar_warnings
                .iter()
                .find(|warning| warning.kind == WarningKind::Launch)
                .map(|warning| Vec3::new(sinf(warning.bearing_radians), 0.0, -cosf(warning.bearing_radians)))
        })
}

/// The world as the jet's heading has it: right, up and ahead.
struct Heading {
    right: Vec3,
    ahead: Vec3,
}

impl Heading {
    fn of(view: &View) -> Self {
        let own = &view.you.motion;
        let nose = (own.attitude * Vec3::NEG_Z).with_y(0.0);
        let ahead =
            nose.try_normalize().unwrap_or_else(|| own.velocity.with_y(0.0).normalize_or(Vec3::NEG_Z));

        Self { right: ahead.cross(Vec3::Y), ahead }
    }

    fn turn(&self, way: Vec3) -> [f32; 3] {
        [way.dot(self.right), way.y, way.dot(self.ahead)]
    }
}

/// Fills the observations in turn.
struct Told {
    numbers: [f32; OBSERVATIONS],
    at: usize,
}

impl Told {
    fn one(&mut self, number: f32) {
        self.numbers[self.at] = number.clamp(-5.0, 5.0);
        self.at += 1;
    }

    fn flag(&mut self, is_so: bool) {
        self.one(f32::from(is_so));
    }

    fn all<const COUNT: usize>(&mut self, numbers: [f32; COUNT]) {
        numbers.into_iter().for_each(|number| self.one(number));
    }
}

/// Another jet, a missile or a warning, as far as anything is known of it.
#[derive(Clone, Copy, Default)]
struct Contact {
    is_jet: bool,
    is_friend: bool,
    is_missile: bool,
    is_warning: bool,
    is_mine: bool,
    is_target: bool,
    /// The way to it, a unit vector
    direction: Vec3,
    meters: Option<f32>,
    /// How it moves beside the own jet
    velocity: Option<Vec3>,
    /// Where its nose points, or where a missile flies
    nose: Option<Vec3>,
    health: f32,
    /// A missile's motor runs, or a jet's bay is open
    is_hot: bool,
    is_firing: bool,
    is_long_range: bool,
    warning: Option<WarningKind>,
    strength: f32,
    /// Those of the lowest are told first, when there is no room for all
    rank: u8,
}

impl Contact {
    fn jet(view: &View, id: Option<u32>, jet: &SeenJet, is_friend: bool) -> Self {
        let own = &view.you.motion;
        let away = jet.motion.position - own.position;

        Self {
            is_jet: true,
            is_friend,
            is_target: id.is_none() || id == view.sensors.target_id,
            direction: away.normalize_or(Vec3::NEG_Z),
            meters: Some(away.length()),
            velocity: Some(jet.motion.velocity - own.velocity),
            nose: Some(jet.motion.attitude * Vec3::NEG_Z),
            health: jet.health / 100.0,
            is_hot: jet.is_bay_open,
            is_firing: jet.is_firing,
            rank: if is_friend { 3 } else { 1 },
            ..Self::default()
        }
    }

    fn missile(view: &View, missile: &SeenMissile) -> Self {
        let own = &view.you.motion;
        let away = missile.position - own.position;
        let is_enemy = !missile.is_yours && !missile.is_friend;

        Self {
            is_missile: true,
            is_friend: !is_enemy,
            is_mine: missile.is_yours,
            direction: away.normalize_or(Vec3::NEG_Z),
            meters: Some(away.length()),
            velocity: Some(missile.velocity - own.velocity),
            nose: missile.velocity.try_normalize(),
            is_hot: missile.is_burning,
            is_long_range: missile.kind == MissileKind::LongRange,
            rank: if is_enemy { 0 } else { 4 },
            ..Self::default()
        }
    }

    fn tell(&self, view: &View, heading: &Heading, told: &mut Told) {
        let towards = |way: Option<Vec3>| heading.turn(way.unwrap_or(Vec3::ZERO));
        let meters = self.meters.unwrap_or_default();
        let is_near = self.meters.map_or(0.0, |meters| 1.0 / (1.0 + meters / 2_000.0));
        let closing = self.velocity.map_or(0.0, |velocity| -velocity.dot(self.direction));
        told.flag(true);
        told.flag(self.is_jet);
        told.flag(self.is_friend);
        told.flag(self.is_missile);
        told.flag(self.is_warning);
        told.flag(self.is_mine);
        told.flag(self.is_target);
        told.all(heading.turn(self.direction));
        told.one(meters / 40_000.0);
        told.one(is_near);
        told.flag(self.meters.is_some());
        told.all(towards(self.velocity.map(|velocity| velocity / 300.0)));
        told.all(towards(self.nose));
        told.one(self.nose.map_or(0.0, |nose| -nose.dot(self.direction)));
        told.one((view.you.motion.attitude * Vec3::NEG_Z).dot(self.direction));
        told.one(closing / 400.0);
        told.one(self.health);
        told.flag(self.is_hot);
        told.flag(self.is_firing || self.is_long_range);
        told.one(self.strength);
        told.flag(self.warning == Some(WarningKind::Track));
        told.flag(self.warning == Some(WarningKind::Launch));
    }
}

fn bearing_direction(bearing_radians: f32) -> Vec3 {
    Vec3::new(sinf(bearing_radians), 0.0, -cosf(bearing_radians))
}

/// All that there is beside the own jet, the most pressing first.
fn contacts(view: &View) -> Vec<Contact> {
    let foe = view.foe.iter().map(|foe| Contact::jet(view, None, foe, false));
    let others =
        view.others.iter().map(|other| Contact::jet(view, Some(other.id), &other.jet, other.is_friend));
    // Those of which only the way there is known, or what is remembered
    let is_seen = |id: u32| {
        view.others.iter().any(|other| other.id == id)
            || (view.foe.is_some() && view.sensors.target_id == Some(id))
    };
    let tracks = view.sensors.tracks.iter().filter(|track| !is_seen(track.id)).map(|track| Contact {
        is_jet: true,
        is_target: view.sensors.target_id == Some(track.id),
        direction: track.direction.normalize_or(Vec3::NEG_Z),
        meters: track.range_meters,
        velocity: track.velocity.map(|velocity| velocity - view.you.motion.velocity),
        rank: 1,
        ..Contact::default()
    });
    let missiles = view.missiles.iter().map(|missile| Contact::missile(view, missile));
    let is_in_view = |id: u32| view.missiles.iter().any(|missile| missile.id == id);
    let missile_warnings =
        view.sensors.missile_warnings.iter().filter(|warning| !is_in_view(warning.id)).map(|warning| {
            Contact {
                is_missile: true,
                is_warning: true,
                direction: warning.direction,
                is_hot: warning.is_burning,
                rank: 0,
                ..Contact::default()
            }
        });
    let radar_warnings = view.sensors.radar_warnings.iter().map(|warning| Contact {
        is_warning: true,
        direction: bearing_direction(warning.bearing_radians),
        warning: Some(warning.kind),
        strength: warning.strength,
        rank: if warning.kind == WarningKind::Search { 5 } else { 2 },
        ..Contact::default()
    });
    let mut contacts: Vec<Contact> = foe
        .chain(others)
        .chain(tracks)
        .chain(missiles)
        .chain(missile_warnings)
        .chain(radar_warnings)
        .collect();
    let meters = |contact: &Contact| contact.meters.unwrap_or(f32::INFINITY);
    contacts.sort_by(|one, two| one.rank.cmp(&two.rank).then(meters(one).total_cmp(&meters(two))));
    contacts.truncate(CONTACTS);

    contacts
}

/// The number of the jet that the choice says to go for, if it says another one.
fn chosen_target(view: &View, choice: usize) -> Option<u32> {
    let own = view.you.motion.position;
    let chosen = match choice {
        0 => return target::better_target(view),
        1 => view
            .sensors
            .tracks
            .iter()
            .filter_map(|track| Some((track.range_meters?, track.id)))
            .min_by(|(one, _), (two, _)| one.total_cmp(two))
            .map(|(_, id)| id),
        // The one that looks most this way, and is near: how much of a threat it is
        _ => view
            .others
            .iter()
            .filter(|other| !other.is_friend)
            .map(|other| {
                let away = own - other.jet.motion.position;
                let nose = other.jet.motion.attitude * Vec3::NEG_Z;
                let threat = (1.0 + nose.dot(away.normalize_or(Vec3::Z))) / (1.0 + away.length() / 3_000.0);

                (threat, other.id)
            })
            .chain(view.foe.iter().zip(view.sensors.target_id).map(|(foe, id)| {
                let away = own - foe.motion.position;
                let nose = foe.motion.attitude * Vec3::NEG_Z;

                ((1.0 + nose.dot(away.normalize_or(Vec3::Z))) / (1.0 + away.length() / 3_000.0), id)
            }))
            .max_by(|(one, _), (two, _)| one.total_cmp(two))
            .map(|(_, id)| id),
    };

    chosen.filter(|id| Some(*id) != view.sensors.target_id)
}

impl Bot {
    /// A trained pilot that is told what to choose, for training it.
    pub fn guided(side: Side, seed: u64) -> Self {
        let bot = Self::new(side, Skill::Ace, seed).with_habits(Habits::TUNED);

        Self { mind: Some(Box::new(Mind::new(None))), ..bot }
    }

    /// Flies by a network from now on, which `tools/trainer` taught: an ace with all of it, a
    /// rookie or a veteran dulled to its level. Without one, each flies by its script.
    pub fn with_network(mut self, network: Arc<Network>) -> Self {
        let mut mind = Mind::new(Some(network));
        mind.reflexes = Reflexes::of(self.skill);
        self.mind = Some(Box::new(mind));

        if self.skill == Skill::Ace {
            self.habits = Habits::TUNED;
        }

        self
    }

    /// Fits it to the battle of the game that it is in: how far it is dulled, as the model
    /// of one with guns only is another, and within sight that it first meets the other one
    /// head-on. To be called after `with_network`.
    pub fn in_battle(mut self, battle: Battle) -> Self {
        if let Some(mind) = &mut self.mind {
            if battle == Battle::Guns {
                mind.reflexes = Reflexes::of_guns(self.skill);
            }

            mind.opening = (battle != Battle::Bvr).then_some(f32::INFINITY);
        }

        self
    }

    /// What it is told, when it is time to choose again.
    pub fn observe(&self, fight: &Fight) -> Option<[f32; OBSERVATIONS]> {
        let mind = self.mind.as_ref()?;
        let view = fight.view(self.side);
        let is_its_own = view.phase == PhaseName::Live
            && !is_beyond_sight(&view, fight.battle(), mind.reflexes.near_meters);

        (is_its_own && mind.steps_to_choice == 0).then(|| self.tell(mind, &view, fight))
    }

    /// Takes what to do until it is told again.
    pub fn choose(&mut self, choice: Choice) {
        if let Some(mind) = &mut self.mind {
            mind.choice = choice;
            mind.is_fresh = true;
            mind.steps_to_choice = STEPS_BETWEEN_CHOICES;
        }
    }

    fn tell(&self, mind: &Mind, view: &View, fight: &Fight) -> [f32; OBSERVATIONS] {
        let battle = fight.battle();
        let Terms { arena_meters, fight_seconds, .. } = *battle.terms();
        let you = &view.you;
        let own = &you.motion;
        let heading = Heading::of(view);
        let airframe = you.frame();
        let speed = own.velocity.length();
        let from_middle = own.position.with_y(0.0);
        let mut told = Told { numbers: [0.0; OBSERVATIONS], at: 0 };
        let damage = you.damage;

        // Itself
        told.one(own.position.y / 10_000.0);
        told.one((own.position.y - super::lowest_meters(own)) / 3_000.0);
        told.one(speed / 300.0);
        told.one(own.velocity.y / 150.0);
        told.all(heading.turn(own.attitude * Vec3::NEG_Z));
        told.all(heading.turn(own.attitude * Vec3::Y));
        told.all(heading.turn(own.velocity.normalize_or(Vec3::NEG_Z)));
        told.one(you.load_factor / 9.0);
        told.one(you.angle_of_attack_radians / 0.4);
        told.one(you.stamina);
        told.one(you.fuel_kilograms / 4_000.0);
        told.one(you.health / 100.0);
        told.one(airframe.pitch_share());
        told.one(airframe.roll_share());
        told.flag(airframe.has_radar());
        told.one(from_middle.length() / arena_meters);
        told.all(heading.turn(-from_middle.normalize_or_zero()));

        // What it has left, and what it may do with it
        let held = |kind: MissileKind| {
            you.stores.values().map(|load| load.missiles(kind)).sum::<usize>() as f32 / 4.0
        };
        told.one(held(MissileKind::LongRange));
        told.one(held(MissileKind::ShortRange));
        told.flag(you.weapon == MissileKind::LongRange);
        let (lock, refusal) = as_taught(view);
        told.one(lock);
        told.flag(refusal.is_none());
        told.flag(refusal == Some(LaunchRefusal::OffAxis));
        told.flag(refusal == Some(LaunchRefusal::TooFar));
        told.flag(refusal == Some(LaunchRefusal::TooClose));
        told.one(you.rounds as f32 / gun::ROUNDS as f32);
        told.one(you.decoys as f32 / 48.0);
        told.flag(you.is_tracked);
        told.flag(view.is_fire_held);
        told.flag(battle == Battle::Bvr);
        told.flag(view.sky.is_dark());
        told.flag(view.sky.is_stormy());
        told.one(view.seconds / fight_seconds);
        told.one(mind.seconds_since_launch.min(30.0) / 30.0);

        // The other one
        let to_foe = mind.to_foe(view, fight.middle());
        told.all(heading.turn(to_foe));
        told.one((own.attitude * Vec3::NEG_Z).dot(to_foe));
        told.flag(view.foe.is_some());
        told.flag(view.foe.is_some() || view.target_track().is_some());
        told.one(mind.seconds_since_seen.min(30.0) / 30.0);

        match &view.foe {
            Some(foe) => {
                let away = foe.motion.position - own.position;
                let meters = away.length();
                let their_nose = foe.motion.attitude * Vec3::NEG_Z;
                told.one(meters / 40_000.0);
                told.one(meters / 4_000.0);
                // How far that is for the chosen missile
                told.one(meters / fight.arms().traits(you.weapon).most_meters);
                told.one((-away.y) / 2_000.0);
                told.all(heading.turn((foe.motion.velocity - own.velocity) / 300.0));
                told.all(heading.turn(their_nose));
                told.all(heading.turn(foe.motion.attitude * Vec3::Y));
                told.one(their_nose.dot(-to_foe));
                told.one((own.velocity - foe.motion.velocity).dot(to_foe) / 300.0);
                told.one(foe.motion.velocity.length() / 300.0);
                told.one(foe.health / 100.0);
                let nose_off = |way: Vec3| (own.attitude * Vec3::NEG_Z).dot(way);
                told.one(Mind::lead(view).map_or(0.0, |lead| (1.0 - nose_off(lead)) * 20.0));
                told.all(foe.airframe);
                told.flag(foe.damage.is_some_and(|damage| damage.fires.iter().any(|fire| *fire > 0.0)));
                told.flag(foe.is_firing);
                told.flag(foe.is_bay_open);
                told.one(foe.wing_stores.len() as f32 / 4.0);
            }
            None => told.all([0.0; 27]),
        }

        // Missiles
        let mine = view.missiles.iter().filter(|missile| missile.is_yours);
        told.one(mine.clone().count() as f32 / 3.0);
        told.one(mine.filter(|missile| missile.is_guided == Some(true)).count() as f32 / 3.0);
        told.flag(threat(view).is_some());
        told.all(heading.turn(threat(view).unwrap_or(Vec3::ZERO)));

        match coming(view) {
            Some(missile) => {
                let away = missile.position - own.position;
                let closing = (own.velocity - missile.velocity).dot(away.normalize_or_zero());
                told.flag(true);
                told.one(away.length() / 8_000.0);
                told.one(away.length() / 1_000.0);
                told.one(closing / 800.0);
                told.flag(missile.is_burning);
                told.flag(missile.kind == MissileKind::LongRange);
                told.all(heading.turn(missile.velocity.normalize_or_zero()));
            }
            None => told.all([0.0; 9]),
        }

        // What hears it
        let warnings = &view.sensors.radar_warnings;
        let hears = |kind| warnings.iter().any(|warning| warning.kind == kind);
        told.flag(hears(WarningKind::Search));
        told.flag(hears(WarningKind::Track));
        told.flag(hears(WarningKind::Launch));
        told.one(warnings.len() as f32 / 4.0);
        told.one(view.sensors.missile_warnings.len() as f32 / 2.0);
        told.all(
            heading.turn(
                warnings.first().map_or(Vec3::ZERO, |warning| bearing_direction(warning.bearing_radians)),
            ),
        );

        // What is broken
        told.all(you.airframe);
        told.all(damage.map_or([1.0; SYSTEMS], |damage| damage.systems));
        told.all(damage.map_or([0.0; 3], |damage| damage.fires));
        told.all(damage.map_or([0.0; 3], |damage| damage.leaks));
        told.one(you.chaff as f32 / 48.0);
        told.one(you.stores.len() as f32 / 10.0);
        told.flag(you.is_bay_open);
        told.one(you.seconds_outside / 10.0);

        // Who else there is
        let friends = view.others.iter().filter(|other| other.is_friend).count();
        told.one(friends as f32 / 4.0);
        told.one(view.sensors.tracks.len() as f32 / 4.0);

        // More of the one that comes: whether it is after itself, how soon it would be
        // there, and how fast the line to it turns, which is what shakes it off
        match coming(view) {
            Some(missile) => {
                let away = missile.position - own.position;
                let meters = away.length();
                let direction = away.normalize_or_zero();
                let relative = missile.velocity - own.velocity;
                let seconds = meters / (-relative.dot(direction)).max(50.0);
                told.flag(is_after_own(view, missile));
                told.one(1.0 / (1.0 + seconds / 4.0));
                told.one(relative.cross(direction).length() / meters.max(100.0) * 5.0);
            }
            None => told.all([0.0; MORE_OF_COMING]),
        }

        debug_assert!(told.at <= PLAIN_OWN, "{}", told.at);
        told.at = PLAIN_OWN;

        // How high it is over the ground round about, for valleys to go down into and
        // summits to stay clear of
        for radians in LOOKS {
            let way = heading.ahead * cosf(radians) - heading.right * sinf(radians);

            for meters in LOOK_METERS {
                told.one((own.position.y - fight.ground_height(own.position + way * meters)) / 1_500.0);
            }
        }

        for (place, contact) in contacts(view).iter().enumerate() {
            told.at = OWN + place * FEATURES;
            contact.tell(view, &heading, &mut told);
        }

        told.numbers
    }

    /// Where what it chose leads now, a unit vector.
    fn chosen_course(&self, mind: &Mind, view: &View, middle: Vec3) -> Vec3 {
        let [turn, climb, from, ..] = mind.choice.0;
        let own = view.you.motion.position;
        let at_foe = || mind.to_foe(view, middle);
        let lead = || Mind::lead(view).unwrap_or_else(at_foe);
        let mark = match (from, threat(view), &view.foe) {
            (MARK_THREAT, Some(threat), _) => threat,
            (MARK_BEHIND, _, Some(foe)) => {
                let behind = foe.motion.position - foe.motion.velocity * BEHIND_SECONDS;

                (behind - own).try_normalize().unwrap_or_else(at_foe)
            }
            (MARK_AT, ..) => at_foe(),
            _ => lead(),
        };

        if TURNS[turn] == 0.0 && CLIMBS[climb] == 0.0 {
            return mark;
        }

        let level =
            mark.with_y(0.0).normalize_or(view.you.motion.velocity.with_y(0.0).normalize_or(Vec3::NEG_Z));
        let left = Vec3::Y.cross(level);
        let way = level * cosf(TURNS[turn]) + left * sinf(TURNS[turn]);
        let steep = if CLIMBS[climb] == 0.0 { asinf(mark.y.clamp(-0.8, 0.8)) } else { CLIMBS[climb] };

        way * cosf(steep) + Vec3::Y * sinf(steep)
    }

    /// Its part in a step of a live fight, by what it chose.
    pub(super) fn fly_by_choice(&mut self, view: &View, fight: &mut Fight) {
        let Some(mut mind) = self.mind.take() else { return };

        if mind.steps_to_choice == 0
            && let Some(network) = &mind.network
        {
            let told = self.tell(&mind, view, fight);
            let mut logits = network.forward(&told, &mut mind.memory);

            // Each weighed for its own model, and for an ace
            let sharpness = match (self.skill, fight.battle()) {
                (Skill::Ace, Battle::Guns) => GUNS_SHARPNESS,
                (Skill::Ace, _) if fight.is_melee() => MELEE_SHARPNESS,
                _ => 1.0,
            };

            logits.iter_mut().for_each(|logit| *logit *= sharpness);

            mind.choice = Choice::draw(&logits, &mut self.random);
            mind.steps_to_choice = mind.reflexes.steps_between_choices;
            mind.is_fresh = true;
        }

        mind.steps_to_choice = mind.steps_to_choice.saturating_sub(1);
        let [_, _, _, power, pull, launch, decoys, target, missile, gun] = mind.choice.0;

        if std::mem::take(&mut mind.is_fresh)
            && let Some(id) = chosen_target(view, target)
        {
            fight.select(self.side, id);
        }

        // Kept off the ground and inside of the arena, whatever it chose
        let safe = super::safety(view, fight.battle());
        let opening = mind.opening_course(view, fight.middle());
        self.course = safe.or(opening).unwrap_or_else(|| self.chosen_course(&mind, view, fight.middle()));
        self.traits.most_pitch = if safe.is_some() { 1.0 } else { PULLS[pull].min(mind.reflexes.most_pitch) };
        let (throttle, airbrake) = POWERS[power];
        let throttle = if opening.is_some() { 1.0 } else { throttle };
        self.in_move = (airbrake > 0.0 && safe.is_none() && opening.is_none()).then_some(Move::Brake);
        // Where there are only guns, and once its missiles are gone, it shoots with the same
        // hands as the ace: whatever it chose, its nose goes for the mark while there is a
        // shot to be had. Without them two would circle until the time is up.
        let has_no_missiles =
            view.you.stores.values().all(|load| {
                load.missiles(MissileKind::ShortRange) + load.missiles(MissileKind::LongRange) == 0
            });
        let is_free_to_aim = safe.is_none() && opening.is_none();
        let aim = ((fight.battle() == Battle::Guns || has_no_missiles) && is_free_to_aim)
            .then(|| self.gunner.look(view, self.traits.marksmanship))
            .flatten();

        if let Some(aim) = &aim {
            self.course = aim.course;
            self.in_move = None;
        }

        let flown = self.fly(view);
        let off_nose = |way: Vec3| (view.you.motion.attitude * Vec3::NEG_Z).dot(way);
        let is_firing = view.foe.as_ref().is_some_and(|foe| {
            foe.motion.position.distance(view.you.motion.position) < mind.reflexes.gun_meters
                && Mind::lead(view).is_some_and(|lead| off_nose(lead) > cosf(mind.reflexes.gun_radians))
        });
        let is_free_to_fire = gun == GUN_FREE
            && view.foe.as_ref().is_some_and(|foe| {
                foe.motion.position.distance(view.you.motion.position) < mind.reflexes.gun_meters
                    && Mind::lead(view).is_some_and(|lead| off_nose(lead) > cosf(GUN_FREE_RADIANS))
            });
        let is_firing = aim.map_or(is_firing, |aim| aim.is_firing) || is_free_to_fire;
        let controls = Controls {
            throttle: if safe.is_some() || view.you.frame().turning_shares().min_element() < 0.6 {
                flown.throttle
            } else {
                throttle
            },
            airbrake: flown.airbrake,
            is_firing: is_firing && gun != GUN_HELD && !view.is_fire_held,
            is_limiter_off: pull == LIMITER_OFF && safe.is_none() && mind.reflexes.most_pitch >= 1.0,
            ..flown
        };
        fight.control(self.side, view.step, super::within_speed(view, controls));

        self.use_helmet(view, fight);
        let has_chosen_weapon = self.choose_weapon(view, fight, MISSILES[missile]);

        let meters = view.foe.as_ref().map(|foe| foe.motion.position.distance(view.you.motion.position));
        let most_meters = fight.arms().traits(view.you.weapon).most_meters;
        let is_within = meters.is_some_and(|meters| {
            meters < most_meters * LAUNCHES_WITHIN[launch] * mind.reflexes.launch_scale
        });
        // It was taught to launch all round, and holds the shot that its level may not take
        let is_allowed = view.foe.as_ref().is_some_and(|foe| self.may_launch_at(view, foe));

        if is_within
            && is_allowed
            && has_chosen_weapon
            && !view.is_fire_held
            && as_taught(view).0 >= 1.0
            && mind.seconds_since_launch >= mind.reflexes.seconds_between_launches
        {
            fight.launch(self.side);
            mind.seconds_since_launch = 0.0;
        }

        self.put_out_fires(view, fight);

        // Whatever it chose, none are let go while nothing comes: there are not so many
        if mind.reflexes.uses_decoys && threat(view).is_some() {
            if decoys == 1 || decoys == 3 {
                fight.release_decoy(self.side);
            }

            if decoys >= 2 {
                fight.release_chaff(self.side);
            }
        }

        self.mind = Some(mind);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bot::network::{Layer, Memory};
    use crate::fight::Entrant;
    use crate::loadout::Loadout;

    #[test]
    fn meets_the_other_one_before_it_does_as_it_was_taught() {
        let network = Arc::new(Network::read(include_bytes!("../../models/pilot.bin")).unwrap());
        let mut fight = Fight::new(Default::default(), 3).scattered();
        let mut bots = [Side::One, Side::Two].map(|side| {
            Bot::new(side, Skill::Ace, side as u64).with_network(network.clone()).in_battle(Battle::Dogfight)
        });
        let place = |fight: &Fight, side| fight.view(side).you.motion.position;
        let height = place(&fight, Side::One).y;
        let mut nearest = f32::MAX;

        for _ in 0..60 * 30 {
            bots.iter_mut().for_each(|bot| bot.act(&mut fight));
            fight.step();
            let apart = place(&fight, Side::One).distance(place(&fight, Side::Two));
            nearest = nearest.min(apart);

            if nearest < MERGED_METERS {
                break;
            }
        }

        assert!(nearest < MERGED_METERS, "{nearest}");
        assert!(place(&fight, Side::One).y > height - 300.0, "{}", place(&fight, Side::One).y);
    }

    #[test]
    fn says_as_many_numbers_as_it_counts() {
        let mut fight = Fight::new(Default::default(), 1);
        let mut bots = [Bot::guided(Side::One, 1), Bot::guided(Side::Two, 2)];

        while bots[0].observe(&fight).is_none() {
            bots.iter_mut().for_each(|bot| bot.act(&mut fight));
            fight.step();
        }

        let numbers = bots[0].observe(&fight).unwrap();
        assert!(numbers.iter().all(|number| number.is_finite()));
        assert_eq!(LOGITS, HEADS.iter().sum::<usize>());
    }

    #[test]
    fn tells_of_every_jet_and_missile_in_a_fight_of_many() {
        let entrants = [0, 0, 1, 1].map(|team| Entrant { loadout: Loadout::default(), team });
        let mut fight = Fight::among(Battle::Dogfight, entrants.to_vec(), 4).unwrap();
        let mut bots: Vec<Bot> = fight.sides().map(|side| Bot::guided(side, side as u64)).collect();

        while fight.steps() < 60 * 5 || bots[0].observe(&fight).is_none() {
            bots.iter_mut().for_each(|bot| bot.act(&mut fight));
            fight.step();
        }

        let numbers = bots[0].observe(&fight).unwrap();
        let contacts = numbers[OWN..].chunks(FEATURES).filter(|contact| contact[0] == 1.0);
        let [friends, foes] = [1.0, 0.0].map(|is_friend| {
            contacts.clone().filter(|contact| contact[1] == 1.0 && contact[2] == is_friend).count()
        });

        assert_eq!((friends, foes), (1, 2));
    }

    /// A network that chooses by nothing.
    fn blank() -> Arc<Network> {
        let blank = |inputs: usize, outputs| Layer {
            inputs,
            outputs,
            weights: vec![0.0; inputs * outputs],
            biases: vec![0.0; outputs],
        };

        Arc::new(Network {
            encoder: vec![blank(FEATURES, 4)],
            layers: vec![blank(OWN + 4, 8), blank(8 + 3, LOGITS)],
            memory: Some(Memory { gates: blank(8 + 3, 6), candidate: blank(8 + 3, 3) }),
            rules: String::new(),
        })
    }

    #[test]
    fn leaves_the_flying_beyond_sight_to_the_ace() {
        let mut fight = Fight::of(Battle::Bvr, Default::default(), 1);
        let mut bot = Bot::guided(Side::One, 1);
        let mut other = Bot::new(Side::Two, Skill::Rookie, 2);

        for _ in 0..60 * 20 {
            bot.act(&mut fight);
            other.act(&mut fight);
            fight.step();
            assert_eq!(bot.observe(&fight), None);
        }
    }

    #[test]
    fn keeps_its_decoys_while_nothing_comes() {
        let mut fight = Fight::new(Default::default(), 1);
        let mut bot = Bot::guided(Side::One, 1);
        let mut other = Bot::new(Side::Two, Skill::Rookie, 2);

        for _ in 0..60 * 8 {
            bot.choose(Choice([7, 4, 0, 4, 4, 0, 3, 0, 0, 0]));
            bot.act(&mut fight);
            other.act(&mut fight);
            fight.step();
        }

        let view = fight.view(Side::One);
        assert_eq!((view.you.decoys, view.you.chaff), (48, 48));
    }

    #[test]
    fn draws_what_the_network_favours() {
        let mut logits = [0.0; LOGITS];
        let mut at = 0;

        for ways in HEADS {
            logits[at + ways - 1] = 40.0;
            at += ways;
        }

        assert_eq!(Choice::draw(&logits, &mut Random::new(3)), Choice(HEADS.map(|ways| ways - 1)));
    }

    #[test]
    fn flies_by_its_network_the_same_way_from_the_same_seed() {
        let network = blank();
        let play = || {
            let mut fight = Fight::new(Default::default(), 5).in_wind();
            let mut bot = Bot::new(Side::One, Skill::Ace, 7).with_network(network.clone());
            let mut other = Bot::new(Side::Two, Skill::Ace, 8);

            for _ in 0..60 * 40 {
                bot.act(&mut fight);
                other.act(&mut fight);
                fight.step();
            }

            fight.combatants[0].jet.position
        };

        assert_eq!(play(), play());
    }
}
