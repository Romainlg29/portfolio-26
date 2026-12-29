//! Accounts over HTTP, as a page uses them and as somebody tries who should not get in.
use futures_util::{SinkExt, StreamExt};
use reqwest::{Client, RequestBuilder, StatusCode};
use serde_json::{Value, json};
use server::accounts::Accounts;
use server::api;
use server::guard::Guard;
use server::lobby::Lobby;
use server::notices::Notices;
use server::records::Records;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use webauthn_authenticator_rs::WebauthnAuthenticator;
use webauthn_authenticator_rs::prelude::Url;
use webauthn_authenticator_rs::softpasskey::SoftPasskey;
use webauthn_rs::prelude::{CreationChallengeResponse, RequestChallengeResponse};

const SITE: &str = "https://site.example";
const PATIENCE: Duration = Duration::from_secs(12);

struct Server {
    address: SocketAddr,
    folder: PathBuf,
    lobby: Lobby,
}

impl Server {
    async fn start() -> Self {
        let folder = std::env::temp_dir().join(format!("portfolio-accounts-{:032x}", rand::random::<u128>()));
        let records = Records::open(&folder.join("portfolio.db")).unwrap();
        let notices = Notices::new(&records, |_| true).unwrap();
        let accounts = Accounts::new("site.example", SITE).unwrap();
        let lobby = Lobby::new(records, Guard::new(SITE), notices).with_accounts(accounts);
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let router = api::router(lobby.clone());
        tokio::spawn(async { axum::serve(listener, router).await });

        Self { address, folder, lobby }
    }

    fn browser(&self) -> Browser {
        Browser { address: self.address, client: Client::new(), cookie: None, token: None }
    }

    async fn sql(&self, order: &'static str) {
        self.lobby.records().ask(move |connection| connection.execute_batch(order)).await.unwrap();
    }

    /// As if everybody who is signed in had just shown a passkey once more.
    async fn trust(&self) {
        self.sql("UPDATE sessions SET confirmed_at = unixepoch()").await;
    }

    /// The first column of the first row, as text.
    async fn read(&self, question: &'static str) -> String {
        self.lobby
            .records()
            .ask(move |connection| connection.query_row(question, [], |row| row.get(0)))
            .await
            .unwrap()
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}

/// Keeps passkeys as a phone does, with whose they are.
struct Phone {
    passkeys: SoftPasskey,
    owner: Value,
    last: Value,
}

impl Phone {
    fn new() -> Self {
        Self { passkeys: SoftPasskey::new(true), owner: Value::Null, last: Value::Null }
    }

    fn make(&mut self, asked: &Value) -> Value {
        assert_eq!(asked["publicKey"]["authenticatorSelection"]["residentKey"], "required");
        assert_eq!(asked["publicKey"]["authenticatorSelection"]["userVerification"], "required");

        self.owner = asked["publicKey"]["user"]["id"].clone();
        let mut options: CreationChallengeResponse = serde_json::from_value(asked.clone()).unwrap();
        // It does remember, but the one that these tests have will not say so
        options.public_key.authenticator_selection.as_mut().unwrap().require_resident_key = false;
        let made = self.passkeys.do_registration(Url::parse(SITE).unwrap(), options).unwrap();
        let made = serde_json::to_value(made).unwrap();
        self.last = made["id"].clone();

        json!({ "ticket": asked["ticket"], "credential": made, "name": "A phone" })
    }

    fn show(&mut self, asked: &Value) -> Value {
        self.show_on(SITE, asked)
    }

    fn show_on(&mut self, site: &str, asked: &Value) -> Value {
        let mut asked = asked.clone();
        asked["publicKey"]["allowCredentials"] = json!([{ "type": "public-key", "id": self.last }]);
        let options: RequestChallengeResponse = serde_json::from_value(asked.clone()).unwrap();
        let shown = self.passkeys.do_authentication(Url::parse(site).unwrap(), options).unwrap();
        let mut shown = serde_json::to_value(shown).unwrap();
        shown["response"]["userHandle"] = self.owner.clone();

        json!({ "ticket": asked["ticket"], "credential": shown })
    }
}

#[derive(Clone)]
struct Browser {
    address: SocketAddr,
    client: Client,
    cookie: Option<String>,
    token: Option<String>,
}

impl Browser {
    fn request(&self, path: &str) -> RequestBuilder {
        let mut request = self.client.post(format!("http://{}/v1/account{path}", self.address));

        if let Some(cookie) = &self.cookie {
            request = request.header("cookie", format!("__Host-session={cookie}"));
        }
        if let Some(token) = &self.token {
            request = request.bearer_auth(token);
        }

        request
    }

    async fn post(&mut self, path: &str, body: Value) -> (StatusCode, Value) {
        let request = self.request(path).header("origin", SITE);

        self.send(request.header("content-type", "application/json").body(body.to_string())).await
    }

    async fn send(&mut self, request: RequestBuilder) -> (StatusCode, Value) {
        let answer = request.send().await.unwrap();

        if let Some(cookie) = answer.headers().get("set-cookie") {
            let cookie = cookie.to_str().unwrap();
            assert!(cookie.ends_with("; HttpOnly; Secure; SameSite=Strict"), "{cookie}");
            let token = cookie.strip_prefix("__Host-session=").unwrap().split(';').next().unwrap();
            self.cookie = (!token.is_empty()).then(|| token.into());
        }

        let status = answer.status();
        let body = answer.bytes().await.unwrap();

        (status, serde_json::from_slice(&body).unwrap_or(Value::Null))
    }

    async fn ask(&mut self, path: &str, body: Value) -> Value {
        let (status, answer) = self.post(path, body).await;
        assert!(status.is_success(), "{path}: {status} {answer}");

        answer
    }

    async fn is_refused(&mut self, path: &str, body: Value, reason: &str) {
        let (status, answer) = self.post(path, body).await;
        assert!(status.is_client_error(), "{path}: {status} {answer}");
        assert_eq!(answer["reason"], reason, "{path}: {status}");
    }

    async fn show(&mut self) -> Option<Value> {
        self.fetch("").await
    }

    async fn fetch(&mut self, path: &str) -> Option<Value> {
        let mut request =
            self.client.get(format!("http://{}/v1/account{path}", self.address)).header("origin", SITE);

        if let Some(cookie) = &self.cookie {
            request = request.header("cookie", format!("a=b; __Host-session={cookie}"));
        }

        let (status, body) = self.send(request).await;

        status.is_success().then_some(body)
    }

    /// Returns the recovery codes.
    async fn create(&mut self, phone: &mut Phone, username: &str) -> Vec<String> {
        let asked = self.ask("/create/begin", json!({ "username": username })).await;
        let made = self.ask("/create/finish", phone.make(&asked)).await;
        assert_eq!(made["username"], username);

        serde_json::from_value(made["recoveryCodes"].clone()).unwrap()
    }

    async fn sign_in(&mut self, phone: &mut Phone) {
        let asked = self.ask("/sign-in/begin", json!({})).await;
        assert!(asked["publicKey"]["allowCredentials"].as_array().is_none_or(Vec::is_empty));
        self.ask("/sign-in/finish", phone.show(&asked)).await;
    }

    /// Plays, and returns the welcome.
    async fn play(&mut self) -> Value {
        let mut request = format!("ws://{}/v1/play", self.address).into_client_request().unwrap();
        request.headers_mut().insert("origin", SITE.parse().unwrap());

        if let Some(cookie) = &self.cookie {
            request.headers_mut().insert("cookie", format!("__Host-session={cookie}").parse().unwrap());
        }

        let (mut socket, _) = connect_async(request).await.unwrap();
        let hello = json!({ "type": "hello", "token": self.token });
        socket.send(Message::text(hello.to_string())).await.unwrap();
        let answer = tokio::time::timeout(PATIENCE, socket.next()).await.unwrap().unwrap().unwrap();
        let welcome: Value = serde_json::from_str(answer.to_text().unwrap()).unwrap();

        if let Some(token) = welcome["token"].as_str() {
            self.token = Some(token.into());
        }

        welcome
    }
}

#[tokio::test]
async fn a_pilot_keeps_what_they_have_and_is_the_same_everywhere() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    let before = home.play().await;
    let id = before["pilot"]["id"].clone();
    assert_eq!(before["account"], "signedOut");
    server.sql("UPDATE pilots SET rating = 1777, wins = 3").await;

    let codes = home.create(&mut phone, "Le_Gall29").await;
    assert_eq!(codes.len(), 10);

    let mut elsewhere = server.browser();
    elsewhere.play().await;
    elsewhere.sign_in(&mut phone).await;

    for browser in [&mut home, &mut elsewhere] {
        let welcome = browser.play().await;
        assert_eq!(welcome["pilot"]["id"], id);
        assert_eq!(welcome["pilot"]["callsign"], "Le_Gall29");
        assert_eq!(welcome["pilot"]["rating"], 1777.0);
        assert_eq!(welcome["account"], "signedIn");
        assert_eq!(welcome["token"], Value::Null, "a token would open the account without a passkey");
    }

    let shown = home.show().await.unwrap();
    assert_eq!((&shown["username"], &shown["recoveryCodes"]), (&json!("Le_Gall29"), &json!(10)));
    assert_eq!((&shown["passkeys"][0]["name"], &shown["sessions"]), (&json!("A phone"), &json!(2)));
}

#[tokio::test]
async fn the_old_token_opens_nothing_once_there_is_an_account() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    let id = home.play().await["pilot"]["id"].clone();
    home.create(&mut phone, "Falcon").await;

    let mut thief = server.browser();
    thief.token = home.token.clone();
    assert_ne!(thief.play().await["pilot"]["id"], id);
}

#[tokio::test]
async fn an_answer_counts_once_and_only_for_what_was_asked() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;

    let mut other = server.browser();
    let asked = other.ask("/sign-in/begin", json!({})).await;
    let shown = phone.show(&asked);
    other.ask("/sign-in/finish", shown.clone()).await;
    server.browser().is_refused("/sign-in/finish", shown.clone(), "expired").await;

    // The same words for another question
    let again = other.ask("/sign-in/begin", json!({})).await;
    let mut replayed = shown.clone();
    replayed["ticket"] = again["ticket"].clone();
    server.browser().is_refused("/sign-in/finish", replayed, "badPasskey").await;

    // One question for another, and one that nobody asked
    let asked = other.ask("/sign-in/begin", json!({})).await;
    home.is_refused("/confirm/finish", phone.show(&asked), "expired").await;
    let mut made_up = shown;
    made_up["ticket"] = json!("0".repeat(32));
    server.browser().is_refused("/sign-in/finish", made_up, "expired").await;
}

#[tokio::test]
async fn only_the_right_passkey_on_the_right_site_opens_an_account() {
    let server = Server::start().await;
    let (mut one, mut one_phone) = (server.browser(), Phone::new());
    let (mut two, mut two_phone) = (server.browser(), Phone::new());
    one.create(&mut one_phone, "Falcon").await;
    two.create(&mut two_phone, "Heron").await;

    // Says to be somebody else
    let asked = server.browser().ask("/sign-in/begin", json!({})).await;
    let mut shown = two_phone.show(&asked);
    shown["credential"]["response"]["userHandle"] = one_phone.owner.clone();
    server.browser().is_refused("/sign-in/finish", shown, "badPasskey").await;

    // Was changed on its way
    let asked = server.browser().ask("/sign-in/begin", json!({})).await;
    let mut shown = one_phone.show(&asked);
    let other = two_phone.show(&asked);
    shown["credential"]["response"]["signature"] = other["credential"]["response"]["signature"].clone();
    server.browser().is_refused("/sign-in/finish", shown, "badPasskey").await;

    // Was asked for by a site that looks alike
    let asked = server.browser().ask("/sign-in/begin", json!({})).await;
    let mut elsewhere = asked.clone();
    elsewhere["publicKey"]["rpId"] = json!("site.example.evil");
    let shown = one_phone.show_on("https://site.example.evil", &elsewhere);
    server.browser().is_refused("/sign-in/finish", shown, "badPasskey").await;

    // One cannot confirm for the other
    let asked = one.ask("/confirm/begin", json!({})).await;
    two.is_refused("/confirm/finish", one_phone.show(&asked), "expired").await;
}

#[tokio::test]
async fn other_sites_and_strangers_get_nothing() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;

    for origin in [Some("https://evil.example"), Some("null"), Some("https://site.example.evil"), None] {
        let mut request = home.request("/delete");

        if let Some(origin) = origin {
            request = request.header("origin", origin);
        }

        let (status, answer) = home.clone().send(request).await;
        assert_eq!((status, &answer["reason"]), (StatusCode::FORBIDDEN, &json!("notWelcome")), "{origin:?}");
    }

    // A browser says nothing of the origin where a page reads from its own site
    for (site, status) in [("same-origin", StatusCode::OK), ("cross-site", StatusCode::FORBIDDEN)] {
        let request = home.client.get(format!("http://{}/v1/account", server.address));
        let cookie = format!("__Host-session={}", home.cookie.clone().unwrap());
        let request = request.header("sec-fetch-site", site).header("cookie", cookie);
        assert_eq!(home.clone().send(request).await.0, status, "{site}");
    }

    let mut stranger = server.browser();
    for cookie in [None, Some("0".repeat(32)), Some("' OR 1=1 --".into())] {
        stranger.cookie = cookie;
        assert!(stranger.show().await.is_none());

        for path in ["/confirm/begin", "/passkeys/begin", "/recovery-codes", "/export", "/delete"] {
            stranger.is_refused(path, json!({}), "signedOut").await;
        }
    }

    assert!(home.show().await.is_some());
}

#[tokio::test]
async fn an_open_computer_is_not_enough_to_take_an_account() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;
    home.is_refused("/delete", json!({}), "unconfirmed").await;
    server.sql("UPDATE sessions SET confirmed_at = unixepoch() - 301").await;

    for (path, body) in [
        ("/passkeys/begin", json!({})),
        ("/passkeys/1/remove", json!({})),
        ("/recovery-codes", json!({})),
        ("/username", json!({ "username": "Heron" })),
        ("/export", json!({})),
        ("/delete", json!({})),
    ] {
        home.is_refused(path, body, "unconfirmed").await;
    }

    let asked = home.ask("/confirm/begin", json!({})).await;
    home.ask("/confirm/finish", phone.show(&asked)).await;
    home.ask("/username", json!({ "username": "Heron" })).await;
    assert_eq!(home.play().await["pilot"]["callsign"], "Heron");
    home.is_refused("/delete", json!({}), "unconfirmed").await;
}

#[tokio::test]
async fn sessions_end() {
    let server = Server::start().await;
    let (mut home, mut other, mut phone) = (server.browser(), server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;
    other.sign_in(&mut phone).await;

    let before = other.clone();
    other.ask("/sign-out", json!({})).await;
    assert!(other.cookie.is_none() && before.clone().show().await.is_none());
    assert!(home.show().await.is_some());

    other.sign_in(&mut phone).await;
    let before = home.clone();
    home.ask("/sign-out-everywhere", json!({})).await;
    assert!(before.clone().show().await.is_none() && other.show().await.is_none());

    for order in [
        "UPDATE sessions SET seen_at = seen_at - 31 * 86400",
        "UPDATE sessions SET created_at = created_at - 181 * 86400",
    ] {
        home.cookie = None;
        home.sign_in(&mut phone).await;
        assert!(home.show().await.is_some());
        server.sql(order).await;
        assert!(home.show().await.is_none(), "{order}");
    }
}

#[tokio::test]
async fn a_code_brings_back_an_account_once() {
    let server = Server::start().await;
    let (mut home, mut lost) = (server.browser(), Phone::new());
    let codes = home.create(&mut lost, "Falcon").await;

    let (mut new, mut phone) = (server.browser(), Phone::new());
    new.is_refused("/recover/begin", json!({ "code": "AAAAA-AAAAA-AAAAA-AAAAA" }), "badCode").await;
    new.is_refused("/recover/begin", json!({ "code": "" }), "badCode").await;

    // However it was written down
    let code = codes[0].to_lowercase().replace('-', " ");
    let asked = new.ask("/recover/begin", json!({ "code": code })).await;
    let twice = new.ask("/recover/begin", json!({ "code": code })).await;
    new.ask("/recover/finish", phone.make(&asked)).await;
    server.browser().is_refused("/recover/finish", Phone::new().make(&twice), "gone").await;
    server.browser().is_refused("/recover/begin", json!({ "code": code }), "badCode").await;

    assert!(home.show().await.is_none(), "whoever has the old device is out");
    assert_eq!(new.show().await.unwrap()["recoveryCodes"], 9);
    server.browser().sign_in(&mut phone).await;

    server.trust().await;
    let renewed = new.ask("/recovery-codes", json!({})).await;
    assert_eq!(renewed["recoveryCodes"].as_array().unwrap().len(), 10);
    server.browser().is_refused("/recover/begin", json!({ "code": codes[1] }), "badCode").await;
}

#[tokio::test]
async fn passkeys_come_and_go_but_for_the_last() {
    let server = Server::start().await;
    let (mut home, mut old, mut new) = (server.browser(), Phone::new(), Phone::new());
    home.create(&mut old, "Falcon").await;
    let first = home.show().await.unwrap()["passkeys"][0]["id"].clone();
    server.trust().await;
    home.is_refused(&format!("/passkeys/{first}/remove"), json!({}), "lastPasskey").await;
    assert!(home.show().await.is_some());

    // Nobody touches those of others
    let (mut other, mut phone) = (server.browser(), Phone::new());
    other.create(&mut phone, "Heron").await;
    server.trust().await;
    other.is_refused(&format!("/passkeys/{first}/remove"), json!({}), "gone").await;

    server.trust().await;
    let asked = home.ask("/passkeys/begin", json!({})).await;
    assert_eq!(asked["publicKey"]["excludeCredentials"].as_array().unwrap().len(), 1);
    home.ask("/passkeys/finish", new.make(&asked)).await;
    let mut elsewhere = server.browser();
    elsewhere.sign_in(&mut old).await;

    server.trust().await;
    home.ask(&format!("/passkeys/{first}/remove"), json!({})).await;
    assert!(elsewhere.show().await.is_none() && home.show().await.is_some());
    let asked = elsewhere.ask("/sign-in/begin", json!({})).await;
    elsewhere.is_refused("/sign-in/finish", old.show(&asked), "badPasskey").await;
    elsewhere.sign_in(&mut new).await;
}

#[tokio::test]
async fn settings_are_the_same_in_every_browser() {
    let server = Server::start().await;
    let (mut home, mut elsewhere, mut phone) = (server.browser(), server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;
    elsewhere.sign_in(&mut phone).await;
    assert_eq!(home.fetch("/settings").await.unwrap(), json!({}));

    home.ask("/settings", json!({ "look": { "paint": "gold" }, "aids": { "ghost": "off" } })).await;
    elsewhere.ask("/settings", json!({ "look": { "paint": "ocean" } })).await;
    let kept = json!({ "look": { "paint": "ocean" }, "aids": { "ghost": "off" } });
    assert_eq!(home.fetch("/settings").await.unwrap(), kept);
    server.trust().await;
    let all = home.ask("/export", json!({})).await;
    assert_eq!(all["settings"].as_array().unwrap().len(), 2);

    // Neither a place for anything else, nor for much of it
    let much = json!({ "aids": { "ghost": "off" }, "look": { "paint": "x".repeat(8 * 1024) } });
    home.is_refused("/settings", much, "badSettings").await;
    for odd in [json!({ "diary": {} }), json!({ "look": "gold" }), json!([])] {
        assert_eq!(home.post("/settings", odd).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    }
    assert_eq!(home.fetch("/settings").await.unwrap(), kept);

    let (mut other, mut others_phone) = (server.browser(), Phone::new());
    assert!(other.fetch("/settings").await.is_none());
    other.create(&mut others_phone, "Heron").await;
    assert_eq!(other.fetch("/settings").await.unwrap(), json!({}));

    server.trust().await;
    home.ask("/delete", json!({})).await;
    assert_eq!(server.read("SELECT CAST(count(*) AS TEXT) FROM settings").await, "0");
}

/// What the headset is told: who it is by now, or nothing while it waits.
async fn has_come_in(headset: &mut Browser, ticket: &Value) -> Option<String> {
    let answer = headset.ask("/link/finish", json!({ "ticket": ticket })).await;

    answer["username"].as_str().map(str::to_owned)
}

#[tokio::test]
async fn a_headset_is_let_in_by_a_code() {
    let server = Server::start().await;
    let (mut home, mut headset, mut phone) = (server.browser(), server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;

    let asked = headset.ask("/link/begin", json!({ "name": "Quest, says <b>Romain</b>" })).await;
    let code = json!({ "code": asked["code"].as_str().unwrap().to_lowercase() });
    assert_eq!(has_come_in(&mut headset, &asked["ticket"]).await, None);
    assert_eq!(home.ask("/link/look", code.clone()).await["name"], "Quest");
    assert_eq!(has_come_in(&mut headset, &asked["ticket"]).await, None, "to look is not to let in");

    // Neither a stranger nor whoever finds an open computer lets anybody in
    server.browser().is_refused("/link/approve", code.clone(), "signedOut").await;
    home.is_refused("/link/approve", code.clone(), "unconfirmed").await;
    let confirm = home.ask("/confirm/begin", json!({})).await;
    home.ask("/confirm/finish", phone.show(&confirm)).await;
    home.is_refused("/link/approve", json!({ "code": "AAAAAAAA" }), "badCode").await;

    home.ask("/link/approve", code.clone()).await;
    server.trust().await;
    home.is_refused("/link/approve", code, "badCode").await;
    server.sql("UPDATE sessions SET confirmed_at = 0").await;
    assert_eq!(has_come_in(&mut headset, &asked["ticket"]).await.unwrap(), "Falcon");
    assert_eq!(headset.play().await["pilot"]["callsign"], "Falcon");

    // Once only, and never enough to take the account away
    let ticket = json!({ "ticket": asked["ticket"] });
    server.browser().is_refused("/link/finish", ticket, "expired").await;
    headset.is_refused("/delete", json!({}), "unconfirmed").await;
    headset.is_refused("/link/begin", json!({}), "signedIn").await;
}

#[tokio::test]
async fn a_code_from_elsewhere_lets_nobody_in() {
    let server = Server::start().await;
    let (mut home, mut stranger, mut phone) = (server.browser(), server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;

    let request = stranger.request("/link/begin").header("origin", SITE);
    let request = request.header("x-forwarded-for", "203.0.113.7").header("content-type", "application/json");
    let (_, asked) = stranger.send(request.body("{}")).await;
    let code = json!({ "code": asked["code"] });

    home.is_refused("/link/look", code.clone(), "anotherNetwork").await;
    server.trust().await;
    home.is_refused("/link/approve", code, "anotherNetwork").await;
    assert_eq!(has_come_in(&mut stranger, &asked["ticket"]).await, None);
}

#[tokio::test]
async fn a_headset_reads_its_way_in() {
    let server = Server::start().await;
    let (mut home, mut headset, mut phone) = (server.browser(), server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;

    // Whoever finds an open phone has nothing to show to a headset
    headset.is_refused("/offer/make", json!({}), "signedOut").await;
    server.sql("UPDATE sessions SET confirmed_at = 0").await;
    home.is_refused("/offer/make", json!({}), "unconfirmed").await;
    let confirm = home.ask("/confirm/begin", json!({})).await;
    home.ask("/confirm/finish", phone.show(&confirm)).await;
    let offer = home.ask("/offer/make", json!({})).await;
    home.is_refused("/offer/make", json!({}), "unconfirmed").await;
    let taking = json!({ "code": offer["code"], "name": "Quest <b>" });
    assert_eq!(home.ask("/offer/standing", json!({})).await["takenBy"], Value::Null);

    // A picture of it is worth nothing somewhere else
    let mut stranger = server.browser();
    let request = stranger.request("/offer/take").header("origin", SITE);
    let request = request.header("x-forwarded-for", "203.0.113.7").header("content-type", "application/json");
    let (status, _) = stranger.send(request.body(taking.to_string())).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    headset.is_refused("/offer/take", json!({ "code": "A".repeat(20) }), "badCode").await;

    assert_eq!(headset.ask("/offer/take", taking.clone()).await["username"], "Falcon");
    assert_eq!(headset.play().await["pilot"]["callsign"], "Falcon");
    assert_eq!(home.ask("/offer/standing", json!({})).await["takenBy"], "Quest");
    server.browser().is_refused("/offer/take", taking, "badCode").await;
    headset.is_refused("/delete", json!({}), "unconfirmed").await;

    server.trust().await;
    let offer = home.ask("/offer/make", json!({})).await;
    home.ask("/offer/withdraw", json!({})).await;
    server.browser().is_refused("/offer/take", json!({ "code": offer["code"] }), "badCode").await;
    home.is_refused("/offer/standing", json!({}), "expired").await;
}

#[tokio::test]
async fn a_username_is_plain_and_nobody_elses() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;

    let mut other = server.browser();
    for name in ["falcon", "FALC0N", "fal-con"] {
        other.is_refused("/create/begin", json!({ "username": name }), "usernameTaken").await;
    }
    for name in ["ab", "admin", "a b c", "<script>"] {
        other.is_refused("/create/begin", json!({ "username": name }), "badUsername").await;
    }

    // Two who want the same one at once
    let asked = other.ask("/create/begin", json!({ "username": "Heron" })).await;
    server.browser().create(&mut Phone::new(), "Heron").await;
    other.is_refused("/create/finish", Phone::new().make(&asked), "usernameTaken").await;

    home.is_refused("/create/begin", json!({ "username": "Kite" }), "signedIn").await;
    server.trust().await;
    home.is_refused("/username", json!({ "username": "her0n" }), "usernameTaken").await;
}

#[tokio::test]
async fn nothing_is_left_of_a_deleted_account() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    home.play().await;
    home.create(&mut phone, "Falcon").await;
    server
        .sql(
            "INSERT INTO pilots VALUES (50, 'x', 'Silent Kite 20', 1500, 350, 0.06, 0, 0, 0, 1, 9e9);
            INSERT INTO flights (id, mode, one, two, one_callsign, two_callsign, score, seconds, bytes, is_uploaded, ended_at)
            SELECT 1, 'ranked', id, 50, 'Falcon', 'Silent Kite 20', 'won', 60, 5, 0, 1 FROM pilots WHERE id <> 50
            UNION ALL SELECT 2, 'training', id, NULL, 'Falcon', 'Simulator', 'won', 60, 5, 1, 1 FROM pilots WHERE id <> 50;
            INSERT INTO fliers SELECT 1, 0, id, 'Falcon', 'won', NULL FROM pilots WHERE id <> 50;
            INSERT INTO subscribers (endpoint, pilot) SELECT 'https://push.example/secret', id FROM pilots WHERE id <> 50;",
        )
        .await;
    let flights = server.folder.join("flights");
    std::fs::create_dir_all(&flights).unwrap();
    for id in [1, 2] {
        std::fs::write(flights.join(format!("{id}.flight")), "flown").unwrap();
    }

    server.trust().await;
    let all = home.ask("/export", json!({})).await;
    assert_eq!(all["account"]["username"], "Falcon");
    assert_eq!(all["flights"].as_array().unwrap().len(), 2);
    assert_eq!(all["notices"][0]["endpoint"], "https://push.example/secret");
    assert!(!all.to_string().contains("hash"));

    server.trust().await;
    home.ask("/delete", json!({})).await;
    assert!(home.cookie.is_none());

    for table in ["accounts", "passkeys", "sessions", "recovery_codes", "subscribers"] {
        let question: &'static str = format!("SELECT CAST(count(*) AS TEXT) FROM {table}").leak();
        assert_eq!(server.read(question).await, "0", "{table}");
    }
    let left = "SELECT group_concat(one_callsign || fliers.callsign) FROM flights JOIN fliers ON flight = id";
    assert_eq!(server.read(left).await, "Deleted pilotDeleted pilot");
    assert!(flights.join("1.flight").exists() && !flights.join("2.flight").exists());

    let asked = home.ask("/sign-in/begin", json!({})).await;
    home.is_refused("/sign-in/finish", phone.show(&asked), "badPasskey").await;
    home.create(&mut Phone::new(), "Falcon").await;
}

#[tokio::test]
async fn an_account_is_kept_for_three_years() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    home.create(&mut phone, "Falcon").await;
    let records = server.lobby.records();

    server.sql("UPDATE pilots SET seen_at = seen_at - 1000 * 86400").await;
    assert_eq!((records.forget_old().await.unwrap(), records.forget_accounts().await.unwrap()), (0, 0));

    server.sql("UPDATE pilots SET seen_at = seen_at - 100 * 86400").await;
    assert_eq!((records.forget_old().await.unwrap(), records.forget_accounts().await.unwrap()), (0, 1));
    assert_eq!(server.read("SELECT CAST(count(*) AS TEXT) FROM pilots").await, "0");
}

#[tokio::test]
async fn keeps_no_secret_that_opens_anything_and_a_copy_of_all_else() {
    let server = Server::start().await;
    let (mut home, mut phone) = (server.browser(), Phone::new());
    home.play().await;
    let codes = home.create(&mut phone, "Falcon").await;
    server.lobby.records().keep_copy().await.unwrap();
    server.lobby.records().keep_copy().await.unwrap();

    let copy = std::fs::read(server.folder.join("copies").join("portfolio.db")).unwrap();
    let has = |text: &str| copy.windows(text.len()).any(|bytes| bytes == text.as_bytes());
    assert!(has("Falcon"));
    assert!(!has(&home.cookie.unwrap()) && !has(&home.token.unwrap()));
    assert!(codes.iter().all(|code| !has(code) && !has(&code.replace('-', ""))));
}

#[tokio::test]
async fn a_visitor_cannot_try_for_ever() {
    let server = Server::start().await;
    let ask = async || {
        let request = server.browser().request("/recover/begin").header("origin", SITE);
        let request =
            request.header("x-forwarded-for", "203.0.113.7").header("content-type", "application/json");

        request.body(r#"{ "code": "AAAAA-AAAAA-AAAAA-AAAAA" }"#).send().await.unwrap().status()
    };

    let begin = std::time::Instant::now();
    let mut tries = 0;
    while ask().await == StatusCode::UNAUTHORIZED {
        tries += 1;
    }
    assert_eq!(ask().await, StatusCode::TOO_MANY_REQUESTS);

    // On a busy machine some of the allowance is back before all of it is used up
    let gained = begin.elapsed().as_secs() / 2 + 1;
    assert!((60..=60 + gained).contains(&tries), "{tries}");
}

#[tokio::test]
async fn a_server_has_no_accounts_unless_it_is_told() {
    let folder = std::env::temp_dir().join(format!("portfolio-none-{:032x}", rand::random::<u128>()));
    let records = Records::open(&folder.join("portfolio.db")).unwrap();
    let notices = Notices::new(&records, |_| true).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let router = api::router(Lobby::new(records, Guard::new(SITE), notices));
    tokio::spawn(async { axum::serve(listener, router).await });

    let mut browser = Browser { address, client: Client::new(), cookie: None, token: None };
    browser.is_refused("/create/begin", json!({ "username": "Falcon" }), "noAccounts").await;
    std::fs::remove_dir_all(folder).unwrap();

    assert!(Accounts::new("site.example", "").is_ok());
    assert!(Accounts::new("site.example", "https://site.example,https://evil.example").is_err());
    assert!(Accounts::new("site.example", "https://site.example,https://www.site.example").is_ok());
}
