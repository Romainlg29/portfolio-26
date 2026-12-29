//! Accounts, for whoever wants to be the same pilot in every browser. One signs in with a
//! passkey, and there is neither a password nor an address to steal. Without `ACCOUNTS_DOMAIN`
//! there are none.
mod api;
mod ceremonies;
mod cookie;
mod links;
mod offers;
mod settings;
mod store;
mod usernames;

pub use api::router;
pub use store::Session;
pub use usernames::Username;

use crate::records::{Records, RecordsError};
use axum::http::HeaderMap;
use ceremonies::Ceremonies;
use links::Links;
use offers::Offers;
use webauthn_rs::prelude::{Url, Webauthn, WebauthnBuilder};

pub struct Accounts {
    webauthn: Webauthn,
    ceremonies: Ceremonies,
    links: Links,
    offers: Offers,
}

impl Accounts {
    /// `domain` is what passkeys are bound to for good, such as `romain-legall.fr`. The pages
    /// at `origins`, with commas between them, may ask for them: without any, those of the domain.
    pub fn new(domain: &str, origins: &str) -> Result<Self, Box<dyn std::error::Error>> {
        let origins = origins
            .split(',')
            .map(str::trim)
            .filter(|origin| !origin.is_empty())
            .map(Url::parse)
            .collect::<Result<Vec<_>, _>>()?;
        let origins =
            if origins.is_empty() { vec![Url::parse(&format!("https://{domain}"))?] } else { origins };
        let (first, others) = origins.split_first().ok_or("accounts need an origin")?;
        let mut builder = WebauthnBuilder::new(domain, first)?.rp_name(domain);

        for origin in others {
            // The first one is looked at by the builder
            if origin.domain().is_none_or(|host| host != domain && !host.ends_with(&format!(".{domain}"))) {
                return Err(format!("{origin} is not of {domain}").into());
            }

            builder = builder.append_allowed_origin(origin);
        }

        Ok(Self {
            webauthn: builder.build()?,
            ceremonies: Ceremonies::default(),
            links: Links::default(),
            offers: Offers::default(),
        })
    }
}

/// Who is signed in, by what their browser sends along.
pub async fn session_of(records: &Records, headers: &HeaderMap) -> Result<Option<Session>, RecordsError> {
    match cookie::read(headers) {
        Some(token) => records.session(token).await,
        None => Ok(None),
    }
}
