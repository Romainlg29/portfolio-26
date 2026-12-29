//! `PORT` says where it listens, `DATA_DIR` where it keeps its pilots, and
//! `ALLOWED_ORIGINS` which sites' pages may connect, with commas between them. `ARMS`, or a
//! file that `ARMS_FILE` names, changes what guns and missiles are like, and `PILOT_FILE` what
//! the trained bot flies by.
use combat::arms::Arms;
use server::api;
use server::arms;
use server::guard::Guard;
use server::lobby::Lobby;
use server::notices::{Notices, is_push_service};
use server::pilot;
use server::records::{self, Records};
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
    let listener = TcpListener::bind(format!("0.0.0.0:{port}")).await?;
    tracing::info!("listening on port {port}");
    tokio::spawn(lobby.clone().make_matches());
    tokio::spawn(lobby.clone().tell_of_searches());
    tokio::spawn(lobby.clone().clear_out());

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
