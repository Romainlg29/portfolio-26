//! One pilot's socket, from the first hello to the last word.
use crate::accounts::{self, session_of};
use crate::arena::{Act, Directive, Line, Seat};
use crate::guard::Pass;
use crate::lobby::Lobby;
use crate::look::Look;
use crate::protocol::{AccountState, Frequency, FromPilot, Refusal, ToPilot};
use crate::records::{Pilot, RecordsError, unix_seconds};
use crate::sentry::Danger;
use axum::extract::State;
use axum::extract::ws::{Message, Utf8Bytes, WebSocket, WebSocketUpgrade};
use axum::http::HeaderMap;
use axum::response::{IntoResponse, Response};
use combat::loadout::{Loadout, LoadoutRequest};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{mpsc, watch};
use tokio::time::{Instant, timeout, timeout_at};

/// How long somebody has to say hello, and a slow connection to take something in.
const SILENCE: Duration = Duration::from_secs(12);
/// A page out of sight may only say something once a minute.
const LONG_SILENCE: Duration = Duration::from_secs(90);
const LONGEST_MESSAGE: usize = 2048;
pub const LONGEST_TOKEN: usize = 64;
/// Messages a second. A page sends its controls sixty times at most.
const MOST_MESSAGES: u32 = 100;
/// Nothing that is merely late sends this many.
const FLOOD: u32 = 500;
/// Bytes. The usual 128 KB for each socket is far more than messages this short need.
const BUFFER: usize = 4096;
const DIRECTIVES: usize = 128;

pub async fn connect(State(lobby): State<Lobby>, headers: HeaderMap, upgrade: WebSocketUpgrade) -> Response {
    let pass = match lobby.guard().admit(&headers) {
        Ok(pass) => pass,
        Err(status) => return status.into_response(),
    };

    upgrade
        .max_message_size(LONGEST_MESSAGE)
        .max_frame_size(LONGEST_MESSAGE)
        .read_buffer_size(BUFFER)
        .write_buffer_size(0)
        .max_write_buffer_size(16 * BUFFER)
        .on_upgrade(move |socket| serve(socket, lobby, pass, headers))
}

/// False once there is nobody to hear it.
async fn send(socket: &mut WebSocket, text: String) -> bool {
    matches!(timeout(SILENCE, socket.send(Message::Text(text.into()))).await, Ok(Ok(())))
}

async fn say(socket: &mut WebSocket, message: &ToPilot) -> bool {
    send(socket, message.to_json()).await
}

enum Heard {
    Text(Utf8Bytes),
    /// Browsers and proxies ask now and then whether the line still holds
    Other,
    /// Hung up, cut off, silent for too long or far too loud
    Gone,
}

async fn hear(socket: &mut WebSocket, late: Instant) -> Heard {
    match timeout_at(late, socket.recv()).await {
        Ok(Some(Ok(Message::Text(text)))) => Heard::Text(text),
        Ok(Some(Ok(Message::Binary(_) | Message::Ping(_) | Message::Pong(_)))) => Heard::Other,
        _ => Heard::Gone,
    }
}

async fn serve(mut socket: WebSocket, lobby: Lobby, pass: Pass, headers: HeaderMap) {
    let Known { pilot, token, account } = match greet(&mut socket, &lobby, &pass, &headers).await {
        Ok(Some(known)) => known,
        Ok(None) => return,
        Err(reason) => {
            say(&mut socket, &ToPilot::Refused { reason }).await;
            return;
        }
    };

    let push_key = lobby.notices().public_key();

    if !say(&mut socket, &ToPilot::Welcome { pilot: pilot.clone(), token, push_key, account }).await {
        return;
    }

    let (directives, inbox) = mpsc::channel(DIRECTIVES);
    let (views, newest) = watch::channel(String::new());
    let line = Line { connection: lobby.next_number(), directives, views: Arc::new(views) };
    let connection = line.connection;
    let id = pilot.id;
    lobby.enter(id, line);
    Session { socket, lobby: lobby.clone(), pass, pilot, seat: None }.run(inbox, newest).await;
    lobby.leave(id, connection);
}

/// Who has said hello.
struct Known {
    pilot: Pilot,
    /// If they are new
    token: Option<String>,
    account: AccountState,
}

/// Who it is. Nothing for whoever hung up first.
async fn greet(
    socket: &mut WebSocket,
    lobby: &Lobby,
    pass: &Pass,
    headers: &HeaderMap,
) -> Result<Option<Known>, Refusal> {
    let text = match hear(socket, Instant::now() + SILENCE).await {
        Heard::Text(text) => text,
        Heard::Other => return Err(Refusal::Unclear),
        Heard::Gone => return Ok(None),
    };
    let Ok(FromPilot::Hello { token }) = serde_json::from_str(&text) else {
        return Err(Refusal::Unclear);
    };

    // Whoever is signed in is that pilot, whatever the browser was before
    if let Some(session) = signed_in(lobby, headers).await.map_err(unavailable)?
        && let Some(pilot) = lobby.records().find(session.pilot).await.map_err(unavailable)?
    {
        return Ok(Some(Known { pilot, token: None, account: AccountState::SignedIn }));
    }

    let account = if lobby.accounts().is_some() { AccountState::SignedOut } else { AccountState::None };

    if let Some(token) = token.filter(|token| token.len() <= LONGEST_TOKEN)
        && let Some(pilot) = lobby.records().recognize(&token).await.map_err(unavailable)?
    {
        return Ok(Some(Known { pilot, token: None, account }));
    }

    if !pass.may_enlist() {
        return Err(Refusal::TooMany);
    }

    let (pilot, token) = lobby.records().enlist().await.map_err(unavailable)?;

    Ok(Some(Known { pilot, token: Some(token), account }))
}

async fn signed_in(lobby: &Lobby, headers: &HeaderMap) -> Result<Option<accounts::Session>, RecordsError> {
    match lobby.accounts() {
        Some(_) => session_of(lobby.records(), headers).await,
        None => Ok(None),
    }
}

fn unavailable(error: RecordsError) -> Refusal {
    tracing::error!(%error);

    Refusal::Unavailable
}

fn read_loadout(request: Option<LoadoutRequest>) -> Result<Loadout, Refusal> {
    request
        .map_or_else(|| Ok(Loadout::default()), |request| request.try_into().map_err(|_| Refusal::BadLoadout))
}

struct Session {
    socket: WebSocket,
    lobby: Lobby,
    pass: Pass,
    pilot: Pilot,
    seat: Option<Seat>,
}

impl Session {
    async fn run(mut self, mut inbox: mpsc::Receiver<Directive>, mut newest: watch::Receiver<String>) {
        let mut second = Instant::now();
        let mut count = 0;
        // Not counted anew with every message that goes out, or one that has gone
        // would never be noticed
        let mut late = Instant::now() + LONG_SILENCE;

        loop {
            let is_open = tokio::select! {
                // What has happened comes before what is seen after it
                biased;
                directive = inbox.recv() => match directive {
                    Some(directive) => self.follow(directive, &mut newest).await,
                    None => false,
                },
                Ok(()) = newest.changed() => self.show(&mut newest).await,
                heard = hear(&mut self.socket, late) => {
                    let now = Instant::now();
                    late = now + LONG_SILENCE;

                    if now.duration_since(second) > Duration::from_secs(1) {
                        (second, count) = (now, 0);
                    }

                    count += 1;

                    match heard {
                        Heard::Gone => false,
                        _ if count > FLOOD => {
                            self.lobby.sentry().saw(Danger::Flooding, self.pass.address, unix_seconds());

                            false
                        }
                        Heard::Text(text) if count <= MOST_MESSAGES => self.listen(&text).await,
                        _ => true,
                    }
                }
            };

            if !is_open {
                return;
            }
        }
    }

    async fn show(&mut self, newest: &mut watch::Receiver<String>) -> bool {
        let view = newest.borrow_and_update().clone();

        send(&mut self.socket, view).await
    }

    async fn follow(&mut self, directive: Directive, newest: &mut watch::Receiver<String>) -> bool {
        match directive {
            Directive::Seat(seat) => {
                self.seat = Some(seat);
                // The last of the fight before has no place in this one
                newest.mark_unchanged();

                true
            }
            Directive::Say(message) => {
                // The last view goes before the end, not after it
                if matches!(message, ToPilot::Ended { .. })
                    && newest.has_changed().unwrap_or(false)
                    && !self.show(newest).await
                {
                    return false;
                }

                say(&mut self.socket, &message).await
            }
            Directive::Close(message) => {
                say(&mut self.socket, &message).await;

                false
            }
        }
    }

    async fn listen(&mut self, text: &str) -> bool {
        // An older page may say what this server does not know
        let Ok(message) = serde_json::from_str(text) else { return true };

        match self.answer(message).await {
            Ok(None) => true,
            Ok(Some(answer)) => say(&mut self.socket, &answer).await,
            Err(reason) => say(&mut self.socket, &ToPilot::Refused { reason }).await,
        }
    }

    async fn answer(&mut self, message: FromPilot) -> Result<Option<ToPilot>, Refusal> {
        match message {
            FromPilot::Hello { .. } | FromPilot::Here => {}
            FromPilot::Dress { paint } => {
                let rank = self.lobby.records().rank_of(self.pilot.id).await.map_err(unavailable)?;

                self.pilot.look = Look::earned(paint, rank);
            }
            FromPilot::Rename => {
                if !self.pass.may_enlist() {
                    return Err(Refusal::TooMany);
                }

                let renamed = self.lobby.records().rename(self.pilot.id).await.map_err(unavailable)?;
                self.pilot = Pilot { look: self.pilot.look, ..renamed };

                return Ok(Some(ToPilot::Renamed { callsign: self.pilot.callsign.clone() }));
            }
            FromPilot::Queue { battle, loadout } => {
                let loadout = read_loadout(loadout)?;
                let pilot = self.as_of_now().await?;
                self.lobby.queue(pilot, loadout, battle, self.pass.address)?;
            }
            FromPilot::Train { skill, battle, sky, loadout } => {
                self.lobby.train(self.pilot.clone(), read_loadout(loadout)?, battle, sky, skill)?;
            }
            FromPilot::Host { battle, sky, loadout } => {
                let loadout = read_loadout(loadout)?;
                let pilot = self.as_of_now().await?;
                let code = self.lobby.host(pilot, loadout, battle, sky)?;

                return Ok(Some(ToPilot::Hosting { code }));
            }
            FromPilot::Join { code, loadout } => {
                let loadout = read_loadout(loadout)?;
                let pilot = self.as_of_now().await?;
                self.lobby.join(&code, pilot, loadout)?;
            }
            FromPilot::OpenRoom { terms, loadout } => {
                let loadout = read_loadout(loadout)?;
                let pilot = self.as_of_now().await?;
                self.lobby.open_room(pilot, loadout, terms)?;
            }
            FromPilot::EnterRoom { code, loadout } => {
                let loadout = read_loadout(loadout)?;
                let pilot = self.as_of_now().await?;
                self.lobby.enter_room(&code, pilot, loadout)?;
            }
            FromPilot::WatchRoom { code } => self.lobby.watch_room(&code, self.pilot.id)?,
            FromPilot::ChooseTeam { team } => self.lobby.choose_team(self.pilot.id, team),
            FromPilot::BeginRoom => self.lobby.begin_room(self.pilot.id),
            FromPilot::ListRooms => {
                return Ok(Some(self.lobby.list_rooms()));
            }
            FromPilot::Cancel => {
                self.lobby.cancel(self.pilot.id);

                return Ok(Some(ToPilot::Cancelled));
            }
            FromPilot::Subscribe { endpoint, frequency } => {
                let frequency = self.subscribe(endpoint, frequency).await;

                return Ok(Some(ToPilot::Subscribed { is_subscribed: frequency.is_some(), frequency }));
            }
            FromPilot::Unsubscribe { endpoint } => {
                self.lobby.records().unsubscribe(endpoint).await.map_err(unavailable)?;

                return Ok(Some(ToPilot::Subscribed { is_subscribed: false, frequency: None }));
            }
            FromPilot::Ready => self.act(Act::BeReady),
            FromPilot::Controls { number, controls } => self.act(Act::Control(number, controls)),
            FromPilot::SwitchWeapon => self.act(Act::SwitchWeapon),
            FromPilot::Launch => self.act(Act::Launch),
            FromPilot::ReleaseDecoy => self.act(Act::ReleaseDecoy),
            FromPilot::ReleaseChaff => self.act(Act::ReleaseChaff),
            FromPilot::SwitchRadar => self.act(Act::SwitchRadar),
            FromPilot::PutOutFire => self.act(Act::PutOutFire),
            FromPilot::Lock { look } => self.act(Act::Lock(look)),
            FromPilot::Select { id } => self.act(Act::Select(id)),
            FromPilot::Leave => {
                if !self.lobby.stop_watching(self.pilot.id) {
                    self.act(Act::Leave);
                }
            }
        }

        Ok(None)
    }

    /// Never a refusal, as that would take a page out of the queue it is in.
    async fn subscribe(&mut self, endpoint: String, frequency: Option<Frequency>) -> Option<Frequency> {
        if !self.lobby.notices().accepts(&endpoint) || !self.pass.may_subscribe() {
            return None;
        }

        self.lobby.records().subscribe(self.pilot.id, endpoint, frequency).await.unwrap_or_else(|error| {
            tracing::error!(%error);

            None
        })
    }

    fn act(&self, act: Act) {
        if let Some(seat) = &self.seat {
            seat.act(act);
        }
    }

    /// The pilot with the rating that the last fight left them.
    async fn as_of_now(&mut self) -> Result<Pilot, Refusal> {
        let found = self.lobby.records().find(self.pilot.id).await.map_err(unavailable)?;
        self.pilot = Pilot { look: self.pilot.look, ..found.ok_or(Refusal::Unavailable)? };

        Ok(self.pilot.clone())
    }
}
