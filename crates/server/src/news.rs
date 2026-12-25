//! When a search is worth a notice to those who asked for them.
use crate::records::PilotId;
use std::collections::HashMap;
use std::time::Duration;
use tokio::time::Instant;

/// Who finds somebody by then, or thinks better of it, is no news to anybody else.
pub const NEWS_AFTER: Duration = Duration::from_secs(30);
/// Leaving the queue and coming back does not make somebody news again before this.
const SAME_PILOT_AGAIN: Duration = Duration::from_secs(5 * 60);

struct Told {
    /// When the search began that was told of
    search: Instant,
    at: Instant,
}

/// Whose searches have been told of lately.
#[derive(Default)]
pub struct News(HashMap<PilotId, Told>);

impl News {
    /// Whether any of them is news, who are told by who looks and since when. From then
    /// on it is none.
    pub fn is_any(&mut self, searches: &[(PilotId, Instant)], now: Instant) -> bool {
        let is_recent = |told: &Told| now.duration_since(told.at) < SAME_PILOT_AGAIN;
        self.0.retain(|pilot, told| is_recent(told) || searches.contains(&(*pilot, told.search)));
        let mut is_any = false;

        for &(pilot, search) in searches {
            let is_known = self.0.get(&pilot).is_some_and(|told| told.search == search || is_recent(told));

            if now.duration_since(search) >= NEWS_AFTER && !is_known {
                self.0.insert(pilot, Told { search, at: now });
                is_any = true;
            }
        }

        is_any
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_search_is_news_once_and_not_at_first() {
        let start = Instant::now();
        let mut news = News::default();
        let search = [(1, start)];

        assert!(!news.is_any(&search, start + Duration::from_secs(29)));
        assert!(news.is_any(&search, start + NEWS_AFTER));
        assert!(!news.is_any(&search, start + Duration::from_secs(31)));
        assert!(!news.is_any(&search, start + Duration::from_secs(3600)), "however long it goes on");
    }

    #[test]
    fn who_searches_again_and_again_is_no_news() {
        let start = Instant::now();
        let at = |seconds| start + Duration::from_secs(seconds);
        let mut news = News::default();
        assert!(news.is_any(&[(1, start)], at(30)));
        assert!(!news.is_any(&[], at(40)));

        assert!(!news.is_any(&[(1, at(50))], at(100)));
        assert!(news.is_any(&[(1, at(50)), (2, at(60))], at(101)), "but somebody else is");
        assert!(news.is_any(&[(1, at(50))], at(331)), "and so is who still waits by then");
    }
}
