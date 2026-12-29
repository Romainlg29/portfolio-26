//! Pilots over real sockets, against a server that only lacks a disk.
use combat::bot::{Bot, Skill};
use combat::fight::{Fight, Side};
use combat::recording::Recording;
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use server::api;
use server::guard::Guard;
use server::lobby::Lobby;
use server::notices::Notices;
use server::records::Records;
use server::sentry::Danger;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async};

const PATIENCE: Duration = Duration::from_secs(12);

struct Server {
    address: SocketAddr,
    folder: PathBuf,
    lobby: Lobby,
}

impl Server {
    async fn start() -> Self {
        static FOLDERS: AtomicU32 = AtomicU32::new(0);
        let number = FOLDERS.fetch_add(1, Ordering::Relaxed);
        let folder = std::env::temp_dir().join(format!("portfolio-play-{}-{number}", std::process::id()));
        let records = Records::open(&folder.join("portfolio.db")).unwrap();
        // The push service of these tests is one of their own
        let notices = Notices::new(&records, |_| true).unwrap();
        let lobby = Lobby::new(records, Guard::new("https://site.example"), notices);
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let router = api::router(lobby.clone());
        tokio::spawn(async { axum::serve(listener, router).await });
        tokio::spawn(lobby.clone().make_matches());
        tokio::spawn(lobby.clone().tell_of_searches());

        Self { address, folder, lobby }
    }

    async fn join(&self, token: Option<&str>) -> Pilot {
        self.join_from("10.0.0.1", token).await
    }

    /// As the proxy says where somebody is. An address from inside is nobody's.
    async fn join_from(&self, address: &str, token: Option<&str>) -> Pilot {
        let mut request = format!("ws://{}/v1/play", self.address).into_client_request().unwrap();
        request.headers_mut().insert("x-forwarded-for", address.parse().unwrap());
        let (socket, _) = connect_async(request).await.unwrap();
        let mut pilot = Pilot { socket, id: 0, token: String::new() };
        pilot.say(json!({ "type": "hello", "token": token })).await;
        let welcome = pilot.hear("welcome").await;
        pilot.id = welcome["pilot"]["id"].as_i64().unwrap();
        pilot.token = welcome["token"].as_str().or(token).unwrap().into();

        pilot
    }

    /// The head and the body of the answer. `request` is its first line without the
    /// version, and `headers` more of them, each with its line's end.
    async fn ask(&self, request: &str, headers: &str, body: &[u8]) -> (String, Vec<u8>) {
        let mut stream = TcpStream::connect(self.address).await.unwrap();
        let head = format!(
            "{request} HTTP/1.1\r\nHost: combat\r\nConnection: close\r\nContent-Length: {}\r\n{headers}\r\n",
            body.len()
        );
        stream.write_all(head.as_bytes()).await.unwrap();
        stream.write_all(body).await.unwrap();
        let mut answer = Vec::new();
        stream.read_to_end(&mut answer).await.unwrap();
        let end = answer.windows(4).position(|bytes| bytes == b"\r\n\r\n").unwrap();

        (String::from_utf8(answer[..end].to_vec()).unwrap(), answer[end + 4..].to_vec())
    }

    async fn get(&self, path: &str) -> String {
        let (head, body) = self.ask(&format!("GET {path}"), "Origin: https://site.example\r\n", b"").await;

        format!("{head}\r\n\r\n{}", String::from_utf8(body).unwrap())
    }

    /// The status, and what is said with it.
    async fn upload(&self, token: &str, opponent: &str, body: &[u8]) -> (u16, Vec<u8>) {
        let headers = format!("Origin: https://site.example\r\nAuthorization: Bearer {token}\r\n");
        let (head, body) = self.ask(&format!("POST /v1/flights?opponent={opponent}"), &headers, body).await;
        assert!(head.contains("access-control-allow-origin: https://site.example"), "{head}");

        (head.split(' ').nth(1).unwrap().parse().unwrap(), body)
    }

    /// The head and the body of the answer to one who says who they are.
    async fn ask_as(&self, token: &str, request: &str) -> (String, Vec<u8>) {
        let headers = format!("Origin: https://site.example\r\nAuthorization: Bearer {token}\r\n");

        self.ask(request, &headers, b"").await
    }

    /// What a pilot is given to begin a lesson with, as if that had been a minute ago.
    async fn attempt_for(&self, token: &str) -> String {
        let (head, body) = self.ask_as(token, "POST /v1/attempts").await;
        assert!(head.starts_with("HTTP/1.1 201") && head.contains("no-store"), "{head}");
        let records = rusqlite::Connection::open(self.folder.join("portfolio.db")).unwrap();
        records.execute("UPDATE attempts SET given_at = given_at - 60", []).unwrap();

        serde_json::from_slice::<Value>(&body).unwrap()["id"].as_str().unwrap().into()
    }

    /// The flights of a pilot, once there are any: they are kept after the last word.
    async fn flights_of(&self, pilot: &Pilot) -> Value {
        let wait = async {
            loop {
                let request = format!("GET /v1/pilots/{}/flights", pilot.id);
                let flights: Value =
                    serde_json::from_slice(&self.ask_as(&pilot.token, &request).await.1).unwrap();

                if flights != json!([]) {
                    return flights;
                }

                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        };

        tokio::time::timeout(PATIENCE, wait).await.expect("no flight was kept")
    }

    async fn read(&self, path: &str) -> Value {
        let answer = self.get(path).await;
        let (head, body) = answer.split_once("\r\n\r\n").unwrap();
        assert!(head.starts_with("HTTP/1.1 200"), "{head}");

        serde_json::from_str(body).unwrap()
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}

struct Pilot {
    socket: WebSocketStream<MaybeTlsStream<TcpStream>>,
    id: i64,
    token: String,
}

impl Pilot {
    async fn say(&mut self, message: Value) {
        self.socket.send(Message::text(message.to_string())).await.unwrap();
    }

    async fn next(&mut self) -> Option<Value> {
        let message = tokio::time::timeout(PATIENCE, self.socket.next()).await.expect("nothing was said");

        match message? {
            Ok(Message::Text(text)) => Some(serde_json::from_str(&text).unwrap()),
            _ => None,
        }
    }

    async fn hear_that(&mut self, what: &str, is_it: impl Fn(&Value) -> bool) -> Value {
        let wait = async {
            while let Some(message) = self.next().await {
                if is_it(&message) {
                    return message;
                }
            }

            panic!("hung up before {what}");
        };

        tokio::time::timeout(PATIENCE, wait).await.unwrap_or_else(|_| panic!("never heard {what}"))
    }

    async fn hear(&mut self, kind: &str) -> Value {
        self.hear_that(kind, |message| message["type"] == kind).await
    }

    async fn hear_phase(&mut self, phase: &str) -> Value {
        self.hear_that(phase, |message| message["phase"] == phase).await
    }
}

#[tokio::test]
async fn a_ranked_fight_from_the_queue_to_the_leaderboard() {
    let server = Server::start().await;
    let (mut one, mut two) = (server.join(None).await, server.join(None).await);
    one.say(json!({ "type": "queue" })).await;
    assert_eq!(one.hear("queued").await["pilotsWaiting"], 1);
    assert_eq!(
        server.read("/v1/status").await,
        json!({ "pilotsOnline": 2, "pilotsWaiting": 1, "pilotsFighting": 0 })
    );

    two.say(json!({ "type": "queue", "loadout": { "assignment": { "left-wing-1": "aam_short_range" } } }))
        .await;
    let matched = one.hear("matched").await;
    assert_eq!((&matched["mode"], &matched["side"]), (&json!("ranked"), &json!("one")));
    assert_eq!(matched["opponent"]["rating"], 1500.0);
    assert_eq!(two.hear("matched").await["fight"], matched["fight"]);

    one.say(json!({ "type": "ready" })).await;
    two.say(json!({ "type": "ready" })).await;
    one.hear_phase("live").await;
    one.say(json!({ "type": "controls", "number": 9, "pitch": 1, "roll": 0, "throttle": 1.1 })).await;
    let climbing = one
        .hear_that("a climb", |message| {
            message["you"]["acknowledged"] == 9 && message["you"]["loadFactor"].as_f64() > Some(5.0)
        })
        .await;
    assert_eq!(climbing["fight"], matched["fight"]);
    // The pylon under its wing gives the other one away
    assert_eq!(climbing["foe"]["seenBy"]["radar"], true, "{climbing}");
    assert_eq!(two.hear_phase("live").await["you"]["stores"], json!({ "left-wing-1": "aam_short_range" }));

    two.say(json!({ "type": "leave" })).await;
    let ended = one.hear("ended").await;
    assert_eq!((&ended["score"], &ended["ending"]), (&json!("won"), &json!("forfeited")));
    assert!(ended["rating"]["after"].as_f64() > ended["rating"]["before"].as_f64());
    assert_eq!(two.hear("ended").await["score"], "lost");

    let board = server.read("/v1/leaderboard").await;
    assert_eq!((&board[0]["id"], &board[1]["id"]), (&json!(one.id), &json!(two.id)));
    let profile = server.read(&format!("/v1/pilots/{}", two.id)).await;
    assert_eq!((&profile["losses"], &profile["recentFights"][0]["score"]), (&json!(1), &json!("lost")));
    assert!(server.get("/v1/pilots/999").await.starts_with("HTTP/1.1 404"));

    // And again, from the rating that it left
    one.say(json!({ "type": "queue" })).await;
    two.say(json!({ "type": "queue" })).await;
    assert_eq!(two.hear("matched").await["opponent"]["rating"], ended["rating"]["after"]);
}

#[tokio::test]
async fn trains_until_somebody_comes() {
    let server = Server::start().await;
    let (mut one, mut two) = (server.join(None).await, server.join(None).await);
    one.say(json!({ "type": "train", "skill": "ace" })).await;
    let training = one.hear("matched").await;
    assert_eq!((&training["mode"], &training["opponent"]["rating"]), (&json!("training"), &Value::Null));
    one.say(json!({ "type": "ready" })).await;
    one.hear_phase("live").await;

    one.say(json!({ "type": "train" })).await;
    assert_eq!(one.hear("refused").await["reason"], "alreadyFighting");

    one.say(json!({ "type": "queue" })).await;
    two.say(json!({ "type": "queue" })).await;
    let ranked = one.hear_that("the ranked fight", |message| message["type"] == "matched").await;
    assert_eq!(ranked["mode"], "ranked");

    // Nothing of the training comes after it
    for _ in 0..40 {
        let message = one.next().await.unwrap();
        assert_ne!(message["type"], "ended");
        assert!(message["type"] != "view" || message["fight"] == ranked["fight"], "{message}");
    }
}

#[tokio::test]
async fn a_friend_joins_by_the_code_and_nothing_is_at_stake() {
    let server = Server::start().await;
    let (mut host, mut guest) = (server.join(None).await, server.join(None).await);
    host.say(json!({ "type": "host" })).await;
    let code = host.hear("hosting").await["code"].as_str().unwrap().to_lowercase();

    host.say(json!({ "type": "join", "code": code })).await;
    assert_eq!(host.hear("refused").await["reason"], "noSuchCode", "nobody fights themselves");
    guest.say(json!({ "type": "join", "code": code })).await;
    assert_eq!(guest.hear("matched").await["mode"], "friendly");
    assert_eq!(host.hear("matched").await["mode"], "friendly");

    host.say(json!({ "type": "queue" })).await;
    assert_eq!(host.hear("refused").await["reason"], "alreadyFighting");
    guest.say(json!({ "type": "leave" })).await;
    let ended = host.hear("ended").await;
    assert_eq!((&ended["score"], &ended["rating"]), (&json!("won"), &Value::Null));
    assert_eq!(server.read("/v1/leaderboard").await, json!([]));

    guest.say(json!({ "type": "join", "code": code })).await;
    assert_eq!(guest.hear("refused").await["reason"], "noSuchCode", "it was good for once");
}

#[tokio::test]
async fn whoever_joins_by_the_code_gets_the_battle_and_the_sky_of_the_host() {
    let server = Server::start().await;
    let (mut host, mut guest) = (server.join(None).await, server.join(None).await);
    host.say(json!({ "type": "host", "battle": "bvr", "sky": "nightStorm" })).await;
    let code = host.hear("hosting").await["code"].clone();
    guest.say(json!({ "type": "join", "code": code })).await;

    for pilot in [&mut host, &mut guest] {
        let matched = pilot.hear("matched").await;
        assert_eq!((&matched["battle"], &matched["arenaMeters"]), (&json!("bvr"), &json!(120_000.0)));
        let view = pilot.hear("view").await;
        assert_eq!((&view["isFireHeld"], &view["sky"]), (&json!(false), &json!("nightStorm")));
        pilot.say(json!({ "type": "ready" })).await;
    }

    host.hear_phase("live").await;
    host.say(json!({ "type": "releaseChaff" })).await;
    let events = host.hear("events").await;
    assert_eq!(events["events"][0], json!({ "type": "chaffReleased", "by": "one" }), "{events}");
}

#[tokio::test]
async fn every_dogfight_holds_fire_until_the_merge() {
    let server = Server::start().await;
    let (mut host, mut guest) = (server.join(None).await, server.join(None).await);
    host.say(json!({ "type": "host" })).await;
    let code = host.hear("hosting").await["code"].clone();
    guest.say(json!({ "type": "join", "code": code })).await;

    for pilot in [&mut host, &mut guest] {
        assert_eq!(pilot.hear("view").await["isFireHeld"], true);
        pilot.say(json!({ "type": "leave" })).await;
        pilot.hear("ended").await;
    }

    host.say(json!({ "type": "queue" })).await;
    guest.say(json!({ "type": "queue" })).await;
    assert_eq!(host.hear("matched").await["mode"], "ranked");
    assert_eq!(host.hear("view").await["isFireHeld"], true);
}

#[tokio::test]
async fn comes_back_into_a_fight_after_the_line_was_cut() {
    let server = Server::start().await;
    let (mut one, mut two) = (server.join(None).await, server.join(None).await);
    one.say(json!({ "type": "queue" })).await;
    two.say(json!({ "type": "queue" })).await;
    let fight = one.hear("matched").await["fight"].clone();
    two.hear("matched").await;

    let (id, token) = (one.id, one.token.clone());
    drop(one);
    assert_eq!(two.hear("opponentAway").await["isAway"], true);
    let mut one = server.join(Some(&token)).await;
    assert_eq!(one.id, id);
    let matched = one.hear("matched").await;
    assert_eq!((&matched["fight"], &matched["isResumed"]), (&fight, &json!(true)));
    assert_eq!(two.hear("opponentAway").await["isAway"], false);
    one.hear("view").await;

    // The same pilot in another tab takes over
    let mut other_tab = server.join(Some(&token)).await;
    assert_eq!(one.hear("refused").await["reason"], "takenOver");
    assert!(one.next().await.is_none());
    other_tab.hear("view").await;
    other_tab.say(json!({ "type": "leave" })).await;
    assert_eq!(two.hear("ended").await["score"], "won");
}

#[tokio::test]
async fn whoever_stays_away_loses() {
    let server = Server::start().await;
    let (mut one, mut two) = (server.join(None).await, server.join(None).await);
    one.say(json!({ "type": "queue" })).await;
    two.say(json!({ "type": "queue" })).await;
    two.hear("matched").await;
    drop(one);

    let wait = async {
        loop {
            let message = two.next().await.unwrap();

            if message["type"] == "ended" {
                return message;
            }
        }
    };
    let ended = tokio::time::timeout(Duration::from_secs(30), wait).await.unwrap();
    assert_eq!((&ended["score"], &ended["ending"]), (&json!("won"), &json!("forfeited")));
}

#[tokio::test]
async fn two_in_one_home_fight_for_their_rating_a_few_times() {
    let server = Server::start().await;
    let mut one = server.join_from("203.0.113.7", None).await;
    let mut two = server.join_from("203.0.113.7", None).await;

    for mode in ["ranked", "ranked", "ranked", "friendly"] {
        one.say(json!({ "type": "queue" })).await;
        two.say(json!({ "type": "queue" })).await;
        assert_eq!(one.hear("matched").await["mode"], mode);

        two.hear("matched").await;
        two.say(json!({ "type": "leave" })).await;
        let ended = one.hear("ended").await;
        assert_eq!((&ended["score"], ended["rating"].is_null()), (&json!("won"), mode == "friendly"));
        two.hear("ended").await;
    }
}

#[tokio::test]
async fn turns_away_what_it_should() {
    let server = Server::start().await;
    let connect = async |origin: &str| {
        let mut request = format!("ws://{}/v1/play", server.address).into_client_request().unwrap();
        request.headers_mut().insert("origin", origin.parse().unwrap());

        connect_async(request).await.is_ok()
    };
    assert!(connect("https://site.example").await);
    assert!(!connect("https://elsewhere.example").await);
    assert!(server.get("/v1/status").await.contains("access-control-allow-origin: https://site.example"));
    assert!(server.get("/health").await.ends_with("airborne"));

    let mut pilot = server.join(None).await;
    pilot.say(json!({ "type": "queue", "loadout": { "assignment": { "bay-1": "fuel_tank" } } })).await;
    assert_eq!(pilot.hear("refused").await["reason"], "badLoadout");
    pilot.say(json!("nonsense")).await;
    pilot.say(json!({ "type": "launch" })).await;
    pilot.say(json!({ "type": "rename" })).await;
    assert!(pilot.hear("renamed").await["callsign"].is_string(), "none of that hung up on it");

    let (mut socket, _) = connect_async(format!("ws://{}/v1/play", server.address)).await.unwrap();
    socket.send(Message::text(json!({ "type": "launch" }).to_string())).await.unwrap();
    let answer = socket.next().await.unwrap().unwrap().into_text().unwrap();
    assert!(answer.contains("unclear"), "{answer}");
}

#[tokio::test]
async fn says_so_when_it_stops() {
    let server = Server::start().await;
    let mut pilot = server.join(None).await;
    // Until it is in, there is nobody to tell
    pilot.say(json!({ "type": "queue" })).await;
    pilot.hear("queued").await;
    server.lobby.close();
    pilot.hear("closing").await;
}

/// Takes one notice, and answers that its reader is there or gone.
async fn take_notice(service: &TcpListener, answer: &str) -> String {
    // Others hear of a search after 30 s
    let (mut stream, _) =
        tokio::time::timeout(4 * PATIENCE, service.accept()).await.expect("no notice came").unwrap();
    let mut notice = vec![0; 4096];
    let length = stream.read(&mut notice).await.unwrap();
    let answer = format!("HTTP/1.1 {answer}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    stream.write_all(answer.as_bytes()).await.unwrap();

    String::from_utf8(notice[..length].to_vec()).unwrap()
}

#[tokio::test]
async fn tells_who_subscribed_of_a_search() {
    let server = Server::start().await;
    let service = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = service.local_addr().unwrap();
    let endpoint = |name: &str| format!("http://{address}/{name}");
    let (mut seeker, mut reader) = (server.join(None).await, server.join(None).await);

    for (pilot, name) in [(&mut seeker, "seeker"), (&mut reader, "reader")] {
        pilot.say(json!({ "type": "subscribe", "endpoint": endpoint(name), "frequency": "eachTime" })).await;
        let answer = pilot.hear("subscribed").await;
        assert_eq!((&answer["isSubscribed"], &answer["frequency"]), (&json!(true), &json!("eachTime")));
    }

    drop(reader);
    seeker.say(json!({ "type": "queue" })).await;
    let notice = take_notice(&service, "410 Gone").await.to_lowercase();
    assert!(notice.starts_with("post /reader http/1.1"), "not to who searches: {notice}");
    assert!(notice.contains("authorization: vapid t=") && notice.contains("ttl: "), "{notice}");

    // Whoever is gone is forgotten, and who searches hears of the others
    tokio::time::sleep(Duration::from_millis(500)).await;
    let left = server.lobby.records().take_whom_to_tell(vec![]).await.unwrap();
    assert_eq!(left, [endpoint("seeker")]);

    seeker.say(json!({ "type": "unsubscribe", "endpoint": endpoint("seeker") })).await;
    assert_eq!(seeker.hear("subscribed").await["isSubscribed"], false);
}

#[tokio::test]
async fn a_fight_can_be_seen_again_by_both() {
    let server = Server::start().await;
    let (mut one, mut two) = (server.join(None).await, server.join(None).await);
    // Whoever waits longer gets side one
    one.say(json!({ "type": "queue" })).await;
    one.hear("queued").await;
    two.say(json!({ "type": "queue" })).await;
    let opponent = one.hear("matched").await["opponent"]["callsign"].clone();
    one.say(json!({ "type": "ready" })).await;
    two.say(json!({ "type": "ready" })).await;
    one.hear_phase("live").await;
    tokio::time::sleep(Duration::from_millis(500)).await;
    two.say(json!({ "type": "leave" })).await;
    one.hear("ended").await;

    let (of_one, of_two) = (server.flights_of(&one).await, server.flights_of(&two).await);
    assert_eq!((&of_one[0]["side"], &of_one[0]["score"]), (&json!("one"), &json!("won")));
    assert_eq!((&of_two[0]["side"], &of_two[0]["score"]), (&json!("two"), &json!("lost")));
    assert_eq!((&of_one[0]["mode"], &of_one[0]["ending"]), (&json!("ranked"), &json!("forfeited")));
    assert_eq!(of_one[0]["opponent"], opponent);
    assert!(of_one[0]["seconds"].as_u64() >= Some(4) && of_one[0]["endedAt"].as_i64() > Some(0));
    assert_eq!(of_one[0]["id"], of_two[0]["id"]);

    let path = format!("/v1/flights/{}", of_one[0]["id"]);
    let (head, bytes) = server.ask_as(&two.token, &format!("GET {path}")).await;
    assert!(head.starts_with("HTTP/1.1 200") && head.contains("application/octet-stream"), "{head}");
    assert!(head.contains("cache-control: no-store"), "{head}");
    let recording = Recording::read(&bytes).unwrap();
    assert!(recording.frames() > 0);
    assert_eq!(recording.header.winner, Some(Side::One));
    assert_eq!(recording.fly_again(|_| {}).unwrap().outcome().unwrap().winner, Some(Side::One));

    for unknown in ["999", "-1"] {
        assert!(server.get(&format!("/v1/flights/{unknown}")).await.starts_with("HTTP/1.1 404"));
    }
    assert!(server.get("/v1/flights/..%2Fportfolio.db").await.starts_with("HTTP/1.1 400"));

    // It is theirs until one of them shows it to everybody
    let stranger = server.join(None).await;
    let asks = async |token: &str, request: String| {
        let head = server.ask_as(token, &request).await.0;

        head.split(' ').nth(1).unwrap().parse::<u16>().unwrap()
    };
    assert_eq!(server.read(&format!("/v1/pilots/{}/flights", one.id)).await, json!([]));
    assert!(server.get(&path).await.starts_with("HTTP/1.1 404"));
    assert_eq!(asks(&stranger.token, format!("GET {path}")).await, 404);
    assert_eq!(asks(&stranger.token, format!("POST {path}/show")).await, 404);
    assert_eq!(asks("made up", format!("POST {path}/show")).await, 401);
    assert_eq!(server.read("/v1/gallery").await, json!([]));

    assert_eq!(asks(&one.token, format!("POST {path}/show")).await, 204);
    assert_eq!(server.ask(&format!("GET {path}"), "", b"").await.1, bytes);
    let shown = server.read("/v1/gallery").await;
    assert_eq!((&shown[0]["id"], &shown[0]["opponent"]), (&of_one[0]["id"], &opponent));
    assert_eq!((&shown[0]["isShared"], &shown[0]["pilot"]), (&json!(true), &of_two[0]["opponent"]));

    assert_eq!(asks(&two.token, format!("POST {path}/hide")).await, 204);
    assert!(server.get(&path).await.starts_with("HTTP/1.1 404"));
    assert_eq!(asks(&one.token, format!("POST {path}/show")).await, 403);
}

#[tokio::test]
async fn keeps_what_was_flown_when_it_stops() {
    let server = Server::start().await;
    let mut pilot = server.join(None).await;
    pilot.say(json!({ "type": "train" })).await;
    pilot.say(json!({ "type": "ready" })).await;
    pilot.hear_phase("live").await;
    tokio::time::sleep(Duration::from_millis(500)).await;
    server.lobby.close();
    pilot.hear("closing").await;

    let flights = server.flights_of(&pilot).await;
    assert_eq!((&flights[0]["mode"], &flights[0]["ending"]), (&json!("training"), &Value::Null));
    assert_eq!(
        (&flights[0]["score"], &flights[0]["opponent"]),
        (&json!("drawn"), &json!("Simulator, Rookie"))
    );
}

/// As a page flies it against its own bot, until the pilot gives up.
fn train_in_the_page() -> Fight {
    let mut fight = Fight::new(Default::default(), 5).recorded();
    let mut bot = Bot::new(Side::Two, Skill::Rookie, 5);
    fight.be_ready(Side::One);

    for _ in 0..600 {
        bot.act(&mut fight);
        fight.step();
    }

    fight.forfeit(Side::One);

    fight
}

#[tokio::test]
async fn takes_in_a_training_flight_from_a_page() {
    let server = Server::start().await;
    let pilot = server.join(None).await;
    let bytes = train_in_the_page().recording().unwrap();

    let (status, answer) =
        server.upload(&pilot.token, "%20Simulator,%0A%20Ace%20&paints=gold,aggressor", &bytes).await;
    assert_eq!(status, 201);
    let id = serde_json::from_slice::<Value>(&answer).unwrap()["id"].clone();
    let flights = server.flights_of(&pilot).await;
    assert_eq!((&flights[0]["id"], &flights[0]["opponent"]), (&id, &json!("Simulator, Ace")));
    assert_eq!((&flights[0]["mode"], &flights[0]["side"]), (&json!("training"), &json!("one")));
    assert_eq!((&flights[0]["score"], &flights[0]["seconds"]), (&json!("lost"), &json!(10)));
    assert_eq!(flights[0]["paints"], json!(["grey", "aggressor"]), "gold is still to be earned");
    assert_eq!(server.ask_as(&pilot.token, &format!("GET /v1/flights/{id}")).await.1, bytes);
    assert_eq!(server.read("/v1/leaderboard").await, json!([]), "it rates nobody");

    let empty = Fight::new(Default::default(), 5).recorded().recording().unwrap();
    assert_eq!(server.upload("made up", "Ace", &bytes).await.0, 401);
    assert_eq!(server.upload(&pilot.token, "Ace", b"garbage").await.0, 400);
    assert_eq!(server.upload(&pilot.token, "Ace", &empty).await.0, 400, "nothing was flown");
    assert_eq!(server.upload(&pilot.token, "Ace", &vec![0; 6 * 1024 * 1024 + 1]).await.0, 413);
    assert_eq!(server.flights_of(&pilot).await.as_array().unwrap().len(), 1);

    let authorization = format!("Authorization: Bearer {}\r\n", pilot.token);
    let elsewhere = format!("Origin: https://elsewhere.example\r\n{authorization}");
    assert!(server.ask("POST /v1/flights", &elsewhere, &bytes).await.0.starts_with("HTTP/1.1 403"));

    let preflight = "Origin: https://site.example\r\nAccess-Control-Request-Method: POST\r\n\
        Access-Control-Request-Headers: authorization,content-type\r\n";
    let (head, _) = server.ask("OPTIONS /v1/flights", preflight, b"").await;
    assert!(head.starts_with("HTTP/1.1 200") && head.contains("authorization,content-type"), "{head}");
}

#[tokio::test]
async fn an_opponent_is_seen_as_they_are_dressed() {
    let server = Server::start().await;
    let (mut one, mut two) = (server.join(None).await, server.join(None).await);
    let records = rusqlite::Connection::open(server.folder.join("portfolio.db")).unwrap();
    // Nine stars, of which the page says something else
    for lesson in ["gates", "hard-turn", "gun-pass"] {
        let order = "INSERT INTO lessons VALUES (?1, ?2, 3000, 3, 0)";
        records.execute(order, rusqlite::params![one.id, lesson]).unwrap();
    }
    one.say(json!({ "type": "dress", "paint": "ocean", "rank": "ace" })).await;
    // One that a later page may have is passed over, and so is none at all
    two.say(json!({ "type": "dress", "paint": "invisible", "rank": "ace" })).await;
    one.say(json!({ "type": "queue" })).await;
    two.say(json!({ "type": "queue" })).await;

    let plain = json!({ "paint": "grey", "rank": "cadet" });
    assert_eq!(one.hear("matched").await["opponent"]["look"], plain);
    let seen = two.hear("matched").await["opponent"]["look"].clone();
    assert_eq!(seen, json!({ "paint": "ocean", "rank": "wingman" }));
}

/// `dailies.rs` has the flights that do it.
#[tokio::test]
async fn takes_no_other_flight_for_the_task_of_a_day() {
    let server = Server::start().await;
    let pilot = server.join(None).await;
    let seconds = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
    let today = seconds / (24 * 60 * 60);
    let bytes = train_in_the_page().recording().unwrap();
    let send = async |day: u64, token: &str, attempt: &str, body: &[u8]| {
        let headers = format!("Origin: https://site.example\r\nAuthorization: Bearer {token}\r\n");
        let (head, _) = server.ask(&format!("POST /v1/daily/{day}?attempt={attempt}"), &headers, body).await;

        head.split(' ').nth(1).unwrap().to_owned()
    };

    let attempt = server.attempt_for(&pilot.token).await;
    assert_eq!(send(today, "made up", &attempt, &bytes).await, "401");
    assert_eq!(send(today, &pilot.token, "", &bytes).await, "403", "it was not begun with the server");
    assert_eq!(send(today, &pilot.token, &attempt, &bytes).await, "422", "a fight is no task");
    assert_eq!(send(today, &pilot.token, &attempt, &bytes).await, "403", "it is used up");
    assert_eq!(send(today, &pilot.token, "", b"garbage").await, "422");
    assert_eq!(send(today + 5, &pilot.token, "", &bytes).await, "410");
    assert_eq!(server.read(&format!("/v1/daily/{today}")).await, json!([]));
}

/// `school.rs` has the flights that do it.
#[tokio::test]
async fn tells_only_the_pilot_what_they_have_reached() {
    let server = Server::start().await;
    let pilot = server.join(None).await;
    let headers = |token: &str| format!("Origin: https://site.example\r\nAuthorization: Bearer {token}\r\n");
    let bytes = train_in_the_page().recording().unwrap();

    let (head, body) = server.ask("GET /v1/school", &headers(&pilot.token), b"").await;
    assert!(head.starts_with("HTTP/1.1 200") && head.contains("cache-control: no-store"), "{head}");
    assert_eq!(serde_json::from_slice::<Value>(&body).unwrap(), json!({ "lessons": {}, "daily": null }));
    let (head, _) = server.ask("GET /v1/school", &headers("made up"), b"").await;
    assert!(head.starts_with("HTTP/1.1 401"), "{head}");

    for (lesson, token, status) in
        [("gates", "made up", "401"), ("gates", &pilot.token, "403"), ("acrobatics", &pilot.token, "400")]
    {
        let (head, _) = server.ask(&format!("POST /v1/school/{lesson}"), &headers(token), &bytes).await;
        assert_eq!(head.split(' ').nth(1), Some(status), "{lesson}");
    }
}

/// What a pilot asks a room for.
fn room(is_public: bool, format: &str, jets: usize) -> Value {
    json!({ "type": "openRoom", "isPublic": is_public, "format": format, "jets": jets })
}

#[tokio::test]
async fn friends_fight_bots_together_in_a_private_room() {
    let server = Server::start().await;
    let (mut host, mut guest) = (server.join(None).await, server.join(None).await);
    host.say(room(false, "teams", 4)).await;
    let opened = host.hear("room").await;
    assert_eq!((&opened["isHost"], &opened["startsInSeconds"]), (&json!(true), &Value::Null));

    guest.say(json!({ "type": "listRooms" })).await;
    assert_eq!(guest.hear("rooms").await["rooms"], json!([]), "it is private");
    guest.say(json!({ "type": "enterRoom", "code": opened["code"] })).await;
    assert_eq!(guest.hear("room").await["members"].as_array().unwrap().len(), 2);
    host.hear("room").await;
    guest.say(json!({ "type": "chooseTeam", "team": 0 })).await;
    let chosen = host.hear("room").await;
    assert!(chosen["members"].as_array().unwrap().iter().all(|member| member["team"] == 0), "{chosen}");

    host.say(json!({ "type": "beginRoom" })).await;
    let matched = host.hear("matched").await;
    assert_eq!((&matched["mode"], &matched["side"]), (&json!("room"), &json!("one")));
    let players = matched["players"].as_array().unwrap();
    let teams: Vec<_> = players.iter().map(|player| player["team"].as_str().unwrap()).collect();
    assert_eq!(teams, ["one", "one", "three", "three"]);
    assert_eq!(players.iter().filter(|player| player["isBot"] == true).count(), 2);
    assert_eq!(guest.hear("matched").await["side"], "two");

    // The guest goes, and the host fights on
    guest.say(json!({ "type": "leave" })).await;
    let ended = guest.hear("ended").await;
    assert_eq!((&ended["score"], &ended["ending"]), (&json!("lost"), &json!("forfeited")));
    assert_eq!(ended["standings"].as_array().unwrap().len(), 4);
    guest.say(room(false, "freeForAll", 3)).await;
    guest.hear("room").await;

    host.say(json!({ "type": "ready" })).await;
    loop {
        let view = host.hear("view").await;

        if view["phase"] == "live" {
            assert_eq!(view["seconds"].as_f64().unwrap().round(), 600.0);
            break;
        }
    }
    host.say(json!({ "type": "leave" })).await;
    host.hear("ended").await;

    // Each finds it among their flights, to be seen again
    for (pilot, side) in [(&host, "one"), (&guest, "two")] {
        let flight = server.flights_of(pilot).await[0].clone();
        assert_eq!((&flight["mode"], &flight["side"]), (&json!("room"), &json!(side)));
        assert_eq!((&flight["score"], &flight["opponent"]), (&json!("lost"), &json!("3 others")));
        assert_eq!(flight["players"].as_array().unwrap().len(), 4);
        assert_eq!(flight["paints"].as_array().unwrap().len(), 4);
        let bytes = server.ask_as(&pilot.token, &format!("GET /v1/flights/{}", flight["id"])).await.1;
        assert_eq!(Recording::read(&bytes).unwrap().header.teams.len(), 4);
    }
}

#[tokio::test]
async fn anybody_finds_a_public_room_while_it_has_a_seat() {
    let server = Server::start().await;
    let mut pilots = [server.join(None).await, server.join(None).await, server.join(None).await];
    pilots[0].say(room(true, "freeForAll", 2)).await;
    let code = pilots[0].hear("room").await["code"].clone();

    pilots[1].say(json!({ "type": "listRooms" })).await;
    let listed = pilots[1].hear("rooms").await["rooms"][0].clone();
    assert_eq!((&listed["code"], &listed["pilots"], &listed["jets"]), (&code, &json!(1), &json!(2)));
    pilots[1].say(json!({ "type": "enterRoom", "code": code })).await;
    pilots[1].hear("room").await;
    pilots[2].say(json!({ "type": "enterRoom", "code": code })).await;
    assert_eq!(pilots[2].hear("refused").await["reason"], "roomFull");

    // It is full, so nobody has to begin it
    assert_eq!(pilots[0].hear("matched").await["players"].as_array().unwrap().len(), 2);
    pilots[1].hear("matched").await;
}

#[tokio::test]
async fn who_leaves_a_room_is_not_in_its_fight() {
    let server = Server::start().await;
    let (mut host, mut guest) = (server.join(None).await, server.join(None).await);
    host.say(room(false, "freeForAll", 3)).await;
    let code = host.hear("room").await["code"].clone();
    guest.say(json!({ "type": "join", "code": code })).await;
    assert_eq!(guest.hear("room").await["isHost"], false);
    host.say(json!({ "type": "cancel" })).await;
    host.hear("cancelled").await;
    assert_eq!(guest.hear("room").await["isHost"], true);

    guest.say(json!({ "type": "beginRoom" })).await;
    let players = guest.hear("matched").await["players"].clone();
    assert_eq!(players.as_array().unwrap().iter().filter(|player| player["isBot"] == true).count(), 2);
}

#[tokio::test]
async fn anybody_watches_a_public_fight_that_is_on() {
    let server = Server::start().await;
    let (mut host, mut guest) = (server.join(None).await, server.join(None).await);
    host.say(room(true, "freeForAll", 4)).await;
    let code = host.hear("room").await["code"].clone();
    guest.say(json!({ "type": "watchRoom", "code": code })).await;
    assert_eq!(guest.hear("refused").await["reason"], "noSuchCode", "it has not begun");
    host.say(json!({ "type": "beginRoom" })).await;
    host.hear("matched").await;
    host.say(json!({ "type": "ready" })).await;

    guest.say(json!({ "type": "listRooms" })).await;
    let listed = guest.hear("rooms").await;
    assert_eq!((&listed["rooms"], &listed["fights"][0]["code"]), (&json!([]), &code));
    assert_eq!((&listed["fights"][0]["pilots"], &listed["fights"][0]["jets"]), (&json!(1), &json!(4)));

    guest.say(json!({ "type": "watchRoom", "code": code })).await;
    let matched = guest.hear("matched").await;
    assert_eq!((&matched["watching"], &matched["mode"]), (&code, &json!("room")));
    assert_eq!(matched["players"].as_array().unwrap().len(), 4);
    let view = guest.hear("view").await;
    assert_eq!((&view["fight"], &view["fallen"]), (&matched["fight"], &json!("forfeited")));
    assert_eq!(view["others"].as_array().unwrap().len(), 4, "its first jet too: {view}");

    // The fight goes on for whoever watches, though only bots are left in it
    host.hear_phase("live").await;
    host.say(json!({ "type": "leave" })).await;
    let ended = host.hear("ended").await;
    assert_eq!(ended["goesOn"], code);
    guest.hear_that("the loss", |heard| heard["events"][0]["type"] == "downed").await;
    host.say(json!({ "type": "watchRoom", "code": code })).await;
    assert_eq!(host.hear("matched").await["watching"], code);
    assert_eq!(host.hear("view").await["others"].as_array().unwrap().len(), 3);

    // One who goes hears no more of it, and may fly elsewhere
    guest.say(json!({ "type": "leave" })).await;
    guest.say(room(false, "freeForAll", 3)).await;
    guest.hear("room").await;
    guest.say(json!({ "type": "beginRoom" })).await;
    assert_eq!(guest.hear("matched").await["watching"], Value::Null);

    // Once nobody watches, there is nothing to go on for
    host.say(json!({ "type": "leave" })).await;
    loop {
        host.say(json!({ "type": "listRooms" })).await;

        if host.hear("rooms").await["fights"] == json!([]) {
            break;
        }
    }
}

#[tokio::test]
async fn a_private_fight_is_watched_by_its_code_until_it_ends() {
    let server = Server::start().await;
    let (mut host, mut guest) = (server.join(None).await, server.join(None).await);
    let mut watcher = server.join(None).await;
    host.say(room(false, "freeForAll", 2)).await;
    let code = host.hear("room").await["code"].clone();
    guest.say(json!({ "type": "enterRoom", "code": code })).await;
    host.say(json!({ "type": "beginRoom" })).await;
    host.hear("matched").await;
    guest.hear("matched").await;

    watcher.say(json!({ "type": "listRooms" })).await;
    assert_eq!(watcher.hear("rooms").await["fights"], json!([]), "it is private");
    guest.say(json!({ "type": "watchRoom", "code": code })).await;
    assert_eq!(guest.hear("refused").await["reason"], "alreadyFighting");
    // The box for a friend's code does as well
    watcher.say(json!({ "type": "join", "code": code })).await;
    assert_eq!(watcher.hear("matched").await["watching"], code);

    guest.say(json!({ "type": "leave" })).await;
    let ended = watcher.hear("ended").await;
    assert_eq!((&ended["score"], &ended["goesOn"]), (&json!("drawn"), &Value::Null));
    assert_eq!(ended["standings"].as_array().unwrap().len(), 2);
    watcher.say(json!({ "type": "watchRoom", "code": code })).await;
    assert_eq!(watcher.hear("refused").await["reason"], "noSuchCode");
}

#[tokio::test]
async fn notices_who_looks_for_a_way_in() {
    let server = Server::start().await;
    let visitor = |address: &str| format!("Origin: https://site.example\r\nX-Forwarded-For: {address}\r\n");

    for path in ["/.env", "/wp-login.php", "/v1/admin", "/v1/.git/config"].iter().cycle().take(12) {
        server.ask(&format!("GET {path}"), &visitor("203.0.113.9"), b"").await;
    }
    // Somebody who mistyped, and flights that are gone
    server.ask("GET /favicon.ico", &visitor("203.0.113.8"), b"").await;
    for _ in 0..12 {
        server.ask("GET /v1/flights/404", &visitor("203.0.113.8"), b"").await;
    }

    let alerts = server.lobby.sentry().take_alerts(0);
    let told: Vec<_> = alerts.iter().map(|alert| (alert.danger, alert.source, alert.times)).collect();
    assert_eq!(told, [(Danger::Probing, Some("203.0.113.9".parse().unwrap()), 12)]);

    let answers = server.lobby.sentry().take_answers();
    assert_eq!((answers.all, answers.refused, answers.failed), (25, 25, 0));
}
