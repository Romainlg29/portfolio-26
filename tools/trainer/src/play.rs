//! Flies the fights that a pilot learns from, many at once, and keeps what it was told,
//! what it chose and how well that went.
use combat::battle::Battle;
use combat::bot::{Bot, Choice, HEADS, Network, OBSERVATIONS, Skill};
use combat::fight::{Ending, Event, Fight, STEPS_PER_SECOND, Side};
use combat::random::Random;
use combat::sky::Sky;
use combat::view::View;
use glam::Vec3;
use std::sync::Arc;

/// How much a choice counts for the one before it.
pub const DISCOUNT: f32 = 0.997;
const TRACE: f32 = 0.95;
/// Of one fight, what the hull of one jet is worth, beside 1 for who wins.
const HULL_WORTH: f32 = 0.5;
/// For a missile that came and hit nothing, which tells of a dodge long before the end.
const DODGE_WORTH: f32 = 0.1;
/// For being behind the other one and near, which no win tells of until much later.
const PLACE_WORTH: f32 = 0.2;
const PLACE_METERS: f32 = 6_000.0;

/// One choice, and all that is needed to learn from it.
#[derive(Clone)]
pub struct Moment {
    pub told: [f32; OBSERVATIONS],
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

/// What both sides of a network are made of, as it flies.
pub struct Learner {
    pub actor: Arc<Network>,
    pub critic: Network,
}

/// Who flies against the one that learns.
#[derive(Clone)]
enum Opponent {
    /// Itself, and both sides learn
    Itself,
    Earlier(Arc<Network>),
    Scripted(Skill),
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
}

impl Tally {
    pub fn add(&mut self, other: Self) {
        self.wins += other.wins;
        self.losses += other.losses;
        self.draws += other.draws;
        self.fights += other.fights;
        self.returns += other.returns;
        self.seconds += other.seconds;
    }
}

struct Seat {
    bot: Bot,
    /// Those that it has yet to learn from, and none if it does not learn
    moments: Option<Vec<Moment>>,
    /// All that it has earned in this fight
    earned: f32,
}

/// One fight after another.
pub struct Room {
    fight: Fight,
    seats: [Seat; 2],
    opponent: Opponent,
    /// How well each stood at the last look, for what has changed since
    hulls: [f32; 2],
    places: [f32; 2],
    /// The missiles that each side has let go of
    launched: [Vec<u32>; 2],
    random: Random,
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
    pub fn new(seed: u64, battle: Option<Battle>, earlier: &[Arc<Network>]) -> Self {
        let mut random = Random::new(seed);
        let fight_seed = (u64::from(random.share().to_bits()) << 32) | u64::from(random.share().to_bits());
        let battle = battle.unwrap_or(if random.happens(0.1) { Battle::Bvr } else { Battle::Dogfight });
        let sky = if random.happens(0.6) { Sky::Day } else { Sky::ALL[1 + index(&mut random, 3)] };
        let fight = Fight::of(battle, Default::default(), fight_seed).under(sky).in_wind();
        let share = random.share();
        let opponent = if share < 0.3 {
            let skill = random.share();
            Opponent::Scripted(match () {
                () if skill < 0.6 => Skill::Ace,
                () if skill < 0.85 => Skill::Veteran,
                () => Skill::Rookie,
            })
        } else if share < 0.5 && !earlier.is_empty() {
            Opponent::Earlier(earlier[index(&mut random, earlier.len())].clone())
        } else {
            Opponent::Itself
        };
        // Either side, so that it learns to begin from both
        let first = usize::from(random.happens(0.5));
        let seats = Side::BOTH.map(|side| {
            let seed = fight_seed.wrapping_add(side as u64 + 1);
            let learns = side as usize == first || matches!(opponent, Opponent::Itself);
            let bot = match &opponent {
                _ if learns => Bot::guided(side, seed),
                Opponent::Scripted(skill) => Bot::new(side, *skill, seed),
                Opponent::Earlier(network) => Bot::new(side, Skill::Ai, seed).with_network(network.clone()),
                Opponent::Itself => Bot::guided(side, seed),
            };

            Seat { bot, moments: learns.then(Vec::new), earned: 0.0 }
        });

        Self {
            fight,
            seats,
            opponent,
            hulls: [100.0; 2],
            places: [0.0; 2],
            launched: Default::default(),
            random,
        }
    }

    /// Pays for each missile of the other one that is no more and did no harm.
    fn note_dodges(&mut self) {
        for side in Side::BOTH {
            let events = self.fight.take_events(side);
            let dodged = events
                .iter()
                .filter(|event| match event {
                    Event::MissileEnded { missile, has_hit: false } => {
                        !self.launched[side as usize].contains(missile)
                    }
                    _ => false,
                })
                .count();

            for event in &events {
                if let Event::Launched { by, missile, .. } = event
                    && *by == side
                {
                    self.launched[side as usize].push(*missile);
                }
            }

            let reward = DODGE_WORTH * dodged as f32;
            let seat = &mut self.seats[side as usize];

            if let Some(moment) = seat.moments.as_mut().and_then(|moments| moments.last_mut()) {
                moment.reward += reward;
                seat.earned += reward;
            }
        }
    }

    /// What each has earned since it was last asked, for those that learn.
    fn pay(&mut self) {
        let views = Side::BOTH.map(|side| self.fight.view(side));
        let outcome = self.fight.outcome();
        let hulls = [0, 1].map(|side| views[side].you.health);

        for side in 0..2 {
            let other = 1 - side;
            let dealt = self.hulls[other] - hulls[other];
            let taken = self.hulls[side] - hulls[side];
            let place = place_of(&views[side], &views[other]) * PLACE_WORTH;
            let mut reward = HULL_WORTH * (dealt - taken) / 100.0;
            // Only what changes is paid, so that staying in a place earns nothing
            reward += if outcome.is_some() { 0.0 } else { DISCOUNT * place } - self.places[side];
            self.places[side] = place;

            if let Some(outcome) = outcome {
                let full = if outcome.ending == Ending::TimeUp { 0.5 } else { 1.0 };
                reward += match outcome.winner {
                    Some(winner) if winner as usize == side => full,
                    Some(_) => -full,
                    // Nothing is gained by staying away
                    None => -0.3,
                };
            }

            let seat = &mut self.seats[side];

            if let Some(moment) = seat.moments.as_mut().and_then(|moments| moments.last_mut())
                && !moment.is_last
            {
                moment.reward += reward;
                seat.earned += reward;
                moment.is_last = outcome.is_some();
            }
        }

        self.hulls = hulls;
    }

    /// Flies until every learner has so many more choices to learn from, and begins anew
    /// whenever a fight is over. The last choice of each stays for the next time.
    pub fn play(
        &mut self,
        choices: usize,
        learner: &Learner,
        battle: Option<Battle>,
        earlier: &[Arc<Network>],
        learned: &mut Vec<Moment>,
    ) -> Tally {
        let mut tally = Tally::default();
        let mut made = 0;

        while made < choices {
            let due = [0, 1].map(|side| {
                let seat = &self.seats[side];
                seat.moments.as_ref().and_then(|_| seat.bot.observe(&self.fight))
            });

            if due.iter().any(Option::is_some) {
                self.pay();
                made += 1;
            }

            for (side, told) in due.into_iter().enumerate() {
                let Some(told) = told else { continue };
                let logits = learner.actor.forward(&told);
                let choice = Choice::draw(&logits, &mut self.random);
                let seat = &mut self.seats[side];
                seat.bot.choose(choice);

                if let Some(moments) = &mut seat.moments {
                    moments.push(Moment {
                        told,
                        choice,
                        likelihood: likelihood(&logits, choice),
                        expected: learner.critic.forward(&told)[0],
                        reward: 0.0,
                        is_last: false,
                        advantage: 0.0,
                        target: 0.0,
                    });
                }
            }

            self.seats.iter_mut().for_each(|seat| seat.bot.act(&mut self.fight));
            self.fight.step();
            self.note_dodges();

            if let Some(outcome) = self.fight.outcome() {
                self.pay();

                if !matches!(self.opponent, Opponent::Itself) {
                    let learns = self.seats.iter().position(|seat| seat.moments.is_some());

                    match outcome.winner {
                        Some(winner) if Some(winner as usize) == learns => tally.wins += 1,
                        Some(_) => tally.losses += 1,
                        None => tally.draws += 1,
                    }
                }

                for seat in &mut self.seats {
                    if seat.moments.is_some() {
                        tally.fights += 1;
                        tally.returns += seat.earned;
                        tally.seconds += self.fight.steps() as f32 / STEPS_PER_SECOND as f32;
                    }

                    learned.extend(seat.moments.take().map(weighed).unwrap_or_default());
                }

                let seed =
                    u64::from(self.random.share().to_bits()) << 32 | u64::from(self.random.share().to_bits());
                *self = Self::new(seed, battle, earlier);
            }
        }

        // All but the last, which still has to see what follows it
        for seat in &mut self.seats {
            let Some(moments) = &mut seat.moments else { continue };

            if moments.len() > 1 {
                let mut done = weighed(std::mem::take(moments));

                if let Some(last) = done.pop() {
                    moments.push(last);
                }

                learned.extend(done);
            }
        }

        tally
    }
}

/// How much better each choice went than was expected, by all that came after it.
fn weighed(mut moments: Vec<Moment>) -> Vec<Moment> {
    let mut advantage = 0.0;
    let mut next = 0.0;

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
    fn a_reward_counts_for_what_led_to_it_but_not_across_fights() {
        let weighed = weighed(vec![moment(0.0, false), moment(1.0, true), moment(0.0, true)]);

        assert_eq!(weighed[1].advantage, 1.0);
        assert!((weighed[0].advantage - DISCOUNT * TRACE).abs() < 1e-6);
        assert_eq!(weighed[2].advantage, 0.0);
    }
}
