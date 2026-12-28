//! How well a model does against the scripted bots, from either side.
use combat::battle::Battle;
use combat::bot::{Bot, Network, Skill};
use combat::fight::{Entrant, Fight, Side};
use combat::loadout::Loadout;
use std::sync::Arc;

#[derive(Clone, Copy, Default)]
pub struct Score {
    pub wins: u32,
    pub losses: u32,
    pub draws: u32,
}

impl Score {
    fn add(self, other: Self) -> Self {
        Self {
            wins: self.wins + other.wins,
            losses: self.losses + other.losses,
            draws: self.draws + other.draws,
        }
    }

    /// From 0 to 1, with a draw worth half.
    pub fn share(self) -> f32 {
        (self.wins as f32 + self.draws as f32 / 2.0) / (self.wins + self.losses + self.draws).max(1) as f32
    }
}

/// One fight. The same number gives the same fight.
fn fight(network: &Arc<Network>, skill: Skill, battle: Battle, number: u64) -> Score {
    let own = if number.is_multiple_of(2) { Side::One } else { Side::Two };
    // Apart from any seed that training draws
    let seed = 0x5EED_0000_0000 + number / 2;
    let mut fight = Fight::of(battle, Default::default(), seed).in_wind();
    let mut pilot = Bot::new(own, Skill::Ai, seed * 2).with_network(network.clone());
    let mut other = Bot::new(own.other(), skill, seed * 2 + 1);

    loop {
        pilot.act(&mut fight);
        other.act(&mut fight);
        fight.step();
        Side::BOTH.into_iter().for_each(|side| drop(fight.take_events(side)));

        if let Some(outcome) = fight.outcome() {
            let mut score = Score::default();

            match outcome.winner {
                Some(winner) if winner == own => score.wins = 1,
                Some(_) => score.losses = 1,
                None => score.draws = 1,
            }

            return score;
        }
    }
}

fn across(fights: usize, threads: usize, one: impl Fn(u64) -> Score + Sync) -> Score {
    std::thread::scope(|scope| {
        let one = &one;
        let workers: Vec<_> = (0..threads)
            .map(|first| {
                scope.spawn(move || {
                    (first..fights)
                        .step_by(threads)
                        .map(|number| one(number as u64))
                        .fold(Score::default(), Score::add)
                })
            })
            .collect();

        workers
            .into_iter()
            .map(|worker| worker.join().expect("a fight panicked"))
            .fold(Score::default(), Score::add)
    })
}

pub fn score(network: &Arc<Network>, skill: Skill, battle: Battle, fights: usize, threads: usize) -> Score {
    across(fights, threads, |number| fight(network, skill, battle, number))
}

/// A fight of many, with the model in the first team and aces in the others, or all of the
/// first team the model's. The same number gives the same fight.
fn group(network: &Arc<Network>, teams: &[usize], pilots: usize, number: u64) -> Score {
    let seed = 0x6EED_0000_0000 + number;
    let entrants = teams.iter().map(|team| Entrant { loadout: Loadout::default(), team: *team });
    let mut fight = Fight::among(Battle::Dogfight, entrants.collect(), seed).expect("teams").in_wind();
    let mut bots: Vec<Bot> = fight
        .sides()
        .zip(0..)
        .map(|(side, place)| {
            if place < pilots {
                Bot::new(side, Skill::Ai, seed * 8 + place as u64).with_network(network.clone())
            } else {
                Bot::new(side, Skill::Ace, seed * 8 + place as u64)
            }
        })
        .collect();

    loop {
        bots.iter_mut().for_each(|bot| bot.act(&mut fight));
        fight.step();
        let sides: Vec<Side> = fight.sides().collect();
        sides.into_iter().for_each(|side| drop(fight.take_events(side)));

        if let Some(outcome) = fight.outcome() {
            let mut score = Score::default();

            match outcome.winner {
                Some(winner) if fight.is_friend(winner, Side::One) => score.wins = 1,
                Some(_) => score.losses = 1,
                None => score.draws = 1,
            }

            return score;
        }
    }
}

/// The fights of many that a model is tried in: what they are called, the team of each
/// jet, how many of the first ones it flies, and what is as good as an ace would do.
pub const GROUPS: [(&str, &[usize], usize, f32); 3] = [
    ("2 against 2 aces", &[0, 0, 1, 1], 2, 0.5),
    ("4 against 4 aces", &[0, 0, 0, 0, 1, 1, 1, 1], 4, 0.5),
    ("1 among 3 aces, each for itself", &[0, 1, 2, 3], 1, 0.25),
];

pub fn group_score(
    network: &Arc<Network>,
    teams: &[usize],
    pilots: usize,
    fights: usize,
    threads: usize,
) -> Score {
    across(fights, threads, |number| group(network, teams, pilots, number))
}

pub fn report(network: &Network, fights: usize, threads: usize) {
    let network = Arc::new(network.clone());
    println!("Trained by rules {}", network.rules);

    for battle in [Battle::Dogfight, Battle::Bvr] {
        for skill in [Skill::Rookie, Skill::Veteran, Skill::Ace] {
            let Score { wins, losses, draws } = score(&network, skill, battle, fights, threads);
            println!("{battle:?} against the {skill:?}: {wins} won, {losses} lost, {draws} drawn");
        }
    }

    // The same model, with the ace's habits until the other one is near
    if network.flies_beyond_sight {
        let hybrid = Arc::new(Network { flies_beyond_sight: false, ..(*network).clone() });

        for skill in [Skill::Veteran, Skill::Ace] {
            let Score { wins, losses, draws } = score(&hybrid, skill, Battle::Bvr, fights, threads);
            println!(
                "Bvr as the ace until near, against the {skill:?}: {wins} won, {losses} lost, {draws} drawn"
            );
        }
    }

    for (name, teams, pilots, _) in GROUPS {
        let Score { wins, losses, draws } = group_score(&network, teams, pilots, fights, threads);
        println!("{name}: {wins} won, {losses} lost, {draws} drawn");
    }
}
