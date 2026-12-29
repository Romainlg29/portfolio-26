//! Counts what is refused, and by whom, so that an attack stands out from a slip. Whoever is
//! refused often within some minutes is an alert.
use crate::guard::Guard;
use axum::extract::{MatchedPath, Request, State};
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::Response;
use serde::Serialize;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

/// Refusals this close together belong to one alert.
const WINDOW_SECONDS: i64 = 10 * 60;
/// Past this many addresses, others only count among all.
const MOST_SOURCES: usize = 10_000;
/// How many more it takes from all addresses together, as an attack may come from many.
const FROM_MANY: u32 = 10;

#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Danger {
    /// Passkeys and codes that are not right
    BreakIn,
    /// Recordings that are not what they say
    Cheating,
    /// Far more than anybody needs
    Flooding,
    /// Addresses that are not there, as programs try that look for a way in
    Probing,
    /// From a page of another site
    Trespassing,
    /// The server could not answer
    Failing,
    /// Little is left of the processor, for some minutes
    Processor,
    Memory,
    Disk,
}

impl Danger {
    /// How many of them from one address are no slip any more.
    fn too_many(self) -> u32 {
        match self {
            Self::BreakIn | Self::Cheating | Self::Failing => 5,
            Self::Probing | Self::Trespassing => 10,
            Self::Flooding => 20,
            Self::Processor | Self::Memory | Self::Disk => 1,
        }
    }

    pub fn words(self) -> &'static str {
        match self {
            Self::BreakIn => "somebody tries to get into accounts",
            Self::Cheating => "somebody sends in altered recordings",
            Self::Flooding => "somebody asks far too much",
            Self::Probing => "somebody looks for a way in",
            Self::Trespassing => "a page of another site asks for accounts or fights",
            Self::Failing => "the server fails to answer",
            Self::Processor => "the processor has been busy for minutes",
            Self::Memory => "the memory is nearly full",
            Self::Disk => "the disk is nearly full",
        }
    }

    /// What an answer says of whoever asked. `path` is None where there is nothing.
    fn of(path: Option<&str>, status: StatusCode) -> Option<Self> {
        let Some(path) = path else { return (status == StatusCode::NOT_FOUND).then_some(Self::Probing) };
        let is_judged = ["/school/", "/daily/", "/show"].iter().any(|part| path.contains(part));
        let is_secret = ["/sign-in/", "/recover/", "/confirm/", "/link/", "/offer/"]
            .iter()
            .any(|part| path.contains(part));

        match status {
            StatusCode::TOO_MANY_REQUESTS => Some(Self::Flooding),
            StatusCode::UNAUTHORIZED if is_secret => Some(Self::BreakIn),
            StatusCode::FORBIDDEN | StatusCode::UNPROCESSABLE_ENTITY if is_judged => Some(Self::Cheating),
            StatusCode::FORBIDDEN => Some(Self::Trespassing),
            status if status.is_server_error() => Some(Self::Failing),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Alert {
    pub danger: Danger,
    /// None if it is from many, or from the machine itself
    pub source: Option<IpAddr>,
    pub began_at: i64,
    pub last_at: i64,
    pub times: u32,
}

/// What came from one address, or from all.
struct Count {
    began_at: i64,
    last_at: i64,
    times: u32,
    /// How many of them have been told
    told: u32,
}

#[derive(Default)]
struct Counts(HashMap<(Danger, Option<IpAddr>), Count>);

impl Counts {
    fn add(&mut self, key: (Danger, Option<IpAddr>), now: i64) {
        if !self.0.contains_key(&key) && self.0.len() >= MOST_SOURCES {
            return;
        }

        let new = || Count { began_at: now, last_at: now, times: 0, told: 0 };
        let count = self.0.entry(key).or_insert_with(new);

        // The last of a window is told before the next begins, unless both are in one minute
        if now - count.began_at >= WINDOW_SECONDS {
            *count = new();
        }

        count.last_at = now;
        count.times = count.times.saturating_add(1);
    }

    fn take(&mut self, now: i64) -> Vec<Alert> {
        let mut alerts = Vec::new();

        for (&(danger, source), count) in &mut self.0 {
            let is_from_many = source.is_none() && danger != Danger::Failing;
            let enough = danger.too_many() * if is_from_many { FROM_MANY } else { 1 };

            if count.times >= enough && count.times > count.told {
                count.told = count.times;
                let Count { began_at, last_at, times, .. } = *count;
                alerts.push(Alert { danger, source, began_at, last_at, times });
            }
        }

        self.0.retain(|_, count| now - count.began_at < WINDOW_SECONDS);

        alerts
    }
}

/// Since they were last asked for.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Answers {
    pub all: u64,
    pub refused: u64,
    pub failed: u64,
}

#[derive(Default)]
struct Inner {
    counts: Mutex<Counts>,
    all: AtomicU64,
    refused: AtomicU64,
    failed: AtomicU64,
}

#[derive(Clone, Default)]
pub struct Sentry(Arc<Inner>);

impl Sentry {
    fn counts(&self) -> MutexGuard<'_, Counts> {
        self.0.counts.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn saw(&self, danger: Danger, source: Option<IpAddr>, now: i64) {
        let mut counts = self.counts();
        counts.add((danger, None), now);

        // Whose fault it is that the server fails says nobody
        if source.is_some() && danger != Danger::Failing {
            counts.add((danger, source), now);
        }
    }

    /// Those that are new, or have gone on since the last time.
    pub fn take_alerts(&self, now: i64) -> Vec<Alert> {
        self.counts().take(now)
    }

    pub fn take_answers(&self) -> Answers {
        let take = |count: &AtomicU64| count.swap(0, Ordering::Relaxed);

        Answers { all: take(&self.0.all), refused: take(&self.0.refused), failed: take(&self.0.failed) }
    }
}

/// Goes by every answer that the server gives.
pub async fn look_on(
    State((sentry, guard)): State<(Sentry, Guard)>,
    path: Option<MatchedPath>,
    request: Request,
    next: Next,
) -> Response {
    let source = guard.address(request.headers());
    let answer = next.run(request).await;
    let status = answer.status();
    sentry.0.all.fetch_add(1, Ordering::Relaxed);

    if status.is_client_error() {
        sentry.0.refused.fetch_add(1, Ordering::Relaxed);
    }
    if status.is_server_error() {
        sentry.0.failed.fetch_add(1, Ordering::Relaxed);
    }
    if let Some(danger) = Danger::of(path.as_ref().map(MatchedPath::as_str), status) {
        sentry.saw(danger, source, crate::records::unix_seconds());
    }

    answer
}

#[cfg(test)]
mod tests {
    use super::*;

    const ONE: Option<IpAddr> = Some(IpAddr::V4(std::net::Ipv4Addr::new(203, 0, 113, 7)));

    fn address(number: u32) -> Option<IpAddr> {
        Some(IpAddr::V4((0xcb00_7100 + number).into()))
    }

    #[test]
    fn a_slip_is_no_alert_and_an_attack_is_one() {
        let sentry = Sentry::default();
        (0..4).for_each(|second| sentry.saw(Danger::BreakIn, ONE, second));
        assert_eq!(sentry.take_alerts(10), []);

        sentry.saw(Danger::BreakIn, ONE, 20);
        let alert = Alert { danger: Danger::BreakIn, source: ONE, began_at: 0, last_at: 20, times: 5 };
        assert_eq!(sentry.take_alerts(30), std::slice::from_ref(&alert));
        assert_eq!(sentry.take_alerts(40), [], "it has been told");

        sentry.saw(Danger::BreakIn, ONE, 50);
        assert_eq!(sentry.take_alerts(60), [Alert { last_at: 50, times: 6, ..alert }]);
    }

    #[test]
    fn slips_far_apart_do_not_add_up() {
        let sentry = Sentry::default();

        for slip in 0..20 {
            sentry.saw(Danger::Cheating, ONE, slip * WINDOW_SECONDS / 3);
            assert_eq!(sentry.take_alerts(slip * WINDOW_SECONDS / 3), []);
        }
    }

    #[test]
    fn notices_an_attack_from_many_addresses() {
        let sentry = Sentry::default();
        (0..50).for_each(|number| sentry.saw(Danger::BreakIn, address(number), 0));

        let alerts = sentry.take_alerts(1);
        assert_eq!(alerts.len(), 1);
        assert_eq!((alerts[0].source, alerts[0].times), (None, 50));
    }

    #[test]
    fn remembers_only_so_many_addresses() {
        let sentry = Sentry::default();
        (0..MOST_SOURCES as u32 * 2).for_each(|number| sentry.saw(Danger::Probing, address(number), 0));
        assert_eq!(sentry.counts().0.len(), MOST_SOURCES);

        assert_eq!(sentry.take_alerts(WINDOW_SECONDS)[0].times, MOST_SOURCES as u32 * 2);
        assert!(sentry.counts().0.is_empty());
    }

    #[test]
    fn tells_an_attack_from_what_happens_to_anybody() {
        let of = |path, status| Danger::of(path, StatusCode::from_u16(status).unwrap());

        assert_eq!(of(None, 404), Some(Danger::Probing));
        assert_eq!(of(Some("/v1/flights/{id}"), 404), None);
        assert_eq!(of(Some("/v1/account/sign-in/finish"), 401), Some(Danger::BreakIn));
        assert_eq!(of(Some("/v1/school"), 401), None);
        assert_eq!(of(Some("/v1/school/{lesson}"), 403), Some(Danger::Cheating));
        assert_eq!(of(Some("/v1/flights/{id}/show"), 422), Some(Danger::Cheating));
        assert_eq!(of(Some("/v1/account/username"), 422), None);
        assert_eq!(of(Some("/v1/play"), 403), Some(Danger::Trespassing));
        assert_eq!(of(Some("/v1/play"), 429), Some(Danger::Flooding));
        assert_eq!(of(Some("/v1/gallery"), 503), Some(Danger::Failing));
        assert_eq!(of(Some("/v1/gallery"), 200), None);
    }
}
