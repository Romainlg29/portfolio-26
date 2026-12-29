//! Keeps how the server fares, once a minute, and what somebody should look at. Both are in the
//! records for some days: `combat metrics` and `combat alerts` tell of them.
use crate::lobby::{Lobby, Presence};
use crate::machine::{Gauge, Load};
use crate::records::{Records, RecordsError, name, unix_seconds};
use crate::sentry::{Alert, Answers, Danger};
use reqwest::{Client, Url, header, redirect};
use rusqlite::params;
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::net::IpAddr;
use std::path::Path;
use std::time::Duration;
use tokio::time::{MissedTickBehavior, interval};

const BETWEEN_LOOKS: Duration = Duration::from_secs(60);
const KEPT_SECONDS: i64 = 30 * 24 * 60 * 60;
/// Of the processor, the memory or the disk: more than this is too much.
const TOO_FULL: f64 = 0.9;
/// A busy minute or two are nothing.
const LOOKS_IN_A_ROW: u32 = 5;
/// An attack that goes on is told again after so long.
const BETWEEN_MESSAGES: i64 = 60 * 60;
/// Between two lines in the log on how it fares.
const LOOKS_BETWEEN_LINES: u32 = 60;
const PATIENCE: Duration = Duration::from_secs(10);

/// Somewhere that shows a message to whoever runs the server.
pub struct Messenger {
    client: Client,
    address: Url,
    /// Shown to a server that not everybody may write to
    token: Option<String>,
    /// When each danger was last told
    told: HashMap<Danger, i64>,
    /// What did not get through, for the next time
    unsent: Option<String>,
}

impl Messenger {
    pub fn new(address: &str, token: Option<String>) -> Result<Self, Box<dyn std::error::Error>> {
        let client = Client::builder().timeout(PATIENCE).redirect(redirect::Policy::none()).build()?;

        Ok(Self { client, address: Url::parse(address)?, token, told: HashMap::new(), unsent: None })
    }

    /// What has not been told lately, in words. No addresses, as it goes to somebody else's
    /// server.
    fn words(&mut self, alerts: &[Alert], now: i64) -> Option<String> {
        let mut dangers = HashSet::new();
        let lines: Vec<String> = alerts
            .iter()
            .filter(|alert| {
                let is_new =
                    self.told.get(&alert.danger).is_none_or(|told_at| now - told_at >= BETWEEN_MESSAGES);

                is_new && dangers.insert(alert.danger)
            })
            .map(|alert| {
                let of_it = || alerts.iter().filter(|other| other.danger == alert.danger);
                // Those from one address are among those from all
                let times = of_it().map(|other| other.times).max().unwrap_or(1);

                format!("{} (seen {times} times)", alert.danger.words())
            })
            .collect();
        self.told.extend(dangers.into_iter().map(|danger| (danger, now)));

        (!lines.is_empty()).then(|| format!("Combat server: {}", lines.join("; ")))
    }

    async fn tell(&mut self, alerts: &[Alert], now: i64) {
        // The newest first, as only one that did not get through is kept
        let Some(words) = self.words(alerts, now).or_else(|| self.unsent.take()) else { return };
        let request = self.client.post(self.address.clone());
        let request = match &self.token {
            Some(token) => request.bearer_auth(token),
            None => request,
        };
        // Others, such as ntfy, take plain words
        let request = if self.address.host_str().is_some_and(|host| host.ends_with("discord.com")) {
            request
                .header(header::CONTENT_TYPE, "application/json")
                .body(json!({ "content": &words }).to_string())
        } else {
            request.body(words.clone())
        };

        // Whoever has the address could write to it, so it stays out of the log
        match request.send().await.and_then(|answer| answer.error_for_status()) {
            Ok(_) => {}
            Err(error) => {
                tracing::error!(error = %error.without_url(), "an alert did not go out");
                self.unsent = Some(words);
            }
        }
    }
}

/// Which parts of the machine have been too full, and for how many looks.
#[derive(Default)]
struct Strain(HashMap<Danger, u32>);

impl Strain {
    /// Those that have just become a danger, or still are one some looks later.
    fn after(&mut self, load: &Load) -> Vec<Danger> {
        let shares =
            [(Danger::Processor, load.cpu), (Danger::Memory, load.memory), (Danger::Disk, load.disk)];
        let mut dangers = Vec::new();

        for (danger, share) in shares {
            let looks = self.0.entry(danger).or_default();
            *looks = if share.is_some_and(|share| share > TOO_FULL) { *looks + 1 } else { 0 };

            if *looks > 0 && (*looks).is_multiple_of(LOOKS_IN_A_ROW) {
                dangers.push(danger);
            }
        }

        dangers
    }
}

impl Lobby {
    /// Looks at everything once a minute, for as long as the server runs.
    pub async fn watch(self, folder: Box<Path>, mut messenger: Option<Messenger>) {
        let mut looks = interval(BETWEEN_LOOKS);
        looks.set_missed_tick_behavior(MissedTickBehavior::Delay);
        looks.tick().await;
        let mut gauge = Gauge::new();
        let mut strain = Strain::default();
        let mut count = 0;

        loop {
            looks.tick().await;
            let now = unix_seconds();
            let load = gauge.read(&folder);
            let answers = self.sentry().take_answers();
            let presence = self.presence();
            let mut alerts = self.sentry().take_alerts(now);
            alerts.extend(strain.after(&load).into_iter().map(|danger| Alert {
                danger,
                source: None,
                began_at: now,
                last_at: now,
                times: 1,
            }));

            for alert in &alerts {
                tracing::warn!(danger = name(alert.danger), times = alert.times, "{}", alert.danger.words());
            }
            if count % LOOKS_BETWEEN_LINES == 0 {
                // Dokploy paints a line red that says "failed", even of none
                let Answers { all: requests, refused, failed: unanswered } = answers;
                tracing::info!(?load, requests, refused, unanswered, ?presence, "how the server fares");
            }
            count += 1;

            if let Err(error) = self.records().keep_watch(now, load, answers, presence, alerts.clone()).await
            {
                tracing::error!(%error, "could not keep how the server fares");
            }
            if let Some(messenger) = &mut messenger {
                messenger.tell(&alerts, now).await;
            }
        }
    }
}

impl Records {
    async fn keep_watch(
        &self,
        now: i64,
        load: Load,
        answers: Answers,
        presence: Presence,
        alerts: Vec<Alert>,
    ) -> Result<(), RecordsError> {
        self.ask(move |connection| {
            let transaction = connection.transaction()?;
            transaction.execute(
                "INSERT OR REPLACE INTO metrics VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                params![
                    now,
                    load.cpu,
                    load.memory,
                    load.memory_bytes,
                    load.machine_cpu,
                    load.machine_memory,
                    load.disk,
                    load.disk_free_bytes,
                    presence.pilots_online as i64,
                    presence.pilots_fighting as i64,
                    answers.all as i64,
                    answers.refused as i64,
                    answers.failed as i64,
                ],
            )?;

            for Alert { danger, source, began_at, last_at, times } in alerts {
                transaction.execute(
                    "INSERT INTO alerts (kind, source, began_at, last_at, times) VALUES (?1, ?2, ?3, ?4, ?5)
                    ON CONFLICT DO UPDATE SET last_at = excluded.last_at, times = excluded.times",
                    params![name(danger), source.map_or(String::new(), of_whom), began_at, last_at, times],
                )?;
            }

            transaction.execute("DELETE FROM metrics WHERE at < ?1", [now - KEPT_SECONDS])?;
            transaction.execute("DELETE FROM alerts WHERE last_at < ?1", [now - KEPT_SECONDS])?;
            transaction.commit()
        })
        .await
    }

    /// The alerts of the last days, the newest first, one a line.
    pub async fn tell_alerts(&self, days: u32) -> Result<Vec<String>, RecordsError> {
        let since = unix_seconds() - i64::from(days) * 24 * 60 * 60;

        self.ask(move |connection| {
            let mut question = connection.prepare(
                "SELECT datetime(began_at, 'unixepoch'), datetime(last_at, 'unixepoch'), kind, times, source
                FROM alerts WHERE last_at >= ?1 ORDER BY last_at DESC, kind, source",
            )?;
            let lines = question.query_map([since], |row| {
                let (began, last): (String, String) = (row.get(0)?, row.get(1)?);
                let (kind, times, source): (String, i64, String) = (row.get(2)?, row.get(3)?, row.get(4)?);

                Ok(format!("{began}\t{last}\t{kind}\t{times}\t{source}"))
            })?;

            lines.collect()
        })
        .await
    }

    /// How it fared in each of the last hours, the newest first: the mean and the most.
    pub async fn tell_metrics(&self, hours: u32) -> Result<Vec<String>, RecordsError> {
        let since = unix_seconds() - i64::from(hours) * 60 * 60;

        self.ask(move |connection| {
            let mut question = connection.prepare(
                "SELECT format('%s\t%.0f/%.0f\t%.0f/%.0f\t%.0f/%.0f\t%.0f\t%.0f\t%d\t%d\t%d\t%d',
                    strftime('%Y-%m-%d %H:00', at, 'unixepoch'),
                    avg(cpu) * 100, max(cpu) * 100,
                    avg(memory_bytes) / 1048576, max(memory_bytes) / 1048576,
                    avg(machine_cpu) * 100, max(machine_cpu) * 100,
                    max(machine_memory) * 100, max(disk) * 100,
                    max(pilots_online), sum(requests), sum(refused), sum(failed))
                FROM metrics WHERE at >= ?1 GROUP BY at / 3600 ORDER BY at DESC",
            )?;

            question.query_map([since], |row| row.get(0))?.collect()
        })
        .await
    }
}

/// Of the sixth version, only the half that says whose network it is was ever looked at.
fn of_whom(address: IpAddr) -> String {
    match address {
        IpAddr::V4(address) => address.to_string(),
        IpAddr::V6(address) => format!("{address}/64"),
    }
}

#[cfg(test)]
mod tests {
    use axum::Router;
    use axum::http::StatusCode;
    use axum::routing::post;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};
    use tokio::net::TcpListener;

    use super::*;

    const NOBODY: Presence = Presence { pilots_online: 2, pilots_waiting: 0, pilots_fighting: 1 };

    fn alert(danger: Danger, source: Option<&str>, times: u32, at: i64) -> Alert {
        let source = source.map(|address| address.parse().unwrap());

        Alert { danger, source, began_at: at, last_at: at, times }
    }

    #[tokio::test]
    async fn keeps_what_it_saw_for_some_days() {
        let records = Records::in_memory();
        let now = unix_seconds();
        let load = Load { cpu: Some(0.5), memory_bytes: Some(3 << 20), ..Load::default() };
        let answers = Answers { all: 9, refused: 4, failed: 1 };
        let keep = async |at, alerts| records.keep_watch(at, load, answers, NOBODY, alerts).await.unwrap();

        keep(now - KEPT_SECONDS - 5, vec![alert(Danger::Disk, None, 1, now - KEPT_SECONDS - 5)]).await;
        let attack = alert(Danger::BreakIn, Some("203.0.113.7"), 5, now);
        keep(now - 60, vec![attack.clone(), alert(Danger::Probing, Some("2001:db8::"), 12, now)]).await;
        keep(now, vec![Alert { times: 9, ..attack }]).await;

        let alerts = records.tell_alerts(31).await.unwrap();
        assert_eq!(alerts.len(), 2, "one that goes on is one, and the old one is gone: {alerts:?}");
        assert!(alerts[0].ends_with("breakIn\t9\t203.0.113.7"), "{alerts:?}");
        assert!(alerts[1].ends_with("probing\t12\t2001:db8::/64"), "{alerts:?}");

        let metrics = records.tell_metrics(24 * 31).await.unwrap();
        assert!(metrics[0].contains("\t50/50\t3/3\t"), "{metrics:?}");
        let count: u32 =
            records.connection().query_row("SELECT count(*) FROM metrics", [], |row| row.get(0)).unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn a_busy_minute_is_nothing_and_five_are_an_alert() {
        let mut strain = Strain::default();
        let busy = Load { cpu: Some(0.97), ..Load::default() };
        let calm = Load { cpu: Some(0.2), ..Load::default() };

        for load in [&busy, &busy, &busy, &busy, &calm, &busy, &busy, &busy, &busy] {
            assert_eq!(strain.after(load), []);
        }

        assert_eq!(strain.after(&busy), [Danger::Processor]);
        assert_eq!(strain.after(&busy), []);
    }

    #[test]
    fn tells_of_each_danger_once_an_hour_and_never_an_address() {
        let mut messenger = Messenger::new("https://ntfy.example/combat", None).unwrap();
        let attack = [
            alert(Danger::BreakIn, Some("203.0.113.7"), 7, 0),
            alert(Danger::BreakIn, None, 60, 0),
            alert(Danger::Disk, None, 1, 0),
        ];
        let words = messenger.words(&attack, 0).unwrap();
        assert_eq!(
            words,
            "Combat server: somebody tries to get into accounts (seen 60 times); the disk is nearly full (seen 1 times)"
        );

        assert_eq!(messenger.words(&attack, BETWEEN_MESSAGES - 1), None);
        assert!(messenger.words(&attack, BETWEEN_MESSAGES).is_some());
    }

    #[tokio::test]
    async fn tells_again_what_did_not_get_through() {
        let is_open = Arc::new(AtomicBool::new(false));
        let got = Arc::new(Mutex::new(Vec::new()));
        let answer = {
            let (is_open, got) = (is_open.clone(), got.clone());
            move |words: String| async move {
                if !is_open.load(Ordering::Relaxed) {
                    return StatusCode::FORBIDDEN;
                }
                got.lock().unwrap().push(words);
                StatusCode::OK
            }
        };
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}/combat", listener.local_addr().unwrap());
        tokio::spawn(axum::serve(listener, Router::new().route("/combat", post(answer))).into_future());

        let mut messenger = Messenger::new(&address, None).unwrap();
        messenger.tell(&[alert(Danger::Disk, None, 1, 0)], 0).await;
        assert!(got.lock().unwrap().is_empty());

        is_open.store(true, Ordering::Relaxed);
        for minute in 1..4 {
            messenger.tell(&[], minute * 60).await;
        }
        assert_eq!(*got.lock().unwrap(), ["Combat server: the disk is nearly full (seen 1 times)"]);
    }
}
