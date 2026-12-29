//! Signs in a headset by its camera: the owner has a QR code shown where they are signed in, and
//! whoever reads it is in. Nobody is asked once more, as the owner may have the headset on by
//! then. So a passkey is asked for before it is shown, and it is good once, for two minutes, and on
//! the owner's own network only.
use super::links::Mismatch;
use super::store::{AccountId, draw_code, plain_code};
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use tokio::time::Instant;

const PATIENCE: Duration = Duration::from_secs(2 * 60);
/// So long the owner can still be told who took it.
const MEMORY: Duration = Duration::from_secs(4 * 60);
/// Some 99 bits: the most that the smallest QR code holds and still forgives a smudge.
const CODE_LETTERS: usize = 20;

struct Offer {
    code: String,
    address: Option<IpAddr>,
    since: Instant,
    /// What the browser that took it says it is
    taken_by: Option<String>,
}

/// One for each account at most: another one takes its place. In memory only.
#[derive(Default)]
pub struct Offers(Mutex<HashMap<AccountId, Offer>>);

#[derive(Debug, Eq, PartialEq)]
pub enum OfferStanding {
    Open,
    TakenBy(String),
    Gone,
}

impl Offers {
    fn open(&self) -> MutexGuard<'_, HashMap<AccountId, Offer>> {
        let mut offers = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        offers.retain(|_, offer| offer.since.elapsed() < MEMORY);

        offers
    }

    /// Returns what the QR code says.
    pub fn make(&self, account: AccountId, address: Option<IpAddr>) -> String {
        let code = draw_code(CODE_LETTERS);
        let offer = Offer { code: code.clone(), address, since: Instant::now(), taken_by: None };
        self.open().insert(account, offer);

        code
    }

    /// Whose it is, once.
    pub fn take(&self, code: &str, address: Option<IpAddr>, name: String) -> Result<AccountId, Mismatch> {
        let code = plain_code(code);
        let mut offers = self.open();
        let (account, offer) = offers
            .iter_mut()
            .find(|(_, offer)| {
                offer.code == code && offer.taken_by.is_none() && offer.since.elapsed() < PATIENCE
            })
            .ok_or(Mismatch::BadCode)?;

        if offer.address != address {
            return Err(Mismatch::AnotherNetwork);
        }

        offer.taken_by = Some(name);

        Ok(*account)
    }

    /// For the owner, who waits to see that it worked.
    pub fn standing(&self, account: AccountId) -> OfferStanding {
        match self.open().get(&account) {
            Some(Offer { taken_by: Some(name), .. }) => OfferStanding::TakenBy(name.clone()),
            Some(offer) if offer.since.elapsed() < PATIENCE => OfferStanding::Open,
            _ => OfferStanding::Gone,
        }
    }

    /// Nobody is to take it any more.
    pub fn withdraw(&self, account: AccountId) {
        self.open().remove(&account);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn it_is_good_once_and_for_two_minutes() {
        let offers = Offers::default();
        let first = offers.make(1, None);
        tokio::time::advance(PATIENCE - Duration::from_secs(1)).await;
        assert_eq!(offers.standing(1), OfferStanding::Open);
        assert_eq!(offers.take(&first, None, "Quest".into()), Ok(1));
        assert_eq!(offers.take(&first, None, "Quest".into()), Err(Mismatch::BadCode));
        assert_eq!(offers.standing(1), OfferStanding::TakenBy("Quest".into()));

        let late = offers.make(1, None);
        tokio::time::advance(PATIENCE).await;
        assert_eq!(offers.take(&late, None, "Quest".into()), Err(Mismatch::BadCode));
        assert_eq!(offers.standing(1), OfferStanding::Gone);
    }

    #[tokio::test]
    async fn another_one_or_none_takes_its_place() {
        let offers = Offers::default();
        let first = offers.make(1, None);
        let second = offers.make(1, None);
        assert_eq!(offers.take(&first, None, String::new()), Err(Mismatch::BadCode));
        offers.withdraw(1);
        assert_eq!(offers.take(&second, None, String::new()), Err(Mismatch::BadCode));
    }
}
