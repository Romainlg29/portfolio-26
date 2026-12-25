//! Who waits for a ranked fight, and who fits whom. The longer somebody waits, the
//! farther from their own rating an opponent may be.
use crate::records::{Pilot, PilotId};
use combat::loadout::Loadout;
use std::net::IpAddr;
use std::time::Duration;
use tokio::time::Instant;

/// How far apart two ratings may be at first, or as far as this one may itself be off.
const START_WINDOW: f64 = 100.0;
const WIDENS_A_SECOND: f64 = 15.0;
/// From then on anybody will do: better an uneven fight than none.
const ANYBODY_AFTER: Duration = Duration::from_secs(45);

#[derive(Clone)]
pub struct Ticket {
    pub pilot: Pilot,
    pub loadout: Loadout,
    pub address: Option<IpAddr>,
    pub since: Instant,
}

impl Ticket {
    fn window(&self, now: Instant) -> f64 {
        let waited = now.duration_since(self.since);

        if waited >= ANYBODY_AFTER {
            f64::INFINITY
        } else {
            self.pilot.rating.deviation.max(START_WINDOW) + WIDENS_A_SECOND * waited.as_secs_f64()
        }
    }

    fn distance(&self, other: &Self) -> f64 {
        (self.pilot.rating.rating - other.pilot.rating.rating).abs()
    }

    /// Two in one home, or one who would give the wins to themselves: nobody can tell,
    /// so they may fight but not for their rating.
    pub fn shares_address(&self, other: &Self) -> bool {
        self.address.is_some() && self.address == other.address
    }
}

#[derive(Default)]
pub struct Queue(Vec<Ticket>);

impl Queue {
    /// Lines up at the end. Whoever is in already keeps their place, with the new load.
    pub fn enter(&mut self, ticket: Ticket) {
        match self.0.iter_mut().find(|waiting| waiting.pilot.id == ticket.pilot.id) {
            Some(waiting) => *waiting = Ticket { since: waiting.since, ..ticket },
            None => self.0.push(ticket),
        }
    }

    pub fn leave(&mut self, pilot: PilotId) -> bool {
        let before = self.0.len();
        self.0.retain(|ticket| ticket.pilot.id != pilot);

        self.0.len() < before
    }

    pub fn waiting(&self) -> &[Ticket] {
        &self.0
    }

    /// Takes out all who can fight now. Whoever has waited longest chooses first, and
    /// gets the nearest in rating.
    pub fn pair(&mut self, now: Instant) -> Vec<[Ticket; 2]> {
        let mut pairs = Vec::new();
        let mut index = 0;

        while index < self.0.len() {
            let ticket = &self.0[index];
            let window = ticket.window(now);
            let nearest = (index + 1..self.0.len())
                .filter(|other| {
                    ticket.shares_address(&self.0[*other]) || ticket.distance(&self.0[*other]) <= window
                })
                .min_by(|one, other| {
                    let [one, other] = [&self.0[*one], &self.0[*other]];

                    // A fight that counts comes first
                    ticket
                        .shares_address(one)
                        .cmp(&ticket.shares_address(other))
                        .then_with(|| ticket.distance(one).total_cmp(&ticket.distance(other)))
                });

            match nearest {
                Some(other) => {
                    let second = self.0.remove(other);
                    pairs.push([self.0.remove(index), second]);
                }
                None => index += 1,
            }
        }

        pairs
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rating::Rating;

    fn ticket(id: PilotId, rating: f64, since: Instant) -> Ticket {
        let rating = Rating { rating, deviation: 60.0, ..Rating::default() };
        let pilot =
            Pilot { id, callsign: id.to_string(), rating, wins: 0, draws: 0, losses: 0, fought_at: None };

        Ticket { pilot, loadout: Loadout::default(), address: None, since }
    }

    fn pairs(queue: &mut Queue, now: Instant) -> Vec<[PilotId; 2]> {
        queue.pair(now).into_iter().map(|pair| pair.map(|ticket| ticket.pilot.id)).collect()
    }

    #[test]
    fn the_first_in_line_gets_the_nearest() {
        let now = Instant::now();
        let mut queue = Queue::default();
        [(1, 1500.0), (2, 1590.0), (3, 1520.0), (4, 1600.0)]
            .into_iter()
            .for_each(|(id, rating)| queue.enter(ticket(id, rating, now)));

        assert_eq!(pairs(&mut queue, now), [[1, 3], [2, 4]]);
        assert!(queue.waiting().is_empty());
    }

    #[test]
    fn settles_for_more_the_longer_it_waits() {
        let start = Instant::now();
        let mut queue = Queue::default();
        queue.enter(ticket(1, 1500.0, start));
        queue.enter(ticket(2, 1800.0, start));

        assert!(pairs(&mut queue, start + Duration::from_secs(10)).is_empty());
        assert_eq!(pairs(&mut queue, start + Duration::from_secs(14)), [[1, 2]]);

        queue.enter(ticket(1, 1000.0, start));
        queue.enter(ticket(2, 2800.0, start));
        assert!(pairs(&mut queue, start + Duration::from_secs(44)).is_empty());
        assert_eq!(pairs(&mut queue, start + ANYBODY_AFTER), [[1, 2]]);
    }

    #[test]
    fn a_newcomer_may_meet_almost_anybody_at_once() {
        let now = Instant::now();
        let mut queue = Queue::default();
        let mut newcomer = ticket(1, 1500.0, now);
        newcomer.pilot.rating.deviation = 350.0;
        queue.enter(newcomer);
        queue.enter(ticket(2, 1800.0, now));
        assert_eq!(pairs(&mut queue, now), [[1, 2]]);
    }

    #[test]
    fn nobody_meets_themselves() {
        let now = Instant::now();
        let mut queue = Queue::default();
        queue.enter(ticket(1, 1500.0, now));
        queue.enter(ticket(1, 1500.0, now));
        assert_eq!(queue.waiting().len(), 1);
        assert!(queue.leave(1) && !queue.leave(1));
    }

    #[test]
    fn two_at_one_address_meet_unless_somebody_else_is_there() {
        let now = Instant::now();
        let mut queue = Queue::default();
        let address = "203.0.113.7".parse().ok();
        let at_home = |id, rating| Ticket { address, ..ticket(id, rating, now) };
        queue.enter(at_home(1, 1500.0));
        queue.enter(at_home(2, 2800.0));
        assert_eq!(pairs(&mut queue, now), [[1, 2]], "however far apart, as nothing is at stake");

        queue.enter(at_home(1, 1500.0));
        queue.enter(at_home(2, 1500.0));
        queue.enter(ticket(3, 1590.0, now));
        assert_eq!(pairs(&mut queue, now), [[1, 3]]);
    }
}
