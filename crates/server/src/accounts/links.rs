//! Signs in a browser that has no passkey, such as a headset's: it shows a code, and the owner
//! types that in a browser where they are signed in. Whoever talks an owner into typing the code
//! of a stranger would get in, so both have to be on the same network.
use super::store::{AccountId, draw_code, plain_code};
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use tokio::time::Instant;

const PATIENCE: Duration = Duration::from_secs(5 * 60);
const MOST: usize = 5000;
/// Some 39 bits. Nobody tries out many in the time that a code is good for.
const CODE_LETTERS: usize = 8;

struct Link {
    code: String,
    /// What the browser that asks says it is
    name: String,
    address: Option<IpAddr>,
    since: Instant,
    owner: Option<AccountId>,
}

/// Those that wait, by the ticket that only the browser that asks is told. They are kept in
/// memory only: a restart has them asked again.
#[derive(Default)]
pub struct Links(Mutex<HashMap<String, Link>>);

/// What the browser that asks is told.
pub struct Asked {
    pub ticket: String,
    pub code: String,
}

#[derive(Debug, Eq, PartialEq)]
pub enum Standing {
    Waiting,
    Approved(AccountId),
    /// Too late, or taken already
    Gone,
}

#[derive(Debug, Eq, PartialEq)]
pub enum Mismatch {
    /// There is no such code, or no more
    BadCode,
    AnotherNetwork,
}

/// None for what cannot be a code. Forgives how it is written.
fn read(text: &str) -> Option<String> {
    let code = plain_code(text);

    (code.len() == CODE_LETTERS).then_some(code)
}

impl Links {
    fn open(&self) -> MutexGuard<'_, HashMap<String, Link>> {
        let mut links = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        links.retain(|_, link| link.since.elapsed() < PATIENCE);

        links
    }

    /// When there are too many the oldest makes room. None in the rare case of a code that is taken.
    pub fn begin(&self, name: String, address: Option<IpAddr>) -> Option<Asked> {
        let mut links = self.open();

        if links.len() >= MOST
            && let Some(oldest) =
                links.iter().min_by_key(|(_, link)| link.since).map(|(ticket, _)| ticket.clone())
        {
            links.remove(&oldest);
        }

        let code = draw_code(CODE_LETTERS);

        if links.values().any(|link| link.code == code) {
            return None;
        }

        let ticket = format!("{:032x}", rand::random::<u128>());
        let link = Link { code: code.clone(), name, address, since: Instant::now(), owner: None };
        links.insert(ticket.clone(), link);

        Some(Asked { ticket, code })
    }

    /// Finds the browser that shows that code, for somebody at that address.
    fn find<T>(
        &self,
        code: &str,
        address: Option<IpAddr>,
        act: impl FnOnce(&mut Link) -> T,
    ) -> Result<T, Mismatch> {
        let code = read(code).ok_or(Mismatch::BadCode)?;
        let mut links = self.open();
        let link = links
            .values_mut()
            .find(|link| link.code == code && link.owner.is_none())
            .ok_or(Mismatch::BadCode)?;

        if link.address == address { Ok(act(link)) } else { Err(Mismatch::AnotherNetwork) }
    }

    /// Which browser it is that shows that code.
    pub fn look(&self, code: &str, address: Option<IpAddr>) -> Result<String, Mismatch> {
        self.find(code, address, |link| link.name.clone())
    }

    /// Lets that browser in, once.
    pub fn approve(&self, code: &str, address: Option<IpAddr>, owner: AccountId) -> Result<(), Mismatch> {
        self.find(code, address, |link| link.owner = Some(owner))
    }

    /// How it stands for the browser that asked. Its ticket is worth nothing once it is approved.
    pub fn take(&self, ticket: &str) -> Standing {
        let mut links = self.open();

        match links.get(ticket).map(|link| link.owner) {
            None => Standing::Gone,
            Some(None) => Standing::Waiting,
            Some(Some(owner)) => {
                links.remove(ticket);

                Standing::Approved(owner)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn a_code_is_good_for_five_minutes() {
        let links = Links::default();
        let asked = links.begin("Quest".into(), None).unwrap();
        tokio::time::advance(PATIENCE - Duration::from_secs(1)).await;
        assert_eq!(links.look(&asked.code, None), Ok("Quest".into()));

        tokio::time::advance(Duration::from_secs(1)).await;
        assert_eq!(links.approve(&asked.code, None, 1), Err(Mismatch::BadCode));
        assert_eq!(links.take(&asked.ticket), Standing::Gone);
    }

    #[tokio::test(start_paused = true)]
    async fn the_oldest_makes_room() {
        let links = Links::default();
        let first = links.begin("Quest".into(), None).unwrap();
        tokio::time::advance(Duration::from_secs(1)).await;
        let second = links.begin("Quest".into(), None).unwrap();
        tokio::time::advance(Duration::from_secs(1)).await;
        while links.open().len() < MOST {
            links.begin(String::new(), None);
        }
        assert_eq!(links.take(&first.ticket), Standing::Waiting);

        links.begin(String::new(), None).unwrap();
        assert_eq!(links.take(&first.ticket), Standing::Gone);
        assert_eq!(links.take(&second.ticket), Standing::Waiting);
    }
}
