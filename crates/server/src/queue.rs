//! Who waits for a ranked fight, and who fits whom. The longer somebody waits, the
//! farther from their own rating an opponent may be. Each battle has opponents of its own.
use crate::records::{Pilot, PilotId};
use combat::battle::Battle;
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
    pub battle: Battle,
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

    /// Whether the other one wants the same battle, and is near enough.
    fn suits(&self, other: &Self, window: f64) -> bool {
        self.battle == other.battle && (self.shares_address(other) || self.distance(other) <= window)
    }

    /// Two in one home, or one with two devices: nobody can tell.
    pub fn shares_address(&self, other: &Self) -> bool {
        self.address.is_some() && self.address == other.address
    }
}

#[derive(Default)]
pub struct Queue(Vec<Ticket>);

impl Queue {
    /// Lines up at the end. Whoever is in already keeps their place, with the new load
    /// and for the new battle.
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
                .filter(|other| ticket.suits(&self.0[*other], window))
                .min_by(|one, other| {
                    let [one, other] = [&self.0[*one], &self.0[*other]];

                    // Somebody from elsewhere is more surely somebody else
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
pub mod tests {
    use super::*;
    use crate::rating::Rating;

    pub fn ticket(id: PilotId, rating: f64, since: Instant) -> Ticket {
        let rating = Rating { rating, deviation: 60.0, ..Rating::default() };
        let pilot = Pilot {
            id,
            callsign: id.to_string(),
            rating,
            wins: 0,
            draws: 0,
            losses: 0,
            fought_at: None,
            look: Default::default(),
        };

        Ticket { pilot, loadout: Loadout::default(), battle: Battle::Dogfight, address: None, since }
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
    fn nobody_is_drawn_into_another_battle() {
        let start = Instant::now();
        let mut queue = Queue::default();
        let address = "203.0.113.7".parse().ok();
        let at_home = |id, battle| Ticket { address, battle, ..ticket(id, 1500.0, start) };
        queue.enter(at_home(1, Battle::Dogfight));
        queue.enter(at_home(2, Battle::Bvr));
        assert!(pairs(&mut queue, start + ANYBODY_AFTER).is_empty(), "not even at one address");

        queue.enter(Ticket { battle: Battle::Bvr, ..ticket(3, 1590.0, start) });
        assert_eq!(pairs(&mut queue, start), [[2, 3]], "past the one who came first");
        assert_eq!(queue.waiting().len(), 1);
    }

    #[test]
    fn whoever_changes_their_mind_waits_for_the_new_battle() {
        let start = Instant::now();
        let mut queue = Queue::default();
        queue.enter(ticket(1, 1500.0, start));
        queue.enter(Ticket { battle: Battle::Bvr, ..ticket(1, 1500.0, start + Duration::from_secs(5)) });
        assert_eq!(queue.waiting()[0].since, start, "in the place they had");

        queue.enter(ticket(2, 1500.0, start));
        assert!(pairs(&mut queue, start).is_empty());
        queue.enter(Ticket { battle: Battle::Bvr, ..ticket(3, 1500.0, start) });
        assert_eq!(pairs(&mut queue, start), [[1, 3]]);
    }

    #[test]
    fn two_at_one_address_meet_unless_somebody_else_is_there() {
        let now = Instant::now();
        let mut queue = Queue::default();
        let address = "203.0.113.7".parse().ok();
        let at_home = |id, rating| Ticket { address, ..ticket(id, rating, now) };
        queue.enter(at_home(1, 1500.0));
        queue.enter(at_home(2, 2800.0));
        assert_eq!(pairs(&mut queue, now), [[1, 2]], "however far apart, as they are there together");

        queue.enter(at_home(1, 1500.0));
        queue.enter(at_home(2, 1500.0));
        queue.enter(ticket(3, 1590.0, now));
        assert_eq!(pairs(&mut queue, now), [[1, 3]]);
    }
}
