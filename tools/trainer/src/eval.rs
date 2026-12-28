//! How well a model does against the scripted bots, from either side.
use combat::battle::Battle;
use combat::bot::{Bot, Network, Skill};
use combat::fight::{Fight, Side};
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

pub fn score(network: &Arc<Network>, skill: Skill, battle: Battle, fights: usize, threads: usize) -> Score {
    std::thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|first| {
                scope.spawn(move || {
                    (first..fights)
                        .step_by(threads)
                        .map(|number| fight(network, skill, battle, number as u64))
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

pub fn report(network: &Network, fights: usize, threads: usize) {
    let network = Arc::new(network.clone());
    println!("Trained by rules {}", network.rules);

    for battle in [Battle::Dogfight, Battle::Bvr] {
        for skill in [Skill::Rookie, Skill::Veteran, Skill::Ace] {
            let Score { wins, losses, draws } = score(&network, skill, battle, fights, threads);
            println!("{battle:?} against the {skill:?}: {wins} won, {losses} lost, {draws} drawn");
        }
    }
}
