//! Finds how the pilot had best fly while the other one is beyond sight, where its network
//! does not choose: the cross-entropy method over the habits that the scripted bots have
//! there, against the veteran and the ace.
use crate::eval::{self, Kind, Score};
use combat::battle::Battle;
use combat::bot::{Habits, Network, Reflexes, Skill};
use combat::random::Random;
use std::sync::Arc;

const MEMBERS: usize = 40;
const BEST: usize = 8;
const FIGHTS: usize = 120;

/// The least and the most of each habit, in the order of `habits`.
const BOUNDS: [(f32, f32); 6] =
    [(0.2, 0.95), (4.0, 40.0), (0.0, 1.5), (0.0, 30_000.0), (0.0, 0.8), (3_000.0, 13_000.0)];

fn habits(numbers: [f32; 6]) -> Habits {
    let [within, between, crank, notch, dive, cruise] = numbers;

    Habits {
        launches_within_share: within,
        seconds_between_launches: between,
        crank_radians: crank,
        notches_within_meters: notch,
        notch_dive: dive,
        cruise_meters: cruise,
    }
}

fn numbers(habits: Habits) -> [f32; 6] {
    [
        habits.launches_within_share,
        habits.seconds_between_launches,
        habits.crank_radians,
        habits.notches_within_meters,
        habits.notch_dive,
        habits.cruise_meters,
    ]
}

/// The share won against the veteran and the ace. `first` picks the fights.
fn worth(network: &Arc<Network>, tried: Habits, first: u64, fights: usize, threads: usize) -> (Score, Score) {
    let against = |skill| eval::score_with_habits(network, skill, tried, first, fights, threads);

    (against(Skill::Veteran), against(Skill::Ace))
}

/// The least and the most of each reflex, in the order of `reflexes`.
const REFLEX_BOUNDS: [(f32, f32); 5] =
    [(1.0, 20.0), (0.3, 1.3), (500.0, 1_800.0), (0.005, 0.08), (6_000.0, 25_000.0)];

fn reflexes(numbers: [f32; 5]) -> Reflexes {
    let [between, scale, gun, beside, near] = numbers;

    Reflexes {
        seconds_between_launches: between,
        launch_scale: scale,
        gun_meters: gun,
        gun_radians: beside,
        near_meters: near,
        ..Reflexes::default()
    }
}

/// The mean share won against aces, in duels and in fights of many, and each of them.
fn reflex_worth(
    network: &Arc<Network>,
    tried: Reflexes,
    first: u64,
    times: usize,
    threads: usize,
) -> (f32, Vec<f32>) {
    let mut kinds = vec![(Kind::Duel(Battle::Dogfight), 160), (Kind::Duel(Battle::Bvr), 80)];
    kinds.extend(
        eval::GROUPS
            .iter()
            .zip([80, 40, 120])
            .map(|((_, teams, pilots, _), fights)| (Kind::Group(teams, *pilots), fights)),
    );
    let shares: Vec<f32> = kinds
        .into_iter()
        .map(|(kind, fights)| {
            eval::score_with_reflexes(network, tried, kind, first, fights * times, threads).share()
        })
        .collect();

    (shares.iter().sum::<f32>() / shares.len() as f32, shares)
}

pub fn tune_reflexes(network: &Network, rounds: usize, threads: usize) {
    let network = Arc::new(network.clone());
    let own = Reflexes::default();
    let start =
        [own.seconds_between_launches, own.launch_scale, own.gun_meters, own.gun_radians, own.near_meters];
    let found = search(start, REFLEX_BOUNDS, rounds, |member, round| {
        reflex_worth(&network, reflexes(member), 20_000 + (round * 200) as u64, 1, threads).0
    });

    // Fights that the search never saw
    for (name, tried) in [("its own reflexes", own), ("the found reflexes", reflexes(found))] {
        let (mean, shares) = reflex_worth(&network, tried, 500_000, 6, threads);
        println!("With {name} {tried:?}: {mean:.4} {shares:.3?}");
    }
}

/// The cross-entropy method: tries sets of numbers about the best that it knows, keeps the
/// best of them and draws the next about those.
fn search<const COUNT: usize>(
    start: [f32; COUNT],
    bounds: [(f32, f32); COUNT],
    rounds: usize,
    worth: impl Fn([f32; COUNT], usize) -> f32,
) -> [f32; COUNT] {
    let mut random = Random::new(7);
    let mut mean = start;
    let mut spread = bounds.map(|(least, most)| (most - least) / 4.0);

    for round in 0..rounds {
        let mut members: Vec<(f32, [f32; COUNT])> = (0..MEMBERS)
            .map(|_| {
                let member = std::array::from_fn(|place| {
                    let (least, most) = bounds[place];

                    (mean[place] + spread[place] * bell(&mut random)).clamp(least, most)
                });

                (worth(member, round), member)
            })
            .collect();
        members.sort_by(|one, two| two.0.total_cmp(&one.0));
        let best = &members[..BEST];

        for place in 0..COUNT {
            mean[place] = best.iter().map(|member| member.1[place]).sum::<f32>() / BEST as f32;
            let off = best.iter().map(|member| (member.1[place] - mean[place]).powi(2)).sum::<f32>();
            let (least, most) = bounds[place];
            // Never quite sure, or it would stop looking
            spread[place] = (off / BEST as f32).sqrt().max((most - least) / 50.0);
        }

        let score = best.iter().map(|member| member.0).sum::<f32>() / BEST as f32;
        println!("round {round}: the best {BEST} win {:.1} %, about {mean:?}", score * 100.0);
    }

    mean
}

fn bell(random: &mut Random) -> f32 {
    let [one, two] = [random.share().max(1e-6), random.share()];

    (-2.0 * one.ln()).sqrt() * (std::f32::consts::TAU * two).cos()
}

pub fn tune(network: &Network, rounds: usize, threads: usize) {
    let network = Arc::new(network.clone());
    let start = numbers(Skill::Ai.long_range_habits());
    let mean = search(start, BOUNDS, rounds, |member, round| {
        // All of a round fly the same fights, and each round other ones
        let first = 10_000 + (round * FIGHTS) as u64;
        let (veteran, ace) = worth(&network, habits(member), first, FIGHTS, threads);

        (veteran.share() + ace.share()) / 2.0
    });

    // Fights that the search never saw, beside those of the ace's own habits
    for (name, tried) in
        [("its own habits", Skill::Ai.long_range_habits()), ("the found habits", habits(mean))]
    {
        let (veteran, ace) = worth(&network, tried, 0, 1_000, threads);
        println!(
            "With {name}: {} won {} lost against the veteran, {} won {} lost against the ace",
            veteran.wins, veteran.losses, ace.wins, ace.losses
        );
    }
}
