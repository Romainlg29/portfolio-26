//! Keeps one visitor from spoiling the game for everybody else. From `cats`, but that
//! the page may come from another site than the server: `ALLOWED_ORIGINS`.
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv6Addr};
use std::sync::{Arc, Mutex, MutexGuard};
use tokio::time::Instant;

const MOST_SOCKETS: usize = 1000;
/// A whole household or school may share one address.
const MOST_SOCKETS_EACH: usize = 20;
/// Past this many addresses, those that have been quiet are forgotten.
const MOST_REMEMBERED: usize = 1000;
/// How many at once, and how many a second after that.
const CONNECTING: Limit = Limit { at_once: 30.0, a_second: 0.5 };
/// New pilots and new callsigns, each of which is written to the disk.
const ENLISTING: Limit = Limit { at_once: 10.0, a_second: 1.0 / 60.0 };
/// A page says in each visit where its notices go, and when somebody changes how often.
const SUBSCRIBING: Limit = Limit { at_once: 30.0, a_second: 1.0 / 60.0 };
/// Flights that pages send in, each of which stays on the disk.
/// A lesson of the school is two of them: one to keep, and one to be judged.
const UPLOADING: Limit = Limit { at_once: 40.0, a_second: 1.0 / 15.0 };

/// All that has to do with accounts, codes that are tried out among it.
const ASKING: Limit = Limit { at_once: 60.0, a_second: 0.5 };
const CREATING: Limit = Limit { at_once: 5.0, a_second: 1.0 / 600.0 };

#[derive(Clone, Copy)]
struct Limit {
    at_once: f32,
    a_second: f32,
}

/// Fills up again with time, and is empty for whoever asks too often.
struct Allowance {
    left: f32,
    since: Instant,
    limit: Limit,
}

impl Allowance {
    fn new(limit: Limit, now: Instant) -> Self {
        Self { left: limit.at_once, since: now, limit }
    }

    fn left(&self, now: Instant) -> f32 {
        let gained = now.duration_since(self.since).as_secs_f32() * self.limit.a_second;

        (self.left + gained).min(self.limit.at_once)
    }

    fn is_full(&self, now: Instant) -> bool {
        self.left(now) >= self.limit.at_once
    }

    fn take(&mut self, now: Instant) -> bool {
        self.left = self.left(now);
        self.since = now;
        let is_enough = self.left >= 1.0;

        if is_enough {
            self.left -= 1.0;
        }

        is_enough
    }
}

struct Visitor {
    sockets: usize,
    connecting: Allowance,
    enlisting: Allowance,
    subscribing: Allowance,
    uploading: Allowance,
    asking: Allowance,
    creating: Allowance,
}

impl Visitor {
    fn new(now: Instant) -> Self {
        Self {
            sockets: 0,
            connecting: Allowance::new(CONNECTING, now),
            enlisting: Allowance::new(ENLISTING, now),
            subscribing: Allowance::new(SUBSCRIBING, now),
            uploading: Allowance::new(UPLOADING, now),
            asking: Allowance::new(ASKING, now),
            creating: Allowance::new(CREATING, now),
        }
    }

    /// Whether forgetting them would allow them nothing more.
    fn is_quiet(&self, now: Instant) -> bool {
        self.sockets == 0
            && [
                &self.connecting,
                &self.enlisting,
                &self.subscribing,
                &self.uploading,
                &self.asking,
                &self.creating,
            ]
            .iter()
            .all(|allowance| allowance.is_full(now))
    }
}

#[derive(Default)]
struct Visitors {
    sockets: usize,
    known: HashMap<IpAddr, Visitor>,
}

impl Visitors {
    fn visitor(&mut self, address: IpAddr, now: Instant) -> &mut Visitor {
        if self.known.len() >= MOST_REMEMBERED {
            self.known.retain(|_, visitor| !visitor.is_quiet(now));
        }

        self.known.entry(address).or_insert_with(|| Visitor::new(now))
    }
}

#[derive(Clone, Default)]
pub struct Guard {
    visitors: Arc<Mutex<Visitors>>,
    /// Other sites whose pages may connect, such as `https://romain-legall.fr`
    origins: Arc<[String]>,
}

/// Lets one socket in, for as long as it is kept.
pub struct Pass {
    guard: Guard,
    pub address: Option<IpAddr>,
}

impl Guard {
    /// From a list with commas between the origins.
    pub fn new(origins: &str) -> Self {
        let origins = origins
            .split(',')
            .map(|origin| origin.trim().trim_end_matches('/').to_ascii_lowercase())
            .filter(|origin| !origin.is_empty())
            .collect();

        Self { visitors: Arc::default(), origins }
    }

    /// The same sites, for those who may read the leaderboard from their page.
    pub fn origins(&self) -> Vec<HeaderValue> {
        self.origins.iter().filter_map(|origin| origin.parse().ok()).collect()
    }

    fn open(&self) -> MutexGuard<'_, Visitors> {
        self.visitors.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn admit(&self, headers: &HeaderMap) -> Result<Pass, StatusCode> {
        if !self.is_welcome(headers) {
            return Err(StatusCode::FORBIDDEN);
        }

        let now = Instant::now();
        let address = address_of(headers);
        let mut visitors = self.open();

        if visitors.sockets >= MOST_SOCKETS {
            return Err(StatusCode::SERVICE_UNAVAILABLE);
        }

        if let Some(address) = address {
            let visitor = visitors.visitor(address, now);

            if visitor.sockets >= MOST_SOCKETS_EACH || !visitor.connecting.take(now) {
                return Err(StatusCode::TOO_MANY_REQUESTS);
            }

            visitor.sockets += 1;
        }

        visitors.sockets += 1;

        Ok(Pass { guard: self.clone(), address })
    }

    /// Lets one flight be sent in, from the same pages as sockets.
    pub fn admit_upload(&self, headers: &HeaderMap) -> Result<(), StatusCode> {
        if !self.is_welcome(headers) {
            return Err(StatusCode::FORBIDDEN);
        }

        let may_upload = self.take(headers, |visitor| &mut visitor.uploading);

        if may_upload { Ok(()) } else { Err(StatusCode::TOO_MANY_REQUESTS) }
    }

    /// Only for pages. As a cookie comes along by itself, whoever does not say where they are from
    /// gets nothing.
    pub fn admit_account(&self, headers: &HeaderMap) -> Result<(), StatusCode> {
        if !self.is_from_page(headers) {
            return Err(StatusCode::FORBIDDEN);
        }

        let may_ask = self.take(headers, |visitor| &mut visitor.asking);

        if may_ask { Ok(()) } else { Err(StatusCode::TOO_MANY_REQUESTS) }
    }

    /// Two who have the same are most likely in one place. None where the proxy does not say.
    pub fn address(&self, headers: &HeaderMap) -> Option<IpAddr> {
        address_of(headers)
    }

    pub fn may_create_account(&self, headers: &HeaderMap) -> bool {
        self.take(headers, |visitor| &mut visitor.creating)
    }

    fn take(&self, headers: &HeaderMap, allowance: fn(&mut Visitor) -> &mut Allowance) -> bool {
        let now = Instant::now();

        address_of(headers).is_none_or(|address| allowance(self.open().visitor(address, now)).take(now))
    }

    /// Whether a browser says that a page of ours asks. It leaves the origin out where a page only
    /// reads from its own site, and says that instead.
    pub fn is_from_page(&self, headers: &HeaderMap) -> bool {
        if headers.contains_key(header::ORIGIN) {
            return self.is_welcome(headers);
        }

        headers.get("sec-fetch-site").is_some_and(|site| site == "same-origin")
    }

    /// Browsers say which page opens a socket, and let any page do it. Without an
    /// origin it is not a browser.
    fn is_welcome(&self, headers: &HeaderMap) -> bool {
        let Some(origin) = headers.get(header::ORIGIN) else {
            return true;
        };
        let Ok(origin) = origin.to_str() else {
            return false;
        };

        if self.origins.iter().any(|allowed| origin.eq_ignore_ascii_case(allowed)) {
            return true;
        }

        let origin = origin.parse::<Uri>().ok();
        let host = headers.get(header::HOST).and_then(|host| host.to_str().ok());

        match (origin.as_ref().and_then(Uri::authority), host) {
            (Some(origin), Some(host)) => origin.as_str().eq_ignore_ascii_case(host),
            _ => false,
        }
    }
}

impl Pass {
    pub fn may_enlist(&self) -> bool {
        self.take(|visitor| &mut visitor.enlisting)
    }

    pub fn may_subscribe(&self) -> bool {
        self.take(|visitor| &mut visitor.subscribing)
    }

    fn take(&self, allowance: fn(&mut Visitor) -> &mut Allowance) -> bool {
        let mut visitors = self.guard.open();

        self.address
            .and_then(|address| visitors.known.get_mut(&address))
            .is_none_or(|visitor| allowance(visitor).take(Instant::now()))
    }
}

impl Drop for Pass {
    fn drop(&mut self) {
        let mut visitors = self.guard.open();
        visitors.sockets -= 1;

        if let Some(visitor) = self.address.and_then(|address| visitors.known.get_mut(&address)) {
            visitor.sockets -= 1;
        }
    }
}

/// Whoever the proxy in front says it is. It adds its own word last, and what comes
/// before may be made up. An address from inside stands for the proxy itself, and must
/// not count as one single visitor.
fn address_of(headers: &HeaderMap) -> Option<IpAddr> {
    let forwarded = headers.get_all("x-forwarded-for").iter().next_back()?.to_str().ok()?;
    let address = forwarded.rsplit(',').next()?.trim().parse::<IpAddr>().ok()?.to_canonical();

    match address {
        IpAddr::V4(address) => {
            let is_inside = address.is_private() || address.is_loopback() || address.is_link_local();

            (!is_inside).then_some(address.into())
        }
        IpAddr::V6(address)
            if address.is_loopback() || address.is_unique_local() || address.is_unicast_link_local() =>
        {
            None
        }
        // One household gets at least this many of them to itself
        IpAddr::V6(address) => Some(Ipv6Addr::from_bits(address.to_bits() & !u128::from(u64::MAX)).into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderName;

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        pairs.iter().map(|(name, value)| (HeaderName::from_static(name), value.parse().unwrap())).collect()
    }

    #[test]
    fn lets_in_only_the_pages_it_knows() {
        let guard = Guard::new("https://romain-legall.fr/, https://www.romain-legall.fr");
        let admits =
            |origin: &str| guard.admit(&headers(&[("host", "combat.example"), ("origin", origin)])).is_ok();

        assert!(admits("https://romain-legall.fr") && admits("https://www.romain-legall.fr"));
        assert!(admits("https://combat.example"), "its own");
        assert!(!admits("https://romain-legall.fr.evil.example") && !admits("null"));
        assert_eq!(guard.origins().len(), 2);
    }

    #[test]
    fn limits_what_one_address_may_do() {
        let guard = Guard::default();
        let headers = headers(&[("x-forwarded-for", "10.0.0.1, 203.0.113.7")]);
        let passes: Vec<_> = (0..MOST_SOCKETS_EACH).map(|_| guard.admit(&headers).ok().unwrap()).collect();
        assert_eq!(guard.admit(&headers).err(), Some(StatusCode::TOO_MANY_REQUESTS));

        let enlisted = (0..30).filter(|_| passes[0].may_enlist()).count();
        assert_eq!(enlisted, ENLISTING.at_once as usize);

        drop(passes);
        assert!(guard.admit(&headers).is_ok());

        let uploaded = (0..60).filter(|_| guard.admit_upload(&headers).is_ok()).count();
        assert_eq!(uploaded, UPLOADING.at_once as usize);
    }

    #[test]
    fn knows_who_is_behind_the_proxy() {
        let address = |forwarded| address_of(&headers(&[("x-forwarded-for", forwarded)]));

        assert_eq!(address("2001:db8:1:2:3:4:5:6"), address("2001:db8:1:2::1"));
        assert_eq!(address("10.0.0.2"), None);
        assert_eq!(address("nonsense"), None);
    }
}
