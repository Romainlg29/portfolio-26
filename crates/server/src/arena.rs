//! One fight as it runs: a task of its own that keeps the time, hands in what the
//! pilots do, and tells them what they see.
use crate::flights::Flown;
use crate::hands::Hands;
use crate::lobby::Lobby;
use crate::protocol::{Mode, Opponent, ToPilot};
use crate::rating::Score;
use crate::records::{Pilot, PilotId, RankedResult, RatingChange};
use combat::bot::Bot;
use combat::fight::{Fight, Outcome, Phase, STEP_SECONDS, STEPS_PER_SECOND, Side};
use combat::jet::Controls;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::pin::pin;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{mpsc, watch};
use tokio::time::{Instant, MissedTickBehavior, interval};

const STEPS_BETWEEN_VIEWS: u32 = 3;
/// A server that was held up for longer than this lets the time go.
const MOST_STEPS_AT_ONCE: u32 = 12;
/// How long the jet of a pilot whose line was cut flies on by itself.
const AWAY_FOR: Duration = Duration::from_secs(20);
const COMMANDS: usize = 256;

pub type FightId = u64;

/// To one pilot's page.
#[derive(Clone)]
pub struct Line {
    pub connection: u64,
    pub directives: mpsc::Sender<Directive>,
    /// Only the newest, for a page too slow for all of them
    pub views: Arc<watch::Sender<String>>,
}

/// What the rest of the server has for a pilot's session.
pub enum Directive {
    Say(ToPilot),
    /// Its pilot flies there from now on
    Seat(Seat),
    /// Nothing more is to come: the reason, if there is one to give
    Close(ToPilot),
}

impl Line {
    pub fn say(&self, message: ToPilot) {
        self.direct(Directive::Say(message));
    }

    pub fn direct(&self, directive: Directive) {
        // Whoever has fallen this far behind is about to be cut off, and finds the
        // fight again when they come back
        let _ = self.directives.try_send(directive);
    }
}

/// A pilot's place in a fight.
#[derive(Clone)]
pub struct Seat {
    pub fight: FightId,
    pub mode: Mode,
    side: Side,
    commands: mpsc::Sender<Command>,
}

pub enum Act {
    BeReady,
    Control(u32, Controls),
    SwitchWeapon,
    Launch,
    ReleaseDecoy,
    ReleaseChaff,
    SwitchRadar,
    PutOutFire,
    Lock(Option<[f32; 3]>),
    Select(u32),
    Leave,
}

enum Command {
    Attach(Side, Line),
    Detach(Side, u64),
    Vacate(Side),
    Act(Side, Act),
}

impl Seat {
    pub fn act(&self, act: Act) {
        self.send(Command::Act(self.side, act));
    }

    /// Goes on over another line.
    pub fn attach(&self, line: Line) {
        self.send(Command::Attach(self.side, line));
    }

    pub fn detach(&self, connection: u64) {
        self.send(Command::Detach(self.side, connection));
    }

    /// Goes to another fight, and hears nothing more of this one.
    pub fn vacate(&self) {
        self.send(Command::Vacate(self.side));
    }

    fn send(&self, command: Command) {
        // It is only full or closed when the fight has nothing more to do with it
        let _ = self.commands.try_send(command);
    }
}

pub enum Contender {
    Pilot { pilot: Pilot, line: Line },
    Bot { bot: Box<Bot>, callsign: String },
}

struct Player {
    contender: Contender,
    away_since: Option<Instant>,
    hands: Hands,
}

impl Player {
    fn line(&self) -> Option<&Line> {
        match (&self.contender, self.away_since) {
            (Contender::Pilot { line, .. }, None) => Some(line),
            _ => None,
        }
    }

    fn pilot_id(&self) -> Option<PilotId> {
        match &self.contender {
            Contender::Pilot { pilot, .. } => Some(pilot.id),
            Contender::Bot { .. } => None,
        }
    }

    fn as_opponent(&self) -> Opponent {
        match &self.contender {
            Contender::Pilot { pilot, .. } => {
                Opponent { callsign: pilot.callsign.clone(), rating: Some(pilot.rating.rating) }
            }
            Contender::Bot { callsign, .. } => Opponent { callsign: callsign.clone(), rating: None },
        }
    }
}

pub struct Arena {
    id: FightId,
    mode: Mode,
    fight: Fight,
    players: [Player; 2],
    commands: mpsc::Receiver<Command>,
    lobby: Lobby,
    /// Not if somebody gave up before it began
    has_flown: bool,
}

impl Arena {
    /// The fight, not yet running, and a seat for each side.
    pub fn new(
        id: FightId,
        mode: Mode,
        contenders: [Contender; 2],
        fight: Fight,
        lobby: Lobby,
    ) -> (Self, [Seat; 2]) {
        let (sender, commands) = mpsc::channel(COMMANDS);
        let players =
            contenders.map(|contender| Player { contender, away_since: None, hands: Hands::default() });
        let seats = Side::BOTH.map(|side| Seat { fight: id, mode, side, commands: sender.clone() });

        (Self { id, mode, fight, players, commands, lobby, has_flown: false }, seats)
    }

    pub async fn run(mut self) {
        // Also if something in here should panic, or both would be stuck in a fight
        // that is no more
        let _cleanup = Cleanup { lobby: self.lobby.clone(), fight: self.id, pilots: self.pilot_ids() };

        Side::BOTH.into_iter().for_each(|side| self.greet(side, false));
        let mut ticks = interval(Duration::from_secs_f32(STEP_SECONDS));
        ticks.set_missed_tick_behavior(MissedTickBehavior::Skip);
        let mut clock = Clock::new(Instant::now());
        let lobby = self.lobby.clone();
        let mut closed = pin!(lobby.closed());

        let outcome = loop {
            let goes_on = tokio::select! {
                () = &mut closed => false,
                Some(command) = self.commands.recv() => self.survives(|arena| arena.take(command)),
                _ = ticks.tick() => {
                    let steps = clock.steps_due(Instant::now());

                    self.survives(|arena| arena.go_on(steps))
                }
            };

            if !goes_on {
                return self.keep(None);
            }

            if let Some(outcome) = self.fight.outcome() {
                break outcome;
            }
        };

        self.tell_views();
        self.tell_events();
        self.finish(outcome).await;
    }

    fn pilot_ids(&self) -> Vec<PilotId> {
        self.players.iter().filter_map(Player::pilot_id).collect()
    }

    /// False if something in there panicked, which must not lose what was flown.
    fn survives(&mut self, act: impl FnOnce(&mut Self)) -> bool {
        catch_unwind(AssertUnwindSafe(|| act(self))).is_ok()
    }

    fn go_on(&mut self, steps: u32) {
        self.mind_the_absent();

        for _ in 0..steps {
            self.step();
        }
    }

    fn step(&mut self) {
        for (player, side) in self.players.iter_mut().zip(Side::BOTH) {
            match &mut player.contender {
                Contender::Bot { bot, .. } => bot.act(&mut self.fight),
                Contender::Pilot { .. } => {
                    if let Some((number, controls)) = player.hands.next() {
                        self.fight.control(side, number, controls);
                    }
                }
            }
        }

        self.has_flown |= matches!(self.fight.phase(), Phase::Live { .. });
        self.fight.step();
        self.tell_events();

        if self.fight.steps().is_multiple_of(STEPS_BETWEEN_VIEWS) {
            self.tell_views();
        }
    }

    fn take(&mut self, command: Command) {
        match command {
            Command::Attach(side, line) => {
                if let Contender::Pilot { line: old, .. } = &mut self.players[side as usize].contender {
                    *old = line;
                }

                self.players[side as usize].away_since = None;
                self.greet(side, true);
                self.tell_other(side, ToPilot::OpponentAway { is_away: false });
            }
            Command::Detach(side, connection) => {
                let player = &mut self.players[side as usize];

                // Not when the same pilot has already come back over another line
                if player.line().is_some_and(|line| line.connection == connection) {
                    player.away_since = Some(Instant::now());
                    player.hands.let_go();
                    self.fight.let_go(side);
                    self.tell_other(side, ToPilot::OpponentAway { is_away: true });
                }
            }
            Command::Vacate(side) => {
                self.players[side as usize].away_since = Some(Instant::now());
                self.fight.forfeit(side);
            }
            Command::Act(side, act) => match act {
                Act::BeReady => self.fight.be_ready(side),
                Act::Control(number, controls) => self.players[side as usize].hands.take(number, controls),
                Act::SwitchWeapon => self.fight.switch_weapon(side),
                Act::Launch => self.fight.launch(side),
                Act::ReleaseDecoy => self.fight.release_decoy(side),
                Act::ReleaseChaff => self.fight.release_chaff(side),
                Act::SwitchRadar => self.fight.switch_radar(side),
                Act::PutOutFire => self.fight.put_out_fire(side),
                Act::Lock(look) => self.fight.helmet_lock(side, look),
                Act::Select(target) => self.fight.select(side, target),
                Act::Leave => self.fight.forfeit(side),
            },
        }
    }

    /// Whoever stays away gives up. Of two, the one who went first.
    fn mind_the_absent(&mut self) {
        let gone = Side::BOTH
            .into_iter()
            .filter_map(|side| Some((self.players[side as usize].away_since?, side)))
            .min_by_key(|(since, _)| *since);

        if let Some((_, side)) = gone.filter(|(since, _)| since.elapsed() >= AWAY_FOR) {
            self.fight.forfeit(side);
        }
    }

    fn greet(&self, side: Side, is_resumed: bool) {
        let battle = self.fight.battle();

        if let Some(line) = self.players[side as usize].line() {
            line.say(ToPilot::Matched {
                fight: self.id,
                mode: self.mode,
                battle,
                side,
                opponent: self.players[side.other() as usize].as_opponent(),
                is_resumed,
                steps_per_second: STEPS_PER_SECOND,
                arena_meters: battle.terms().arena_meters,
            });
        }
    }

    fn tell_other(&self, side: Side, message: ToPilot) {
        if let Some(line) = self.players[side.other() as usize].line() {
            line.say(message);
        }
    }

    fn tell_views(&self) {
        for side in Side::BOTH {
            if let Some(line) = self.players[side as usize].line() {
                let view = ToPilot::View { fight: self.id, view: Box::new(self.fight.view(side)) };
                line.views.send_replace(view.to_json());
            }
        }
    }

    fn tell_events(&mut self) {
        for side in Side::BOTH {
            let events = self.fight.take_events(side);

            if let Some(line) = self.players[side as usize].line().filter(|_| !events.is_empty()) {
                line.say(ToPilot::Events { events });
            }
        }
    }

    async fn finish(self, outcome: Outcome) {
        let score = Score::of_first(outcome.winner);
        let changes = self.settle(outcome, score).await;
        // Before they hear of it, as the next thing they say may be that they want another
        self.lobby.close_fight(self.id, &self.pilot_ids());

        for (player, side) in self.players.iter().zip(Side::BOTH) {
            let score = if side == Side::One { score } else { score.reversed() };
            let rating = changes.map(|changes| changes[side as usize]);

            if let Some(line) = player.line() {
                line.say(ToPilot::Ended { score, ending: outcome.ending, rating });
            }
        }

        self.keep(Some(outcome));
    }

    /// Keeps what was flown, on a thread that may wait for a disk. Without an outcome the
    /// fight was cut short. Nobody waits for it, and nothing depends on it.
    fn keep(self, outcome: Option<Outcome>) {
        if !self.has_flown {
            return;
        }

        let Self { mode, fight, players, lobby, .. } = self;
        let flown = Flown {
            mode,
            pilots: players.each_ref().map(Player::pilot_id),
            callsigns: players.each_ref().map(|player| player.as_opponent().callsign),
            score: Score::of_first(outcome.and_then(|outcome| outcome.winner)),
            ending: outcome.map(|outcome| outcome.ending),
            seconds: fight.steps() / STEPS_PER_SECOND,
            is_uploaded: false,
        };

        tokio::task::spawn_blocking(move || {
            let Some(recording) = fight.recording() else { return };

            if let Err(error) = lobby.records().keep_flight(&flown, &recording) {
                tracing::error!(%error, "a flight was not kept");
            }
        });
    }

    async fn settle(&self, outcome: Outcome, score: Score) -> Option<[RatingChange; 2]> {
        let pilots = [self.players[0].pilot_id()?, self.players[1].pilot_id()?];
        let seconds = self.fight.steps() / STEPS_PER_SECOND;
        tracing::info!(mode = ?self.mode, ending = ?outcome.ending, seconds, "a fight is over");

        if self.mode != Mode::Ranked {
            return None;
        }

        let result = RankedResult { pilots, score, ending: outcome.ending, seconds };

        self.lobby
            .records()
            .settle(result)
            .await
            .inspect_err(|error| tracing::error!(%error, "a ranked fight was not counted"))
            .ok()
    }
}

/// Takes the fight out of the lobby once it is over, however that came about.
struct Cleanup {
    lobby: Lobby,
    fight: FightId,
    pilots: Vec<PilotId>,
}

impl Drop for Cleanup {
    fn drop(&mut self) {
        self.lobby.close_fight(self.fight, &self.pilots);
    }
}

/// How many steps a fight is behind the time.
struct Clock {
    since: Instant,
    steps: u32,
}

impl Clock {
    fn new(now: Instant) -> Self {
        Self { since: now, steps: 0 }
    }

    fn steps_due(&mut self, now: Instant) -> u32 {
        let wanted = (now.duration_since(self.since).as_secs_f64() * f64::from(STEPS_PER_SECOND)) as u32;
        let due = wanted.saturating_sub(self.steps);

        if due > MOST_STEPS_AT_ONCE {
            *self = Self::new(now);

            return MOST_STEPS_AT_ONCE;
        }

        self.steps = wanted;

        due
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_time_but_does_not_race_after_it() {
        let start = Instant::now();
        let mut clock = Clock::new(start);
        let after = |milliseconds| start + Duration::from_millis(milliseconds);

        let steps: u32 = (1..=100).map(|tick| clock.steps_due(after(tick * 17))).sum();
        assert_eq!(steps, 102, "1.7 seconds");
        assert_eq!(clock.steps_due(after(60_000)), MOST_STEPS_AT_ONCE);
        assert_eq!(clock.steps_due(after(60_017)), 1);
    }
}
