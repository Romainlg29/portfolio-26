//! Rooms: where pilots gather for a fight among many. A public one is listed for all, and
//! begins by itself. A private one is only for those who have its code, and begins when
//! whoever opened it says so. Bots take the seats that are left.
use crate::records::{Pilot, PilotId};
use combat::battle::Battle;
use combat::bot::Skill;
use combat::fight::{Entrant, MOST_JETS};
use combat::loadout::Loadout;
use combat::sky::Sky;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Duration;
use tokio::time::Instant;

/// How long a public room waits for others after the first.
const WAITS_FOR: Duration = Duration::from_secs(45);
/// How long a full one gives its pilots to see who is there.
const FULL_WAITS_FOR: Duration = Duration::from_secs(5);
/// One nobody begins is closed after this, as its pilots have forgotten it.
const KEPT_FOR: Duration = Duration::from_secs(60 * 60);
const FEWEST_JETS: usize = 2;
const TEAMS: usize = 2;

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Format {
    #[default]
    FreeForAll,
    /// Two of them, as large as each other
    Teams,
}

/// What whoever opens a room chooses.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Terms {
    pub is_public: bool,
    #[serde(default)]
    pub format: Format,
    #[serde(default)]
    pub battle: Battle,
    #[serde(default)]
    pub sky: Sky,
    /// How many jets, bots too
    pub jets: usize,
    /// The bots'
    #[serde(default)]
    pub skill: Skill,
}

impl Terms {
    /// With a number of jets that such a fight can have.
    fn sound(self) -> Self {
        let jets = self.jets.clamp(FEWEST_JETS, MOST_JETS);
        let jets = if self.format == Format::Teams { jets.next_multiple_of(TEAMS) } else { jets };

        Self { jets, ..self }
    }

    fn team_size(&self) -> usize {
        self.jets / TEAMS
    }
}

struct Member {
    pilot: Pilot,
    loadout: Loadout,
    /// 0 or 1. Without teams it means nothing
    team: usize,
}

struct Room {
    terms: Terms,
    /// The first of them may begin it
    members: Vec<Member>,
    opened: Instant,
    /// None until somebody begins it
    starts: Option<Instant>,
}

/// One pilot of a room, as the others are told.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Seated {
    pub callsign: String,
    pub team: usize,
    pub is_you: bool,
}

/// A room as one of its pilots sees it.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomView {
    pub code: String,
    #[serde(flatten)]
    pub terms: Terms,
    pub members: Vec<Seated>,
    /// Whether it is for this pilot to begin it
    pub is_host: bool,
    pub starts_in_seconds: Option<u64>,
}

/// A public room as it is listed.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListedRoom {
    pub code: String,
    #[serde(flatten)]
    pub terms: Terms,
    pub pilots: usize,
    pub starts_in_seconds: Option<u64>,
}

/// The fight of a public room, as it is listed for whoever wants to watch.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListedFight {
    pub code: String,
    #[serde(flatten)]
    pub terms: Terms,
    /// Those that are not bots
    pub pilots: usize,
    /// For how long it has been on
    pub seconds: u64,
}

/// Who flies in a fight that begins: a pilot, or a bot where there is none.
pub struct Party {
    /// It is watched by the same code as the room had
    pub code: String,
    pub terms: Terms,
    pub seats: Vec<(Option<Pilot>, Entrant)>,
}

#[derive(Debug, Eq, PartialEq)]
pub enum RoomError {
    NoSuchRoom,
    Full,
}

impl Room {
    fn new(terms: Terms, now: Instant) -> Self {
        let starts = terms.is_public.then(|| now + WAITS_FOR);

        Self { terms: terms.sound(), members: Vec::new(), opened: now, starts }
    }

    fn is_full(&self) -> bool {
        self.members.len() >= self.terms.jets
    }

    fn in_team(&self, team: usize) -> usize {
        self.members.iter().filter(|member| member.team == team).count()
    }

    fn seat(&mut self, pilot: Pilot, loadout: Loadout, now: Instant) {
        let team = usize::from(self.in_team(1) < self.in_team(0));
        self.members.push(Member { pilot, loadout, team });

        if self.terms.is_public && self.is_full() {
            self.starts = self.starts.map(|starts| starts.min(now + FULL_WAITS_FOR));
        }
    }

    fn starts_in_seconds(&self, now: Instant) -> Option<u64> {
        self.starts.map(|starts| starts.saturating_duration_since(now).as_secs_f32().ceil() as u64)
    }

    fn into_party(self, code: String) -> Party {
        let Self { terms, mut members, .. } = self;
        let team_of = |seat: usize| match terms.format {
            Format::FreeForAll => seat,
            Format::Teams => seat / terms.team_size(),
        };
        let seats = (0..terms.jets)
            .map(|seat| {
                let team = team_of(seat);
                let is_for = |member: &Member| terms.format == Format::FreeForAll || member.team == team;

                match members.iter().position(is_for) {
                    Some(index) => {
                        let Member { pilot, loadout, .. } = members.remove(index);

                        (Some(pilot), Entrant { loadout, team })
                    }
                    None => (None, Entrant { loadout: Loadout::default(), team }),
                }
            })
            .collect();

        Party { code, terms, seats }
    }
}

/// All that have not begun yet, by their codes.
#[derive(Default)]
pub struct Rooms(HashMap<String, Room>);

impl Rooms {
    pub fn has(&self, code: &str) -> bool {
        self.0.contains_key(code)
    }

    pub fn open(&mut self, code: String, terms: Terms, pilot: Pilot, loadout: Loadout, now: Instant) {
        let mut room = Room::new(terms, now);
        room.seat(pilot, loadout, now);
        self.0.insert(code, room);
    }

    pub fn enter(
        &mut self,
        code: &str,
        pilot: Pilot,
        loadout: Loadout,
        now: Instant,
    ) -> Result<(), RoomError> {
        let room = self.0.get_mut(code).ok_or(RoomError::NoSuchRoom)?;

        if room.is_full() {
            return Err(RoomError::Full);
        }

        room.seat(pilot, loadout, now);

        Ok(())
    }

    /// Where the pilot is.
    pub fn code_of(&self, pilot: PilotId) -> Option<&str> {
        let is_in = |room: &Room| room.members.iter().any(|member| member.pilot.id == pilot);

        self.0.iter().find(|(_, room)| is_in(room)).map(|(code, _)| code.as_str())
    }

    /// Returns the code of the room that others are left in. An empty one is no more.
    pub fn leave(&mut self, pilot: PilotId) -> Option<String> {
        let code = self.code_of(pilot)?.to_owned();
        let room = self.0.get_mut(&code)?;
        room.members.retain(|member| member.pilot.id != pilot);

        if room.members.is_empty() {
            self.0.remove(&code);

            return None;
        }

        Some(code)
    }

    /// Goes over to a team, if there is a seat left in it. Returns the room's code.
    pub fn choose_team(&mut self, pilot: PilotId, team: usize) -> Option<String> {
        let code = self.code_of(pilot)?.to_owned();
        let room = self.0.get_mut(&code)?;

        if team < TEAMS && room.in_team(team) < room.terms.team_size() {
            room.members
                .iter_mut()
                .filter(|member| member.pilot.id == pilot)
                .for_each(|member| member.team = team);
        }

        Some(code)
    }

    /// Only the first pilot of a room can.
    pub fn begin(&mut self, pilot: PilotId, now: Instant) {
        self.0
            .values_mut()
            .filter(|room| room.members.first().is_some_and(|member| member.pilot.id == pilot))
            .for_each(|room| room.starts = Some(now));
    }

    /// Takes out those that begin now.
    pub fn take_due(&mut self, now: Instant) -> Vec<Party> {
        let is_due = |room: &Room| room.starts.is_some_and(|starts| starts <= now);

        self.0.extract_if(|_, room| is_due(room)).map(|(code, room)| room.into_party(code)).collect()
    }

    /// Takes out those that nobody began for too long, and returns who was in them.
    pub fn take_forgotten(&mut self, now: Instant) -> Vec<PilotId> {
        self.0
            .extract_if(|_, room| now.duration_since(room.opened) > KEPT_FOR)
            .flat_map(|(_, room)| room.members)
            .map(|member| member.pilot.id)
            .collect()
    }

    /// What each pilot of a room is told of it.
    pub fn views(&self, code: &str, now: Instant) -> Vec<(PilotId, RoomView)> {
        let Some(room) = self.0.get(code) else { return Vec::new() };
        let seated = |you: PilotId| {
            let seat = |member: &Member| Seated {
                callsign: member.pilot.callsign.clone(),
                team: member.team,
                is_you: member.pilot.id == you,
            };

            room.members.iter().map(seat).collect()
        };

        room.members
            .iter()
            .enumerate()
            .map(|(index, member)| {
                let view = RoomView {
                    code: code.to_owned(),
                    terms: room.terms,
                    members: seated(member.pilot.id),
                    is_host: index == 0,
                    starts_in_seconds: room.starts_in_seconds(now),
                };

                (member.pilot.id, view)
            })
            .collect()
    }

    /// The public ones with a seat left, those that begin soonest first.
    pub fn listed(&self, now: Instant) -> Vec<ListedRoom> {
        let mut rooms: Vec<_> = self
            .0
            .iter()
            .filter(|(_, room)| room.terms.is_public && !room.is_full())
            .map(|(code, room)| ListedRoom {
                code: code.clone(),
                terms: room.terms,
                pilots: room.members.len(),
                starts_in_seconds: room.starts_in_seconds(now),
            })
            .collect();
        rooms.sort_by(|one, two| (one.starts_in_seconds, &one.code).cmp(&(two.starts_in_seconds, &two.code)));

        rooms
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::queue::tests::ticket;

    const PRIVATE: Terms = Terms {
        is_public: false,
        format: Format::FreeForAll,
        battle: Battle::Dogfight,
        sky: Sky::Day,
        jets: 6,
        skill: Skill::Rookie,
    };
    const PUBLIC: Terms = Terms { is_public: true, ..PRIVATE };

    fn pilot(id: PilotId) -> Pilot {
        ticket(id, 1500.0, Instant::now()).pilot
    }

    fn opened(terms: Terms, now: Instant) -> Rooms {
        let mut rooms = Rooms::default();
        rooms.open("ROOM".into(), terms, pilot(1), Loadout::default(), now);

        rooms
    }

    fn enter(rooms: &mut Rooms, id: PilotId, now: Instant) -> Result<(), RoomError> {
        rooms.enter("ROOM", pilot(id), Loadout::default(), now)
    }

    fn seats(party: &Party) -> Vec<(Option<PilotId>, usize)> {
        party.seats.iter().map(|(pilot, seat)| (pilot.as_ref().map(|pilot| pilot.id), seat.team)).collect()
    }

    #[test]
    fn a_private_room_waits_for_its_host_and_is_not_listed() {
        let now = Instant::now();
        let mut rooms = opened(PRIVATE, now);
        enter(&mut rooms, 2, now).unwrap();
        assert!(rooms.listed(now).is_empty());

        rooms.begin(2, now);
        assert!(rooms.take_due(now + WAITS_FOR * 3).is_empty(), "it is not theirs to begin");
        rooms.begin(1, now);
        let party = rooms.take_due(now).pop().unwrap();
        assert_eq!(seats(&party), [(Some(1), 0), (Some(2), 1), (None, 2), (None, 3), (None, 4), (None, 5)]);
        assert!(!rooms.has("ROOM"));
    }

    #[test]
    fn a_public_room_begins_by_itself_and_sooner_once_it_is_full() {
        let now = Instant::now();
        let mut rooms = opened(Terms { jets: 2, ..PUBLIC }, now);
        assert_eq!(rooms.listed(now)[0].pilots, 1);
        assert_eq!(rooms.listed(now)[0].starts_in_seconds, Some(45));
        enter(&mut rooms, 2, now).unwrap();
        assert!(rooms.listed(now).is_empty(), "there is no seat left");
        assert_eq!(enter(&mut rooms, 3, now), Err(RoomError::Full));
        assert!(rooms.take_due(now + Duration::from_secs(4)).is_empty());
        assert_eq!(rooms.take_due(now + FULL_WAITS_FOR).len(), 1);
    }

    #[test]
    fn teams_are_as_large_as_each_other() {
        let now = Instant::now();
        let mut rooms = opened(Terms { format: Format::Teams, jets: 3, ..PRIVATE }, now);
        enter(&mut rooms, 2, now).unwrap();
        enter(&mut rooms, 3, now).unwrap();
        let teams = |rooms: &Rooms| -> Vec<usize> {
            rooms.views("ROOM", now)[0].1.members.iter().map(|member| member.team).collect()
        };
        assert_eq!(teams(&rooms), [0, 1, 0]);

        rooms.choose_team(2, 0);
        assert_eq!(teams(&rooms), [0, 1, 0], "that one is full");
        rooms.choose_team(3, 1);
        rooms.choose_team(3, 9);
        assert_eq!(teams(&rooms), [0, 1, 1]);

        rooms.begin(1, now);
        let party = rooms.take_due(now).pop().unwrap();
        assert_eq!(seats(&party), [(Some(1), 0), (None, 0), (Some(2), 1), (Some(3), 1)]);
    }

    #[test]
    fn the_next_one_is_host_when_the_first_leaves() {
        let now = Instant::now();
        let mut rooms = opened(PRIVATE, now);
        enter(&mut rooms, 2, now).unwrap();
        assert_eq!(rooms.leave(1).as_deref(), Some("ROOM"));

        let views = rooms.views("ROOM", now);
        assert!(views.len() == 1 && views[0].0 == 2 && views[0].1.is_host && views[0].1.members[0].is_you);
        assert_eq!(rooms.leave(2), None);
        assert_eq!(enter(&mut rooms, 3, now), Err(RoomError::NoSuchRoom));
    }

    #[test]
    fn a_room_that_nobody_begins_is_closed() {
        let now = Instant::now();
        let mut rooms = opened(PRIVATE, now);
        assert!(rooms.take_forgotten(now + KEPT_FOR).is_empty());
        assert_eq!(rooms.take_forgotten(now + KEPT_FOR * 2), [1]);
        assert_eq!(rooms.code_of(1), None);
    }
}
