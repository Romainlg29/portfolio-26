//! What the load does to whoever sits in the jet. A pilot in a suit who strains holds five
//! and a half g for good. More drains the blood from the head. The arms grow heavy first, and the jet
//! turns less and less. Who still pulls faints: for a moment nobody flies, and they wake
//! weak, until they have flown easily for a while.

/// What a pilot takes for as long as they like, in g.
const BEARABLE_LOAD: f32 = 5.5;
const BEARABLE_PUSH: f32 = -1.5;
/// The blood in the head is worse than out of it: how much more each g too few counts.
const PUSH_COUNTS: f32 = 1.8;
/// How long they would last at one g too many. It goes by its square.
const LASTS_SECONDS: f32 = 160.0;
/// From spent to rested, in level flight.
const RESTS_SECONDS: f32 = 15.0;
/// How far under all that they bear a pilot rests as well as they can.
const EASY_BY: f32 = 4.0;
/// With less than this left the arms grow heavy.
const TIRED_STAMINA: f32 = 0.6;
/// What they can pull and push, rested and spent. The last is still more than they bear:
/// whoever holds on to it faints.
const RESTED_LOADS: [f32; 2] = [13.0, -5.2];
const SPENT_LOADS: [f32; 2] = [6.3, -1.5];
/// For how long nobody flies.
const OUT_SECONDS: f32 = 1.5;
/// What is left of them as they wake.
const WAKES_WITH: f32 = 0.3;

/// What the jet's own air does for its pilot.
pub(crate) struct Comfort {
    /// What thin air takes from them each second
    pub chokes: f32,
    /// How well they rest, up to 1
    pub rests: f32,
}

/// What is left of a pilot after some time under a load, from 1, rested, to 0, spent. Who
/// has fainted is below that: from -1 up to 0, where they wake.
pub(crate) fn stamina_after(stamina: f32, load_factor: f32, comfort: &Comfort, seconds: f32) -> f32 {
    if is_out(stamina) {
        let next = stamina + seconds / OUT_SECONDS;

        return if is_out(next) { next } else { WAKES_WITH };
    }

    let too_much = (load_factor - BEARABLE_LOAD).max((BEARABLE_PUSH - load_factor) * PUSH_COUNTS);
    let change = if too_much > 0.0 {
        -too_much * too_much / LASTS_SECONDS
    } else {
        // Hardly any while it still pulls, and all of it in level flight
        (-too_much / EASY_BY).min(1.0) / RESTS_SECONDS * comfort.rests
    };
    // Who has no air does not rest at all
    let change = if comfort.chokes > 0.0 { change.min(0.0) - comfort.chokes } else { change };

    let next = (stamina + change * seconds).min(1.0);

    if next > 0.0 { next } else { -1.0 }
}

/// Whether they have fainted.
pub(crate) fn is_out(stamina: f32) -> bool {
    stamina < 0.0
}

/// The most and the least load that a pilot can hold with what is left of them.
pub(crate) fn bearable_loads(stamina: f32) -> [f32; 2] {
    let share = (stamina / TIRED_STAMINA).clamp(0.0, 1.0);

    std::array::from_fn(|way| SPENT_LOADS[way] + (RESTED_LOADS[way] - SPENT_LOADS[way]) * share)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stamina_after(stamina: f32, load_factor: f32, seconds: f32) -> f32 {
        super::stamina_after(stamina, load_factor, &Comfort { chokes: 0.0, rests: 1.0 }, seconds)
    }

    #[test]
    fn faints_without_air_however_easily_it_flies() {
        let gasping = Comfort { chokes: 0.03, rests: 1.0 };
        let after = |seconds: f32| super::stamina_after(1.0, 1.0, &gasping, seconds);

        assert!((0.6..0.8).contains(&after(10.0)));
        assert!(is_out(after(40.0)));
    }

    /// How long a rested pilot lasts.
    fn seconds_at(load_factor: f32) -> f32 {
        let mut stamina = 1.0;
        let mut steps = 0;

        while stamina > 0.0 && steps < 60 * 300 {
            stamina = stamina_after(stamina, load_factor, 1.0 / 60.0);
            steps += 1;
        }

        steps as f32 / 60.0
    }

    #[test]
    fn lasts_the_shorter_the_harder_it_pulls() {
        assert!((12.0..14.0).contains(&seconds_at(9.0)), "{}", seconds_at(9.0));
        assert!((2.5..3.5).contains(&seconds_at(13.0)), "{}", seconds_at(13.0));
        assert!((14.0..20.0).contains(&seconds_at(-3.2)), "{}", seconds_at(-3.2));
        assert!(seconds_at(5.5) >= 300.0, "five and a half g is for good");
    }

    #[test]
    fn rests_in_easy_flight() {
        let rested = |load_factor: f32| stamina_after(0.1, load_factor, 10.0);

        assert!((0.7..0.8).contains(&rested(1.0)), "{}", rested(1.0));
        assert!(rested(4.0) < rested(1.0) && rested(4.0) > 0.1);
        assert_eq!(stamina_after(0.9, 1.0, 60.0), 1.0);
    }

    #[test]
    fn can_pull_less_and_less() {
        let most = |stamina: f32| bearable_loads(stamina)[0];

        assert_eq!(bearable_loads(1.0), bearable_loads(TIRED_STAMINA));
        assert!(most(0.4) > 9.0 && most(0.2) < 9.0, "{} {}", most(0.4), most(0.2));
        assert!((5.0..6.5).contains(&most(0.0)), "{}", most(0.0));
    }

    #[test]
    fn faints_and_wakes_weak() {
        let mut stamina = stamina_after(0.01, 9.0, 0.5);
        let mut seconds = 0.0;
        assert!(is_out(stamina));

        while is_out(stamina) {
            stamina = stamina_after(stamina, 1.0, 1.0 / 60.0);
            seconds += 1.0 / 60.0;
        }

        assert!((1.3..1.7).contains(&seconds), "{seconds}");
        assert_eq!(stamina, WAKES_WITH);
    }
}
