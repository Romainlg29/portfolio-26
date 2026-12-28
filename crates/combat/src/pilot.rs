//! What the load does to whoever sits in the jet. A pilot in a suit who strains holds six
//! g for good. More drains the blood from the head: some twelve seconds of nine g, as in a
//! centrifuge, and two of thirteen. Who is spent can no longer pull as hard, until they
//! have flown easily for a while.

/// What a pilot takes for as long as they like, in g.
const BEARABLE_LOAD: f32 = 6.0;
const BEARABLE_PUSH: f32 = -1.5;
/// The blood in the head is worse than out of it: how much more each g too few counts.
const PUSH_COUNTS: f32 = 1.8;
/// How long they would last at one g too many. It goes by its square.
const LASTS_SECONDS: f32 = 108.0;
/// From spent to rested, in level flight.
const RESTS_SECONDS: f32 = 15.0;
/// How far under all that they bear a pilot rests as well as they can.
const EASY_BY: f32 = 4.0;
/// With less than this left the arms grow heavy.
const TIRED_STAMINA: f32 = 0.35;
/// What they can pull and push, rested and spent.
const RESTED_LOADS: [f32; 2] = [13.0, -5.2];
const SPENT_LOADS: [f32; 2] = [5.5, -1.5];

/// What is left of a pilot after some time under a load, from 1, rested, to 0, spent.
pub(crate) fn stamina_after(stamina: f32, load_factor: f32, seconds: f32) -> f32 {
    let too_much = (load_factor - BEARABLE_LOAD).max((BEARABLE_PUSH - load_factor) * PUSH_COUNTS);
    let change = if too_much > 0.0 {
        -too_much * too_much / LASTS_SECONDS
    } else {
        // Hardly any while it still pulls, and all of it in level flight
        (-too_much / EASY_BY).min(1.0) / RESTS_SECONDS
    };

    (stamina + change * seconds).clamp(0.0, 1.0)
}

/// The most and the least load that a pilot can hold with what is left of them.
pub(crate) fn bearable_loads(stamina: f32) -> [f32; 2] {
    let share = (stamina / TIRED_STAMINA).clamp(0.0, 1.0);

    std::array::from_fn(|way| SPENT_LOADS[way] + (RESTED_LOADS[way] - SPENT_LOADS[way]) * share)
}

#[cfg(test)]
mod tests {
    use super::*;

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
        assert!((10.0..14.0).contains(&seconds_at(9.0)), "{}", seconds_at(9.0));
        assert!((1.5..3.0).contains(&seconds_at(13.0)), "{}", seconds_at(13.0));
        assert!((8.0..15.0).contains(&seconds_at(-3.2)), "{}", seconds_at(-3.2));
        assert!(seconds_at(6.0) >= 300.0, "six g is for good");
    }

    #[test]
    fn rests_in_easy_flight() {
        let rested = |load_factor: f32| stamina_after(0.0, load_factor, 10.0);

        assert!((0.6..0.7).contains(&rested(1.0)), "{}", rested(1.0));
        assert!(rested(4.0) < rested(1.0) && rested(4.0) > 0.0);
        assert_eq!(stamina_after(0.9, 1.0, 60.0), 1.0);
    }

    #[test]
    fn a_spent_pilot_pulls_no_harder_than_they_can_rest_at() {
        let [most, least] = bearable_loads(0.0);

        assert!(stamina_after(0.0, most, 1.0) > 0.0);
        assert!(stamina_after(0.0, least, 1.0) >= 0.0);
        assert_eq!(bearable_loads(1.0), bearable_loads(TIRED_STAMINA));
    }
}
