//! `PORT` says where it listens, `DATA_DIR` where it keeps its pilots, and
//! `ALLOWED_ORIGINS` which sites' pages may connect, with commas between them. `ARMS`, or a
//! file that `ARMS_FILE` names, changes what guns and missiles are like, and `PILOT_FILE` what
//! the trained bot flies by. `ALERTS_URL` is told of what somebody should look at.
use combat::arms::Arms;
use server::accounts::{Accounts, Username};
use server::api;
use server::arms;
use server::guard::Guard;
use server::lobby::Lobby;
use server::notices::{Notices, is_push_service};
use server::pilot;
use server::records::{self, Records};
use server::watch::Messenger;
use std::env;
use std::io;
use std::path::Path;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::signal::unix::{SignalKind, signal};

/// For the last words to reach the pilots.
const FAREWELL: Duration = Duration::from_millis(500);

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let port = env::var("PORT").unwrap_or_else(|_| "8788".into());

    if env::args().nth(1).as_deref() == Some("health") {
        return Ok(check_health(&port).await?);
    }

    if env::args().nth(1).as_deref() == Some("rename-account") {
        return rename_account(env::args().nth(2), env::args().nth(3)).await;
    }

    if env::args().nth(1).as_deref() == Some("hide-flight") {
        return hide_flight(env::args().nth(2)).await;
    }

    if let Some(what @ ("alerts" | "metrics")) = env::args().nth(1).as_deref() {
        return tell(what, env::args().nth(2)).await;
    }

    tracing_subscriber::fmt().json().flatten_event(true).init();
    let data = env::var("DATA_DIR").unwrap_or_else(|_| "data".into());
    let origins = env::var("ALLOWED_ORIGINS").unwrap_or_default();
    let of_arms = ["ARMS", "ARMS_FILE"].map(|name| env::var(name).ok());
    let arms = arms::read(of_arms[0].as_deref(), of_arms[1].as_deref())?;
    if arms != Arms::default() {
        tracing::info!(?arms, "guns and missiles are not the usual ones");
    }
    let trained = pilot::read(env::var("PILOT_FILE").ok().as_deref())?;
    let records = Records::open(&Path::new(&data).join(records::FILE))?;
    let notices = Notices::new(&records, is_push_service)?;
    let mut lobby = Lobby::new(records, Guard::new(&origins), notices).with_arms(arms);
    if let Some(trained) = trained {
        lobby = lobby.with_pilot(trained);
    }
    if let Some(domain) = env::var("ACCOUNTS_DOMAIN").ok().filter(|domain| !domain.is_empty()) {
        lobby = lobby.with_accounts(Accounts::new(&domain, &origins)?);
        tracing::info!(domain, "has accounts");
    }
    let listener = TcpListener::bind(format!("0.0.0.0:{port}")).await?;
    tracing::info!("listening on port {port}");
    tokio::spawn(lobby.clone().make_matches());
    tokio::spawn(lobby.clone().tell_of_searches());
    tokio::spawn(lobby.clone().clear_out());
    // Compose passes on as empty what is not set
    let [alerts, token] =
        ["ALERTS_URL", "ALERTS_TOKEN"].map(|name| env::var(name).ok().filter(|value| !value.is_empty()));
    let messenger = alerts.map(|address| Messenger::new(&address, token)).transpose()?;
    tokio::spawn(lobby.clone().watch(Path::new(&data).into(), messenger));

    // Sockets stay open for as long as somebody plays, so nothing would come of
    // waiting for them to end
    tokio::select! {
        result = async { axum::serve(listener, api::router(lobby.clone())).await } => result?,
        result = stop_signal() => result?,
    }

    lobby.close();
    tokio::time::sleep(FAREWELL).await;
    tracing::info!("stopped");

    Ok(())
}

/// `server rename-account <username> <new username>` takes a name from somebody who should not
/// have it. It may be done while the server runs.
async fn rename_account(from: Option<String>, to: Option<String>) -> Result<(), Box<dyn std::error::Error>> {
    let (Some(from), Some(to)) = (from, to) else {
        return Err("which account, and what is it to be called?".into());
    };
    let to = Username::read(&to).ok_or("nobody may be called that")?;
    let data = env::var("DATA_DIR").unwrap_or_else(|_| "data".into());
    let records = Records::open(&Path::new(&data).join(records::FILE))?;
    let account = records.account_called(&from).await?.ok_or("there is no such account")?;

    records.change_username(account, to).await?.map_err(|obstacle| format!("{obstacle:?}"))?;

    Ok(())
}

/// `server hide-flight <number>` takes a flight out of the gallery for good. It may be done while
/// the server runs.
async fn hide_flight(flight: Option<String>) -> Result<(), Box<dyn std::error::Error>> {
    let flight = flight.ok_or("which flight?")?.parse()?;
    let data = env::var("DATA_DIR").unwrap_or_else(|_| "data".into());
    let records = Records::open(&Path::new(&data).join(records::FILE))?;

    if records.hide_for_good(flight).await? { Ok(()) } else { Err("nobody has shown that flight".into()) }
}

/// `server alerts <days>` and `server metrics <hours>` print what the server has kept of itself.
/// Times are in UTC.
async fn tell(what: &str, count: Option<String>) -> Result<(), Box<dyn std::error::Error>> {
    let data = env::var("DATA_DIR").unwrap_or_else(|_| "data".into());
    let records = Records::open(&Path::new(&data).join(records::FILE))?;
    let count = count.map(|count| count.parse()).transpose()?;
    let (heading, lines) = if what == "alerts" {
        ("began\tlast\tkind\ttimes\tfrom", records.tell_alerts(count.unwrap_or(7)).await?)
    } else {
        (
            "hour\tcpu % (mean/most)\tMB (mean/most)\tmachine cpu %\tmachine memory %\tdisk %\tpilots\trequests\trefused\tfailed",
            records.tell_metrics(count.unwrap_or(24)).await?,
        )
    };

    println!("{heading}");
    lines.iter().for_each(|line| println!("{line}"));

    Ok(())
}

/// `server health` asks a running server how it is, as its container holds no other
/// program that could.
async fn check_health(port: &str) -> io::Result<()> {
    let ask = async {
        let mut stream = TcpStream::connect(format!("127.0.0.1:{port}")).await?;
        stream.write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n").await?;
        let mut answer = String::new();
        stream.take(4096).read_to_string(&mut answer).await?;

        Ok::<_, io::Error>(answer)
    };

    match tokio::time::timeout(Duration::from_secs(3), ask).await {
        Ok(Ok(answer)) if answer.starts_with("HTTP/1.1 200") => Ok(()),
        Ok(Err(error)) => Err(error),
        _ => Err(io::Error::other("not well")),
    }
}

/// Docker asks with SIGTERM, a terminal with SIGINT.
async fn stop_signal() -> io::Result<()> {
    let mut terminate = signal(SignalKind::terminate())?;

    tokio::select! {
        _ = terminate.recv() => Ok(()),
        result = tokio::signal::ctrl_c() => result,
    }
}
