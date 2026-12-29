//! What travels between the server and a page, as JSON. The README lists it for whoever
//! writes the other end.
use crate::arena::FightId;
use crate::look::{Look, Paint};
use crate::rating::Score;
use crate::records::{Pilot, RatingChange};
use crate::rooms::{ListedFight, ListedRoom, RoomView, Terms};
use combat::battle::Battle;
use combat::bot::Skill;
use combat::fight::{Ending, Event, Side, Standing};
use combat::jet::Controls;
use combat::loadout::LoadoutRequest;
use combat::sky::Sky;
use combat::view::View;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum FromPilot {
    /// The first message. Without a token, or with one nobody knows, a new pilot is made
    Hello {
        token: Option<String>,
    },
    /// Draws another callsign
    Rename,
    /// How the pilot is seen by others from the next fight on
    Dress {
        paint: Paint,
    },
    /// Waits for a ranked opponent, also during a training fight
    Queue {
        /// A page from before there were two says none
        #[serde(default)]
        battle: Battle,
        loadout: Option<LoadoutRequest>,
    },
    /// Fights a bot
    Train {
        #[serde(default)]
        skill: Skill,
        #[serde(default)]
        battle: Battle,
        /// A page from before there were some says none
        #[serde(default)]
        sky: Sky,
        loadout: Option<LoadoutRequest>,
    },
    /// Opens a fight for a friend, who joins it by its code
    Host {
        #[serde(default)]
        battle: Battle,
        #[serde(default)]
        sky: Sky,
        loadout: Option<LoadoutRequest>,
    },
    Join {
        code: String,
        loadout: Option<LoadoutRequest>,
    },
    /// Opens a room for a fight among many, and is its first pilot
    OpenRoom {
        #[serde(flatten)]
        terms: Terms,
        loadout: Option<LoadoutRequest>,
    },
    /// Into the room with that code, public or private
    EnterRoom {
        code: String,
        loadout: Option<LoadoutRequest>,
    },
    /// Watches the fight that a room with that code has begun, and flies none of its jets
    WatchRoom {
        code: String,
    },
    /// Goes over to team 0 or 1
    ChooseTeam {
        team: usize,
    },
    /// Has the fight begin, from whoever is first in the room
    BeginRoom,
    /// Asks which public rooms there are
    ListRooms,
    /// Neither waits, hosts nor is in a room any more
    Cancel,
    /// Wants a notice at that push service's address when somebody looks for a fight
    Subscribe {
        endpoint: String,
        /// Without one it stays as it was
        frequency: Option<Frequency>,
    },
    Unsubscribe {
        endpoint: String,
    },
    /// The page can show the fight
    Ready,
    Controls {
        /// Counts up, and comes back as `acknowledged`
        number: u32,
        #[serde(flatten)]
        controls: Controls,
    },
    SwitchWeapon,
    Launch,
    ReleaseDecoy,
    ReleaseChaff,
    /// Has the radar fall silent, or send again
    SwitchRadar,
    /// Shuts down the engine that burns, and puts its fire out
    PutOutFire,
    /// Presses the helmet lock: takes what a sensor has where the head points, or drops it
    Lock {
        /// The head's direction along the world's axes. Without one, the nose's
        look: Option<[f32; 3]>,
    },
    /// Goes for another jet, by the number that its track has
    Select {
        id: u32,
    },
    /// Gives up the fight, or watches it no longer
    Leave,
    /// From a page that has nothing else to say, so that the line stays open
    Here,
}

/// How often a subscriber hears of somebody who looks for a fight, at most.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Frequency {
    EachTime,
    Hourly,
    Daily,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    /// The only one that changes a rating
    Ranked,
    Friendly,
    Training,
    /// Among many
    Room,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opponent {
    pub callsign: String,
    /// None for a bot
    pub rating: Option<f64>,
    /// None for a bot
    pub look: Option<Look>,
}

/// One of those in a fight among many.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub side: Side,
    /// The first jet of its team
    pub team: Side,
    pub is_bot: bool,
    pub callsign: String,
    /// None for a bot
    pub look: Option<Look>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Refusal {
    /// The first message was not a hello
    Unclear,
    /// The loadout has something where it does not fit
    BadLoadout,
    /// A fight is on: leave it first
    AlreadyFighting,
    NoSuchCode,
    /// There is no seat left in that room
    RoomFull,
    /// One visitor has asked for too much of it
    TooMany,
    /// The same pilot has come in elsewhere. This line is closed
    TakenOver,
    /// The account was signed out everywhere, or deleted. This line is closed
    SignedOut,
    /// Something is wrong here, not there
    Unavailable,
}

/// Whether the pilot has an account here, as far as their browser shows.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AccountState {
    /// This server has no accounts
    None,
    SignedOut,
    SignedIn,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ToPilot {
    Welcome {
        pilot: Pilot,
        /// Only for a new pilot. The page keeps it, and says it in its next hello
        token: Option<String>,
        /// What a browser asks for before it lets this server send it notices
        push_key: String,
        account: AccountState,
    },
    Subscribed {
        is_subscribed: bool,
        /// None without a subscription
        frequency: Option<Frequency>,
    },
    Renamed {
        callsign: String,
    },
    /// Every few seconds while it waits
    Queued {
        seconds: u64,
        pilots_waiting: usize,
    },
    Hosting {
        code: String,
    },
    Cancelled,
    /// The room that the pilot is in, whenever something about it changes
    Room {
        #[serde(flatten)]
        room: RoomView,
    },
    Rooms {
        rooms: Vec<ListedRoom>,
        /// Those that are on, to be watched
        fights: Vec<ListedFight>,
    },
    /// A fight begins, or goes on after the line was cut
    Matched {
        /// Comes back in each of its views
        fight: FightId,
        mode: Mode,
        battle: Battle,
        side: Side,
        opponent: Opponent,
        /// Among many: all of them
        #[serde(skip_serializing_if = "Vec::is_empty")]
        players: Vec<Player>,
        is_resumed: bool,
        /// Only for whoever watches: the code of the fight. `side` and `opponent` mean nothing
        #[serde(skip_serializing_if = "Option::is_none")]
        watching: Option<String>,
        steps_per_second: u32,
        arena_meters: f32,
    },
    View {
        fight: FightId,
        #[serde(flatten)]
        view: Box<View>,
    },
    Events {
        events: Vec<Event>,
    },
    OpponentAway {
        is_away: bool,
    },
    Ended {
        score: Score,
        ending: Ending,
        rating: Option<RatingChange>,
        /// Among many: how each has done
        #[serde(skip_serializing_if = "Vec::is_empty")]
        standings: Vec<Standing>,
        /// The code to watch it by, where the others fight on
        #[serde(skip_serializing_if = "Option::is_none")]
        goes_on: Option<String>,
    },
    Refused {
        reason: Refusal,
    },
    /// The server stops. A fight that was on does not count
    Closing,
}

impl ToPilot {
    pub fn to_json(&self) -> String {
        serde_json::to_string(self).expect("messages are plain data")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_a_page_sends() {
        let message = r#"{ "type": "controls", "number": 4, "pitch": 0.5, "roll": -1, "throttle": 1.1, "isFiring": true }"#;
        let Ok(FromPilot::Controls { number: 4, controls }) = serde_json::from_str(message) else {
            panic!("{:?}", serde_json::from_str::<FromPilot>(message));
        };
        assert!(controls.is_firing && controls.pitch == 0.5 && controls.yaw == 0.0);

        let queue = r#"{ "type": "queue", "loadout": { "assignment": { "bay-1": "gbu_small" }, "arePylonsFitted": true } }"#;
        assert!(matches!(serde_json::from_str(queue), Ok(FromPilot::Queue { loadout: Some(_), .. })));
        assert!(matches!(
            serde_json::from_str(r#"{ "type": "train" }"#),
            Ok(FromPilot::Train { skill: Skill::Rookie, .. })
        ));
        // A page from before every fight held fire still says whether it wants that
        assert!(matches!(
            serde_json::from_str(r#"{ "type": "host", "isFireHeld": false }"#),
            Ok(FromPilot::Host { .. })
        ));
        assert!(matches!(serde_json::from_str(r#"{ "type": "releaseChaff" }"#), Ok(FromPilot::ReleaseChaff)));
        assert!(matches!(serde_json::from_str(r#"{ "type": "switchRadar" }"#), Ok(FromPilot::SwitchRadar)));
        assert!(matches!(
            serde_json::from_str(r#"{ "type": "lock", "look": [0, 0.5, -1] }"#),
            Ok(FromPilot::Lock { look: Some([0.0, 0.5, -1.0]) })
        ));
        assert!(matches!(serde_json::from_str(r#"{ "type": "lock" }"#), Ok(FromPilot::Lock { look: None })));
    }

    #[test]
    fn whoever_names_no_battle_wants_a_dogfight() {
        let read = |message: &str| match serde_json::from_str(message) {
            Ok(
                FromPilot::Queue { battle, .. }
                | FromPilot::Train { battle, .. }
                | FromPilot::Host { battle, .. },
            ) => battle,
            other => panic!("{other:?}"),
        };

        for kind in ["queue", "train", "host"] {
            assert_eq!(read(&format!(r#"{{ "type": "{kind}" }}"#)), Battle::Dogfight);
            assert_eq!(read(&format!(r#"{{ "type": "{kind}", "battle": "bvr" }}"#)), Battle::Bvr);
            assert_eq!(read(&format!(r#"{{ "type": "{kind}", "battle": "guns" }}"#)), Battle::Guns);
        }
    }
}
