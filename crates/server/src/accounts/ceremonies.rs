//! What a passkey is asked for, until it has answered. Each question is answered once at most,
//! and soon. They are kept in memory only: a restart has them asked again.
use super::store::AccountId;
use super::usernames::Username;
use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tokio::time::Instant;
use uuid::Uuid;
use webauthn_rs::prelude::{DiscoverableAuthentication, PasskeyAuthentication, PasskeyRegistration};

/// As long as a browser is told to wait for one, and a little more.
const PATIENCE: Duration = Duration::from_secs(5 * 60);
const MOST: usize = 10_000;

pub enum Ceremony {
    Create {
        username: Username,
        handle: Uuid,
        asked: PasskeyRegistration,
    },
    SignIn {
        asked: DiscoverableAuthentication,
    },
    /// For somebody who is signed in, and shows that it is still them
    Confirm {
        account: AccountId,
        asked: PasskeyAuthentication,
    },
    Add {
        account: AccountId,
        asked: PasskeyRegistration,
    },
    Recover {
        account: AccountId,
        code_hash: String,
        asked: PasskeyRegistration,
    },
}

#[derive(Default)]
pub struct Ceremonies(Mutex<HashMap<String, (Instant, Ceremony)>>);

impl Ceremonies {
    /// Returns the ticket to answer with. When there are too many the oldest makes room, so that
    /// whoever asks without end keeps nobody else out.
    pub fn begin(&self, ceremony: Ceremony) -> String {
        let now = Instant::now();
        let mut open = self.0.lock().unwrap_or_else(PoisonError::into_inner);

        if open.len() >= MOST {
            open.retain(|_, (since, _)| now.duration_since(*since) < PATIENCE);
        }
        if open.len() >= MOST
            && let Some(oldest) =
                open.iter().min_by_key(|(_, (since, _))| *since).map(|(ticket, _)| ticket.clone())
        {
            open.remove(&oldest);
        }

        let ticket = format!("{:032x}", rand::random::<u128>());
        open.insert(ticket.clone(), (now, ceremony));

        ticket
    }

    /// What was asked with that ticket, which is worth nothing from then on.
    pub fn take(&self, ticket: &str) -> Option<Ceremony> {
        let (since, ceremony) = self.0.lock().unwrap_or_else(PoisonError::into_inner).remove(ticket)?;

        (since.elapsed() < PATIENCE).then_some(ceremony)
    }
}
