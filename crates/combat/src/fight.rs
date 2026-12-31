//! Two jets or up to eight, one arena, and who is left. Whoever runs it hands in what the
//! pilots do and calls `step`, sixty times for each second.
use crate::airframe::{Airframe, Part, SYSTEMS};
use crate::arms::Arms;
use crate::battle::{Battle, Terms};
use crate::belly;
use crate::ground::{Ground, MAP_METERS};
use crate::gun::{self, Round};
use crate::innards::Innards;
use crate::jet::{Controls, Jet};
use crate::loadout::{Hardpoint, Loadout, MissileKind, Station};
use crate::missile::{Decoy, Fate, Missile, Traits};
use crate::picture::{Clear, Picture, Surroundings, picture};
use crate::random::Random;
use crate::rcs::GivenAway;
use crate::recording::{Input, Recorder, numbers_of};
use crate::sensors::{LockSensor, Seen, Sight, look};
use crate::sky::Sky;
use crate::strikes::Strike;
use crate::tanks::Tanks;
use crate::view::{read_vector, rounded_vector};
use crate::wind::{Breeze, Winds};
use glam::{Quat, Vec3};
use libm::{cosf, hypotf, sinf, sqrtf};
use serde::{Deserialize, Serialize};
use std::f32::consts::TAU;

mod group;
mod lock;
mod range;
mod service;
pub use range::Entry;

pub use group::{Entrant, Standing};
pub use lock::{LaunchRefusal, LockBy, LockOn};

pub const STEPS_PER_SECOND: u32 = 60;
pub const STEP_SECONDS: f32 = 1.0 / STEPS_PER_SECOND as f32;

/// How far from the middle any arena reaches: all of the island.
pub const ARENA_METERS: f32 = MAP_METERS;
/// How far from the middle of the map a scattered fight may have its own middle, and of
/// the arena how far out its jets may then begin.
const SPAWNS_WITHIN_METERS: f32 = 60_000.0;
const SPAWNS_WITHIN_SHARE: f32 = 0.75;
/// How much higher or lower than usual. The lowest is still above every summit.
const SPAWNS_HIGHER_METERS: f32 = 1_200.0;
const SPAWN_SEED: u64 = 0x5CA7_7E12_0000_0000;
/// One who is put elsewhere for training is not put in the ground.
const LOWEST_START_METERS: f32 = 800.0;
/// How long a jet may stay outside.
pub const MOST_SECONDS_OUTSIDE: f32 = 30.0;
/// How long a page may take to load before the fight begins without it.
const MOST_SECONDS_WAITING: f32 = 25.0;
const COUNTDOWN_SECONDS: f32 = 4.0;

/// Each begins to the other's right, so that nobody has to swerve at the first pass.
const START_METERS_ASIDE: f32 = 400.0;

pub const FULL_HEALTH: f32 = 100.0;
const DECOYS: u32 = 48;
const CHAFF: u32 = 48;
const SECONDS_BETWEEN_DECOYS: f32 = 0.4;
const SECONDS_BETWEEN_LAUNCHES: f32 = 1.0;
/// How long the doors take before what is in the bay can be let go.
const BAY_OPENS_SECONDS: f32 = 0.35;
/// How long the bay stands open after that, and shows on a radar.
const BAY_OPEN_SECONDS: f32 = 2.5;
/// How much faster a lock is lost than won.
const LOCK_LOSS: f32 = 2.0;
/// How likely a bundle of chaff is to break the lock of a radar that sees it beside a
/// jet flying square to it.
const CHAFF_BREAKS_LOCK: f32 = 0.3;
const BEAM_SHARE: f32 = 0.35;
/// No fuse is exact: a missile goes off up to so far from where it was nearest, each way.
/// How likely a hit that breaks the bay's doors for good is to break a missile behind them
/// too, and that one then goes off.
const STORE_IS_STRUCK: f32 = 0.6;
const STORE_GOES_OFF: f32 = 0.15;
const FUSE_SPREAD_METERS: f32 = 1.5;
/// With fire held, jets that draw apart again within this have passed each other.
const PASS_METERS: f32 = 2_000.0;
/// Among many it is held no longer than it takes to cross the middle: jets that all
/// keep out of each other's way may never pass.
const LONGEST_GROUP_HOLD_SECONDS: f32 = 20.0;
/// Two jets this near have run into each other.
const COLLISION_METERS: f32 = 10.0;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    One,
    Two,
    Three,
    Four,
    Five,
    Six,
    Seven,
    Eight,
}

/// The most jets in one fight.
pub const MOST_JETS: usize = Side::ALL.len();

impl Side {
    /// Of a fight between two
    pub const BOTH: [Self; 2] = [Self::One, Self::Two];
    pub const ALL: [Self; 8] =
        [Self::One, Self::Two, Self::Three, Self::Four, Self::Five, Self::Six, Self::Seven, Self::Eight];

    /// The other one of a fight between two.
    pub fn other(self) -> Self {
        match self {
            Self::One => Self::Two,
            _ => Self::One,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Phase {
    /// The jets stand still in the air until both pages can show them
    Waiting {
        seconds: f32,
    },
    /// And then until both know that it begins
    Countdown {
        seconds_left: f32,
    },
    Live {
        seconds_left: f32,
    },
    Over(Outcome),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Outcome {
    /// Nobody, for a draw. A team goes by the first of its jets
    pub winner: Option<Side>,
    pub ending: Ending,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Ending {
    ShotDown,
    /// Into the ground
    Crashed,
    Collided,
    LeftArena,
    TimeUp,
    /// Gave up, or never came back
    Forfeited,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Weapon {
    Gun,
    LongRange,
    ShortRange,
}

impl From<MissileKind> for Weapon {
    fn from(kind: MissileKind) -> Self {
        match kind {
            MissileKind::LongRange => Self::LongRange,
            MissileKind::ShortRange => Self::ShortRange,
        }
    }
}

/// Something that happens at once, for sounds and flashes. Each side only hears of
/// what it could know.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Event {
    Launched {
        by: Side,
        missile: u32,
        weapon: Weapon,
    },
    /// A flare
    DecoyReleased {
        by: Side,
    },
    ChaffReleased {
        by: Side,
    },
    Hit {
        on: Side,
        weapon: Weapon,
        /// What the whole jet feels of it
        damage: f32,
        /// Where on the jet, in its own frame
        #[serde(serialize_with = "rounded_vector", deserialize_with = "read_vector")]
        place: Vec3,
    },
    /// A missile is no more, whether it hit or not
    MissileEnded {
        missile: u32,
        has_hit: bool,
    },
    /// Among many: a jet is out, and the fight goes on without it
    Downed {
        side: Side,
        ending: Ending,
        /// Who hit it last, if anybody did
        by: Option<Side>,
    },
    /// On a range: the target is no more, and the next one is on its way
    TargetDowned,
}

/// How a jet comes into a fight that it does not begin whole or in its usual place, for
/// training a pilot. A recording knows nothing of it.
#[derive(Clone, Copy, Debug)]
pub struct Start {
    /// Beside its usual place, in metres
    pub aside: Vec3,
    /// Turned to the left of its usual way
    pub turn_radians: f32,
    /// Beside its usual speed, in metres a second
    pub faster: f32,
    /// Of the fuel that it would have
    pub fuel_share: f32,
    pub health: f32,
    /// How whole each is, in the order of `System::ALL`
    pub systems: [f32; SYSTEMS],
}

impl Default for Start {
    fn default() -> Self {
        Self {
            aside: Vec3::ZERO,
            turn_radians: 0.0,
            faster: 0.0,
            fuel_share: 1.0,
            health: FULL_HEALTH,
            systems: [1.0; SYSTEMS],
        }
    }
}

pub(crate) struct Combatant {
    /// The first jet of its team, which is itself for one who flies alone
    pub team: Side,
    /// How it was lost. Only among many, as a fight between two ends with that
    pub fallen: Option<Ending>,
    /// Who hit it last
    pub hit_by: Option<Side>,
    /// The one that its lock and its missiles are for
    pub target: Side,
    pub jet: Jet,
    pub controls: Controls,
    /// The number of the last controls that were taken in
    pub acknowledged: u32,
    pub loadout: Loadout,
    /// What it began with, which the crew of an airfield gives it again
    full: Loadout,
    /// None in flight
    service: Option<service::Service>,
    pub rounds: u32,
    /// Flares
    pub decoys: u32,
    pub chaff: u32,
    /// Its pilot lets the radar send
    pub is_radar_on: bool,
    /// What holds the jet together, from `FULL_HEALTH`
    pub health: f32,
    /// How many times over it takes a hit: 1 but for the targets of a range, and the
    /// trainer's cheats
    pub toughness: f32,
    pub tanks: Tanks,
    pub innards: Innards,
    pub weapon: MissileKind,
    /// How far a lock has come, from 0 to 1
    pub lock: f32,
    /// The sensor that the lock is held or built by
    pub lock_by: LockSensor,
    /// The same as `lock` as far as the radar alone has built it: what bots go by
    pub radar_lock: f32,
    /// Its pilot chose the other jet with the helmet, so the nose need not point at it
    pub is_helmet_locked: bool,
    /// Of its target
    pub sight: Sight,
    /// Of each jet, by its number
    pub sights: [Sight; MOST_JETS],
    /// What its pilot is told of others
    pub picture: Picture,
    pub seconds_outside: f32,
    is_ready: bool,
    seconds_to_round: f32,
    seconds_to_decoy: f32,
    seconds_to_chaff: f32,
    seconds_to_launch: f32,
    bay_open_seconds: f32,
    /// What waits in the bay for its doors, and how long still
    release: Option<(MissileKind, Station, f32)>,
}

/// Inside, and in the tanks under its wings.
fn fuel_of(loadout: &Loadout, terms: &Terms) -> f32 {
    terms.fuel_kilograms + loadout.fuel_kilograms()
}

impl Combatant {
    fn new(side: Side, loadout: Loadout, terms: &Terms) -> Self {
        let loadout = terms.allowed(loadout);
        // Nose to nose, one flying north and one flying south
        let (towards, attitude) = match side {
            Side::One => (1.0, Quat::IDENTITY),
            _ => (-1.0, Quat::from_rotation_y(std::f32::consts::PI)),
        };
        let position = Vec3::new(
            -START_METERS_ASIDE * towards,
            terms.start_altitude_meters,
            terms.start_meters_from_middle * towards,
        );
        let weapon = if loadout.has(MissileKind::LongRange) {
            MissileKind::LongRange
        } else {
            MissileKind::ShortRange
        };

        Self {
            team: side,
            fallen: None,
            hit_by: None,
            target: side.other(),
            jet: Jet {
                fuel_kilograms: fuel_of(&loadout, terms),
                ..Jet::new(position, attitude, terms.start_speed)
            },
            controls: Controls { throttle: 0.8, ..Controls::default() },
            acknowledged: 0,
            full: loadout.clone(),
            service: None,
            loadout,
            rounds: gun::ROUNDS,
            decoys: DECOYS,
            chaff: CHAFF,
            is_radar_on: true,
            health: FULL_HEALTH,
            toughness: 1.0,
            tanks: Tanks::default(),
            innards: Innards::default(),
            weapon,
            lock: 0.0,
            lock_by: LockSensor::of(weapon),
            radar_lock: 0.0,
            is_helmet_locked: false,
            sight: Sight::default(),
            sights: [Sight::default(); MOST_JETS],
            picture: Picture::default(),
            seconds_outside: 0.0,
            is_ready: false,
            seconds_to_round: 0.0,
            seconds_to_decoy: 0.0,
            seconds_to_chaff: 0.0,
            seconds_to_launch: 0.0,
            bay_open_seconds: 0.0,
            release: None,
        }
    }

    pub fn is_bay_open(&self) -> bool {
        self.bay_open_seconds > 0.0 || self.jet.systems.is_bay_jammed()
    }

    /// What a radar sees of it besides the clean jet.
    fn given_away(&self) -> GivenAway {
        GivenAway {
            // The gear's doors and legs are as loud as the bay
            is_bay_open: self.is_bay_open() || self.jet.systems.gear > 0.0,
            is_torn: self.jet.airframe.is_torn(),
            ..self.loadout.given_away()
        }
    }

    fn is_outside(&self, arena_meters: f32) -> bool {
        hypotf(self.jet.position.x, self.jet.position.z) > arena_meters
    }

    /// Takes a hit, which may light what it broke, and opens what runs dry later.
    fn suffer(&mut self, before: &Airframe, strike: &Strike, random: &mut Random) {
        self.tanks.catch_fire(before, &self.jet.airframe, random);
        self.innards.open(before, &mut self.jet, random);
        self.weaken(strike.hull_damage);

        // Its drum is torn open, or its breech jams
        if strike.gun > 0.0 && random.happens(strike.gun) {
            self.rounds = 0;
        }
        for (leg, share) in strike.legs.into_iter().enumerate() {
            self.jet.systems.wear_wheel(leg, share, share * 2.0);
        }
        if strike.bay > 0.0 {
            self.jet.systems.wear_bay(strike.bay);
            self.strike_bay(strike.bay, random);
        }
    }

    /// What strikes the bay may strike what hangs in it: mostly that is only broken, but a
    /// motor or a warhead may go off, and then the jet with it.
    fn strike_bay(&mut self, share: f32, random: &mut Random) {
        if !random.happens(share * STORE_IS_STRUCK) {
            return;
        }

        let held: Vec<Hardpoint> =
            self.loadout.stores().keys().copied().filter(|hardpoint| hardpoint.is_in_bay()).collect();
        let Some(hardpoint) = held.get((random.share() * held.len() as f32) as usize) else { return };
        self.loadout.lose(*hardpoint);

        if random.happens(STORE_GOES_OFF) {
            self.weaken(f32::INFINITY);
        }
    }

    /// Lets go of what hung from a wing, and of the fuel in it.
    fn lose_store(&mut self, hardpoint: Hardpoint, internal_kilograms: f32) {
        let held = self.loadout.fuel_kilograms();
        self.loadout.lose(hardpoint);

        // These are emptied first, and evenly
        if held > 0.0 {
            let left_outside = (self.jet.fuel_kilograms - internal_kilograms).clamp(0.0, held);
            self.jet.fuel_kilograms -= left_outside * (1.0 - self.loadout.fuel_kilograms() / held);
        }
    }

    /// What hung farther out than where a wing breaks goes with it.
    fn shed(&mut self, internal_kilograms: f32) {
        for (wing, hardpoint) in
            [(Part::LeftWing, Hardpoint::LeftWing2), (Part::RightWing, Hardpoint::RightWing2)]
        {
            if self.jet.airframe.has_lost(wing) {
                self.lose_store(hardpoint, internal_kilograms);
            }
        }
    }

    /// Drops all that hangs under the wings, tanks too, as its pilot asked for.
    fn jettison(&mut self, internal_kilograms: f32) {
        if self.jet.systems.jettisons() {
            for hardpoint in Hardpoint::ON_WINGS {
                self.lose_store(hardpoint, internal_kilograms);
            }
        }
    }

    /// What leaks and burns goes on, whatever else happens.
    fn smoulder(&mut self, random: &mut Random) {
        let burnt = self.tanks.step(&mut self.jet, random, STEP_SECONDS);
        let torn = self.innards.step(&mut self.jet, self.health / FULL_HEALTH, STEP_SECONDS);

        self.weaken(burnt + torn);
    }

    fn weaken(&mut self, damage: f32) {
        self.health =
            if self.jet.airframe.can_fly() { (self.health - damage / self.toughness).max(0.0) } else { 0.0 };
    }

    fn rest(&mut self, seconds: f32) {
        for wait in [
            &mut self.seconds_to_decoy,
            &mut self.seconds_to_chaff,
            &mut self.seconds_to_launch,
            &mut self.bay_open_seconds,
        ] {
            *wait = (*wait - seconds).max(0.0);
        }
        // What a round comes late by, as steps are long for it, the next one comes sooner
        self.seconds_to_round = (self.seconds_to_round - seconds).max(-seconds);
    }
}

pub struct Fight {
    battle: Battle,
    sky: Sky,
    /// Whether the air moves
    is_windy: bool,
    /// Whether it began somewhere on the map, and not in the middle
    is_scattered: bool,
    /// By the number of their side
    pub(crate) combatants: Vec<Combatant>,
    /// More than two may be in it, and it goes on until one team is left
    is_group: bool,
    pub(crate) missiles: Vec<Missile>,
    rounds: Vec<Round>,
    phase: Phase,
    /// Nobody may fire until the jets have passed each other
    is_fire_held: bool,
    steps: u32,
    missiles_launched: u32,
    random: Random,
    ground: &'static Ground,
    events: [Vec<Event>; MOST_JETS],
    /// All of them, for whoever watches from outside
    all_events: Vec<Event>,
    /// Set where one flies to get skill, and not against anyone
    range: Option<range::Range>,
    seed: u64,
    /// Over what place of the map it is fought: where two who fly at each other would meet
    middle: Vec3,
    recorder: Option<Recorder>,
    /// What its guns and missiles are like
    arms: Arms,
}

impl Fight {
    /// A dogfight.
    pub fn new(loadouts: [Loadout; 2], seed: u64) -> Self {
        Self::of(Battle::Dogfight, loadouts, seed)
    }

    pub fn of(battle: Battle, loadouts: [Loadout; 2], seed: u64) -> Self {
        let [one, two] = loadouts;
        let terms = battle.terms();

        Self {
            battle,
            sky: Sky::default(),
            is_windy: false,
            is_scattered: false,
            combatants: vec![Combatant::new(Side::One, one, terms), Combatant::new(Side::Two, two, terms)],
            is_group: false,
            missiles: Vec::new(),
            rounds: Vec::new(),
            phase: Phase::Waiting { seconds: 0.0 },
            is_fire_held: terms.is_fire_held,
            steps: 0,
            missiles_launched: 0,
            random: Random::new(seed),
            ground: Ground::get(),
            events: Default::default(),
            all_events: Vec::new(),
            range: None,
            seed,
            middle: Vec3::ZERO,
            recorder: None,
            arms: Arms::default(),
        }
    }

    /// With other guns and missiles than most fights have. A recording has to know of them
    /// from the start.
    pub fn with_arms(mut self, arms: Arms) -> Self {
        self.arms = arms;

        self
    }

    /// Has it begin anywhere over the map, turned any way and somewhat higher or lower, in
    /// place of in the middle. The jets stand to each other as they would have, so that
    /// neither gains by it. The same seed gives the same place.
    pub fn scattered(mut self) -> Self {
        let Terms { arena_meters, start_meters_from_middle, .. } = *self.battle.terms();
        // Apart from what the fight itself draws, so that nothing else changes
        let mut random = Random::new(self.seed ^ SPAWN_SEED);
        let reach = (SPAWNS_WITHIN_SHARE * arena_meters - start_meters_from_middle).min(SPAWNS_WITHIN_METERS);
        // As many to each square of the map
        let (away, bearing) = (reach * sqrtf(random.share()), TAU * random.share());
        let lift = random.either_way() * SPAWNS_HIGHER_METERS;
        let place = Vec3::new(away * sinf(bearing), lift, -away * cosf(bearing));
        let turn = Quat::from_rotation_y(TAU * random.share());

        self.middle = place.with_y(0.0);
        self.is_scattered = true;

        for combatant in &mut self.combatants {
            let jet = &mut combatant.jet;
            jet.position = turn * jet.position + place;
            jet.velocity = turn * jet.velocity;
            jet.attitude = turn * jet.attitude;
        }

        self
    }

    /// Under another sky than a fair day's. A recording has to know of it from the start.
    pub fn under(mut self, sky: Sky) -> Self {
        self.sky = sky;

        self
    }

    /// In air that moves, by the seed and the sky. It has to be asked for after `under`, and
    /// a recording has to know of it from the start.
    pub fn in_wind(mut self) -> Self {
        self.is_windy = true;

        // As fast through the air as they would be on a still day
        for combatant in &mut self.combatants {
            let position = combatant.jet.position;
            combatant.jet.velocity += Winds::of_fight(self.seed, self.sky).steady(position.y);
        }

        self
    }

    /// None where the air stands still.
    pub fn winds(&self) -> Option<Winds> {
        self.is_windy.then(|| Winds::of_fight(self.seed, self.sky))
    }

    pub fn sky(&self) -> Sky {
        self.sky
    }

    pub fn arms(&self) -> &Arms {
        &self.arms
    }

    /// Keeps all of it, from here on: to be asked for before anything else happens.
    pub fn recorded(mut self) -> Self {
        let loadouts = self.combatants.iter().map(|combatant| combatant.loadout.clone()).collect();
        let teams = if self.is_group {
            self.combatants.iter().map(|combatant| combatant.team).collect()
        } else {
            Vec::new()
        };
        let range_has_targets = self.range.as_ref().map(range::Range::has_targets);
        let mut recorder =
            Recorder::new(self.battle, self.seed, loadouts, teams, self.is_fire_held, range_has_targets);
        recorder.set_arms(&self.arms);
        recorder.set_sky(self.sky);
        recorder.set_wind(self.is_windy);
        recorder.set_scattered(self.is_scattered);
        recorder.set_entry(self.range.as_ref().map_or_else(Entry::default, range::Range::entry));
        self.recorder = Some(recorder);

        self
    }

    /// The bytes of the fight so far, for `Recording::read`, if it is recorded.
    pub fn recording(&self) -> Option<Vec<u8>> {
        self.recorder.as_ref().map(|recorder| recorder.to_bytes(self.steps, self.outcome()))
    }

    fn note(&mut self, side: Side, input: Input) {
        if let Some(recorder) = &mut self.recorder {
            recorder.note(self.steps, side, input);
        }
    }

    /// Does again what a recording has.
    pub(crate) fn put_in(&mut self, side: Side, input: Input) {
        match input {
            Input::Ready => self.be_ready(side),
            Input::Control { number, controls } => self.control(side, number, controls),
            Input::LetGo => self.let_go(side),
            Input::SwitchWeapon => self.switch_weapon(side),
            Input::Launch => self.launch(side),
            Input::ReleaseDecoy => self.release_decoy(side),
            Input::ReleaseChaff => self.release_chaff(side),
            Input::SwitchRadar => self.switch_radar(side),
            Input::PutOutFire => self.put_out_fire(side),
            Input::HelmetLock { look } => self.press_helmet_lock(side, look),
            Input::Select { target } => self.select(side, target),
            Input::Forfeit => self.forfeit(side),
        }
    }

    /// A frame of the recording, if there is one.
    fn film(&mut self) {
        let Some(mut recorder) = self.recorder.take() else { return };
        let jets: Vec<_> = self
            .sides()
            .map(|side| {
                let combatant = &self.combatants[side as usize];
                let is_there = combatant.fallen.is_none() && (side == Side::One || self.has_target());

                numbers_of(combatant, recorder.initial(side), self.is_firing(side), is_there)
            })
            .collect();
        recorder.watch(self.steps, &jets, &self.missiles, self.outcome());
        self.recorder = Some(recorder);
    }

    /// A dogfight holds fire until the merge: the first time that the jets pass each
    /// other. This one does not, for practice and tests.
    pub fn with_fire_free(mut self) -> Self {
        self.is_fire_held = false;

        self
    }

    pub fn battle(&self) -> Battle {
        self.battle
    }

    pub fn is_fire_held(&self) -> bool {
        self.is_fire_held
    }

    pub fn is_firing(&self, side: Side) -> bool {
        let combatant = &self.combatants[side as usize];

        !self.is_fire_held
            && combatant.fallen.is_none()
            && combatant.controls.is_firing
            && combatant.rounds > 0
            && combatant.jet.systems.has_power()
            && !combatant.jet.is_pilot_out()
    }

    pub(crate) fn is_limiter_off(&self, side: Side) -> bool {
        self.combatants[side as usize].controls.is_limiter_off
    }

    /// Metres over the sea of the ground under a place.
    pub(crate) fn ground_height(&self, place: Vec3) -> f32 {
        self.ground.height(place.x, place.z)
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    pub fn steps(&self) -> u32 {
        self.steps
    }

    pub fn outcome(&self) -> Option<Outcome> {
        match self.phase {
            Phase::Over(outcome) => Some(outcome),
            _ => None,
        }
    }

    pub(crate) fn is_live(&self) -> bool {
        matches!(self.phase, Phase::Live { .. })
    }

    /// Where on the map the fight is, level with the sea.
    pub(crate) fn middle(&self) -> Vec3 {
        self.middle
    }

    /// Has one of them come in otherwise, before the first step.
    pub fn start_as(&mut self, side: Side, start: Start) {
        if self.steps > 0 {
            return;
        }

        let combatant = &mut self.combatants[side as usize];
        let turn = Quat::from_rotation_y(start.turn_radians);
        let jet = &mut combatant.jet;
        let speed = jet.velocity.length();
        jet.position += start.aside;
        jet.position.y =
            jet.position.y.max(self.ground.height(jet.position.x, jet.position.z) + LOWEST_START_METERS);
        jet.velocity = turn * jet.velocity * ((speed + start.faster) / speed.max(1.0));
        jet.attitude = turn * jet.attitude;
        jet.fuel_kilograms *= start.fuel_share;
        jet.airframe.1 = start.systems;
        combatant.health = start.health;
    }

    /// Gives a jet more than the game would, before the fight begins, for a pilot to
    /// learn against: thrust and turns so many times the real ones, and so much more to
    /// take before it falls. Never in a fight that is played.
    pub fn favour(&mut self, side: Side, boost: f32, toughness: f32) {
        if self.steps > 0 {
            return;
        }

        let combatant = &mut self.combatants[side as usize];
        combatant.jet.boost = boost;
        combatant.toughness = toughness;
    }

    /// The page can show the fight.
    pub fn be_ready(&mut self, side: Side) {
        self.note(side, Input::Ready);
        self.combatants[side as usize].is_ready = true;
    }

    /// What a pilot holds from now on. `number` counts up, and comes back in the view.
    pub fn control(&mut self, side: Side, number: u32, controls: Controls) {
        let controls = controls.within_reach();
        self.note(side, Input::Control { number, controls });
        let combatant = &mut self.combatants[side as usize];
        combatant.controls = controls;
        combatant.acknowledged = number;
    }

    /// Lets go of stick and trigger, for a pilot who is away.
    pub fn let_go(&mut self, side: Side) {
        self.note(side, Input::LetGo);
        let combatant = &mut self.combatants[side as usize];
        combatant.controls = Controls {
            throttle: combatant.controls.throttle.min(1.0),
            switches: combatant.controls.switches,
            ..Controls::default()
        };
    }

    /// Changes over to the other kind of missile.
    pub fn switch_weapon(&mut self, side: Side) {
        self.note(side, Input::SwitchWeapon);
        let combatant = &mut self.combatants[side as usize];
        combatant.weapon = combatant.weapon.other();
        combatant.lock = 0.0;
        combatant.lock_by = LockSensor::of(combatant.weapon);
    }

    /// Launches the chosen missile, once it is locked.
    pub fn launch(&mut self, side: Side) {
        self.note(side, Input::Launch);
        let may_fire = self.may_act(side)
            && !self.is_fire_held
            && self.combatants[side as usize].jet.systems.has_power();

        if !may_fire || self.combatants[side as usize].jet.is_pilot_out() || !self.is_locked(side) {
            return;
        }

        let combatant = &mut self.combatants[side as usize];

        let kind = combatant.weapon;
        let Some(station) = combatant.loadout.take(kind) else {
            return;
        };

        combatant.seconds_to_launch = SECONDS_BETWEEN_LAUNCHES;

        // The doors first
        if station.is_in_bay() {
            combatant.bay_open_seconds = BAY_OPENS_SECONDS + BAY_OPEN_SECONDS;
            combatant.release = Some((kind, station, BAY_OPENS_SECONDS));
        } else {
            self.let_go_missile(side, kind, station);
        }
    }

    /// Lets go of what has waited for the bay's doors.
    fn release_from_bay(&mut self, side: Side) {
        let combatant = &mut self.combatants[side as usize];
        let Some((kind, station, seconds)) = combatant.release else { return };

        if seconds > STEP_SECONDS {
            combatant.release = Some((kind, station, seconds - STEP_SECONDS));
        } else {
            combatant.release = None;
            self.let_go_missile(side, kind, station);
        }
    }

    fn let_go_missile(&mut self, side: Side, kind: MissileKind, station: Station) {
        let combatant = &self.combatants[side as usize];
        self.missiles_launched += 1;
        let traits = self.arms.traits(kind);
        let mut missile =
            Missile::launch(self.missiles_launched, kind, side, &combatant.jet, station, traits);
        missile.target = combatant.target;
        let target = &self.combatants[combatant.target as usize].jet;
        missile.launched_at(&combatant.jet, target.position);
        missile.link(&combatant.jet, combatant.sights[combatant.target as usize], target);
        let event = Event::Launched { by: side, missile: missile.id, weapon: kind.into() };
        self.missiles.push(missile);
        self.tell_of(side, event);
    }

    /// Lets a flare go, against what flies by heat.
    pub fn release_decoy(&mut self, side: Side) {
        self.note(side, Input::ReleaseDecoy);
        let is_live = self.may_act(side);
        let combatant = &mut self.combatants[side as usize];

        if !is_live
            || combatant.jet.is_pilot_out()
            || !combatant.jet.systems.has_power()
            || combatant.decoys == 0
            || combatant.seconds_to_decoy > 0.0
        {
            return;
        }

        combatant.decoys -= 1;
        combatant.seconds_to_decoy = SECONDS_BETWEEN_DECOYS;

        for missile in self.missiles.iter_mut().filter(|missile| missile.target == side) {
            missile.meet_decoy(Decoy::Flare, &combatant.jet, &mut self.random);
        }

        self.tell_of(side, Event::DecoyReleased { by: side });
    }

    /// Lets a bundle of chaff go, against radars and what they guide.
    pub fn release_chaff(&mut self, side: Side) {
        self.note(side, Input::ReleaseChaff);
        let is_live = self.may_act(side);
        let combatant = &mut self.combatants[side as usize];

        if !is_live
            || combatant.jet.is_pilot_out()
            || !combatant.jet.systems.has_power()
            || combatant.chaff == 0
            || combatant.seconds_to_chaff > 0.0
        {
            return;
        }

        combatant.chaff -= 1;
        combatant.seconds_to_chaff = SECONDS_BETWEEN_DECOYS;
        let jet = combatant.jet;

        for missile in self.missiles.iter_mut().filter(|missile| missile.target == side) {
            missile.meet_decoy(Decoy::Chaff, &jet, &mut self.random);
        }

        for hunter in self.enemies(side) {
            let hunter = &mut self.combatants[hunter as usize];
            let along = (jet.position - hunter.jet.position).normalize_or_zero();
            let is_beside = jet.velocity.normalize_or_zero().dot(along).abs() < BEAM_SHARE;
            let is_by_radar = hunter.target == side && hunter.lock_by == LockSensor::Radar;

            if is_by_radar && is_beside && self.random.happens(CHAFF_BREAKS_LOCK) {
                hunter.lock = 0.0;
            }
        }

        self.tell_of(side, Event::ChaffReleased { by: side });
    }

    /// Has the radar fall silent, or send again.
    pub fn switch_radar(&mut self, side: Side) {
        self.note(side, Input::SwitchRadar);
        let combatant = &mut self.combatants[side as usize];
        combatant.is_radar_on = !combatant.is_radar_on;
    }

    /// Shuts down the engine that burns, and puts its fire out.
    pub fn put_out_fire(&mut self, side: Side) {
        self.note(side, Input::PutOutFire);
        let is_live = self.may_act(side);
        let combatant = &mut self.combatants[side as usize];

        if is_live && !combatant.jet.is_pilot_out() {
            combatant.tanks.put_out(&mut combatant.jet);
        }
    }

    /// Ends the fight for the other one. Among many it goes on, without who gives up.
    pub fn forfeit(&mut self, side: Side) {
        self.note(side, Input::Forfeit);

        if self.is_group {
            return self.give_up(side);
        }
        if self.outcome().is_none() {
            self.phase = Phase::Over(Outcome { winner: Some(side.other()), ending: Ending::Forfeited });
        }
    }

    /// What one side has yet to hear of.
    pub fn take_events(&mut self, side: Side) -> Vec<Event> {
        std::mem::take(&mut self.events[side as usize])
    }

    /// All that whoever watches from outside has yet to hear of.
    pub fn take_all_events(&mut self) -> Vec<Event> {
        std::mem::take(&mut self.all_events)
    }

    /// Tells whoever does something, and the others who can see it.
    fn tell_of(&mut self, side: Side, event: Event) {
        self.hear(event);
        self.events[side as usize].push(event);

        for (seer, events) in self.combatants.iter().zip(&mut self.events) {
            if seer.sights[side as usize].eyes {
                events.push(event);
            }
        }
    }

    fn tell_all(&mut self, event: Event) {
        self.hear(event);
        self.events.iter_mut().for_each(|events| events.push(event));
    }

    fn hear(&mut self, event: Event) {
        self.all_events.push(event);

        if let Some(recorder) = &mut self.recorder {
            recorder.hear(self.steps, event);
        }
    }

    pub fn step(&mut self) {
        let mut has_flown = false;

        match self.phase {
            Phase::Over(_) => return,
            Phase::Waiting { seconds } => {
                // Nobody waits for the page of one who has left
                let is_ready =
                    self.combatants.iter().all(|combatant| combatant.is_ready || combatant.fallen.is_some());

                self.phase = if is_ready || seconds >= MOST_SECONDS_WAITING {
                    Phase::Countdown { seconds_left: COUNTDOWN_SECONDS }
                } else {
                    Phase::Waiting { seconds: seconds + STEP_SECONDS }
                };
            }
            Phase::Countdown { seconds_left } => {
                self.phase = if seconds_left > STEP_SECONDS {
                    Phase::Countdown { seconds_left: seconds_left - STEP_SECONDS }
                } else {
                    Phase::Live { seconds_left: self.fight_seconds() }
                };
            }
            Phase::Live { seconds_left } => {
                has_flown = true;

                if self.range.is_none() {
                    self.phase = Phase::Live { seconds_left: (seconds_left - STEP_SECONDS).max(0.0) };
                }
                self.fly();

                let outcome = if self.range.is_some() { self.step_range() } else { self.decide() };

                if let Some(outcome) = outcome {
                    self.phase = Phase::Over(outcome);
                }
            }
        }

        self.steps += 1;

        if has_flown {
            self.film();
        }
    }

    fn fly(&mut self) {
        let Terms { arena_meters, fuel_kilograms, .. } = *self.battle.terms();
        let winds = self.winds();
        let seconds = self.steps as f32 * STEP_SECONDS;

        for combatant in self.combatants.iter_mut().filter(|combatant| combatant.fallen.is_none()) {
            let burden = combatant.loadout.burden(fuel_kilograms);
            let breeze = winds.map_or_else(Breeze::default, |winds| combatant.jet.breeze_in(&winds, seconds));
            combatant.jet.systems.hold_bay(combatant.bay_open_seconds > 0.0);
            let leant = combatant.jet.airframe.lean();
            combatant.jet.step_in(&breeze, &combatant.controls, &burden, STEP_SECONDS);
            combatant.jet.airframe.strain(combatant.jet.load_factor, STEP_SECONDS);
            combatant.jet.give_way(leant);
            combatant.shed(fuel_kilograms);
            combatant.jettison(fuel_kilograms);
            combatant.smoulder(&mut self.random);
            combatant.rest(STEP_SECONDS);
            combatant.be_served(self.battle.terms());
            combatant.seconds_outside = if combatant.is_outside(arena_meters) {
                combatant.seconds_outside + STEP_SECONDS
            } else {
                0.0
            };
        }

        self.hold_until_merge();

        let clear = self.find_clear();

        for side in self.flying() {
            self.watch(side, &clear);
            self.release_from_bay(side);
            self.fire(side);
        }

        self.step_missiles();
        self.step_rounds();

        for side in self.flying() {
            let surroundings = Surroundings {
                combatants: &self.combatants,
                missiles: &self.missiles,
                clear: &clear[side as usize],
                ground: self.ground,
                sky: self.sky,
            };
            self.combatants[side as usize].picture = picture(side, &surroundings);
            self.mind_target(side);
        }
    }

    /// Between which of the jets nothing stands. It is the same both ways, and the dearest
    /// of all that is worked out in a step.
    fn find_clear(&self) -> Clear {
        let mut clear = Clear::default();

        for one in self.flying() {
            for two in self.flying().filter(|two| *two as usize > one as usize) {
                let [from, to] = [one, two].map(|side| self.combatants[side as usize].jet.position);
                let is_clear = self.ground.is_clear(from, to);
                clear[one as usize][two as usize] = is_clear;
                clear[two as usize][one as usize] = is_clear;
            }
        }

        clear
    }

    fn is_hold_over(&self) -> bool {
        matches!(self.phase, Phase::Live { seconds_left }
            if self.is_group && self.fight_seconds() - seconds_left > LONGEST_GROUP_HOLD_SECONDS)
    }

    fn hold_until_merge(&mut self) {
        if !self.is_fire_held {
            return;
        }

        // Among many, the first two who pass free it for all
        let have_passed = self.flying().any(|side| {
            let one = &self.combatants[side as usize].jet;

            self.enemies(side).any(|enemy| {
                let two = &self.combatants[enemy as usize].jet;
                let away = two.position - one.position;
                let is_drawing_apart = away.dot(two.velocity - one.velocity) > 0.0;

                is_drawing_apart && away.length() < PASS_METERS
            })
        });

        self.is_fire_held = !have_passed && !self.is_hold_over();
    }

    /// What a side sees now, and how far that takes its lock.
    fn watch(&mut self, side: Side, clear: &Clear) {
        let you = &self.combatants[side as usize];
        let mut sights = [Sight::default(); MOST_JETS];

        for other in self.flying().filter(|other| *other != side) {
            let combatant = &self.combatants[other as usize];
            let is_in_clear = clear[side as usize][other as usize];
            let seen = Seen { jet: &combatant.jet, given_away: combatant.given_away(), is_in_clear };
            sights[other as usize] = look(&you.jet, you.is_radar_on, &seen, self.ground, self.sky);
        }

        let target = self.combatants[you.target as usize].jet;
        let combatant = &mut self.combatants[side as usize];
        combatant.sights = sights;
        combatant.sight = sights[combatant.target as usize];
        combatant.follow_lock(&target, self.arms.traits(combatant.weapon));
    }

    fn fire(&mut self, side: Side) {
        let is_firing = self.is_firing(side);
        let combatant = &mut self.combatants[side as usize];
        let gun = &self.arms.gun;

        if is_firing && combatant.seconds_to_round <= 0.0 {
            combatant.rounds -= 1;
            combatant.seconds_to_round += 1.0 / gun.rounds_per_second;
            self.rounds.push(Round::fire(side, &combatant.jet, gun.spread_radians, &mut self.random));
        }
    }

    fn step_missiles(&mut self) {
        let mut missiles = std::mem::take(&mut self.missiles);
        let winds = self.winds();

        missiles.retain_mut(|missile| {
            // Too fast for any gust to matter
            missile.wind = winds.map_or(Vec3::ZERO, |winds| winds.steady(missile.position.y));
            let target = missile.target;
            let guide = &self.combatants[missile.by as usize];
            let sight = match guide.fallen {
                None => guide.sights[target as usize],
                Some(_) => Sight::default(),
            };
            // Its own kind of sensor follows the target all the way. The others only tell the
            // way, over the datalink
            let is_target_seen = sight.has(LockSensor::of(missile.kind));
            let target_jet = &self.combatants[target as usize].jet;
            missile.link(&guide.jet, sight, target_jet);
            let fate = missile.step(target_jet, is_target_seen, self.ground, self.sky, STEP_SECONDS);

            if let Fate::Hits(at) = fate {
                let random = &mut self.random;
                let off = Vec3::from_array([(); 3].map(|()| random.either_way() * FUSE_SPREAD_METERS));
                let jet = &mut self.combatants[target as usize].jet;
                let at = jet.attitude.inverse() * (at + off);
                let past = jet.attitude.inverse() * (missile.velocity - jet.velocity);
                let Traits { damage, lethal_meters, .. } = missile.traits;
                let before = jet.airframe;
                let strike = jet.airframe.blast(at, past, damage, lethal_meters, random);
                self.hit(target, missile.by, missile.kind.into(), &before, strike);
            }

            let is_flying = matches!(fate, Fate::Flies);

            if !is_flying {
                let has_hit = matches!(fate, Fate::Hits(_));
                let event = Event::MissileEnded { missile: missile.id, has_hit };
                self.events[missile.by as usize].push(event);

                // Nobody hears of a missile that they never knew of
                if has_hit || self.combatants[target as usize].picture.has_in_sight(missile.id) {
                    self.events[target as usize].push(event);
                }
            }

            is_flying
        });

        self.missiles = missiles;
    }

    fn step_rounds(&mut self) {
        let mut rounds = std::mem::take(&mut self.rounds);

        rounds.retain_mut(|round| {
            round.step(STEP_SECONDS);

            // It goes by those of its own team
            for target in self.enemies(round.by) {
                let jet = &mut self.combatants[target as usize].jet;
                let Some(way) = round.way_by(jet, STEP_SECONDS) else { continue };
                let [from, to] = way.map(|place| jet.attitude.inverse() * place);
                let before = jet.airframe;

                let pace = round.pace_past(jet);
                let points = self.arms.gun.damage;

                if let Some(strike) = jet.airframe.shoot(from, to, points, pace, &mut self.random) {
                    self.hit(target, round.by, Weapon::Gun, &before, strike);

                    return false;
                }
            }

            !round.is_spent(self.ground)
        });

        self.rounds = rounds;
    }

    fn hit(&mut self, on: Side, by: Side, weapon: Weapon, before: &Airframe, strike: Strike) {
        let Strike { place, hull_damage: damage, .. } = strike;
        let internal_kilograms = self.battle.terms().fuel_kilograms;
        let is_blunt = on == Side::One && self.range.as_ref().is_some_and(|range| range.entry().is_blunt());
        let combatant = &mut self.combatants[on as usize];

        // The bang is all there is of it
        if is_blunt {
            combatant.jet.airframe = *before;
        } else {
            combatant.suffer(before, &strike, &mut self.random);
            combatant.jet.give_way(before.lean());
            combatant.shed(internal_kilograms);
            combatant.hit_by = Some(by);
        }

        self.tell_all(Event::Hit { on, weapon, damage, place });
    }

    fn decide(&mut self) -> Option<Outcome> {
        if self.is_group {
            return self.decide_group();
        }

        let [one, two] = &self.combatants[..] else { return None };

        if one.jet.position.distance(two.jet.position) < COLLISION_METERS {
            return Some(Outcome { winner: None, ending: Ending::Collided });
        }

        // Whoever is out in the same step as the other one has not won
        let fallen = Side::BOTH.map(|side| self.fall_of(side));

        match fallen {
            [Some(ending), Some(_)] => {
                return Some(Outcome { winner: None, ending });
            }
            [Some(ending), None] => {
                return Some(Outcome { winner: Some(Side::Two), ending });
            }
            [None, Some(ending)] => {
                return Some(Outcome { winner: Some(Side::One), ending });
            }
            [None, None] => {}
        }

        if let Phase::Live { seconds_left: 0.0 } = self.phase {
            let winner = if one.health == two.health {
                None
            } else {
                Some(if one.health > two.health { Side::One } else { Side::Two })
            };

            return Some(Outcome { winner, ending: Ending::TimeUp });
        }

        None
    }

    fn fall_of(&self, side: Side) -> Option<Ending> {
        let combatant = &self.combatants[side as usize];

        if combatant.health <= 0.0 {
            Some(Ending::ShotDown)
        } else if self.ground.holds(combatant.jet.position) || belly::has_crashed(&combatant.jet) {
            Some(Ending::Crashed)
        } else if combatant.seconds_outside > MOST_SECONDS_OUTSIDE {
            Some(Ending::LeftArena)
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::airframe::System;
    use crate::jet::EMPTY_MASS_KILOGRAMS;
    use crate::loadout::LoadoutRequest;
    use crate::overspeed::Exposed;
    use crate::systems::Switches;

    /// A fight that is on, with both jets flying level.
    fn live() -> Fight {
        let mut fight = Fight::new(Default::default(), 1).with_fire_free();
        Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));

        while !fight.is_live() {
            fight.step();
        }

        fight
    }

    /// Side two flies ahead of side one, the same way.
    fn chasing(meters: f32) -> Fight {
        let mut fight = live();
        // Until each has found the angle that carries it
        run(&mut fight, 2.0);
        let ahead = fight.combatants[0].jet;
        fight.combatants[1].jet = Jet { position: ahead.position + ahead.nose() * meters, ..ahead };

        fight
    }

    fn run(fight: &mut Fight, seconds: f32) {
        for _ in 0..(seconds * STEPS_PER_SECOND as f32) as u32 {
            fight.step();
        }
    }

    fn switch(fight: &mut Fight, side: Side, switches: Switches) {
        let controls = Controls { throttle: 0.8, switches, ..Controls::default() };
        fight.control(side, 1, controls);
    }

    #[test]
    fn drops_what_hangs_under_the_wings_and_keeps_the_bay() {
        let mut fight = live();
        let wing = Hardpoint::LeftWing1;
        let load = r#"{ "assignment": { "left-wing-1": "fuel_tank", "bay-2": "aam_short_range" } }"#;
        let request: crate::loadout::LoadoutRequest = serde_json::from_str(load).unwrap();
        fight.combatants[0].loadout = request.try_into().unwrap();
        fight.combatants[0].jet.fuel_kilograms += fight.combatants[0].loadout.fuel_kilograms();
        let before = fight.combatants[0].jet.fuel_kilograms;
        assert!(fight.combatants[0].loadout.stores().contains_key(&wing));

        switch(&mut fight, Side::One, Switches::JETTISONS);
        fight.step();

        let combatant = &fight.combatants[0];
        assert!(combatant.loadout.wing_stores().is_empty() && !combatant.loadout.stores().is_empty());
        assert!(combatant.jet.fuel_kilograms < before - 900.0, "the tank's fuel is gone with it");
    }

    /// Has the first jet go on at a speed for a while, whatever slows it.
    fn hurry(fight: &mut Fight, meters_per_second: f32, seconds: f32) {
        for _ in 0..(seconds * STEPS_PER_SECOND as f32) as u32 {
            let jet = &mut fight.combatants[0].jet;
            jet.velocity = jet.velocity.normalize() * meters_per_second;
            fight.step();
        }
    }

    #[test]
    fn a_gear_that_is_let_down_too_fast_jams_where_it_is() {
        let mut fight = live();
        switch(&mut fight, Side::One, Switches::GEAR_DOWN);
        hurry(&mut fight, 330.0, 1.0);
        assert_eq!(fight.view(Side::One).you.overspeeds, [Exposed::Gear]);

        hurry(&mut fight, 330.0, 14.0);
        let jammed = fight.combatants[0].jet.systems;
        assert!(jammed.is_gear_jammed() && jammed.gear > 0.0, "{jammed:?}");
        assert_eq!(fight.combatants[0].jet.airframe, Airframe::default(), "the wings bear it");

        switch(&mut fight, Side::One, Switches::default());
        hurry(&mut fight, 120.0, 6.0);
        assert_eq!(fight.combatants[0].jet.systems.gear, jammed.gear);
    }

    #[test]
    fn doors_that_broke_stay_open_for_all_to_see() {
        let mut fight = live();
        run(&mut fight, 0.1);
        assert!(!fight.combatants[0].is_bay_open());

        fight.combatants[0].jet.systems.bay_wholeness = 0.0;
        run(&mut fight, 5.0);
        assert!(fight.combatants[0].given_away().is_bay_open);
        assert!(fight.view(Side::One).you.is_bay_open);
        assert_eq!(fight.combatants[0].jet.systems.bay, 1.0);
    }

    #[test]
    fn sees_and_fires_nothing_without_current() {
        let generators = Switches::LEFT_GENERATOR_OFF.with(Switches::RIGHT_GENERATOR_OFF);
        let mut fight = chasing(1_000.0);
        switch(&mut fight, Side::One, generators);
        run(&mut fight, 0.1);
        let sight = fight.combatants[0].sight;
        assert!(sight.eyes && !sight.radar && !sight.infrared && !sight.das, "{sight:?}");

        fight.release_decoy(Side::One);
        assert_eq!(fight.combatants[0].decoys, DECOYS - 1, "the battery lets one go");
        run(&mut fight, 1.0);
        switch(&mut fight, Side::One, generators.with(Switches::BATTERY_OFF));
        run(&mut fight, 0.1);
        fight.release_decoy(Side::One);
        assert_eq!(fight.combatants[0].decoys, DECOYS - 1);
    }

    /// Once it flies, only its own seeker leads it.
    #[test]
    fn a_missile_that_goes_by_heat_loses_who_dives_into_a_storms_cloud() {
        let guided_under = |sky| {
            let mut fight = Fight::new(Default::default(), 1).with_fire_free().under(sky);
            Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));
            while !fight.is_live() {
                fight.step();
            }

            let [one, two] = &mut fight.combatants[..] else { unreachable!() };
            one.jet.position = Vec3::new(0.0, 9_000.0, 4_000.0);
            two.jet.position = Vec3::new(0.0, 7_000.0, 0.0);
            let (kind, jet) = (MissileKind::ShortRange, one.jet);
            let missile = Missile::launch(1, kind, Side::One, &jet, Hardpoint::Bay2, fight.arms.traits(kind));
            fight.missiles.push(missile);
            fight.step();

            fight.missiles[0].is_guided
        };

        assert!(guided_under(Sky::Night) && !guided_under(Sky::Storm));
    }

    #[test]
    fn the_fire_handle_works_in_a_fight_and_for_who_is_awake() {
        let burning = |stamina: f32| {
            let mut fight = live();
            fight.combatants[0].tanks.fires[0] = 0.5;
            fight.combatants[0].jet.stamina = stamina;
            fight.put_out_fire(Side::One);

            (fight.combatants[0].tanks.fires[0], fight.combatants[0].jet.airframe.has_lost(Part::LeftEngine))
        };

        assert_eq!(burning(1.0), (0.0, true));
        assert_eq!(burning(-0.5), (0.5, false));
    }

    #[test]
    fn a_holed_wing_goes_with_its_store_in_a_pull_past_what_it_bears() {
        let after = |is_limiter_off: bool| {
            let mut fight = live();
            let combatant = &mut fight.combatants[0];
            combatant.jet.airframe.wear_part(Part::RightWing, 0.6);
            combatant.jet.velocity = combatant.jet.nose() * 330.0;
            let controls = Controls { pitch: 1.0, throttle: 1.1, is_limiter_off, ..Controls::default() };
            fight.control(Side::One, 1, controls);
            run(&mut fight, 3.0);

            fight
        };
        let (held, torn) = (after(false), after(true));

        assert!(!held.combatants[0].jet.airframe.is_torn(), "the computer spares it");
        assert!(torn.combatants[0].jet.airframe.has_lost(Part::RightWing));
        assert!(!torn.combatants[0].loadout.stores().contains_key(&Hardpoint::RightWing2));
    }

    #[test]
    fn waits_for_both_pages_but_not_for_ever() {
        let mut fight = Fight::new(Default::default(), 1);
        let start = fight.combatants[0].jet.position;
        fight.be_ready(Side::One);
        run(&mut fight, MOST_SECONDS_WAITING - 1.0);
        assert!(matches!(fight.phase(), Phase::Waiting { .. }));
        assert_eq!(fight.combatants[0].jet.position, start);
        run(&mut fight, COUNTDOWN_SECONDS + 2.0);
        assert!(fight.is_live());
    }

    #[test]
    fn begins_the_same_for_both() {
        let fight = live();
        let [one, two] = &fight.combatants[..] else { unreachable!() };
        assert_eq!(one.jet.position.y, two.jet.position.y);
        assert!((one.jet.position + two.jet.position).with_y(0.0).length() < 0.1);
        assert!((one.jet.velocity + two.jet.velocity).length() < 0.1);
        assert_eq!(one.sight, two.sight);
    }

    #[test]
    fn launches_only_what_is_locked_and_aboard() {
        let mut fight = chasing(2000.0);
        fight.switch_weapon(Side::One);
        fight.launch(Side::One);
        assert!(fight.missiles.is_empty(), "there was no time for a lock");

        run(&mut fight, 1.0);
        assert_eq!(fight.combatants[0].lock, 1.0);
        fight.launch(Side::One);
        fight.launch(Side::One);
        assert!(fight.missiles.is_empty(), "the doors are still opening");
        assert!(fight.combatants[0].given_away().is_bay_open);
        run(&mut fight, BAY_OPENS_SECONDS + STEP_SECONDS);
        assert_eq!(fight.missiles.len(), 1, "the second has to wait");

        fight.launch(Side::Two);
        assert_eq!(fight.missiles.len(), 1, "nobody locks on to what is behind");

        run(&mut fight, 8.0);
        assert!(fight.combatants[1].health < FULL_HEALTH);
        let events = fight.take_events(Side::Two);
        assert!(events.contains(&Event::MissileEnded { missile: 1, has_hit: true }), "{events:?}");
    }

    #[test]
    fn a_gun_run_brings_the_other_down() {
        let mut fight = chasing(400.0);
        fight.control(Side::One, 7, Controls { is_firing: true, throttle: 0.8, ..Controls::default() });
        run(&mut fight, 1.5);

        // From behind it is the engines that take most of it
        let two = &fight.combatants[1];
        let airframe = two.jet.airframe;
        let engines = [Part::LeftEngine, Part::RightEngine];
        assert!(
            engines.into_iter().any(|engine| airframe.has_lost(engine)) || two.tanks.fires != [0.0; 3],
            "{airframe:?}"
        );
        assert!(two.jet.velocity.length() < fight.combatants[0].jet.velocity.length());

        run(&mut fight, 8.0);
        assert_eq!(fight.outcome().and_then(|outcome| outcome.winner), Some(Side::One));
        assert!(fight.combatants[0].rounds > gun::ROUNDS / 4, "it does not take them all");
        assert_eq!(fight.combatants[0].acknowledged, 7);
    }

    #[test]
    fn fires_as_many_rounds_a_second_as_it_is_set_to() {
        for rounds_per_second in [10.0, 28.0, 50.0] {
            let mut fight = live();
            fight.arms.gun.rounds_per_second = rounds_per_second;
            fight.control(Side::One, 1, Controls { is_firing: true, ..Controls::default() });
            run(&mut fight, 3.0);
            let fired = (gun::ROUNDS - fight.combatants[0].rounds) as f32;
            assert!((fired - 3.0 * rounds_per_second).abs() <= 2.0, "{fired} at {rounds_per_second}");
        }
    }

    #[test]
    fn its_arms_are_those_it_was_given() {
        let mut arms = Arms::default();
        arms.short_range.most_meters = 1_500.0;
        let mut fight = chasing(2000.0).with_arms(arms);
        fight.switch_weapon(Side::One);
        run(&mut fight, 1.0);
        assert_eq!(fight.combatants[0].lock, 0.0, "too far for this one");
    }

    #[test]
    fn a_wing_takes_along_what_hangs_from_it() {
        let request =
            r#"{ "assignment": { "left-wing-1": "aam_short_range", "left-wing-2": "aam_short_range" } }"#;
        let laden: Loadout = serde_json::from_str::<LoadoutRequest>(request).unwrap().try_into().unwrap();
        let mut fight = Fight::new([laden, Loadout::default()], 1);
        let before = fight.combatants[0].jet.airframe;
        fight.combatants[0].jet.airframe.wear_part(Part::LeftWing, 1.0);
        fight.hit(
            Side::One,
            Side::Two,
            Weapon::ShortRange,
            &before,
            Strike { hull_damage: 55.0, ..Strike::default() },
        );

        let one = &fight.combatants[0];
        assert_eq!(one.loadout.stores().keys().collect::<Vec<_>>(), [&Hardpoint::LeftWing1]);
        assert_eq!(one.health, FULL_HEALTH - 55.0);
    }

    #[test]
    fn without_either_wing_it_is_over() {
        let mut fight = live();
        fight.combatants[1].jet.airframe.0[Part::LeftWing as usize] = 0.0;
        fight.combatants[1].jet.airframe.0[Part::RightWing as usize] = 0.0;
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::One), ending: Ending::ShotDown }));

        let mut fight = live();
        fight.combatants[1].jet.airframe.wear_system(System::Pilot, 1.0);
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::One), ending: Ending::ShotDown }));
    }

    fn struck(strike: Strike, seed: u64) -> Fight {
        let mut fight = Fight::new(Default::default(), seed);
        let before = fight.combatants[0].jet.airframe;
        fight.hit(Side::One, Side::Two, Weapon::Gun, &before, strike);

        fight
    }

    #[test]
    fn a_hit_on_the_bay_breaks_a_missile_and_seldom_sets_it_off() {
        let fights: Vec<_> =
            (0..200).map(|seed| struck(Strike { bay: 1.0, ..Strike::default() }, seed)).collect();
        let whole = Loadout::default().stores().len();
        let count =
            |is_so: fn(&Combatant) -> bool| fights.iter().filter(|fight| is_so(&fight.combatants[0])).count();

        assert!(fights.iter().all(|fight| fight.combatants[0].is_bay_open()), "the doors are jammed");
        assert!(fights.iter().all(|fight| fight.combatants[0].loadout.stores().len() + 1 >= whole));
        assert!(
            (90..150).contains(&count(|one| one.loadout.stores().len() < Loadout::default().stores().len()))
        );
        assert!((6..35).contains(&count(|one| one.health <= 0.0)));
    }

    #[test]
    fn a_struck_gun_fires_no_more_and_a_struck_leg_is_gone() {
        let one = &struck(Strike { gun: 1.0, legs: [0.0, 1.0, 0.0], ..Strike::default() }, 1).combatants[0];

        assert_eq!((one.rounds, one.health), (0, FULL_HEALTH));
        assert!(one.jet.systems.has_lost_leg(1) && !one.jet.systems.has_lost_leg(2));
    }

    #[test]
    fn a_dead_engine_takes_its_generator_along() {
        let mut fight = live();
        fight.combatants[0].jet.airframe.wear_part(Part::LeftEngine, 1.0);
        run(&mut fight, 4.0);
        let systems = fight.combatants[0].jet.systems;
        assert!(systems.engines == [0.0, 1.0] && systems.has_main_power(), "{systems:?}");

        fight.combatants[0].jet.airframe.wear_part(Part::RightEngine, 1.0);
        run(&mut fight, 4.0);
        assert!(!fight.combatants[0].jet.systems.has_main_power());
    }

    #[test]
    fn what_leaks_makes_the_jet_lighter() {
        let mut fight = live();
        fight.combatants[0].jet.airframe.wear_system(System::BodyTank, 0.8);
        run(&mut fight, 5.0);
        // Both burned the same
        let [one, two] = [0, 1].map(|index: usize| fight.combatants[index].jet.fuel_kilograms);
        assert!((90.0..110.0).contains(&(two - one)), "{one} {two}");
        assert_eq!(f64::from(one).round(), f64::from(fight.view(Side::One).you.fuel_kilograms).round());
        assert_eq!(fight.combatants[0].health, FULL_HEALTH, "a leak alone breaks nothing");
    }

    #[test]
    fn a_blind_radar_locks_nothing() {
        let mut fight = chasing(3000.0);
        fight.step();
        assert!(fight.combatants[0].sight.radar);
        fight.combatants[0].jet.airframe.0[Part::Nose as usize] = 0.0;
        fight.step();
        assert!(!fight.combatants[0].sight.radar && fight.combatants[0].sight.infrared);
    }

    /// Both pilots hold their triggers, and side one has a lock.
    fn held(meters: f32) -> Fight {
        let mut fight = chasing(meters);
        fight.is_fire_held = true;
        let controls = Controls { is_firing: true, throttle: 0.8, ..Controls::default() };
        Side::BOTH.into_iter().for_each(|side| fight.control(side, 1, controls));
        fight.combatants[0].lock = 1.0;

        fight
    }

    fn has_fired(fight: &Fight) -> bool {
        fight.combatants.iter().any(|combatant| combatant.rounds < gun::ROUNDS) || !fight.missiles.is_empty()
    }

    #[test]
    fn nobody_fires_before_the_merge() {
        let mut fight = Fight::new(Default::default(), 1);
        let controls = Controls { is_firing: true, throttle: 0.8, ..Controls::default() };

        for side in Side::BOTH {
            fight.be_ready(side);
            fight.control(side, 1, controls);
        }

        run(&mut fight, COUNTDOWN_SECONDS + 10.0);
        fight.combatants[0].lock = 1.0;
        fight.launch(Side::One);
        assert!(!has_fired(&fight) && !fight.view(Side::Two).you.is_firing);
        assert!(fight.is_fire_held());

        run(&mut fight, 15.0);
        let [one, two] = &fight.combatants[..] else { unreachable!() };
        assert!(one.jet.position.z < two.jet.position.z, "they are past each other");
        assert!(!fight.is_fire_held() && has_fired(&fight));
    }

    #[test]
    fn fire_is_held_until_they_draw_apart_nearby() {
        let mut fight = held(400.0);
        fight.combatants[1].jet.velocity *= 0.9;
        fight.step();
        assert!(fight.is_fire_held(), "it still comes nearer");

        let mut fight = held(400.0);
        fight.combatants[1].jet.velocity *= 1.1;
        fight.step();
        assert!(!fight.is_fire_held() && has_fired(&fight));

        let mut fight = held(PASS_METERS + 500.0);
        fight.combatants[1].jet.velocity *= 1.1;
        fight.step();
        assert!(fight.is_fire_held(), "too far away for a pass");
    }

    #[test]
    fn whoever_stays_away_from_the_merge_never_fires() {
        let mut fight = held(PASS_METERS * 2.0);
        let places = [0, 1].map(|index: usize| fight.combatants[index].jet.position);

        // Far longer than two who fly at each other take to pass
        for _ in 0..STEPS_PER_SECOND * 120 {
            for (combatant, place) in fight.combatants.iter_mut().zip(places) {
                combatant.jet.position = place;
            }
            fight.step();
        }

        assert!(fight.is_live() && fight.is_fire_held() && !has_fired(&fight));
    }

    #[test]
    fn the_ground_and_the_edge_end_it() {
        let mut fight = live();
        fight.combatants[0].jet.position.y = -1.0;
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::Two), ending: Ending::Crashed }));

        let mut fight = live();
        // Inside of Capo d'Orto, 700 m over the sea
        fight.combatants[0].jet.position = Vec3::new(3_050.0, 700.0, 3_150.0);
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::Two), ending: Ending::Crashed }));

        let mut fight = live();
        fight.combatants[1].jet.position.x = ARENA_METERS * 3.0;
        run(&mut fight, MOST_SECONDS_OUTSIDE - 1.0);
        assert!(fight.is_live());
        run(&mut fight, 2.0);
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::One), ending: Ending::LeftArena }));
    }

    #[test]
    fn nobody_wins_what_ends_both() {
        let mut fight = live();
        fight.combatants.iter_mut().for_each(|combatant| combatant.health = 0.0);
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: None, ending: Ending::ShotDown }));

        let mut fight = chasing(5.0);
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: None, ending: Ending::Collided }));
    }

    #[test]
    fn time_goes_to_whoever_is_better_off() {
        let end = |health: f32| {
            let mut fight = live();
            fight.combatants[1].health = health;
            fight.phase = Phase::Live { seconds_left: STEP_SECONDS };
            fight.step();

            fight.outcome().unwrap()
        };

        assert_eq!(end(FULL_HEALTH), Outcome { winner: None, ending: Ending::TimeUp });
        assert_eq!(end(40.0), Outcome { winner: Some(Side::One), ending: Ending::TimeUp });
    }

    #[test]
    fn giving_up_counts_once() {
        let mut fight = live();
        fight.forfeit(Side::One);
        fight.forfeit(Side::Two);
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::Two), ending: Ending::Forfeited }));
    }

    #[test]
    fn without_missiles_there_is_still_the_gun() {
        let bare: Loadout = LoadoutRequest::default().try_into().unwrap();
        let mut fight = Fight::new([bare.clone(), bare], 1);
        Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));
        run(&mut fight, 10.0);
        fight.launch(Side::One);
        assert!(fight.missiles.is_empty() && fight.combatants[0].lock == 0.0);
    }

    /// Over the open sea, with the other one low and square to the radar.
    fn notching() -> Fight {
        let mut fight = live();
        let sea = Vec3::new(-20_000.0, 0.0, 0.0);
        let across = Quat::from_rotation_y(-std::f32::consts::FRAC_PI_2);
        fight.combatants[0].jet = Jet::new(sea + Vec3::Y * 8_000.0, Quat::IDENTITY, 260.0);
        fight.combatants[1].jet = Jet::new(sea + Vec3::new(0.0, 1_000.0, -20_000.0), across, 260.0);

        if fight.combatants[0].weapon != MissileKind::LongRange {
            fight.switch_weapon(Side::One);
        }

        fight.combatants[0].lock = 1.0;

        fight
    }

    #[test]
    fn a_jet_in_the_notch_slips_out_of_a_radar_lock() {
        let mut fight = notching();
        run(&mut fight, 0.5);

        let you = &fight.combatants[0];
        assert!(!you.sight.radar && you.sight.infrared);
        // The infrared sensor still has it, and a missile goes by what that says
        assert_eq!(you.lock_by, LockSensor::Infrared);
    }

    #[test]
    fn chaff_breaks_locks_only_beside_a_jet_that_flies_square_to_them() {
        let locks_left = |fight: &mut Fight| {
            (0..100)
                .filter(|_| {
                    fight.combatants[0].lock = 1.0;
                    fight.combatants[1].seconds_to_chaff = 0.0;
                    fight.combatants[1].chaff = CHAFF;
                    fight.release_chaff(Side::Two);
                    fight.combatants[0].lock > 0.0
                })
                .count()
        };

        assert!((50..90).contains(&locks_left(&mut notching())));
        assert_eq!(locks_left(&mut chasing(5_000.0)), 100);
    }

    #[test]
    fn chaff_and_flares_have_their_own_stocks() {
        let mut fight = live();
        fight.release_chaff(Side::One);
        fight.release_chaff(Side::One);
        fight.release_decoy(Side::One);

        let own = fight.view(Side::One).you;
        assert_eq!((own.chaff, own.decoys), (CHAFF - 1, DECOYS - 1), "one at a time");
    }

    #[test]
    fn beyond_sight_they_begin_far_apart_and_free_to_fire() {
        let fight = Fight::of(Battle::Bvr, Default::default(), 1);
        let [one, two] = [0, 1].map(|index: usize| fight.combatants[index].jet.position);

        assert!(one.distance(two) >= 80_000.0 && !fight.is_fire_held());
        assert!(!fight.combatants[0].is_outside(Battle::Bvr.terms().arena_meters));
        assert_eq!(Fight::new(Default::default(), 1).battle(), Battle::Dogfight);
    }

    #[test]
    fn with_guns_only_every_jet_is_clean_whatever_was_asked_for() {
        let laden = || -> Loadout {
            let json = r#"{ "assignment": { "bay-1": "aam_long_range", "left-wing-1": "fuel_tank" }, "arePylonsFitted": true }"#;

            serde_json::from_str::<LoadoutRequest>(json).unwrap().try_into().unwrap()
        };
        let internal = Battle::Guns.terms().fuel_kilograms;
        let entrants = (0..4).map(|team| Entrant { loadout: laden(), team }).collect();

        for fight in
            [Fight::of(Battle::Guns, [laden(), laden()], 1), Fight::among(Battle::Guns, entrants, 1).unwrap()]
        {
            assert!(fight.is_fire_held());
            for Combatant { loadout, jet, rounds, .. } in &fight.combatants {
                assert!(loadout.stores().is_empty() && *rounds == gun::ROUNDS);
                assert_eq!(loadout.burden(internal).mass_kilograms, EMPTY_MASS_KILOGRAMS, "nor any pylon");
                assert_eq!(jet.fuel_kilograms, internal);
            }
        }
    }

    #[test]
    fn scatters_fights_over_the_map_without_favouring_either() {
        for battle in [Battle::Dogfight, Battle::Bvr, Battle::Guns] {
            let plain = Fight::of(battle, Default::default(), 1);
            let apart =
                |fight: &Fight| fight.combatants[0].jet.position.distance(fight.combatants[1].jet.position);
            let places: Vec<Vec3> = (0..200)
                .map(|seed| {
                    let fight = Fight::of(battle, Default::default(), seed).scattered();
                    assert!((apart(&fight) - apart(&plain)).abs() < 1.0);

                    for combatant in &fight.combatants {
                        let jet = &combatant.jet;
                        assert!(!combatant.is_outside(battle.terms().arena_meters * 0.8));
                        assert!(jet.position.y > 3_000.0);
                        // Still at each other
                        let ahead = (fight.middle() - jet.position).with_y(0.0).normalize();
                        assert!(jet.velocity.normalize().dot(ahead) > 0.99);
                    }

                    fight.middle()
                })
                .collect();
            let far = places.iter().filter(|place| place.length() > 20_000.0).count();

            assert!(far > 100, "{battle:?}: only {far} of 200 are far from the middle");
            let again = Fight::of(battle, Default::default(), 7).scattered();
            assert_eq!(again.middle(), places[7]);
        }
    }
}
