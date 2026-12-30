//! Flies the fights that a pilot learns from, many at once, and keeps what it was told,
//! what it chose and how well that went. No two are alike: how many jets and in which
//! teams, against whom and beside whom, what they carry, how whole they are and where
//! they come from, and the sky.
use combat::battle::Battle;
use combat::bot::{Bot, Choice, HEADS, MEMORY, Network, OBSERVATIONS, Skill};
use combat::fight::{Ending, Entrant, Event, Fight, STEPS_PER_SECOND, Side, Standing, Start};
use combat::loadout::{Hardpoint, Load, Loadout, LoadoutRequest};
use combat::random::Random;
use combat::sky::Sky;
use combat::view::View;
use glam::Vec3;
use std::f32::consts::{PI, TAU};
use std::sync::Arc;

/// How much a choice counts for the one before it.
pub const DISCOUNT: f32 = 0.997;
const TRACE: f32 = 0.98;
/// How often a team is flown by a script, and by one that does not learn
const SCRIPTS: f32 = 0.15;
const FROZEN: f32 = 0.6;
/// Of those that do not learn, how many come from the league, when there is one
const LEAGUE: f32 = 0.8;
/// Of the fights, how many are one against one whatever else would come. With guns alone
/// most of the rest are duels as well. Far fights were not trained with more.
const DUELS: f32 = 0.6;
const GUNS_DUELS: f32 = 0.5;
/// Of one fight, what the hull of one jet is worth, beside 1 for who wins.
const HULL_WORTH: f32 = 0.5;
/// Beside its own hull, what those of its team are worth to it.
const FRIEND_SHARE: f32 = 0.3;
/// Among many, for bringing one down, and for being brought down.
const KILL_WORTH: f32 = 0.3;
const FALL_WORTH: f32 = 0.5;
/// What each flare or bundle of chaff costs, and each missile that hits nothing, so that
/// they are kept for when they can do something.
const DECOY_COST: f32 = 0.002;
const WASTED_MISSILE_COST: f32 = 0.03;
/// For a missile that came and hit nothing, which tells of a dodge long before the end.
const DODGE_WORTH: f32 = 0.25;
/// For a fight that nobody won: not far off what losing on points costs.
const DRAW_COST: f32 = 0.5;
/// For flying into the other one in a duel. Nobody wins that, but it must not be a cheap way
/// out of a fight that is going badly.
const COLLISION_COST: f32 = 1.0;
/// Within sight, what each second costs that the fight is still on, so that a pilot presses
/// for an end. What the end itself is worth counts for almost nothing minutes before it.
const WAITING_COST: f32 = 0.001;
/// For being behind the other one and near, which no win tells of until much later.
const PLACE_WORTH: f32 = 0.2;
const PLACE_METERS: f32 = 6_000.0;
/// How many choices in a row the memory is learned over.
pub const SEQUENCE: usize = 32;
/// What the rewards of a learner are made of, in the order of `Tally::parts`.
pub const PARTS: usize = 7;
const HULL: usize = 0;
const PLACE: usize = 1;
const MISSILES: usize = 2;
const DECOYS: usize = 3;
const KILLS: usize = 4;
const WAITING: usize = 5;
const END: usize = 6;
/// How often one that is flown against is given more than the game would.
const CHEATS: f32 = 0.25;
/// At most, how much more its jet does, and how many times over it takes a hit.
const MOST_BOOST: f32 = 1.2;
const MOST_TOUGHNESS: f32 = 1.6;
/// How often an earlier or a kept pilot that is flown against is changed by chance, and
/// by how much of what its weights are spread over.
const MUTANTS: f32 = 0.25;
const MUTATION: f32 = 0.05;
/// In a free-for-all, for each other one that is lost while it still flies.
const OUTLAST_WORTH: f32 = 0.15;

/// One choice, and all that is needed to learn from it.
#[derive(Clone)]
pub struct Moment {
    pub told: [f32; OBSERVATIONS],
    /// What the memory held before it was told that
    pub remembered: [f32; MEMORY],
    /// What is so, whether the pilot knows it or not, for the critic alone
    pub whole: [f32; WHOLE],
    pub choice: Choice,
    /// How likely the network that chose it held it, as a logarithm
    pub likelihood: f32,
    /// What that network's critic expected from here
    pub expected: f32,
    pub reward: f32,
    /// The fight ended before there was another choice
    pub is_last: bool,
    /// Filled in once the fight has gone on
    pub advantage: f32,
    pub target: f32,
}

/// What the critic is told beside what the pilot sees: how the nearest others really stand,
/// the missiles that are after it, and how the fight stands. It only judges while training, so it
/// may know what no pilot does.
const FOES: usize = 3;
const FOE: usize = 13;
const THREATS: usize = 2;
const THREAT: usize = 6;
pub const WHOLE: usize = FOES * FOE + THREATS * THREAT + 7;

fn whole(fight: &Fight, views: &[View], standings: &[Standing], place: usize) -> [f32; WHOLE] {
    let own = &views[place];
    let side = standings[place].side;
    let motion = &own.you.motion;
    let turn = |way: Vec3| (motion.attitude.inverse() * way).to_array();
    let nose = motion.attitude * Vec3::NEG_Z;
    let others = |is_friend: bool| {
        (0..views.len()).filter(move |other| {
            *other != place
                && standings[*other].fallen.is_none()
                && fight.is_friend(side, standings[*other].side) == is_friend
        })
    };
    let away = |other: usize| views[other].you.motion.position - motion.position;
    let mut foes: Vec<usize> = others(false).collect();
    foes.sort_by(|one, two| away(*one).length().total_cmp(&away(*two).length()));
    let mut numbers = Vec::with_capacity(WHOLE);

    for foe in foes.iter().take(FOES) {
        let seen = &views[*foe].you;
        let meters = away(*foe).length();
        let direction = away(*foe).normalize_or(Vec3::NEG_Z);
        numbers.push(1.0);
        numbers.extend(turn(direction));
        numbers.push(meters / 10_000.0);
        numbers.push(1.0 / (1.0 + meters / 2_000.0));
        numbers.extend(turn((seen.motion.velocity - motion.velocity) / 300.0));
        numbers.push(-(seen.motion.attitude * Vec3::NEG_Z).dot(direction));
        numbers.push(nose.dot(direction));
        numbers.push(seen.health / 100.0);
        numbers.push(seen.stores.len() as f32 / 8.0);
    }

    numbers.resize(FOES * FOE, 0.0);
    // Each knows its own missiles, and at whom they were launched
    let mut threats: Vec<(f32, Vec3, Vec3)> = foes
        .iter()
        .flat_map(|foe| &views[*foe].missiles)
        .filter(|missile| missile.is_yours && missile.target == Some(side as u32))
        .map(|missile| {
            let away = missile.position - motion.position;
            (away.length(), away.normalize_or(Vec3::NEG_Z), missile.velocity - motion.velocity)
        })
        .collect();
    threats.sort_by(|one, two| one.0.total_cmp(&two.0));

    for (meters, direction, velocity) in threats.iter().take(THREATS) {
        numbers.push(1.0);
        numbers.extend(turn(*direction));
        numbers.push(1.0 / (1.0 + meters / 1_000.0));
        numbers.push(-velocity.dot(*direction) / 600.0);
    }

    numbers.resize(FOES * FOE + THREATS * THREAT, 0.0);
    let mine = own.missiles.iter().filter(|missile| missile.is_yours);
    numbers.extend([
        own.you.health / 100.0,
        own.seconds / 300.0,
        others(true).count() as f32 / 4.0,
        foes.len() as f32 / 4.0,
        threats.len() as f32 / 4.0,
        mine.count() as f32 / 4.0,
        own.you.stores.len() as f32 / 8.0,
    ]);

    let mut told = [0.0; WHOLE];
    told.iter_mut().zip(numbers).for_each(|(to, from)| *to = from.clamp(-5.0, 5.0));
    told
}

/// All that the critic is told beside what the pilot sees: that, and what the pilot remembers.
pub const BESIDE: usize = WHOLE + MEMORY;

impl Moment {
    pub fn beside(&self) -> [f32; BESIDE] {
        beside(&self.whole, &self.remembered)
    }
}

fn beside(whole: &[f32; WHOLE], remembered: &[f32; MEMORY]) -> [f32; BESIDE] {
    let mut all = [0.0; BESIDE];
    all.iter_mut().zip(whole.iter().chain(remembered)).for_each(|(to, from)| *to = *from);
    all
}

/// What both sides of a network are made of, as it flies.
pub struct Learner {
    pub actor: Arc<Network>,
    pub critic: Network,
}

/// What the fights of a round are made of.
#[derive(Default)]
pub struct Setup {
    /// Both, if none
    pub battle: Option<Battle>,
    /// Snapshots of the network that learns, from before
    pub earlier: Vec<Arc<Network>>,
    /// Pilots that stay: they are flown against now and then as the earlier ones are
    pub league: Vec<Arc<Network>>,
    /// How often each of those is chosen beside the others, all alike if there is none
    pub weights: Vec<f32>,
    /// All opponents are this one, to learn what beats it
    pub against: Option<Arc<Network>>,
}

impl Setup {
    /// One to fly against that does not learn any more, if there is any.
    fn frozen(&self, random: &mut Random) -> Option<Arc<Network>> {
        let is_from_league = !self.league.is_empty() && (self.earlier.is_empty() || random.happens(LEAGUE));
        let pool = if is_from_league { &self.league } else { &self.earlier };

        if pool.is_empty() {
            return None;
        }

        let place = if is_from_league && self.weights.len() == pool.len() {
            let mut left = random.share() * self.weights.iter().sum::<f32>();
            let found = self.weights.iter().position(|weight| {
                left -= weight;
                left < 0.0
            });

            found.unwrap_or(pool.len() - 1)
        } else {
            index(random, pool.len())
        };
        let chosen = &pool[place];

        Some(if random.happens(MUTANTS) { Arc::new(mutated(chosen, random)) } else { chosen.clone() })
    }
}

/// A pilot like this one, but with every weight moved a little by chance, so that it
/// flies in ways of its own that nothing has been learned by heart against.
fn mutated(network: &Network, random: &mut Random) -> Network {
    let mut mutant = network.clone();
    let memory = mutant.memory.iter_mut().flat_map(|memory| [&mut memory.gates, &mut memory.candidate]);

    for layer in mutant.encoder.iter_mut().chain(&mut mutant.layers).chain(memory) {
        let count = layer.weights.len().max(1) as f32;
        let spread = (layer.weights.iter().map(|weight| weight * weight).sum::<f32>() / count).sqrt();
        // Even between its ends, a number has this much less spread than they are apart
        let reach = MUTATION * spread * 3.0_f32.sqrt();
        layer.weights.iter_mut().for_each(|weight| *weight += random.either_way() * reach);
    }

    mutant
}

/// What one that is flown against gets beyond what the game gives anyone.
#[derive(Clone, Copy)]
struct Cheat {
    boost: f32,
    toughness: f32,
    is_hasty: bool,
}

/// Most get nothing. The others any of the three, and each as much as chance will have it.
fn cheat(random: &mut Random) -> Option<Cheat> {
    if !random.happens(CHEATS) {
        return None;
    }

    let up_to = |most: f32, random: &mut Random| {
        if random.happens(0.5) { 1.0 + (most - 1.0) * random.share() } else { 1.0 }
    };

    Some(Cheat {
        boost: up_to(MOST_BOOST, random),
        toughness: up_to(MOST_TOUGHNESS, random),
        is_hasty: random.happens(0.4),
    })
}

/// What came of the fights of one round, for those that learn.
#[derive(Clone, Copy, Default)]
pub struct Tally {
    /// Against the scripted bots and earlier selves
    pub wins: u32,
    pub losses: u32,
    pub draws: u32,
    /// Of every learner's fight that ended: how many, their rewards and their seconds
    pub fights: u32,
    pub returns: f32,
    pub seconds: f32,
    /// The same rewards by what each was for, see `PARTS`
    pub parts: [f32; PARTS],
}

impl Tally {
    pub fn add(&mut self, other: Self) {
        self.wins += other.wins;
        self.losses += other.losses;
        self.draws += other.draws;
        self.fights += other.fights;
        self.returns += other.returns;
        self.seconds += other.seconds;
        self.parts.iter_mut().zip(other.parts).for_each(|(sum, part)| *sum += part);
    }
}

struct Seat {
    side: Side,
    bot: Bot,
    /// What its memory holds
    memory: Vec<f32>,
    /// Those that it has yet to learn from, and none if it does not learn
    moments: Option<Vec<Moment>>,
    /// All that it has earned in this fight, by what it was for
    earned: [f32; PARTS],
    /// How near it was to a good place at the last look
    place: f32,
    /// The missiles that it has let go of
    launched: Vec<u32>,
    /// Flares and chaff that it had left at the last look
    decoys: u32,
    /// It was brought down, among many, and has been told so
    is_down: bool,
}

/// One fight after another.
pub struct Room {
    fight: Fight,
    seats: Vec<Seat>,
    /// All of the other teams are of the latest network, so that winning tells nothing
    is_against_itself: bool,
    /// How well each jet stood at the last look, for what has changed since
    standings: Vec<Standing>,
    /// The step of the fight at that look
    paid_at: u32,
    random: Random,
}

/// How many are in each team of a fight, the first of which is the one that learns.
fn teams(random: &mut Random, battle: Battle) -> Vec<usize> {
    let duels = match battle {
        _ if crate::eval::is_guns_only() => GUNS_DUELS,
        Battle::Bvr => 0.0,
        _ => DUELS,
    };

    if random.happens(duels) {
        return vec![1, 1];
    }

    let sizes: [(f32, &[usize]); 13] = [
        (0.30, &[1, 1]),
        (0.11, &[2, 2]),
        (0.11, &[1, 1, 1]),
        (0.14, &[1, 1, 1, 1]),
        (0.04, &[1, 1, 1, 1, 1, 1]),
        (0.04, &[1, 2]),
        (0.04, &[2, 1]),
        (0.03, &[1, 3]),
        (0.04, &[2, 3]),
        (0.03, &[3, 2]),
        (0.05, &[3, 3]),
        (0.04, &[2, 2, 2]),
        (0.03, &[4, 4]),
    ];
    // With guns alone it is mostly one against one
    let is_guns = crate::eval::is_guns_only();
    let mut left = random.share() * if is_guns && random.happens(0.6) { 0.30 } else { 1.0 };
    let sizes = sizes.iter().find(|(share, _)| {
        left -= share;
        left < 0.0
    });

    sizes.map_or(&[1, 1][..], |(_, sizes)| sizes).to_vec()
}

fn seed(random: &mut Random) -> u64 {
    u64::from(random.share().to_bits()) << 32 | u64::from(random.share().to_bits())
}

/// The load of the game, or anything else that the jet can carry.
fn loadout(random: &mut Random) -> Loadout {
    use Hardpoint::*;

    if random.happens(0.25) {
        return Loadout::default();
    }

    let load = |name: &str| Load::try_from(name.to_owned()).expect("a store of the game");
    let mut assignment = std::collections::BTreeMap::new();

    for bay in [Bay1, Bay2, Bay3, Bay4, Bay5, Bay6] {
        let share = random.share();

        if share < 0.85 {
            let name = if share < 0.5 { "aam_long_range" } else { "aam_short_range" };
            assignment.insert(bay, load(name));
        }
    }

    // Alike on both wings
    for pair in [[LeftWing1, RightWing1], [LeftWing2, RightWing2]] {
        let names =
            ["aam_long_range", "aam_long_range_2", "aam_short_range", "aam_short_range_2", "fuel_tank"];

        if random.happens(0.3) {
            let name = names[index(random, names.len())];
            assignment.extend(pair.map(|hardpoint| (hardpoint, load(name))));
        }
    }

    let request = LoadoutRequest { assignment, are_pylons_fitted: random.happens(0.2) };

    Loadout::try_from(request).expect("only missiles in the bay")
}

/// Now and then as a fight begins, but mostly somewhere else beside the others, turned,
/// higher or lower, faster or slower, and not always whole.
fn start(random: &mut Random) -> Start {
    let mut start = Start::default();

    if random.happens(0.75) {
        // Mostly near its place, and now and then far from it
        let far = if random.happens(0.2) { 3.0 } else { 1.0 };
        start.aside = Vec3::new(
            random.either_way() * 3_000.0 * far,
            random.either_way() * 2_500.0,
            random.either_way() * 4_000.0 * far,
        );
        start.turn_radians = random.either_way() * if random.happens(0.35) { PI } else { TAU / 6.0 };
        start.faster = random.either_way() * 110.0;
    }

    if random.happens(0.4) {
        start.fuel_share = 0.2 + 0.8 * random.share();
    }

    if random.happens(0.2) {
        start.health = 25.0 + 75.0 * random.share();

        for _ in 0..1 + index(random, 3) {
            let system = index(random, start.systems.len());
            start.systems[system] = 0.2 + 0.8 * random.share();
        }
    }

    start
}

fn scripted(random: &mut Random) -> Skill {
    let share = random.share();

    match () {
        () if share < 0.6 => Skill::Ace,
        () if share < 0.85 => Skill::Veteran,
        () => Skill::Rookie,
    }
}

/// Flares and chaff that a jet has left.
fn left(view: &View) -> u32 {
    view.you.decoys + view.you.chaff
}

/// The logarithm of how likely the network holds a choice.
fn likelihood(logits: &[f32], choice: Choice) -> f32 {
    let mut at = 0;

    HEADS
        .iter()
        .zip(choice.0)
        .map(|(&ways, chosen)| {
            let logits = &logits[at..at + ways];
            at += ways;
            let most = logits.iter().copied().fold(f32::MIN, f32::max);
            let total: f32 = logits.iter().map(|logit| (logit - most).exp()).sum();

            logits[chosen] - most - total.ln()
        })
        .sum()
}

/// From -1, with the other one behind and near, to 1, the other way round.
fn place_of(own: &View, other: &View) -> f32 {
    let away = other.you.motion.position - own.you.motion.position;
    let meters = away.length();
    let to_other = away.normalize_or(Vec3::NEG_Z);
    let nose = |view: &View| view.you.motion.attitude * Vec3::NEG_Z;
    let better = (nose(own).dot(to_other) - nose(other).dot(-to_other)) / 2.0;

    better * (1.0 - meters / PLACE_METERS).max(0.0)
}

fn index(random: &mut Random, count: usize) -> usize {
    ((random.share() * count as f32) as usize).min(count - 1)
}

impl Room {
    pub fn new(seed_of_room: u64, setup: &Setup) -> Self {
        let mut random = Random::new(seed_of_room);
        let fight_seed = seed(&mut random);
        let is_far = !crate::eval::is_guns_only() && random.happens(0.1);
        let battle = setup.battle.unwrap_or(if is_far { Battle::Bvr } else { crate::eval::close_battle() });
        let sky = if random.happens(0.4) { Sky::Day } else { Sky::ALL[1 + index(&mut random, 3)] };
        let sizes = teams(&mut random, battle);
        let entrants: Vec<Entrant> = sizes
            .iter()
            .enumerate()
            .flat_map(|(team, size)| std::iter::repeat_n(team, *size))
            .map(|team| Entrant { loadout: loadout(&mut random), team })
            .collect();
        let teams: Vec<usize> = entrants.iter().map(|entrant| entrant.team).collect();
        let fight = if let [one, two] = &entrants[..] {
            Fight::of(battle, [one.loadout.clone(), two.loadout.clone()], fight_seed)
        } else {
            Fight::among(battle, entrants, fight_seed).expect("two teams or more, of eight at most")
        };
        let mut fight = fight.scattered().under(sky).in_wind();
        // Whoever flies a team, but for the first one, which always learns
        let pilots: Vec<u32> = sizes
            .iter()
            .enumerate()
            .map(|(team, _)| {
                let share = random.share();

                match () {
                    () if team == 0 => 0,
                    () if setup.against.is_some() => 2,
                    () if share < SCRIPTS => 1,
                    () if share < SCRIPTS + FROZEN => 2,
                    () => 0,
                }
            })
            .collect();
        let is_duel = teams.len() == 2;
        // In a duel either side, so that it learns to begin from both
        let is_swapped = is_duel && random.happens(0.5);
        let seats: Vec<Seat> = fight
            .sides()
            .zip(0..)
            .map(|(side, place)| {
                let team = teams[if is_swapped { 1 - place } else { place }];
                let mut pilot = pilots[team];

                // A wingman is now and then not of its kind
                if pilot == 0
                    && setup.against.is_none()
                    && place > 0
                    && teams[place - 1] == team
                    && random.happens(0.25)
                {
                    pilot = if random.happens(0.7) { 1 } else { 2 };
                }

                let frozen = (pilot == 2)
                    .then(|| setup.against.clone().or_else(|| setup.frozen(&mut random)))
                    .flatten();

                // Nothing is frozen yet, at the very start
                if pilot == 2 && frozen.is_none() {
                    pilot = 0;
                }

                let seed = fight_seed.wrapping_add(place as u64 + 1);
                let bot = match pilot {
                    1 => {
                        let bot = Bot::new(side, scripted(&mut random), seed);

                        if random.happens(0.85) { bot.varied() } else { bot }
                    }
                    2 => match frozen {
                        Some(network) => {
                            let bot = Bot::new(side, Skill::Ace, seed).with_network(network);

                            // Half of them as they are, for that is what is met in the game
                            if random.happens(0.5) { bot.varied() } else { bot }
                        }
                        None => Bot::guided(side, seed),
                    },
                    _ => Bot::guided(side, seed),
                };
                fight.start_as(side, start(&mut random));
                // Only those of the other teams, so that winning stays something to learn
                let bot = match (pilot != 0 && team != 0).then(|| cheat(&mut random)).flatten() {
                    Some(cheat) => {
                        fight.favour(side, cheat.boost, cheat.toughness);

                        if cheat.is_hasty { bot.hastened() } else { bot }
                    }
                    None => bot,
                };

                Seat {
                    side,
                    bot,
                    memory: Vec::new(),
                    moments: (pilot == 0).then(Vec::new),
                    earned: [0.0; PARTS],
                    place: 0.0,
                    launched: Vec::new(),
                    decoys: left(&fight.view(side)),
                    is_down: false,
                }
            })
            .collect();
        let is_against_itself = pilots.iter().all(|pilot| *pilot == 0);
        let standings = fight.standings();

        Self { fight, seats, is_against_itself, standings, paid_at: 0, random }
    }

    /// Pays for each missile of another one that is no more and did no harm, and takes for
    /// each of one's own that did none.
    fn note_missiles(&mut self) {
        for seat in &mut self.seats {
            let events = self.fight.take_events(seat.side);
            let mut reward = 0.0;

            for event in &events {
                match event {
                    Event::Launched { by, missile, .. } if *by == seat.side => seat.launched.push(*missile),
                    Event::MissileEnded { missile, has_hit } if seat.launched.contains(missile) => {
                        reward -= if *has_hit { 0.0 } else { WASTED_MISSILE_COST };
                    }
                    Event::MissileEnded { has_hit: false, .. } => reward += DODGE_WORTH,
                    _ => {}
                }
            }

            if let Some(moment) = seat.moments.as_mut().and_then(|moments| moments.last_mut())
                && !moment.is_last
            {
                moment.reward += reward;
                seat.earned[MISSILES] += reward;
            }
        }
    }

    /// What each has earned since it was last asked, for those that learn.
    fn pay(&mut self) {
        let views: Vec<View> = self.seats.iter().map(|seat| self.fight.view(seat.side)).collect();
        let standings = self.fight.standings();
        let outcome = self.fight.outcome();
        // By the time gone by, as some looks come sooner after one another than others
        let seconds = (self.fight.steps() - self.paid_at) as f32 / STEPS_PER_SECOND as f32;
        self.paid_at = self.fight.steps();
        let lost: Vec<f32> = standings
            .iter()
            .zip(&self.standings)
            .map(|(now, before)| now.damage_taken - before.damage_taken)
            .collect();

        let is_free_for_all =
            standings.len() > 2 && standings.iter().all(|standing| standing.team == standing.side);
        let newly_lost = standings
            .iter()
            .zip(&self.standings)
            .filter(|(now, before)| now.fallen.is_some() && before.fallen.is_none())
            .count();

        for (place, seat) in self.seats.iter_mut().enumerate() {
            let own = standings[place];
            let is_friend = |other: &Standing| other.team == own.team;
            let team_size = standings.iter().filter(|other| is_friend(other)).count() as f32;
            // Among many, only what its own team did: two others who fight each other are
            // nothing that it has done
            let is_ours = |other: &Standing| {
                !self.fight.is_group()
                    || self.fight.hit_by(other.side).is_some_and(|by| self.fight.is_friend(by, own.side))
            };
            let dealt: f32 = standings
                .iter()
                .zip(&lost)
                .filter(|(other, _)| !is_friend(other) && is_ours(other))
                .map(|(_, lost)| lost)
                .sum();
            let friends: f32 = standings
                .iter()
                .zip(&lost)
                .filter(|(other, _)| is_friend(other) && other.side != own.side)
                .map(|(_, lost)| lost)
                .sum();
            let taken = lost[place] + FRIEND_SHARE * friends / (team_size - 1.0).max(1.0);
            let mut parts = [0.0; PARTS];
            parts[HULL] = HULL_WORTH * (dealt / team_size - taken) / 100.0;

            // Where it is beside the one that it goes for
            let target = views[place].sensors.target_id.map(|id| id as usize).filter(|id| *id < views.len());
            let now = target
                .filter(|target| standings[*target].fallen.is_none())
                .map_or(0.0, |target| place_of(&views[place], &views[target]) * PLACE_WORTH);
            // Only what changes is paid, so that staying in a place earns nothing
            parts[PLACE] = if outcome.is_some() { 0.0 } else { DISCOUNT * now } - seat.place;
            seat.place = now;

            let decoys = left(&views[place]);
            parts[DECOYS] = -DECOY_COST * seat.decoys.saturating_sub(decoys) as f32;
            seat.decoys = decoys;

            let has_fallen = own.fallen.is_some() && !seat.is_down;
            seat.is_down |= has_fallen;

            if self.fight.is_group() {
                // A wreck that is hit again goes to who hit it last, so a count can go down
                parts[KILLS] = KILL_WORTH * own.kills.saturating_sub(self.standings[place].kills) as f32;
                parts[KILLS] -= if has_fallen { FALL_WORTH } else { 0.0 };

                if is_free_for_all && own.fallen.is_none() {
                    parts[KILLS] += OUTLAST_WORTH * newly_lost as f32;
                }
            }

            if outcome.is_none() && !seat.is_down && self.fight.battle() != Battle::Bvr {
                parts[WAITING] = -WAITING_COST * seconds;
            }

            if let Some(outcome) = outcome {
                let full = if outcome.ending == Ending::TimeUp { 0.5 } else { 1.0 };
                parts[END] = match outcome.winner {
                    Some(winner) if self.fight.is_friend(winner, seat.side) => full,
                    Some(_) => -full,
                    None if outcome.ending == Ending::Collided && !self.fight.is_group() => -COLLISION_COST,
                    // Nothing is gained by staying away
                    None => -DRAW_COST,
                };
            }

            if let Some(moment) = seat.moments.as_mut().and_then(|moments| moments.last_mut())
                && !moment.is_last
            {
                moment.reward += parts.iter().sum::<f32>();
                seat.earned.iter_mut().zip(parts).for_each(|(sum, part)| *sum += part);
                moment.is_last = outcome.is_some() || seat.is_down;
            }
        }

        self.standings = standings;
    }

    /// Whether nobody is left to learn from this fight.
    fn is_over_for_learners(&self) -> bool {
        self.seats.iter().filter(|seat| seat.moments.is_some()).all(|seat| seat.is_down)
    }

    /// Flies until there are so many more choices to learn from, and begins anew whenever
    /// a fight is over. The last choice of each stays for the next time.
    pub fn play(
        &mut self,
        choices: usize,
        learner: &Learner,
        setup: &Setup,
        learned: &mut Vec<Vec<Moment>>,
    ) -> Tally {
        let mut tally = Tally::default();
        let mut made = 0;

        while made < choices {
            let due: Vec<(usize, [f32; OBSERVATIONS])> = self
                .seats
                .iter()
                .enumerate()
                .filter(|(_, seat)| seat.moments.is_some() && !seat.is_down)
                .filter_map(|(place, seat)| Some((place, seat.bot.observe(&self.fight)?)))
                .collect();

            if !due.is_empty() {
                self.pay();
                made += due.len();
            }

            let views: Vec<View> = if due.is_empty() {
                Vec::new()
            } else {
                self.seats.iter().map(|seat| self.fight.view(seat.side)).collect()
            };

            for (place, told) in due {
                let whole = whole(&self.fight, &views, &self.standings, place);
                let seat = &mut self.seats[place];
                let mut remembered = [0.0; MEMORY];
                remembered.iter_mut().zip(&seat.memory).for_each(|(to, from)| *to = *from);
                let logits = learner.actor.forward(&told, &mut seat.memory);
                let choice = Choice::draw(&logits, &mut self.random);
                seat.bot.choose(choice);

                if let Some(moments) = &mut seat.moments {
                    moments.push(Moment {
                        told,
                        remembered,
                        whole,
                        choice,
                        likelihood: likelihood(&logits, choice),
                        expected: learner.critic.forward_beside(
                            &told,
                            &beside(&whole, &remembered),
                            &mut Vec::new(),
                        )[0],
                        reward: 0.0,
                        is_last: false,
                        advantage: 0.0,
                        target: 0.0,
                    });
                }
            }

            self.seats.iter_mut().for_each(|seat| seat.bot.act(&mut self.fight));
            self.fight.step();
            self.note_missiles();

            let has_newly_fallen = self
                .seats
                .iter()
                .any(|seat| !seat.is_down && self.fight.is_group() && self.fight.has_fallen(seat.side));

            if has_newly_fallen {
                self.pay();
            }

            if self.fight.outcome().is_some() || self.is_over_for_learners() {
                self.finish(&mut tally, learned);
                let seed = seed(&mut self.random);
                *self = Self::new(seed, setup);
            }
        }

        // All but the last, which still has to see what follows it
        for seat in &mut self.seats {
            let Some(moments) = &mut seat.moments else { continue };

            if moments.last().is_some_and(|last| last.is_last) {
                cut(weighed(std::mem::take(moments), 0.0), learned);
            } else if moments.len() > 1
                && let Some(last) = moments.pop()
            {
                // The fight goes on: what the critic expects of the last stands for all
                // that is still to come of it
                let done = weighed(std::mem::take(moments), last.expected);
                moments.push(last);
                cut(done, learned);
            }
        }

        tally
    }

    /// Counts a fight that is over, and takes what is to be learned from it.
    fn finish(&mut self, tally: &mut Tally, learned: &mut Vec<Vec<Moment>>) {
        if let Some(outcome) = self.fight.outcome() {
            self.pay();

            if !self.is_against_itself
                && let Some(first) = self.seats.iter().find(|seat| seat.moments.is_some())
            {
                match outcome.winner {
                    Some(winner) if self.fight.is_friend(winner, first.side) => tally.wins += 1,
                    Some(_) => tally.losses += 1,
                    None => tally.draws += 1,
                }
            }
        }

        for seat in &mut self.seats {
            if let Some(moments) = seat.moments.take() {
                tally.fights += 1;
                tally.returns += seat.earned.iter().sum::<f32>();
                tally.parts.iter_mut().zip(seat.earned).for_each(|(sum, part)| *sum += part);
                tally.seconds += self.fight.steps() as f32 / STEPS_PER_SECOND as f32;
                cut(weighed(moments, 0.0), learned);
            }
        }
    }
}

/// Into the runs of choices that the memory is learned over.
fn cut(moments: Vec<Moment>, learned: &mut Vec<Vec<Moment>>) {
    learned.extend(moments.chunks(SEQUENCE).map(<[Moment]>::to_vec));
}

/// How much better each choice went than was expected, by all that came after it. `next`
/// is what is expected from after them all, if the fight goes on.
fn weighed(mut moments: Vec<Moment>, mut next: f32) -> Vec<Moment> {
    let mut advantage = 0.0;

    for moment in moments.iter_mut().rev() {
        let goes_on = if moment.is_last { 0.0 } else { 1.0 };
        let surprise = moment.reward + DISCOUNT * next * goes_on - moment.expected;
        advantage = surprise + DISCOUNT * TRACE * advantage * goes_on;
        next = moment.expected;
        moment.advantage = advantage;
        moment.target = advantage + moment.expected;
    }

    moments
}

#[cfg(test)]
mod tests {
    use super::*;

    fn moment(reward: f32, is_last: bool) -> Moment {
        Moment {
            told: [0.0; OBSERVATIONS],
            remembered: [0.0; MEMORY],
            whole: [0.0; WHOLE],
            choice: Choice::default(),
            likelihood: 0.0,
            expected: 0.0,
            reward,
            is_last,
            advantage: 0.0,
            target: 0.0,
        }
    }

    #[test]
    fn a_mutant_is_near_to_what_it_came_from_but_not_the_same() {
        let bytes = include_bytes!("../../../crates/combat/models/pilot.bin");
        let network = Network::read(bytes).expect("the model of the game");
        let mutant = mutated(&network, &mut Random::new(1));
        let moved: Vec<f32> = network.layers[0]
            .weights
            .iter()
            .zip(&mutant.layers[0].weights)
            .map(|(before, after)| (after - before).abs())
            .collect();

        assert!(moved.iter().any(|moved| *moved > 0.0));
        assert!(moved.iter().all(|moved| *moved < 0.5));
    }

    #[test]
    fn a_fight_that_goes_on_is_not_counted_as_worth_nothing() {
        let expecting = |expected| Moment { expected, ..moment(0.0, false) };
        let weighed = weighed(vec![expecting(0.5)], 0.5);

        assert!((weighed[0].advantage - (DISCOUNT - 1.0) * 0.5).abs() < 1e-6);
    }

    #[test]
    fn a_reward_counts_for_what_led_to_it_but_not_across_fights() {
        let weighed = weighed(vec![moment(0.0, false), moment(1.0, true), moment(0.0, true)], 0.0);

        assert_eq!(weighed[1].advantage, 1.0);
        assert!((weighed[0].advantage - DISCOUNT * TRACE).abs() < 1e-6);
        assert_eq!(weighed[2].advantage, 0.0);
    }
}
