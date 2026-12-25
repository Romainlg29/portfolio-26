//! Which fights count for the rating. Without accounts nobody can tell two friends in
//! one home from one visitor with two devices, so how much there is to gain from the
//! same opponent is limited instead. Kept in memory: a restart begins the count anew.
use crate::protocol::Mode;
use crate::queue::Ticket;
use crate::records::PilotId;
use std::collections::HashMap;
use std::hash::Hash;
use std::net::IpAddr;
use std::time::Duration;
use tokio::time::Instant;

/// Rated fights within one address, whoever flies them: a new pilot costs nothing.
const MOST_AT_ONE_ADDRESS: usize = 3;
/// Rated fights between the same two, wherever they are.
const MOST_BETWEEN_TWO: usize = 10;
/// The time that both are counted over.
const DAY: Duration = Duration::from_secs(24 * 60 * 60);

/// When each had its rated fights of the last day.
struct Tally<Key>(HashMap<Key, Vec<Instant>>);

impl<Key> Default for Tally<Key> {
    fn default() -> Self {
        Self(HashMap::new())
    }
}

impl<Key: Eq + Hash> Tally<Key> {
    fn forget_old(&mut self, now: Instant) {
        self.0.retain(|_, fights| {
            fights.retain(|fight| now.duration_since(*fight) < DAY);

            !fights.is_empty()
        });
    }

    fn count(&self, key: &Key) -> usize {
        self.0.get(key).map_or(0, Vec::len)
    }

    fn add(&mut self, key: Key, now: Instant) {
        self.0.entry(key).or_default().push(now);
    }
}

#[derive(Default)]
pub struct Stakes {
    addresses: Tally<IpAddr>,
    pairs: Tally<[PilotId; 2]>,
}

impl Stakes {
    /// What two from the queue fight for. A ranked one is counted at once.
    pub fn decide(&mut self, [one, two]: &[Ticket; 2], now: Instant) -> Mode {
        self.addresses.forget_old(now);
        self.pairs.forget_old(now);
        let mut pair = [one.pilot.id, two.pilot.id];
        pair.sort_unstable();
        let shared = one.address.filter(|_| one.shares_address(two));
        let is_used_up = self.pairs.count(&pair) >= MOST_BETWEEN_TWO
            || shared.is_some_and(|address| self.addresses.count(&address) >= MOST_AT_ONE_ADDRESS);

        if is_used_up {
            return Mode::Friendly;
        }

        self.pairs.add(pair, now);

        if let Some(address) = shared {
            self.addresses.add(address, now);
        }

        Mode::Ranked
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::queue::tests::ticket;

    fn at_home(id: PilotId, now: Instant) -> Ticket {
        Ticket { address: "203.0.113.7".parse().ok(), ..ticket(id, 1500.0, now) }
    }

    #[test]
    fn a_home_has_a_few_rated_fights_a_day() {
        let start = Instant::now();
        let mut stakes = Stakes::default();

        for guest in 2..5 {
            assert_eq!(stakes.decide(&[at_home(1, start), at_home(guest, start)], start), Mode::Ranked);
        }

        let new_pilots = [at_home(8, start), at_home(9, start)];
        assert_eq!(stakes.decide(&new_pilots, start), Mode::Friendly, "a new pilot is no way round");
        let with_a_stranger = [at_home(1, start), ticket(7, 1500.0, start)];
        assert_eq!(stakes.decide(&with_a_stranger, start), Mode::Ranked);
        assert_eq!(stakes.decide(&new_pilots, start + DAY), Mode::Ranked);
    }

    #[test]
    fn the_same_two_run_out_of_rated_fights() {
        let start = Instant::now();
        let mut stakes = Stakes::default();
        let pair = [ticket(1, 1500.0, start), ticket(2, 1500.0, start)];
        let reversed = [ticket(2, 1500.0, start), ticket(1, 1500.0, start)];

        for _ in 0..MOST_BETWEEN_TWO / 2 {
            assert_eq!(stakes.decide(&pair, start), Mode::Ranked);
            assert_eq!(stakes.decide(&reversed, start), Mode::Ranked);
        }

        assert_eq!(stakes.decide(&pair, start), Mode::Friendly);
        assert_eq!(stakes.decide(&[pair[0].clone(), ticket(3, 1500.0, start)], start), Mode::Ranked);
    }
}
