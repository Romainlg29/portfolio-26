//! A whole fight, kept twice over. What went into it, its seed, its loads and whatever
//! the pilots did at which step, flies it again to the last bit, as long as the rules
//! are those it was flown by. What came out of it, the jets and the missiles fifteen
//! times a second, can be shown for good, whatever becomes of the rules.
//!
//! As bytes it is `FLIGHT` and a version, then three parts, each after its length: a
//! header as JSON, the inputs and the frames. Numbers in the last two are whole ones,
//! written as what they changed by, seven bits to a byte.
use crate::airframe::{PARTS, SYSTEMS};
use crate::arms::Arms;
use crate::battle::Battle;
use crate::fight::{Combatant, Ending, Entrant, Entry, Event, Fight, MOST_JETS, Outcome, Side};
use crate::jet::{Controls, Surfaces};
use crate::loadout::{Hardpoint, Load, Loadout, MissileKind};
use crate::missile::Missile;
use crate::picture::{Picture, Radar, RadarMode};
use crate::sensors::Sight;
use crate::sky::Sky;
use crate::systems::{Switches, Systems};
use crate::view::{
    Damage, Motion, OtherJet, OwnJet, PhaseName, SeenJet, SeenMissile, SeenSystems, View, rounded,
    rounded_vector,
};
use crate::wind::Winds;
use glam::{Quat, Vec3};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Which rules these are.
pub const RULES: &str = env!("RULES");
const MARK: &[u8; 6] = b"FLIGHT";
const VERSION: u8 = 2;
/// Of a fight among many, whose sides take more room. One between two stays as it was, so
/// that a page or a server from before there were others still reads it.
const GROUP_VERSION: u8 = 3;
/// So fifteen a second.
const STEPS_TO_FRAME: u32 = 4;
/// A range has no end, but its recording has: twenty minutes of flight.
const MOST_FRAMES: u32 = 20 * 60 * 15;
/// More than two pilots can do in that time. A file with more was made up.
const MOST_INPUTS: usize = 400_000;

/// What a flight begins from, and how it went.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Header {
    /// The `RULES` it was flown by. By others it cannot be flown again
    pub rules: String,
    /// As text, since a page's numbers cannot hold it
    #[serde(with = "as_text")]
    pub seed: u64,
    pub battle: Battle,
    /// Files from before there was another have none, and were flown by day
    #[serde(default)]
    pub sky: Sky,
    /// Whether the air moved, by the seed. It stood still in files from before it could
    #[serde(default)]
    pub is_windy: bool,
    /// Whether it began somewhere on the map, by the seed, and not in the middle
    #[serde(default)]
    pub is_scattered: bool,
    /// By the number of the side
    pub loadouts: Vec<Loadout>,
    /// Among many, the first jet of each one's team. Empty for a fight between two
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub teams: Vec<Side>,
    /// What differs from the usual guns and missiles
    pub arms: Arms,
    pub is_fire_held: bool,
    /// None for a fight between two, else whether a range had targets
    pub range_has_targets: Option<bool>,
    /// How they came in
    #[serde(default, skip_serializing_if = "Entry::is_ahead")]
    pub range_entry: Entry,
    pub steps: u32,
    pub frames: u32,
    /// None while nobody has won, for a draw, and where the pilot left a range
    pub winner: Option<Side>,
    pub ending: Option<Ending>,
    /// What was heard, by the step it happened at
    pub events: Vec<(u32, Event)>,
}

impl Header {
    fn is_group(&self) -> bool {
        !self.teams.is_empty()
    }

    /// How many bits say whose something is.
    fn side_bits(&self) -> u32 {
        if self.is_group() { 3 } else { 1 }
    }

    /// Whether each of its jets has a load, and a team where there are some.
    fn is_sound(&self) -> bool {
        let jets = self.loadouts.len();

        if self.is_group() { self.teams.len() == jets && jets <= MOST_JETS } else { jets == 2 }
    }

    fn end(&mut self, outcome: Option<Outcome>) {
        self.winner = outcome.and_then(|outcome| outcome.winner);
        self.ending = outcome.map(|outcome| outcome.ending);
    }
}

mod as_text {
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(value: &u64, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(value)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
        String::deserialize(deserializer)?.parse().map_err(serde::de::Error::custom)
    }
}

/// Whatever comes into a fight from outside of it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Input {
    Ready,
    Control {
        number: u32,
        controls: Controls,
    },
    LetGo,
    SwitchWeapon,
    Launch,
    ReleaseDecoy,
    ReleaseChaff,
    SwitchRadar,
    /// The head's direction, in `Controls::STEPS`, and all zero for none
    HelmetLock {
        look: [i32; 3],
    },
    PutOutFire,
    /// Another jet to go for, by its number
    Select {
        target: u32,
    },
    Forfeit,
}

impl Input {
    const PLAIN: [Self; 8] = [
        Self::Ready,
        Self::LetGo,
        Self::SwitchWeapon,
        Self::Launch,
        Self::ReleaseDecoy,
        Self::ReleaseChaff,
        Self::SwitchRadar,
        Self::Forfeit,
    ];
    const CONTROL: usize = Self::PLAIN.len();
    /// After the controls, so that what was recorded before there was one still reads
    const HELMET_LOCK: usize = Self::CONTROL + 1;
    const PUT_OUT_FIRE: usize = Self::HELMET_LOCK + 1;
    const SELECT: usize = Self::PUT_OUT_FIRE + 1;
}

/// Position, velocity, attitude, rates, throttle, load, angle, surfaces, fuel, health,
/// parts, systems, fires, leaks, and the whole ones: rounds, flares, chaff, stores, flags.
const NUMBERS: usize = 3 + 3 + 4 + 3 + 3 + 4 + 2 + PARTS + SYSTEMS + 3 + 3 + WHOLE;
const WHOLE: usize = 5;
/// How finely each of those is kept.
const FINENESS: [f32; NUMBERS] = {
    let mut fineness = [1.0; NUMBERS];
    let groups: [(usize, f32); 11] = [
        (3, 64.0),
        (3, 32.0),
        (4, 30_000.0),
        (3, 2_000.0),
        (1, 1_000.0),
        (1, 200.0),
        (1, 4_000.0),
        (4, 200.0),
        (1, 1.0),
        (1 + PARTS + SYSTEMS + 3 + 3, 200.0),
        (WHOLE, 1.0),
    ];
    let (mut group, mut at) = (0, 0);

    while group < groups.len() {
        let mut number = 0;

        while number < groups[group].0 {
            fineness[at] = groups[group].1;
            at += 1;
            number += 1;
        }
        group += 1;
    }

    fineness
};

type Numbers = [i32; NUMBERS];

const IS_FIRING: i32 = 1;
const IS_BAY_OPEN: i32 = 2;
const HAS_SHORT_RANGE_CHOSEN: i32 = 4;
const IS_THERE: i32 = 8;
const IS_RADAR_ON: i32 = 16;
/// After the flags, how spent the pilot is, in hundredths, and over a hundred while they
/// are out. Files from before pilots grew
/// tired have none there, which says that they are rested.
const SPENT_AT: usize = 5;
const SPENT: i32 = 0xff;
/// And after that, which engines have stopped, and whether the gear is out.
const LEFT_HAS_STOPPED: i32 = 1 << 13;
const RIGHT_HAS_STOPPED: i32 = 1 << 14;
const IS_GEAR_OUT: i32 = 1 << 15;
/// Then what is broken of its wheels, as `Systems::broken` has it.
const BROKEN_AT: usize = 16;
const BROKEN: i32 = 0x3f;
/// Then how much of each engine's oil is gone, in sevenths. Files from before that have none
/// there, which says that all of it is still in.
const OIL_GONE_AT: [usize; 2] = [22, 25];
const OIL_GONE: i32 = 7;
/// Of its push, less than which an engine is as good as out.
const STANDS_STILL: f32 = 0.5;

/// Of the stores' number, the first bits say which hardpoints still hold something, and
/// after them come two for each: how many have left the rack there.
const HARDPOINTS: usize = 10;
const MOST_GONE: i32 = 3;

const fn gone_at(index: usize) -> usize {
    HARDPOINTS + 2 * index
}

#[derive(Clone, Debug)]
struct MissileFrame {
    id: u32,
    kind: MissileKind,
    by: Side,
    is_guided: bool,
    is_burning: bool,
    position: Vec3,
    velocity: Vec3,
}

#[derive(Clone, Debug)]
struct Frame {
    step: u32,
    jets: Vec<Numbers>,
    missiles: Vec<MissileFrame>,
}

/// Writes while the fight goes on.
pub(crate) struct Recorder {
    header: Header,
    inputs: Vec<u8>,
    frames: Vec<u8>,
    last_input: LastInput,
    last_jets: Vec<Numbers>,
    last_frame_step: u32,
}

struct LastInput {
    step: u32,
    numbers: [u32; MOST_JETS],
    controls: [[i32; 6]; MOST_JETS],
}

impl LastInput {
    const NONE: Self = Self { step: 0, numbers: [0; MOST_JETS], controls: [[0; 6]; MOST_JETS] };
}

impl Recorder {
    pub fn new(
        battle: Battle,
        seed: u64,
        loadouts: Vec<Loadout>,
        teams: Vec<Side>,
        is_fire_held: bool,
        range_has_targets: Option<bool>,
    ) -> Self {
        let last_jets = vec![[0; NUMBERS]; loadouts.len()];

        Self {
            header: Header {
                rules: RULES.into(),
                seed,
                battle,
                sky: Sky::default(),
                is_windy: false,
                is_scattered: false,
                loadouts,
                teams,
                arms: Arms::default(),
                is_fire_held,
                range_has_targets,
                range_entry: Entry::default(),
                steps: 0,
                frames: 0,
                winner: None,
                ending: None,
                events: Vec::new(),
            },
            inputs: Vec::new(),
            frames: Vec::new(),
            last_input: LastInput::NONE,
            last_jets,
            last_frame_step: 0,
        }
    }

    pub fn set_arms(&mut self, arms: &Arms) {
        self.header.arms = arms.clone();
    }

    pub fn set_sky(&mut self, sky: Sky) {
        self.header.sky = sky;
    }

    pub fn set_entry(&mut self, entry: Entry) {
        self.header.range_entry = entry;
    }

    pub fn set_scattered(&mut self, is_scattered: bool) {
        self.header.is_scattered = is_scattered;
    }

    pub fn set_wind(&mut self, is_windy: bool) {
        self.header.is_windy = is_windy;
    }

    /// What a side had hung on it when it all began.
    pub fn initial(&self, side: Side) -> &Loadout {
        &self.header.loadouts[side as usize]
    }

    fn is_full(&self) -> bool {
        self.header.frames >= MOST_FRAMES
    }

    pub fn note(&mut self, step: u32, side: Side, input: Input) {
        if self.is_full() {
            return;
        }

        let kind = match input {
            Input::HelmetLock { .. } => Input::HELMET_LOCK,
            Input::PutOutFire => Input::PUT_OUT_FIRE,
            Input::Select { .. } => Input::SELECT,
            _ => Input::PLAIN.iter().position(|plain| *plain == input).unwrap_or(Input::CONTROL),
        };
        write(&mut self.inputs, step - self.last_input.step);
        self.inputs.push((kind << self.header.side_bits() | side as usize) as u8);
        self.last_input.step = step;

        if let Input::Control { number, controls } = input {
            let last = &mut self.last_input;
            write(&mut self.inputs, number.wrapping_sub(last.numbers[side as usize]));
            last.numbers[side as usize] = number;
            write_changes(&mut self.inputs, &mut last.controls[side as usize], &whole(&controls));
        }
        if let Input::HelmetLock { look } = input {
            look.into_iter().for_each(|part| write(&mut self.inputs, fold(part)));
        }
        if let Input::Select { target } = input {
            write(&mut self.inputs, target);
        }
    }

    pub fn hear(&mut self, step: u32, event: Event) {
        if !self.is_full() {
            self.header.events.push((step, event));
        }
    }

    /// After each step of a fight that has begun.
    pub fn watch(&mut self, step: u32, jets: &[Numbers], missiles: &[Missile], outcome: Option<Outcome>) {
        if self.is_full() || !(outcome.is_some() || step.is_multiple_of(STEPS_TO_FRAME)) {
            return;
        }

        self.header.frames += 1;
        self.header.end(outcome);
        write(&mut self.frames, step - self.last_frame_step);
        self.last_frame_step = step;

        for (last, jet) in self.last_jets.iter_mut().zip(jets) {
            write_changes(&mut self.frames, last, jet);
        }

        write(&mut self.frames, missiles.len() as u32);

        for missile in missiles {
            let bits = self.header.side_bits();
            let flags = missile.by as u32
                | u32::from(missile.kind == MissileKind::ShortRange) << bits
                | u32::from(missile.is_guided) << (bits + 1)
                | u32::from(missile.is_burning()) << (bits + 2);
            write(&mut self.frames, missile.id);
            write(&mut self.frames, flags);

            for value in missile.position.to_array().into_iter().chain(missile.velocity.to_array()) {
                write(&mut self.frames, fold((value * 16.0) as i32));
            }
        }
    }

    /// The bytes of what there is so far.
    pub fn to_bytes(&self, steps: u32, outcome: Option<Outcome>) -> Vec<u8> {
        let mut header = self.header.clone();

        // Whatever came after the last frame is not in it, and nor is how that ended
        if self.is_full() {
            header.steps = self.last_frame_step;
        } else {
            header.steps = steps;
            header.end(outcome);
        }

        let header = serde_json::to_vec(&header).unwrap_or_default();
        let mut bytes = MARK.to_vec();
        bytes.push(if self.header.is_group() { GROUP_VERSION } else { VERSION });

        for part in [&header, &self.inputs, &self.frames] {
            bytes.extend((part.len() as u32).to_le_bytes());
            bytes.extend(part);
        }

        bytes
    }
}

/// What a frame keeps of a jet. `initial` is the load it began with, as the frame only
/// says which of that are still there.
pub(crate) fn numbers_of(
    combatant: &Combatant,
    initial: &Loadout,
    is_firing: bool,
    is_there: bool,
) -> Numbers {
    let jet = &combatant.jet;
    let stores = initial
        .stores()
        .keys()
        .enumerate()
        .filter_map(|(index, hardpoint)| Some((index, combatant.loadout.stores().get(hardpoint)?)))
        .fold(0, |stores, (index, load)| stores | 1 << index | i32::from(load.gone()) << gone_at(index));
    let flags = (i32::from(is_firing) * IS_FIRING)
        | (i32::from(combatant.is_bay_open()) * IS_BAY_OPEN)
        | (i32::from(combatant.weapon == MissileKind::ShortRange) * HAS_SHORT_RANGE_CHOSEN)
        | (i32::from(is_there) * IS_THERE)
        | (i32::from(combatant.is_radar_on) * IS_RADAR_ON)
        | ((((1.0 - jet.stamina) * 100.0).round() as i32) << SPENT_AT)
        | (i32::from(jet.systems.push(0) < STANDS_STILL) * LEFT_HAS_STOPPED)
        | (i32::from(jet.systems.push(1) < STANDS_STILL) * RIGHT_HAS_STOPPED)
        | (i32::from(jet.systems.gear > 0.5) * IS_GEAR_OUT)
        | (i32::from(jet.systems.broken()) << BROKEN_AT)
        | OIL_GONE_AT
            .into_iter()
            .zip(combatant.innards.oil)
            .fold(0, |gone, (at, left)| gone | (((1.0 - left) * OIL_GONE as f32).round() as i32) << at);
    let values = jet
        .position
        .to_array()
        .into_iter()
        .chain(jet.velocity.to_array())
        .chain(jet.attitude.to_array())
        .chain([jet.pitch_rate, jet.roll_rate, jet.yaw_rate])
        .chain([jet.throttle, jet.load_factor, jet.angle_of_attack_radians])
        .chain(jet.surfaces.to_array())
        .chain([jet.fuel_kilograms, combatant.health])
        .chain(jet.airframe.0)
        .chain(jet.airframe.1)
        .chain(combatant.tanks.fires)
        .chain(combatant.tanks.leaks(jet));
    let mut numbers = [0; NUMBERS];

    for ((number, value), fineness) in numbers.iter_mut().zip(values).zip(FINENESS) {
        *number = (value * fineness).round() as i32;
    }
    numbers[NUMBERS - WHOLE..].copy_from_slice(&[
        combatant.rounds as i32,
        combatant.decoys as i32,
        combatant.chaff as i32,
        stores,
        flags,
    ]);

    numbers
}

/// Read back from its bytes.
pub struct Recording {
    pub header: Header,
    inputs: Vec<(u32, Side, Input)>,
    frames: Vec<Frame>,
}

impl Recording {
    /// None for whatever is not a whole recording.
    pub fn read(bytes: &[u8]) -> Option<Self> {
        let (version, rest) = bytes.strip_prefix(MARK)?.split_first()?;
        let mut rest = Reader(rest);
        let (header, inputs, frames) = (rest.part()?, rest.part()?, rest.part()?);
        let header: Header = serde_json::from_slice(header).ok()?;
        let wanted = if header.is_group() { GROUP_VERSION } else { VERSION };

        if *version != wanted || !header.is_sound() {
            return None;
        }

        Some(Self {
            inputs: read_inputs(Reader(inputs), &header)?,
            frames: read_frames(Reader(frames), &header)?,
            header,
        })
    }

    /// Flies it again by today's rules, and hands over the fight after each step. None if
    /// there never was such a fight.
    pub fn fly_again(&self, mut each: impl FnMut(&Fight)) -> Option<Fight> {
        let Header {
            battle,
            sky,
            is_windy,
            is_scattered,
            seed,
            loadouts,
            teams,
            arms,
            is_fire_held,
            range_has_targets,
            range_entry,
            steps,
            ..
        } = self.header.clone();
        let mut fight = if teams.is_empty() {
            let [one, two] = loadouts.try_into().ok()?;

            match range_has_targets {
                Some(has_targets) => Fight::range(one, has_targets, seed).with_entry(range_entry),
                None => Fight::of(battle, [one, two], seed),
            }
        } else {
            let entrants = loadouts.into_iter().zip(teams);
            let entrants = entrants.map(|(loadout, team)| Entrant { loadout, team: team as usize });

            Fight::among(battle, entrants.collect(), seed)?
        }
        .with_arms(arms)
        .under(sky);

        if !is_fire_held {
            fight = fight.with_fire_free();
        }

        if is_scattered {
            fight = fight.scattered();
        }

        if is_windy {
            fight = fight.in_wind();
        }

        let mut inputs = self.inputs.iter().peekable();

        for step in 0..=steps {
            while let Some((_, side, input)) = inputs.next_if(|(at, _, _)| *at <= step) {
                fight.put_in(*side, *input);
            }
            if step < steps {
                fight.step();
                each(&fight);
            }
        }

        Some(fight)
    }

    /// What one of the pilots did, by the step they did it at.
    pub(crate) fn inputs_of(&self, wanted: Side) -> impl Iterator<Item = (u32, Input)> {
        self.inputs.iter().filter(move |(_, side, _)| *side == wanted).map(|(step, _, input)| (*step, *input))
    }

    /// How a jet was lost while the others flew on.
    fn ending_of(&self, side: Side) -> Option<Ending> {
        self.header.events.iter().find_map(|(_, event)| match event {
            Event::Downed { side: lost, ending, .. } if *lost == side => Some(*ending),
            _ => None,
        })
    }

    fn team_of(&self, side: Side) -> Option<Side> {
        self.header.teams.get(side as usize).copied()
    }

    pub fn frames(&self) -> usize {
        self.frames.len()
    }

    /// The step of the fight that a frame shows, sixty a second.
    pub fn step_of(&self, frame: usize) -> Option<u32> {
        self.frames.get(frame).map(|frame| frame.step)
    }

    /// What has happened since the frame before.
    pub fn events_at(&self, frame: usize) -> Vec<Event> {
        let until = self.step_of(frame).unwrap_or_default();
        let since = frame.checked_sub(1).and_then(|before| self.step_of(before)).unwrap_or_default();

        self.header
            .events
            .iter()
            .filter(|(step, _)| (since..until).contains(step))
            .map(|(_, event)| *event)
            .collect()
    }

    /// How each jet turned in a frame, by the number of its side. Views tell it only of
    /// one's own.
    pub fn turns_at(&self, frame: usize) -> Vec<Turn> {
        let Some(Frame { jets, .. }) = self.frames.get(frame) else { return Vec::new() };

        jets.iter()
            .zip(&self.header.loadouts)
            .map(|(jet, loadout)| {
                let Shown { rates, load_factor, .. } = Shown::read(jet, loadout);

                Turn { rates, load_factor }
            })
            .collect()
    }

    /// A frame as one side would see it, were nothing hidden from it.
    pub fn view(&self, frame: usize, side: Side) -> Option<View> {
        let is_last = frame + 1 == self.frames.len();
        let Frame { step, jets, missiles } = self.frames.get(frame)?;
        let shown = |side: Side| {
            Some(Shown::read(jets.get(side as usize)?, self.header.loadouts.get(side as usize)?))
        };
        let you = shown(side)?;
        let is_friend = |other: Side| {
            other == side || self.header.is_group() && self.team_of(other) == self.team_of(side)
        };
        // Among many there is none that it is all about
        let foe = if self.header.is_group() { None } else { shown(side.other()) };
        let others = Side::ALL.into_iter().filter(|other| self.header.is_group() && *other != side);

        Some(View {
            step: *step,
            phase: if is_last { PhaseName::Over } else { PhaseName::Live },
            seconds: 0.0,
            is_fire_held: false,
            sky: self.header.sky,
            wind_seed: self
                .header
                .is_windy
                .then(|| Winds::of_fight(self.header.seed, self.header.sky).seed()),
            you: you.as_own(),
            foe: foe.filter(|foe| foe.is_there).map(|foe| foe.as_seen()),
            others: others
                .filter_map(|other| {
                    let jet = shown(other).filter(|jet| jet.is_there)?.as_seen();

                    Some(OtherJet { id: other as u32, is_friend: is_friend(other), jet })
                })
                .collect(),
            fallen: if you.is_there { None } else { self.ending_of(side) },
            missiles: missiles
                .iter()
                .map(|missile| SeenMissile {
                    id: missile.id,
                    kind: missile.kind,
                    is_yours: missile.by == side,
                    is_friend: missile.by != side && is_friend(missile.by),
                    is_guided: Some(missile.is_guided),
                    // A frame does not say
                    target: None,
                    is_burning: missile.is_burning,
                    position: missile.position,
                    velocity: missile.velocity,
                })
                .collect(),
            sensors: you.as_picture(),
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Turn {
    /// Nose up, right wing down, nose right, radians a second
    #[serde(serialize_with = "rounded_vector")]
    pub rates: Vec3,
    #[serde(serialize_with = "rounded")]
    pub load_factor: f32,
}

/// A jet as a frame has it.
struct Shown {
    motion: Motion,
    rates: Vec3,
    load_factor: f32,
    angle_of_attack_radians: f32,
    fuel_kilograms: f32,
    health: f32,
    airframe: [f32; PARTS],
    damage: Option<Damage>,
    rounds: u32,
    decoys: u32,
    chaff: u32,
    stores: BTreeMap<Hardpoint, Load>,
    flags: i32,
    is_there: bool,
}

impl Shown {
    fn read(numbers: &Numbers, initial: &Loadout) -> Self {
        let mut values = numbers.iter().zip(FINENESS).map(|(number, fineness)| *number as f32 / fineness);
        let mut next = || values.next().unwrap_or_default();
        let position = Vec3::from_array(std::array::from_fn(|_| next()));
        let velocity = Vec3::from_array(std::array::from_fn(|_| next()));
        let attitude = Quat::from_array(std::array::from_fn(|_| next()));
        let rates = Vec3::from_array(std::array::from_fn(|_| next()));
        let (throttle, load_factor, angle_of_attack_radians) = (next(), next(), next());
        let surfaces = Surfaces::from_array(std::array::from_fn(|_| next()));
        let (fuel_kilograms, health) = (next(), next());
        let airframe = std::array::from_fn(|_| next());
        let [rounds, decoys, chaff, stores, flags]: [i32; WHOLE] =
            std::array::from_fn(|index| numbers[NUMBERS - WHOLE + index]);
        let damage = Damage {
            systems: std::array::from_fn(|_| next()),
            fires: std::array::from_fn(|_| next()),
            leaks: std::array::from_fn(|_| next()),
            oil: OIL_GONE_AT.map(|at| 1.0 - (flags >> at & OIL_GONE) as f32 / OIL_GONE as f32),
        };

        Self {
            motion: Motion {
                position,
                velocity,
                attitude: if attitude.length_squared() > 0.0 { attitude.normalize() } else { Quat::IDENTITY },
                throttle,
                surfaces,
            },
            rates,
            load_factor,
            angle_of_attack_radians,
            fuel_kilograms,
            health,
            airframe,
            damage: damage.unless_whole(),
            rounds: rounds.max(0) as u32,
            decoys: decoys.max(0) as u32,
            chaff: chaff.max(0) as u32,
            stores: initial
                .stores()
                .iter()
                .enumerate()
                .filter(|(index, _)| stores & 1 << index != 0)
                .map(|(index, (hardpoint, load))| {
                    (*hardpoint, load.without((stores >> gone_at(index) & MOST_GONE) as u8))
                })
                .collect(),
            flags,
            is_there: flags & IS_THERE != 0,
        }
    }

    /// Its engines and its gear, either way: a frame says no more of them.
    fn systems(&self) -> Option<Systems> {
        let share = |flag: i32| if self.flags & flag != 0 { 1.0 } else { 0.0 };
        let engines = [1.0 - share(LEFT_HAS_STOPPED), 1.0 - share(RIGHT_HAS_STOPPED)];
        let systems =
            Systems { engines, gear: share(IS_GEAR_OUT), bay: share(IS_BAY_OPEN), ..Systems::default() }
                .with_broken((self.flags >> BROKEN_AT & BROKEN) as u8);

        (!systems.is_untouched()).then_some(systems)
    }

    fn as_own(&self) -> OwnJet {
        OwnJet {
            motion: self.motion,
            rates: self.rates,
            load_factor: self.load_factor,
            angle_of_attack_radians: self.angle_of_attack_radians,
            fuel_kilograms: self.fuel_kilograms,
            stamina: 1.0 - (self.flags >> SPENT_AT & SPENT) as f32 / 100.0,
            acknowledged: 0,
            health: self.health,
            airframe: self.airframe,
            damage: self.damage,
            systems: self.systems(),
            overspeeds: self.motion.overspeeds(&self.systems().unwrap_or_default()),
            rounds: self.rounds,
            decoys: self.decoys,
            chaff: self.chaff,
            stores: self.stores.clone(),
            weapon: if self.flags & HAS_SHORT_RANGE_CHOSEN != 0 {
                MissileKind::ShortRange
            } else {
                MissileKind::LongRange
            },
            is_bay_open: self.flags & IS_BAY_OPEN != 0,
            lock: 0.0,
            radar_lock: 0.0,
            lock_on: None,
            launch_refusal: None,
            helmet_radians: 0.0,
            is_firing: self.flags & IS_FIRING != 0,
            is_tracked: false,
            seconds_outside: 0.0,
            service_seconds: None,
        }
    }

    /// Only its radar: whoever flies the fight again has all that its pilot was told.
    fn as_picture(&self) -> Picture {
        let mut picture = Picture::default();

        if self.flags & IS_RADAR_ON == 0 {
            picture.radar = Radar { mode: RadarMode::Off, ..picture.radar };
        }

        picture
    }

    fn as_seen(&self) -> SeenJet {
        SeenJet {
            motion: self.motion,
            health: self.health,
            airframe: self.airframe,
            damage: self.damage,
            seen_systems: self.systems().as_ref().and_then(SeenSystems::of),
            is_firing: self.flags & IS_FIRING != 0,
            is_bay_open: self.flags & IS_BAY_OPEN != 0,
            wing_stores: self
                .stores
                .iter()
                .filter(|(hardpoint, _)| !hardpoint.is_in_bay())
                .map(|(hardpoint, store)| (*hardpoint, *store))
                .collect(),
            seen_by: Sight { eyes: true, radar: true, infrared: true, das: true, has_range: true },
        }
    }
}

/// Controls as whole numbers. `Controls::within_reach` leaves nothing between them.
fn whole(controls: &Controls) -> [i32; 6] {
    let Controls { pitch, roll, yaw, throttle, airbrake, is_firing, is_limiter_off, switches } = *controls;
    let steps = |value: f32| (value * Controls::STEPS).round() as i32;
    // The last came later: a file from before has none, and they were all as they belong
    let switches = i32::from(is_firing) | i32::from(is_limiter_off) << 1 | (switches.0 as i32) << 2;

    [steps(pitch), steps(roll), steps(yaw), steps(throttle), steps(airbrake), switches]
}

fn from_whole([pitch, roll, yaw, throttle, airbrake, switches]: [i32; 6]) -> Controls {
    let share = |steps: i32| steps as f32 / Controls::STEPS;

    Controls {
        pitch: share(pitch),
        roll: share(roll),
        yaw: share(yaw),
        throttle: share(throttle),
        airbrake: share(airbrake),
        is_firing: switches & 1 != 0,
        is_limiter_off: switches & 2 != 0,
        switches: Switches(switches as u32 >> 2),
    }
}

fn read_inputs(mut reader: Reader, header: &Header) -> Option<Vec<(u32, Side, Input)>> {
    let mut inputs = Vec::new();
    let mut last = LastInput::NONE;
    let bits = header.side_bits();
    let sides = &Side::ALL[..header.loadouts.len()];

    while !reader.0.is_empty() {
        last.step = last.step.checked_add(reader.number()?)?;
        let tag = reader.byte()? as usize;
        let side = *sides.get(tag & ((1 << bits) - 1))?;
        let kind = tag >> bits;
        let input = if kind == Input::CONTROL {
            let number = &mut last.numbers[side as usize];
            *number = number.wrapping_add(reader.number()?);
            let controls = &mut last.controls[side as usize];
            reader.changes(controls)?;

            Input::Control { number: *number, controls: from_whole(*controls) }
        } else if kind == Input::HELMET_LOCK {
            let mut look = [0; 3];

            for part in &mut look {
                *part = unfold(reader.number()?);
            }

            Input::HelmetLock { look }
        } else if kind == Input::PUT_OUT_FIRE {
            Input::PutOutFire
        } else if kind == Input::SELECT {
            Input::Select { target: reader.number()? }
        } else {
            *Input::PLAIN.get(kind)?
        };

        if inputs.len() >= MOST_INPUTS / 2 * sides.len() {
            return None;
        }

        inputs.push((last.step, side, input));
    }

    Some(inputs)
}

fn read_frames(mut reader: Reader, header: &Header) -> Option<Vec<Frame>> {
    let mut frames = Vec::new();
    let (mut step, mut jets) = (0u32, vec![[0; NUMBERS]; header.loadouts.len()]);
    let bits = header.side_bits();
    let sides = &Side::ALL[..header.loadouts.len()];
    let side_at = |number: u32| sides.get(number as usize & ((1 << bits) - 1)).copied();

    while !reader.0.is_empty() {
        if frames.len() >= MOST_FRAMES as usize {
            return None;
        }

        step = step.checked_add(reader.number()?)?;
        jets.iter_mut().try_for_each(|jet| reader.changes(jet))?;
        let mut missiles = Vec::new();

        for _ in 0..reader.number()? {
            let (id, flags) = (reader.number()?, reader.number()?);
            let mut place = [0.0; 6];

            for value in &mut place {
                *value = unfold(reader.number()?) as f32 / 16.0;
            }

            let [x, y, z, along_x, along_y, along_z] = place;
            let (by, has) = (side_at(flags)?, |place: u32| flags >> (bits + place) & 1 != 0);
            missiles.push(MissileFrame {
                id,
                by,
                kind: if has(0) { MissileKind::ShortRange } else { MissileKind::LongRange },
                is_guided: has(1),
                is_burning: has(2),
                position: Vec3::new(x, y, z),
                velocity: Vec3::new(along_x, along_y, along_z),
            });
        }

        frames.push(Frame { step, jets: jets.clone(), missiles });
    }

    Some(frames)
}

/// Seven bits to a byte, and the eighth says that there are more.
fn write(bytes: &mut Vec<u8>, mut number: u32) {
    while number > 0x7F {
        bytes.push(number as u8 | 0x80);
        number >>= 7;
    }

    bytes.push(number as u8);
}

/// First which of the numbers changed, eight to a byte, then by how much.
fn write_changes<const COUNT: usize>(bytes: &mut Vec<u8>, last: &mut [i32; COUNT], now: &[i32; COUNT]) {
    for (last, now) in last.chunks_mut(8).zip(now.chunks(8)) {
        let changes = last.iter().zip(now).enumerate();
        bytes.push(changes.fold(0, |mask, (bit, (last, now))| mask | u8::from(last != now) << bit));

        for (last, now) in last.iter_mut().zip(now).filter(|(last, now)| last != now) {
            write(bytes, fold(now.wrapping_sub(*last)));
            *last = *now;
        }
    }
}

/// Small numbers of either sign become small ones without: 0, -1, 1, -2, 2.
fn fold(number: i32) -> u32 {
    ((number << 1) ^ (number >> 31)) as u32
}

fn unfold(number: u32) -> i32 {
    (number >> 1) as i32 ^ -((number & 1) as i32)
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn byte(&mut self) -> Option<u8> {
        let (first, rest) = self.0.split_first()?;
        self.0 = rest;

        Some(*first)
    }

    fn part(&mut self) -> Option<&'a [u8]> {
        let (length, rest) = self.0.split_first_chunk::<4>()?;
        let (part, rest) = rest.split_at_checked(u32::from_le_bytes(*length) as usize)?;
        self.0 = rest;

        Some(part)
    }

    fn number(&mut self) -> Option<u32> {
        let mut number = 0;

        for shift in (0..32).step_by(7) {
            let byte = self.byte()?;
            number |= u32::from(byte & 0x7F) << shift;

            if byte & 0x80 == 0 {
                return Some(number);
            }
        }

        None
    }

    fn changes<const COUNT: usize>(&mut self, last: &mut [i32; COUNT]) -> Option<()> {
        for last in last.chunks_mut(8) {
            let mask = self.byte()?;

            for (_, last) in last.iter_mut().enumerate().filter(|(bit, _)| mask & 1 << bit != 0) {
                *last = last.wrapping_add(unfold(self.number()?));
            }
        }

        Some(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::airframe::Airframe;
    use crate::bot::{Bot, Skill};
    use crate::loadout::LoadoutRequest;

    fn arms() -> Arms {
        serde_json::from_str(r#"{ "gun": { "damage": 9.7 }, "shortRange": { "mostLoadFactor": 41.3 } }"#)
            .unwrap()
    }

    fn flown(battle: Battle, seed: u64) -> Fight {
        flown_under(Sky::Day, battle, seed)
    }

    fn flown_under(sky: Sky, battle: Battle, seed: u64) -> Fight {
        let mut fight =
            Fight::of(battle, Default::default(), seed).with_arms(arms()).under(sky).in_wind().recorded();
        let mut bots = Side::BOTH.map(|side| Bot::new(side, Skill::Veteran, seed + side as u64));

        while fight.outcome().is_none() {
            bots.iter_mut().for_each(|bot| bot.act(&mut fight));

            if fight.steps().is_multiple_of(600) {
                fight.release_chaff(Side::One);
                fight.switch_radar(Side::Two);
                fight.put_out_fire(Side::One);
            }
            fight.step();
        }

        fight
    }

    #[test]
    fn flies_again_to_the_last_bit() {
        for battle in [Battle::Dogfight, Battle::Bvr, Battle::Guns] {
            let fight = flown(battle, 7);
            let recording = Recording::read(&fight.recording().unwrap()).unwrap();
            let again = recording.fly_again(|_| {}).unwrap();

            assert_eq!(again.battle(), battle);
            assert_eq!(again.outcome(), fight.outcome());
            assert_eq!(again.steps(), fight.steps());
            assert_eq!(again.arms(), fight.arms());
            assert_ne!(again.arms(), &Arms::default());
            assert!(again.combatants.iter().any(|combatant| combatant.jet.airframe != Airframe::default()));
            for (again, first) in again.combatants.iter().zip(&fight.combatants) {
                assert_eq!(again.tanks, first.tanks);
                assert_eq!(format!("{:?}", again.jet), format!("{:?}", first.jet));
                assert_eq!(
                    (again.rounds, again.decoys, again.chaff, again.is_radar_on, again.health),
                    (first.rounds, first.decoys, first.chaff, first.is_radar_on, first.health)
                );
            }
        }
    }

    #[test]
    fn flies_again_with_every_switch_that_was_thrown() {
        let mut fight = Fight::range(Default::default(), false, 3).under(Sky::Storm).in_wind().recorded();
        fight.be_ready(Side::One);

        for step in 0..(Switches::COUNT + 1) * 240 {
            let switches = Switches((1 << (step / 240)) >> 1);
            fight.control(Side::One, step, Controls { throttle: 0.9, switches, ..Controls::default() });
            fight.step();
        }

        assert_ne!(fight.combatants[0].jet.systems, Systems::default());

        let recording = Recording::read(&fight.recording().unwrap()).unwrap();
        let again = recording.fly_again(|_| {}).unwrap();
        assert_eq!(format!("{:?}", again.combatants[0].jet), format!("{:?}", fight.combatants[0].jet));

        let stopped = (0..recording.frames())
            .filter_map(|frame| recording.view(frame, Side::One)?.you.systems)
            .filter(|systems| systems.engines[0] == 0.0)
            .count();
        assert!(stopped > 0, "a frame says that an engine has stopped");
    }

    #[test]
    fn keeps_the_sky_it_was_flown_under() {
        let fight = flown_under(Sky::NightStorm, Battle::Bvr, 5);
        let recording = Recording::read(&fight.recording().unwrap()).unwrap();
        let again = recording.fly_again(|_| {}).unwrap();

        assert_eq!((recording.header.sky, again.sky()), (Sky::NightStorm, Sky::NightStorm));
        assert_eq!((again.outcome(), again.steps()), (fight.outcome(), fight.steps()));

        let mut old = serde_json::to_value(&recording.header).unwrap();
        old.as_object_mut().unwrap().remove("sky");
        old.as_object_mut().unwrap().remove("isWindy");
        let old = serde_json::from_value::<Header>(old).unwrap();
        assert_eq!((old.sky, old.is_windy), (Sky::Day, false));
    }

    #[test]
    fn does_not_say_how_it_ended_after_it_was_full() {
        let mut recorder =
            Recorder::new(Battle::Dogfight, 1, vec![Loadout::default(); 2], Vec::new(), true, None);
        let forfeited = Outcome { winner: None, ending: Ending::Forfeited };
        recorder.header.frames = MOST_FRAMES - 1;
        recorder.watch(400, &[[0; NUMBERS]; 2], &[], None);

        let header =
            Recording::read(&recorder.to_bytes(500, Some(forfeited))).map(|recording| recording.header);
        assert!(header.is_some_and(|header| header.steps == 400 && header.ending.is_none()));
    }

    #[test]
    fn shows_what_was_flown_and_stays_small() {
        let fight = flown(Battle::Dogfight, 3);
        let bytes = fight.recording().unwrap();
        let recording = Recording::read(&bytes).unwrap();
        let minutes = fight.steps() as f32 / 3600.0;
        assert!((bytes.len() as f32) < 250_000.0 * minutes, "{} for {minutes} minutes", bytes.len());

        let last = recording.view(recording.frames() - 1, Side::Two).unwrap();
        let jet = &fight.combatants[1].jet;
        assert!(last.you.motion.position.distance(jet.position) < 0.05, "{last:?} {jet:?}");
        assert!(last.you.motion.attitude.angle_between(jet.attitude) < 0.01);
        assert!((last.you.fuel_kilograms - jet.fuel_kilograms).abs() < 1.0);
        for index in 0..recording.frames() {
            let you = recording.view(index, Side::Two).unwrap().you;
            assert!((-1.0..=1.0).contains(&you.stamina), "{}", you.stamina);
        }
        assert!((last.you.stamina - jet.stamina).abs() < 0.01, "{} {}", last.you.stamina, jet.stamina);
        for (side, combatant) in Side::BOTH.into_iter().zip(&fight.combatants) {
            let shown = recording.view(recording.frames() - 1, side).unwrap().you.frame();
            let worn = |airframe: &Airframe| airframe.0.into_iter().chain(airframe.1).collect::<Vec<_>>();
            let pairs = worn(&shown).into_iter().zip(worn(&combatant.jet.airframe));
            assert!(pairs.into_iter().all(|(shown, real)| (shown - real).abs() < 0.01), "{shown:?}");
        }
        assert_eq!(&last.you.stores, fight.combatants[1].loadout.stores());
        assert!(last.foe.is_some());

        let heard: usize = (0..recording.frames()).map(|frame| recording.events_at(frame).len()).sum();
        assert!(heard > 0 && heard <= recording.header.events.len());
    }

    #[test]
    fn shows_what_is_left_of_a_rack() {
        let request = r#"{ "assignment": {
            "bay-1": "aam_long_range", "bay-2": "aam_short_range", "bay-3": "aam_long_range",
            "bay-4": "gbu_small", "bay-5": "gbu_small", "bay-6": "gbu_small",
            "left-wing-1": "aam_short_range_3", "left-wing-2": "aam_long_range_2",
            "right-wing-1": "aam_short_range_3", "right-wing-2": "gbu_small_3"
        } }"#;
        let request: LoadoutRequest = serde_json::from_str(request).unwrap();
        let initial = Loadout::try_from(request).unwrap();
        let mut fight = Fight::of(Battle::Dogfight, [initial.clone(), Default::default()], 1);
        let shown = |fight: &Fight| {
            let numbers = numbers_of(&fight.combatants[0], &initial, false, true);
            assert!(numbers[NUMBERS - 2] >= 0);
            Shown::read(&numbers, &initial).stores
        };
        assert_eq!(&shown(&fight), initial.stores());

        for kind in [MissileKind::ShortRange, MissileKind::LongRange].repeat(8) {
            fight.combatants[0].loadout.take(kind);
            assert_eq!(&shown(&fight), fight.combatants[0].loadout.stores());
        }
        assert_eq!(shown(&fight)[&Hardpoint::LeftWing1].to_string(), "aam_short_range_3:0");
    }

    #[test]
    fn refuses_what_is_no_recording() {
        let whole = flown(Battle::Dogfight, 1).recording().unwrap();
        assert!(Recording::read(b"").is_none());
        assert!(Recording::read(b"FLIGHT").is_none());

        for length in (0..whole.len()).step_by(whole.len() / 50) {
            assert!(Recording::read(&whole[..length]).is_none(), "{length}");
        }
    }

    #[test]
    fn refuses_more_than_anybody_could_have_flown() {
        // A frame in which nothing changes: its step, a mask for every eight numbers, no missile
        let still = vec![0; 1 + 2 * NUMBERS.div_ceil(8) + 1];
        let most = still.repeat(MOST_FRAMES as usize);

        let header = Recording::read(&flown(Battle::Dogfight, 1).recording().unwrap()).unwrap().header;
        assert_eq!(read_frames(Reader(&most), &header).unwrap().len(), MOST_FRAMES as usize);
        assert!(read_frames(Reader(&[most, still].concat()), &header).is_none());
        assert!(read_inputs(Reader(&[0; 2 * MOST_INPUTS]), &header).is_some());
        assert!(read_inputs(Reader(&[0; 2 * (MOST_INPUTS + 1)]), &header).is_none());
    }
}
