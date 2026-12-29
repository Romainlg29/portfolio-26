//! Who is here, who waits, and who fights whom.
use crate::accounts::Accounts;
use crate::arena::{Arena, Contender, Directive, FightId, Line, MOST_WATCHERS, Seat, Stand};
use crate::guard::Guard;
use crate::news::News;
use crate::notices::Notices;
use crate::protocol::{Mode, Refusal, ToPilot};
use crate::queue::{Queue, Ticket};
use crate::records::{Pilot, PilotId, Records};
use crate::rooms::{ListedFight, Party, RoomError, Rooms, Terms};
use crate::sentry::Sentry;
use crate::stakes::Stakes;
use combat::arms::Arms;
use combat::battle::Battle;
use combat::bot::{Bot, Network, Skill};
use combat::fight::{Fight, Side};
use combat::loadout::Loadout;
use combat::sky::Sky;
use serde::Serialize;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tokio::sync::watch;
use tokio::time::{Instant, MissedTickBehavior, interval};

/// No letters or digits that look like another.
const LETTERS: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH: usize = 6;
const BETWEEN_ROUNDS: Duration = Duration::from_millis(500);
/// Each pilot who waits hears of it once in this many rounds.
const ROUNDS_BETWEEN_WORDS: u32 = 6;
const BETWEEN_LOOKS: Duration = Duration::from_secs(1);
const BETWEEN_CLEARINGS: Duration = Duration::from_secs(24 * 60 * 60);

/// What a ranked fight is flown under is drawn from these: half of them by a fair day.
const DRAWN_SKIES: [Sky; 6] = [Sky::Day, Sky::Day, Sky::Day, Sky::Night, Sky::Storm, Sky::NightStorm];

/// A fight that waits for whoever has its code.
struct Invitation {
    host: Ticket,
    sky: Sky,
}

/// The fight of a room that has begun, for whoever wants to watch it.
struct Shown {
    stand: Stand,
    terms: Terms,
    pilots: usize,
    since: Instant,
}

#[derive(Default)]
struct Hall {
    lines: HashMap<PilotId, Line>,
    queue: Queue,
    /// Open fights by their codes
    invitations: HashMap<String, Invitation>,
    rooms: Rooms,
    /// Fights that are on, by the codes that their rooms had
    shown: HashMap<String, Shown>,
    /// Where those are who only watch
    stands: HashMap<PilotId, Stand>,
    seats: HashMap<PilotId, Seat>,
    stakes: Stakes,
}

struct Inner {
    hall: Mutex<Hall>,
    records: Records,
    guard: Guard,
    sentry: Sentry,
    notices: Notices,
    /// None for a server without any
    accounts: Option<Arc<Accounts>>,
    /// Those of every fight
    arms: Arms,
    /// What the trained bot flies by. Without one it flies as an ace does
    pilot: Option<Arc<Network>>,
    /// As `pilot`, where there are only guns
    gunfighter: Option<Arc<Network>>,
    /// Counts connections and fights, so that each has a number of its own
    numbers: AtomicU64,
    /// True once the server stops
    is_closed: watch::Sender<bool>,
}

#[derive(Clone)]
pub struct Lobby(Arc<Inner>);

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Presence {
    pub pilots_online: usize,
    pub pilots_waiting: usize,
    pub pilots_fighting: usize,
}

impl Hall {
    /// Whether the pilot is in a fight that would be lost by going elsewhere.
    fn is_bound(&self, pilot: PilotId) -> bool {
        self.seats.get(&pilot).is_some_and(|seat| seat.mode != Mode::Training)
    }

    /// Who looks for an opponent, and since when.
    fn searches(&self) -> Vec<(PilotId, Instant)> {
        self.queue.waiting().iter().map(|ticket| (ticket.pilot.id, ticket.since)).collect()
    }

    /// Those who look for a fight themselves, or are in one.
    fn busy(&self) -> Vec<PilotId> {
        let hosts = self.invitations.values().map(|invitation| &invitation.host);
        let waiting = self.queue.waiting().iter().chain(hosts).map(|ticket| ticket.pilot.id);

        waiting.chain(self.seats.keys().copied().filter(|pilot| self.is_bound(*pilot))).collect()
    }

    fn stop_waiting(&mut self, pilot: PilotId) {
        self.queue.leave(pilot);
        self.withdraw_invitation(pilot);
        self.leave_room(pilot);
    }

    fn leave_room(&mut self, pilot: PilotId) {
        if let Some(code) = self.rooms.leave(pilot) {
            self.tell_room(&code);
        }
    }

    /// Tells all in a room what it is like now.
    fn tell_room(&self, code: &str) {
        for (pilot, room) in self.rooms.views(code, Instant::now()) {
            if let Some(line) = self.lines.get(&pilot) {
                line.say(ToPilot::Room { room });
            }
        }
    }

    /// Of a fight, a room or an invitation, none of which may share theirs.
    fn draw_code(&self) -> String {
        loop {
            let letter = |_| LETTERS[rand::random_range(0..LETTERS.len())] as char;
            let code: String = (0..CODE_LENGTH).map(letter).collect();

            let is_taken = self.invitations.contains_key(&code)
                || self.rooms.has(&code)
                || self.shown.contains_key(&code);

            if !is_taken {
                return code;
            }
        }
    }

    fn vacate_training(&mut self, pilot: PilotId) {
        if let Some(training) = self.seats.remove(&pilot) {
            training.vacate();
        }
    }

    /// False for somebody who watched nothing.
    fn stop_watching(&mut self, pilot: PilotId) -> bool {
        let stand = self.stands.remove(&pilot);

        if let Some(stand) = &stand {
            stand.leave(pilot);
        }

        stand.is_some()
    }

    fn withdraw_invitation(&mut self, pilot: PilotId) {
        self.invitations.retain(|_, invitation| invitation.host.pilot.id != pilot);
    }
}

impl Lobby {
    pub fn new(records: Records, guard: Guard, notices: Notices) -> Self {
        Self(Arc::new(Inner {
            hall: Mutex::default(),
            records,
            guard,
            sentry: Sentry::default(),
            notices,
            accounts: None,
            arms: Arms::default(),
            pilot: crate::pilot::built_in(),
            gunfighter: crate::pilot::built_in_guns(),
            numbers: AtomicU64::new(1),
            is_closed: watch::Sender::new(false),
        }))
    }

    /// Has all fights fought with these. Only for a lobby that nobody else has yet.
    pub fn with_arms(mut self, arms: Arms) -> Self {
        Arc::get_mut(&mut self.0).expect("the lobby is already shared").arms = arms;

        self
    }

    /// With another trained bot than the one that the server was built with.
    pub fn with_pilot(mut self, pilot: Arc<Network>) -> Self {
        Arc::get_mut(&mut self.0).expect("the lobby is already shared").pilot = Some(pilot);

        self
    }

    /// With accounts, for a server that has any.
    pub fn with_accounts(mut self, accounts: Accounts) -> Self {
        Arc::get_mut(&mut self.0).expect("the lobby is already shared").accounts = Some(Arc::new(accounts));

        self
    }

    pub fn accounts(&self) -> Option<Arc<Accounts>> {
        self.0.accounts.clone()
    }

    /// Whether the pilot is in a fight with others.
    pub fn is_fighting(&self, pilot: PilotId) -> bool {
        self.hall().is_bound(pilot)
    }

    /// Hangs up on a pilot who is signed out everywhere, or is no more.
    pub fn dismiss(&self, pilot: PilotId) {
        let mut hall = self.hall();
        hall.stop_waiting(pilot);
        hall.stop_watching(pilot);

        if let Some(line) = hall.lines.get(&pilot) {
            line.direct(Directive::Close(ToPilot::Refused { reason: Refusal::SignedOut }));
        }
    }

    /// A bot of that skill, all but the ace with what the trained one flies by.
    fn bot(&self, side: Side, skill: Skill, battle: Battle) -> Bot {
        let bot = Bot::new(side, skill, rand::random());
        let network = if battle == Battle::Guns { &self.0.gunfighter } else { &self.0.pilot };

        match network {
            Some(network) if skill != Skill::Ace => bot.with_network(network.clone()),
            _ => bot,
        }
    }

    fn new_fight(&self, battle: Battle, sky: Sky, loadouts: [Loadout; 2]) -> Fight {
        self.prepare(Fight::of(battle, loadouts, rand::random()), sky)
    }

    fn prepare(&self, fight: Fight, sky: Sky) -> Fight {
        fight.with_arms(self.0.arms.clone()).under(sky).in_wind().recorded()
    }

    pub fn records(&self) -> &Records {
        &self.0.records
    }

    pub fn guard(&self) -> &Guard {
        &self.0.guard
    }

    pub fn sentry(&self) -> &Sentry {
        &self.0.sentry
    }

    pub fn notices(&self) -> &Notices {
        &self.0.notices
    }

    pub fn next_number(&self) -> u64 {
        self.0.numbers.fetch_add(1, Ordering::Relaxed)
    }

    /// Never held across an await, nor while a fight is told anything it waits for.
    fn hall(&self) -> MutexGuard<'_, Hall> {
        self.0.hall.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Lets a pilot in, in place of the same one elsewhere, and back into their fight.
    pub fn enter(&self, pilot: PilotId, line: Line) {
        let mut hall = self.hall();

        if let Some(seat) = hall.seats.get(&pilot) {
            line.direct(Directive::Seat(seat.clone()));
            seat.attach(line.clone());
        }

        if let Some(old) = hall.lines.insert(pilot, line) {
            hall.stop_waiting(pilot);
            hall.stop_watching(pilot);
            old.direct(Directive::Close(ToPilot::Refused { reason: Refusal::TakenOver }));
        }
    }

    pub fn leave(&self, pilot: PilotId, connection: u64) {
        let mut hall = self.hall();

        if hall.lines.get(&pilot).is_none_or(|line| line.connection != connection) {
            return;
        }

        hall.lines.remove(&pilot);
        hall.stop_waiting(pilot);
        hall.stop_watching(pilot);

        if let Some(seat) = hall.seats.get(&pilot) {
            seat.detach(connection);
        }
    }

    /// Waits for a ranked fight. A training fight goes on meanwhile.
    pub fn queue(
        &self,
        pilot: Pilot,
        loadout: Loadout,
        battle: Battle,
        address: Option<IpAddr>,
    ) -> Result<(), Refusal> {
        let mut hall = self.hall();

        if hall.is_bound(pilot.id) {
            return Err(Refusal::AlreadyFighting);
        }

        hall.withdraw_invitation(pilot.id);
        hall.leave_room(pilot.id);
        let line = hall.lines.get(&pilot.id).cloned();
        hall.queue.enter(Ticket { pilot, loadout, battle, address, since: Instant::now() });

        if let Some(line) = line {
            line.say(ToPilot::Queued { seconds: 0, pilots_waiting: hall.queue.waiting().len() });
        }

        Ok(())
    }

    pub fn cancel(&self, pilot: PilotId) {
        self.hall().stop_waiting(pilot);
    }

    pub fn train(
        &self,
        pilot: Pilot,
        loadout: Loadout,
        battle: Battle,
        sky: Sky,
        skill: Skill,
    ) -> Result<(), Refusal> {
        let mut hall = self.hall();

        if hall.seats.contains_key(&pilot.id) {
            return Err(Refusal::AlreadyFighting);
        }

        let line = hall.lines.get(&pilot.id).cloned().ok_or(Refusal::Unavailable)?;
        let name = if skill == Skill::Ai { "AI".to_owned() } else { format!("{skill:?}") };
        let bot = Contender::Bot {
            bot: Box::new(self.bot(Side::Two, skill, battle)),
            callsign: format!("Simulator, {name}"),
        };
        let contenders = vec![Contender::Pilot { pilot, line }, bot];
        let fight = self.new_fight(battle, sky, [loadout, Loadout::default()]);
        self.start(&mut hall, Mode::Training, contenders, fight, None);

        Ok(())
    }

    /// Opens a fight for whoever has the code that comes back.
    pub fn host(&self, pilot: Pilot, loadout: Loadout, battle: Battle, sky: Sky) -> Result<String, Refusal> {
        let mut hall = self.hall();

        if hall.is_bound(pilot.id) {
            return Err(Refusal::AlreadyFighting);
        }

        hall.stop_waiting(pilot.id);
        let code = hall.draw_code();
        let host = Ticket { pilot, loadout, battle, address: None, since: Instant::now() };
        hall.invitations.insert(code.clone(), Invitation { host, sky });

        Ok(code)
    }

    /// Into the battle that the host has chosen, under their sky. The code of a room does
    /// as well, also of one whose fight is on, to watch it: whoever types one need not know
    /// which it is.
    pub fn join(&self, code: &str, pilot: Pilot, loadout: Loadout) -> Result<(), Refusal> {
        let code = code.trim().to_uppercase();
        let mut hall = self.hall();

        if hall.rooms.has(&code) {
            drop(hall);
            return self.enter_room(&code, pilot, loadout);
        }
        if hall.shown.contains_key(&code) {
            drop(hall);
            return self.watch_room(&code, pilot.id);
        }

        if hall.is_bound(pilot.id) {
            return Err(Refusal::AlreadyFighting);
        }

        // One's own code is for somebody else
        if hall.invitations.get(&code).is_none_or(|invitation| invitation.host.pilot.id == pilot.id) {
            return Err(Refusal::NoSuchCode);
        }

        let Invitation { host, sky } = hall.invitations.remove(&code).ok_or(Refusal::NoSuchCode)?;
        let guest = Ticket { pilot, loadout, battle: host.battle, address: None, since: Instant::now() };
        self.match_up(&mut hall, Mode::Friendly, sky, [host, guest]);

        Ok(())
    }

    /// Opens a room for a fight among many, with this pilot as the first in it.
    pub fn open_room(&self, pilot: Pilot, loadout: Loadout, terms: Terms) -> Result<(), Refusal> {
        let mut hall = self.hall();

        if hall.is_bound(pilot.id) {
            return Err(Refusal::AlreadyFighting);
        }

        hall.stop_waiting(pilot.id);
        let code = hall.draw_code();
        hall.rooms.open(code.clone(), terms, pilot, loadout, Instant::now());
        hall.tell_room(&code);

        Ok(())
    }

    pub fn enter_room(&self, code: &str, pilot: Pilot, loadout: Loadout) -> Result<(), Refusal> {
        let code = code.trim().to_uppercase();
        let mut hall = self.hall();

        if hall.is_bound(pilot.id) {
            return Err(Refusal::AlreadyFighting);
        }
        // Already there, by a second press
        if hall.rooms.code_of(pilot.id) == Some(&code) {
            return Ok(());
        }

        let id = pilot.id;
        // Out of the last one, also when there is no way into this one
        hall.leave_room(id);
        hall.rooms.enter(&code, pilot, loadout, Instant::now()).map_err(|error| match error {
            RoomError::NoSuchRoom => Refusal::NoSuchCode,
            RoomError::Full => Refusal::RoomFull,
        })?;
        hall.queue.leave(id);
        hall.withdraw_invitation(id);
        hall.tell_room(&code);

        Ok(())
    }

    /// Watches the fight that a room has begun. Nothing else can be done meanwhile.
    pub fn watch_room(&self, code: &str, pilot: PilotId) -> Result<(), Refusal> {
        let code = code.trim().to_uppercase();
        let mut hall = self.hall();

        if hall.is_bound(pilot) {
            return Err(Refusal::AlreadyFighting);
        }

        let stand = hall.shown.get(&code).map(|shown| shown.stand.clone()).ok_or(Refusal::NoSuchCode)?;
        let line = hall.lines.get(&pilot).cloned().ok_or(Refusal::Unavailable)?;
        hall.stop_watching(pilot);

        if hall.stands.values().filter(|other| other.fight == stand.fight).count() >= MOST_WATCHERS {
            return Err(Refusal::RoomFull);
        }

        hall.stop_waiting(pilot);
        hall.vacate_training(pilot);
        stand.enter(pilot, line);
        hall.stands.insert(pilot, stand);

        Ok(())
    }

    /// False for somebody who watched nothing.
    pub fn stop_watching(&self, pilot: PilotId) -> bool {
        self.hall().stop_watching(pilot)
    }

    pub fn choose_team(&self, pilot: PilotId, team: usize) {
        let mut hall = self.hall();

        if let Some(code) = hall.rooms.choose_team(pilot, team) {
            hall.tell_room(&code);
        }
    }

    pub fn begin_room(&self, pilot: PilotId) {
        self.hall().rooms.begin(pilot, Instant::now());
    }

    /// The public ones, those that wait and those whose fight is on.
    pub fn list_rooms(&self) -> ToPilot {
        let hall = self.hall();
        let now = Instant::now();
        let mut fights: Vec<_> = hall
            .shown
            .iter()
            .filter(|(_, shown)| shown.terms.is_public)
            .map(|(code, shown)| ListedFight {
                code: code.clone(),
                terms: shown.terms,
                pilots: shown.pilots,
                seconds: now.duration_since(shown.since).as_secs(),
            })
            .collect();
        // Those with the most still to come first
        fights.sort_by(|one, two| (one.seconds, &one.code).cmp(&(two.seconds, &two.code)));

        ToPilot::Rooms { rooms: hall.rooms.listed(now), fights }
    }

    /// Has a room's pilots fight, with bots where there are none.
    fn start_party(&self, hall: &mut Hall, Party { code, terms, seats }: Party) {
        let mut bots = 0;
        let (contenders, entrants): (Vec<_>, Vec<_>) = seats
            .into_iter()
            .zip(Side::ALL)
            .map(|((pilot, entrant), side)| {
                // Whoever leaves goes out of the room, so each has a line
                let line = pilot.as_ref().and_then(|pilot| hall.lines.get(&pilot.id).cloned());
                let contender = match pilot.zip(line) {
                    Some((pilot, line)) => Contender::Pilot { pilot, line },
                    None => {
                        bots += 1;

                        Contender::Bot {
                            bot: Box::new(self.bot(side, terms.skill, terms.battle)),
                            callsign: format!("{:?} {bots}", terms.skill),
                        }
                    }
                };

                (contender, entrant)
            })
            .unzip();

        let Some(fight) = Fight::among(terms.battle, entrants, rand::random()) else {
            return tracing::error!(?terms, "a room had no fight in it");
        };

        for contender in &contenders {
            if let Contender::Pilot { pilot, .. } = contender {
                hall.vacate_training(pilot.id);
            }
        }
        let pilots = contenders.len() - bots;
        let fight = self.prepare(fight, terms.sky);
        let stand = self.start(hall, Mode::Room, contenders, fight, Some(code.clone()));
        hall.shown.insert(code, Shown { stand, terms, pilots, since: Instant::now() });
    }

    /// Brings two who want the same battle into a fight, and out of whatever they did
    /// meanwhile.
    fn match_up(&self, hall: &mut Hall, mode: Mode, sky: Sky, tickets: [Ticket; 2]) {
        let [one, two] = tickets;
        // Whoever leaves takes their ticket along, so both have a line
        let lines = [&one, &two].map(|ticket| hall.lines.get(&ticket.pilot.id).cloned());
        let [Some(line_one), Some(line_two)] = lines else { return };

        for pilot in [one.pilot.id, two.pilot.id] {
            hall.stop_waiting(pilot);

            hall.vacate_training(pilot);
        }

        let contenders = vec![
            Contender::Pilot { pilot: one.pilot, line: line_one },
            Contender::Pilot { pilot: two.pilot, line: line_two },
        ];
        let fight = self.new_fight(one.battle, sky, [one.loadout, two.loadout]);
        self.start(hall, mode, contenders, fight, None);
    }

    /// With a code, it can be watched by that.
    fn start(
        &self,
        hall: &mut Hall,
        mode: Mode,
        contenders: Vec<Contender>,
        fight: Fight,
        code: Option<String>,
    ) -> Stand {
        let pilots: Vec<_> = contenders
            .iter()
            .map(|contender| match contender {
                Contender::Pilot { pilot, line } => Some((pilot.id, line.clone())),
                Contender::Bot { .. } => None,
            })
            .collect();
        let (arena, seats, stand) = Arena::new(self.next_number(), mode, contenders, fight, self.clone());

        for (pilot, seat) in pilots.into_iter().zip(seats) {
            if let Some((pilot, line)) = pilot {
                hall.stop_watching(pilot);
                line.direct(Directive::Seat(seat.clone()));
                hall.seats.insert(pilot, seat);
            }
        }

        tokio::spawn(arena.watched_by(code).run());

        stand
    }

    /// Nobody can watch it any more.
    pub fn close_stand(&self, fight: FightId) {
        let mut hall = self.hall();
        hall.shown.retain(|_, shown| shown.stand.fight != fight);
        hall.stands.retain(|_, stand| stand.fight != fight);
    }

    pub fn close_fight(&self, fight: FightId, pilots: &[PilotId]) {
        let mut hall = self.hall();

        for pilot in pilots {
            // They may be in another one by now
            if hall.seats.get(pilot).is_some_and(|seat| seat.fight == fight) {
                hall.seats.remove(pilot);
            }
        }
    }

    pub fn presence(&self) -> Presence {
        let hall = self.hall();

        Presence {
            pilots_online: hall.lines.len(),
            pilots_waiting: hall.queue.waiting().len(),
            pilots_fighting: hall.seats.len(),
        }
    }

    /// Brings together who fits, twice a second.
    pub async fn make_matches(self) {
        let mut rounds = interval(BETWEEN_ROUNDS);
        rounds.set_missed_tick_behavior(MissedTickBehavior::Skip);
        let mut round = 0;

        loop {
            rounds.tick().await;
            round += 1;
            let now = Instant::now();
            let mut hall = self.hall();

            for pair in hall.queue.pair(now) {
                let mode = hall.stakes.decide(&pair, now);
                // All ratings are won by the same rules
                let sky = DRAWN_SKIES[rand::random_range(0..DRAWN_SKIES.len())];
                self.match_up(&mut hall, mode, sky, pair);
            }

            for party in hall.rooms.take_due(now) {
                self.start_party(&mut hall, party);
            }
            for pilot in hall.rooms.take_forgotten(now) {
                if let Some(line) = hall.lines.get(&pilot) {
                    line.say(ToPilot::Cancelled);
                }
            }

            if round % ROUNDS_BETWEEN_WORDS == 0 {
                let waiting = hall.queue.waiting();

                for ticket in waiting {
                    if let Some(line) = hall.lines.get(&ticket.pilot.id) {
                        let seconds = now.duration_since(ticket.since).as_secs();
                        line.say(ToPilot::Queued { seconds, pilots_waiting: waiting.len() });
                    }
                }
            }
        }
    }

    /// Tells the subscribers once of each search that finds nobody at first.
    pub async fn tell_of_searches(self) {
        let mut looks = interval(BETWEEN_LOOKS);
        looks.set_missed_tick_behavior(MissedTickBehavior::Skip);
        let mut news = News::default();

        loop {
            looks.tick().await;
            let (searches, busy) = {
                let hall = self.hall();

                (hall.searches(), hall.busy())
            };

            if news.is_any(&searches, Instant::now()) {
                tokio::spawn(self.clone().tell_subscribers(busy));
            }
        }
    }

    async fn tell_subscribers(self, busy: Vec<PilotId>) {
        match self.records().take_whom_to_tell(busy).await {
            Ok(endpoints) if endpoints.is_empty() => {}
            Ok(endpoints) => {
                tracing::info!(subscribers = endpoints.len(), "telling of a search");
                self.notices().send(self.records(), endpoints).await;
            }
            Err(error) => tracing::error!(%error, "could not find whom to tell"),
        }
    }

    /// Forgets who never came back, at the start and then every day.
    pub async fn clear_out(self) {
        let mut days = interval(BETWEEN_CLEARINGS);

        loop {
            days.tick().await;

            match self.records().forget_old().await {
                Ok(forgotten) => tracing::info!(forgotten, "cleared out old pilots"),
                Err(error) => tracing::error!(%error, "could not clear out old pilots"),
            }
            match self.records().forget_accounts().await {
                Ok(forgotten) => tracing::info!(forgotten, "cleared out old accounts"),
                Err(error) => tracing::error!(%error, "could not clear out old accounts"),
            }
            if let Err(error) = self.records().keep_copy().await {
                tracing::error!(%error, "could not copy the records");
            }
        }
    }

    /// Tells everybody that the server stops, and the fights to keep what was flown.
    pub fn close(&self) {
        self.0.is_closed.send_replace(true);
        self.hall().lines.values().for_each(|line| line.direct(Directive::Close(ToPilot::Closing)));
    }

    /// Waits until the server stops.
    pub async fn closed(&self) {
        // It only fails without a lobby, and this is one
        let _ = self.0.is_closed.subscribe().wait_for(|is_closed| *is_closed).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn every_fight_has_the_arms_it_was_given() {
        let folder = std::env::temp_dir().join(format!("portfolio-lobby-{}", std::process::id()));
        let records = Records::open(&folder.join(crate::records::FILE)).unwrap();
        let notices = Notices::new(&records, |_| true).unwrap();
        let arms = crate::arms::read(Some(r#"{ "gun": { "damage": 20 } }"#), None).unwrap();
        assert_ne!(arms, Arms::default());

        let lobby = Lobby::new(records, Guard::new(""), notices).with_arms(arms.clone());
        assert_eq!(lobby.new_fight(Battle::Bvr, Sky::Day, Default::default()).arms(), &arms);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
