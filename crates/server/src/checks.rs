//! Whether a flight that a page has flown by itself went as its recording says. All but what the
//! pilot did is worked out anew: the bot, the harm, and the end. Only what comes to the same to the
//! last bit may be shown to others.
use crate::pilot;
use crate::school;
use combat::battle::Battle;
use combat::bot::{Network, Skill};
use combat::daily::Daily;
use combat::recording::{Header, RULES, Recording};
use combat::training::{Drill, Training};
use std::sync::{Arc, LazyLock};

/// No page records for longer, and what says otherwise is no reason to fly for hours here.
const MOST_STEPS: u32 = 30 * 60 * combat::fight::STEPS_PER_SECOND;
/// The first seed of the days, one for each since 1970.
const FIRST_DAY: u64 = 1 << 40;

static GUNFIGHTER: LazyLock<Option<Arc<Network>>> = LazyLock::new(pilot::built_in_guns);

/// @param opponent Whom the page says it was against. A lie there comes to another flight
pub fn is_true(opponent: &str, recording: &Recording, bytes: &[u8]) -> bool {
    let Header { rules, steps, loadouts, .. } = &recording.header;

    rules == RULES
        && *steps <= MOST_STEPS
        && loadouts.iter().all(|loadout| loadout.is_sound())
        // A lesson's rookie and veteran are scripts, the others fly by the network
        && [true, false].into_iter().any(|is_trained| {
            begin(opponent, &recording.header, is_trained)
                .and_then(|training| training.record_again(recording))
                .is_some_and(|flown| flown == bytes)
        })
}

/// The fight as it was before the pilot did anything.
fn begin(opponent: &str, header: &Header, is_trained: bool) -> Option<Training> {
    let Header { seed, battle, sky, .. } = *header;
    let loadout = header.loadouts.first()?.clone();
    let network = if battle == Battle::Guns { &GUNFIGHTER } else { &school::NETWORK };
    let against = |skill| {
        let network = network.as_ref().filter(|_| is_trained || skill == Skill::Ai);

        Training::against(skill, loadout.clone(), (battle, sky), seed, network)
    };
    let range = |drill| Training::range(loadout.clone(), drill, sky, seed);

    // By the names that `bots.ts` and `TrainingLine.ts` in the page have for them
    Some(match opponent {
        "Rookie" => against(Skill::Rookie),
        "Veteran" => against(Skill::Veteran),
        "Ace" => against(Skill::Ace),
        "AI" => against(Skill::Ai),
        "Nobody" => range(Drill::Free),
        "Drone" => range(Drill::Drones),
        "Bandit" => range(Drill::Bandit),
        "Daily challenge" => Daily::of(u32::try_from(seed.checked_sub(FIRST_DAY)?).ok()?).begin(),
        _ => return None,
    })
}

/// A short flight as a page has it, against what is called that.
#[cfg(test)]
pub fn fly(opponent: &str, seed: u64) -> Vec<u8> {
    use combat::fight::{Fight, Side};
    use combat::jet::Controls;

    let blank = Fight::new(Default::default(), seed).recorded().recording().unwrap();
    let mut training = begin(opponent, &Recording::read(&blank).unwrap().header, true).unwrap();
    training.fight.be_ready(Side::One);

    for step in 0..900 {
        let controls = Controls { roll: 0.3, pitch: 0.4, throttle: 1.0, ..Controls::default() };
        training.fight.control(Side::One, step, controls);
        training.step();
    }

    training.fight.forfeit(Side::One);
    training.step();

    training.fight.recording().unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn holds(opponent: &str, bytes: &[u8]) -> bool {
        is_true(opponent, &Recording::read(bytes).unwrap(), bytes)
    }

    /// The same recording, with another word of the same length in its header.
    fn alter(bytes: &[u8], from: &str, to: &str) -> Vec<u8> {
        assert_eq!(from.len(), to.len());
        let at = bytes.windows(from.len()).position(|part| part == from.as_bytes()).expect(from);
        let mut altered = bytes.to_vec();
        altered[at..at + to.len()].copy_from_slice(to.as_bytes());

        altered
    }

    #[test]
    fn knows_a_flight_that_went_as_it_says() {
        for opponent in ["Rookie", "Veteran", "Ace", "AI", "Nobody", "Drone", "Bandit"] {
            assert!(holds(opponent, &fly(opponent, 5)), "{opponent}");
        }
        assert!(holds("Daily challenge", &fly("Daily challenge", FIRST_DAY + 20_451)));
    }

    #[test]
    fn finds_out_whoever_changes_anything() {
        let bytes = fly("Rookie", 5);
        assert!(!holds("Ace", &bytes), "it was a weaker one");
        assert!(!holds("Buy my watches", &bytes));

        for (from, to) in [
            ("\"winner\":\"two\"", "\"winner\":\"one\""),
            ("\"seed\":\"5\"", "\"seed\":\"6\""),
            (RULES, &"0".repeat(RULES.len())),
        ] {
            let altered = alter(&bytes, from, to);
            let is_believed =
                Recording::read(&altered).is_some_and(|read| is_true("Rookie", &read, &altered));
            assert!(!is_believed, "{from}");
        }

        // One bit of what the pilot did, or of where the jets were
        for at in [bytes.len() / 2, bytes.len() - 40] {
            let mut altered = bytes.clone();
            altered[at] ^= 1;
            let is_believed =
                Recording::read(&altered).is_some_and(|read| is_true("Rookie", &read, &altered));
            assert!(!is_believed, "{at}");
        }
    }
}
