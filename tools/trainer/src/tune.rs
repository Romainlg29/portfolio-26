//! Finds how the pilot had best fly while the other one is beyond sight, where its network
//! does not choose: the cross-entropy method over the habits that the scripted bots have
//! there, against the veteran and the ace.
use crate::eval::{self, Score};
use combat::bot::{Habits, Network, Skill};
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

fn bell(random: &mut Random) -> f32 {
    let [one, two] = [random.share().max(1e-6), random.share()];

    (-2.0 * one.ln()).sqrt() * (std::f32::consts::TAU * two).cos()
}

pub fn tune(network: &Network, rounds: usize, threads: usize) {
    let network = Arc::new(network.clone());
    let mut random = Random::new(7);
    let mut mean = numbers(Skill::Ace.long_range_habits());
    let mut spread = BOUNDS.map(|(least, most)| (most - least) / 4.0);

    for round in 0..rounds {
        let mut members: Vec<(f32, [f32; 6])> = (0..MEMBERS)
            .map(|_| {
                let member = std::array::from_fn(|place| {
                    let (least, most) = BOUNDS[place];

                    (mean[place] + spread[place] * bell(&mut random)).clamp(least, most)
                });
                // All of a round fly the same fights, and each round other ones
                let first = 10_000 + (round * FIGHTS) as u64;
                let (veteran, ace) = worth(&network, habits(member), first, FIGHTS, threads);

                ((veteran.share() + ace.share()) / 2.0, member)
            })
            .collect();
        members.sort_by(|one, two| two.0.total_cmp(&one.0));
        let best = &members[..BEST];

        for place in 0..mean.len() {
            mean[place] = best.iter().map(|member| member.1[place]).sum::<f32>() / BEST as f32;
            let off = best.iter().map(|member| (member.1[place] - mean[place]).powi(2)).sum::<f32>();
            let (least, most) = BOUNDS[place];
            // Never quite sure, or it would stop looking
            spread[place] = (off / BEST as f32).sqrt().max((most - least) / 50.0);
        }

        let score = best.iter().map(|member| member.0).sum::<f32>() / BEST as f32;
        println!("round {round}: the best {BEST} win {:.0} %, about {:?}", score * 100.0, habits(mean));
    }

    // Fights that the search never saw, beside those of the ace's own habits
    for (name, tried) in
        [("the ace's habits", Skill::Ace.long_range_habits()), ("the found habits", habits(mean))]
    {
        let (veteran, ace) = worth(&network, tried, 0, 1_000, threads);
        println!(
            "With {name}: {} won {} lost against the veteran, {} won {} lost against the ace",
            veteran.wins, veteran.losses, ace.wins, ace.losses
        );
    }
}
