//! How well a model does against the scripted bots, from either side.
use combat::battle::Battle;
use combat::bot::{Bot, Habits, Network, Reflexes, Skill};
use combat::fight::{Ending, Entrant, Event, Fight, Side, Weapon};
use combat::loadout::Loadout;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

/// Set once, by `--guns`: all fights are of `Battle::Guns`.
pub static IS_GUNS_ONLY: AtomicBool = AtomicBool::new(false);

pub fn is_guns_only() -> bool {
    IS_GUNS_ONLY.load(Ordering::Relaxed)
}

/// The battle within sight: with `--guns`, the one with nothing but guns.
pub fn close_battle() -> Battle {
    if is_guns_only() { Battle::Guns } else { Battle::Dogfight }
}

/// What the model's jets were lost to, in the order of `LOSSES`.
pub const LOSSES: [&str; 6] = ["gun", "missile", "the ground", "a collision", "the arena's edge", "points"];

#[derive(Clone, Copy, Default)]
pub struct Score {
    pub wins: u32,
    pub losses: u32,
    pub draws: u32,
    /// Jets of the model's that were lost, by what to
    pub lost_to: [u32; LOSSES.len()],
}

impl Score {
    fn add(self, other: Self) -> Self {
        Self {
            wins: self.wins + other.wins,
            losses: self.losses + other.losses,
            draws: self.draws + other.draws,
            lost_to: std::array::from_fn(|place| self.lost_to[place] + other.lost_to[place]),
        }
    }

    fn lose(&mut self, ending: Ending, hit_by: Option<Weapon>) {
        let place = match ending {
            Ending::ShotDown if hit_by == Some(Weapon::Gun) => 0,
            Ending::ShotDown => 1,
            Ending::Crashed => 2,
            Ending::Collided => 3,
            Ending::LeftArena => 4,
            Ending::TimeUp | Ending::Forfeited => 5,
        };
        self.lost_to[place] += 1;
    }

    /// Such as "gun 3, the ground 1", or nothing if no jet was lost.
    pub fn losses_told(&self) -> String {
        LOSSES
            .iter()
            .zip(self.lost_to)
            .filter(|(_, count)| *count > 0)
            .map(|(name, count)| format!("{name} {count}"))
            .collect::<Vec<_>>()
            .join(", ")
    }

    /// From 0 to 1, with a draw worth half.
    pub fn share(self) -> f32 {
        (self.wins as f32 + self.draws as f32 / 2.0) / (self.wins + self.losses + self.draws).max(1) as f32
    }
}

/// Whom a duel is against.
#[derive(Clone)]
pub enum Foe {
    Script(Skill),
    /// A model from before, which flies as the game's ace would with it
    Rival(Arc<Network>),
}

/// One fight. The same number gives the same fight.
fn fight(
    network: &Arc<Network>,
    foe: &Foe,
    battle: Battle,
    habits: Option<Habits>,
    reflexes: Option<Reflexes>,
    number: u64,
) -> Score {
    let own = if number.is_multiple_of(2) { Side::One } else { Side::Two };
    // Apart from any seed that training draws
    let seed = 0x5EED_0000_0000 + number / 2;
    let mut fight = Fight::of(battle, Default::default(), seed).scattered().in_wind();
    let mut pilot = Bot::new(own, Skill::Ace, seed * 2).with_network(network.clone());

    if let Some(habits) = habits {
        pilot = pilot.with_habits(habits);
    }

    if let Some(reflexes) = reflexes {
        pilot = pilot.with_reflexes(reflexes);
    }

    let mut other = match foe {
        Foe::Script(skill) => Bot::new(own.other(), *skill, seed * 2 + 1),
        Foe::Rival(rival) => Bot::new(own.other(), Skill::Ace, seed * 2 + 1).with_network(rival.clone()),
    };
    let mut hit_by = None;

    loop {
        pilot.act(&mut fight);
        other.act(&mut fight);
        fight.step();
        for event in fight.take_events(own) {
            if let Event::Hit { on, weapon, .. } = event
                && on == own
            {
                hit_by = Some(weapon);
            }
        }

        drop(fight.take_events(own.other()));

        if let Some(outcome) = fight.outcome() {
            let mut score = Score::default();

            match outcome.winner {
                Some(winner) if winner == own => score.wins = 1,
                Some(_) => {
                    score.losses = 1;
                    score.lose(outcome.ending, hit_by);
                }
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
    against(network, &Foe::Script(skill), battle, fights, threads)
}

pub fn against(network: &Arc<Network>, foe: &Foe, battle: Battle, fights: usize, threads: usize) -> Score {
    across(fights, threads, |number| fight(network, foe, battle, None, None, number))
}

/// With these reflexes, in the fights from `first` on: against the ace, a duel in either
/// battle, or one of the fights of many.
pub fn score_with_reflexes(
    network: &Arc<Network>,
    reflexes: Reflexes,
    kind: Kind,
    first: u64,
    fights: usize,
    threads: usize,
) -> Score {
    across(fights, threads, |number| match kind {
        Kind::Duel(battle) => {
            fight(network, &Foe::Script(Skill::Ace), battle, None, Some(reflexes), first + number)
        }
        Kind::Group(teams, pilots) => group(network, teams, pilots, reflexes, first + number),
    })
}

#[derive(Clone, Copy)]
pub enum Kind {
    Duel(Battle),
    Group(&'static [usize], usize),
}

/// Beyond visual range, flying beyond sight by these habits, in the fights from `first` on.
pub fn score_with_habits(
    network: &Arc<Network>,
    skill: Skill,
    habits: Habits,
    first: u64,
    fights: usize,
    threads: usize,
) -> Score {
    let foe = Foe::Script(skill);

    across(fights, threads, |number| fight(network, &foe, Battle::Bvr, Some(habits), None, first + number))
}

/// A fight of many, with the model in the first team and aces in the others, or all of the
/// first team the model's. The same number gives the same fight.
fn group(network: &Arc<Network>, teams: &[usize], pilots: usize, reflexes: Reflexes, number: u64) -> Score {
    let seed = 0x6EED_0000_0000 + number;
    let entrants = teams.iter().map(|team| Entrant { loadout: Loadout::default(), team: *team });
    let fight = Fight::among(close_battle(), entrants.collect(), seed).expect("teams");
    let mut fight = fight.scattered().in_wind();
    let mut bots: Vec<Bot> = fight
        .sides()
        .zip(0..)
        .map(|(side, place)| {
            if place < pilots {
                let bot = Bot::new(side, Skill::Ace, seed * 8 + place as u64).with_network(network.clone());

                bot.with_reflexes(reflexes)
            } else {
                Bot::new(side, Skill::Ace, seed * 8 + place as u64)
            }
        })
        .collect();

    let mut hit_by = vec![None; bots.len()];
    let mut lost = Score::default();

    loop {
        bots.iter_mut().for_each(|bot| bot.act(&mut fight));
        fight.step();
        let sides: Vec<Side> = fight.sides().collect();

        for side in sides {
            for event in fight.take_events(side) {
                match event {
                    Event::Hit { on, weapon, .. } if on == side => hit_by[side as usize] = Some(weapon),
                    // Each jet hears of every one that goes down, so it counts its own
                    Event::Downed { side: down, ending, .. } if down == side && (side as usize) < pilots => {
                        lost.lose(ending, hit_by[side as usize]);
                    }
                    _ => {}
                }
            }
        }

        if let Some(outcome) = fight.outcome() {
            let mut score = lost;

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
    across(fights, threads, |number| group(network, teams, pilots, Reflexes::default(), number))
}

/// Duels with each of the models from before, in each battle that the model is for, as
/// the share won. The better yardstick, as the scripts are soon beaten.
pub fn ladder(
    network: &Arc<Network>,
    rivals: &[(String, Arc<Network>)],
    fights: usize,
    threads: usize,
) -> Vec<(String, Battle, Score)> {
    let battles = if is_guns_only() { vec![Battle::Guns] } else { vec![Battle::Dogfight, Battle::Bvr] };

    rivals
        .iter()
        .flat_map(|(name, rival)| {
            let foe = Foe::Rival(rival.clone());

            battles
                .iter()
                .map(|&battle| (name.clone(), battle, against(network, &foe, battle, fights, threads)))
                .collect::<Vec<_>>()
        })
        .collect()
}

pub fn report(network: &Network, rivals: &[(String, Arc<Network>)], fights: usize, threads: usize) {
    let network = Arc::new(network.clone());
    println!("Trained by rules {}", network.rules);

    for battle in [close_battle(), Battle::Bvr] {
        if is_guns_only() && battle == Battle::Bvr {
            continue;
        }

        for skill in [Skill::Rookie, Skill::Veteran, Skill::Ace] {
            tell(
                &format!("{battle:?} against the {skill:?}"),
                score(&network, skill, battle, fights, threads),
            );
        }
    }

    for (name, teams, pilots, _) in GROUPS {
        tell(name, group_score(&network, teams, pilots, fights, threads));
    }

    for (name, battle, score) in ladder(&network, rivals, fights, threads) {
        tell(&format!("{battle:?} against {name}"), score);
    }
}

fn tell(what: &str, score: Score) {
    let Score { wins, losses, draws, .. } = score;
    let lost_to = score.losses_told();
    let lost_to = if lost_to.is_empty() { lost_to } else { format!(" (lost to {lost_to})") };
    println!("{what}: {wins} won, {losses} lost, {draws} drawn{lost_to}");
}
