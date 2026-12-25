//! Tells whoever asked for it that somebody looks for a fight, also with no page open:
//! web push, RFC 8030 and 8292. A notice says nothing but that it came, so there is
//! nothing to encrypt, and what it reads is the page's (`public/dogfight-notices.js`).
use crate::records::Records;
use aws_lc_rs::rand::SystemRandom;
use aws_lc_rs::signature::{ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair, KeyPair};
use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use reqwest::{Client, StatusCode, Url, header, redirect};
use serde_json::json;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::task::JoinSet;

/// Who runs the push services of the browsers there are. A page says where its notices
/// go, and this server must not be sent anywhere else.
const SERVICES: [&str; 5] = [
    "fcm.googleapis.com",
    "jmt17.google.com",
    "push.services.mozilla.com",
    "push.apple.com",
    "notify.windows.com",
];
const LONGEST_ENDPOINT: usize = 1024;
/// Where a push service finds out who sends too much.
const CONTACT: &str = "https://romain-legall.fr";
/// A phone that was off for longer gets nothing: nobody waits that long.
const KEPT_SECONDS: &str = "300";
const PATIENCE: Duration = Duration::from_secs(10);
const AT_ONCE: usize = 20;
/// A pass may last a day, and Apple wants it renewed once an hour at most.
const PASS_LASTS: Duration = Duration::from_secs(12 * 60 * 60);
const PASS_RENEWED_AFTER: Duration = Duration::from_secs(6 * 60 * 60);
const LONGEST_REASON: usize = 200;

type Failure = Box<dyn std::error::Error + Send + Sync>;

struct Inner {
    client: Client,
    key: EcdsaKeyPair,
    /// What each push service is shown, and since when
    passes: Mutex<HashMap<String, (String, SystemTime)>>,
    is_service: fn(&Url) -> bool,
}

#[derive(Clone)]
pub struct Notices(Arc<Inner>);

/// Whether a browser may have its notices from there.
pub fn is_push_service(address: &Url) -> bool {
    let is_plain = address.scheme() == "https"
        && address.port().is_none()
        && address.username().is_empty()
        && address.password().is_none();

    is_plain
        && address.host_str().is_some_and(|host| {
            SERVICES.iter().any(|service| {
                host.strip_suffix(service).is_some_and(|before| before.is_empty() || before.ends_with('.'))
            })
        })
}

impl Notices {
    /// With the key that the records keep, made at the first start.
    pub fn new(records: &Records, is_service: fn(&Url) -> bool) -> Result<Self, Box<dyn std::error::Error>> {
        let random = SystemRandom::new();
        let new_key = EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &random)
            .map_err(|_| "no key could be made")?;
        let key = records.push_key(new_key.as_ref())?;
        let key = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &key)
            .map_err(|_| "the key that was kept is of no use")?;
        let client = Client::builder().timeout(PATIENCE).redirect(redirect::Policy::none()).build()?;

        Ok(Self(Arc::new(Inner { client, key, passes: Mutex::default(), is_service })))
    }

    /// The public half of the key, by which a browser knows who may send it something.
    pub fn public_key(&self) -> String {
        BASE64_URL_SAFE_NO_PAD.encode(self.0.key.public_key())
    }

    pub fn accepts(&self, endpoint: &str) -> bool {
        endpoint.len() <= LONGEST_ENDPOINT
            && Url::parse(endpoint).is_ok_and(|address| (self.0.is_service)(&address))
    }

    /// Tells them all, and forgets those who are gone.
    pub async fn send(&self, records: &Records, endpoints: Vec<String>) {
        let mut under_way = JoinSet::new();

        for endpoint in endpoints {
            if under_way.len() >= AT_ONCE {
                under_way.join_next().await;
            }

            let (notices, records) = (self.clone(), records.clone());
            under_way.spawn(async move {
                match notices.push(&endpoint).await {
                    Ok(true) => {}
                    Ok(false) => {
                        if let Err(error) = records.unsubscribe(endpoint).await {
                            tracing::error!(%error);
                        }
                    }
                    Err(error) => tracing::warn!(%error, "a notice did not go out"),
                }
            });
        }

        under_way.join_all().await;
    }

    /// False where nobody listens any more. The address stays out of the log, as
    /// whoever has it could try to use it.
    async fn push(&self, endpoint: &str) -> Result<bool, Failure> {
        let address = Url::parse(endpoint)?;
        let service = address.origin().ascii_serialization();
        let answer = self
            .0
            .client
            .post(address)
            .header(header::AUTHORIZATION, self.pass(&service)?)
            .header(header::CONTENT_LENGTH, 0)
            .header("TTL", KEPT_SECONDS)
            .header("Urgency", "high")
            // A newer one takes the place of one that has not arrived
            .header("Topic", "dogfight")
            .send()
            .await
            .map_err(reqwest::Error::without_url)?;
        let status = answer.status();

        if status.is_success() {
            return Ok(true);
        }

        if matches!(status, StatusCode::NOT_FOUND | StatusCode::GONE) {
            return Ok(false);
        }

        let reason = answer.text().await.map_err(reqwest::Error::without_url)?;
        let reason: String = reason.chars().take(LONGEST_REASON).collect();

        Err(format!("{service} answers {status}: {reason}").into())
    }

    /// Shows a push service that the notice comes from who the browser agreed to.
    fn pass(&self, service: &str) -> Result<String, Failure> {
        let now = SystemTime::now();
        let mut passes = self.0.passes.lock().unwrap_or_else(|poisoned| poisoned.into_inner());

        if let Some((pass, since)) = passes.get(service)
            && now.duration_since(*since).is_ok_and(|age| age < PASS_RENEWED_AFTER)
        {
            return Ok(pass.clone());
        }

        let expires = (now + PASS_LASTS).duration_since(UNIX_EPOCH)?.as_secs();
        let head = json!({ "typ": "JWT", "alg": "ES256" }).to_string();
        let claims = json!({ "aud": service, "exp": expires, "sub": CONTACT }).to_string();
        let [head, claims] = [head, claims].map(|part| BASE64_URL_SAFE_NO_PAD.encode(part));
        let signed = format!("{head}.{claims}");
        let signature = self
            .0
            .key
            .sign(&SystemRandom::new(), signed.as_bytes())
            .map_err(|_| "a pass could not be signed")?;
        let signature = BASE64_URL_SAFE_NO_PAD.encode(signature);
        let pass = format!("vapid t={signed}.{signature}, k={}", self.public_key());
        // Subdomains are many, and an old pass is of no use
        passes.retain(|_, (_, since)| now.duration_since(*since).is_ok_and(|age| age < PASS_RENEWED_AFTER));
        passes.insert(service.into(), (pass.clone(), now));

        Ok(pass)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use aws_lc_rs::signature::{ECDSA_P256_SHA256_FIXED, UnparsedPublicKey};

    #[tokio::test]
    async fn sends_to_push_services_only() {
        let notices = Notices::new(&Records::in_memory(), is_push_service).unwrap();

        for endpoint in [
            "https://fcm.googleapis.com/fcm/send/abc:def",
            "https://updates.push.services.mozilla.com/wpush/v2/abc",
            "https://web.push.apple.com/abc",
            "https://db5p.notify.windows.com/w/?token=abc",
        ] {
            assert!(notices.accepts(endpoint), "{endpoint}");
        }

        for endpoint in [
            "http://fcm.googleapis.com/fcm/send/abc",
            "https://fcm.googleapis.com:8443/fcm/send/abc",
            "https://fcm.googleapis.com@evil.example/",
            "https://evilfcm.googleapis.com/",
            "https://web.push.apple.com.evil.example/",
            "https://127.0.0.1/",
            "not an address",
        ] {
            assert!(!notices.accepts(endpoint), "{endpoint}");
        }
    }

    #[tokio::test]
    async fn signs_a_pass_that_the_public_key_proves() {
        let records = Records::in_memory();
        let notices = Notices::new(&records, is_push_service).unwrap();
        let pass = notices.pass("https://web.push.apple.com").unwrap();
        let (token, key) = pass.strip_prefix("vapid t=").unwrap().split_once(", k=").unwrap();
        assert_eq!(key, notices.public_key());

        let (signed, signature) = token.rsplit_once('.').unwrap();
        let read = |part: &str| BASE64_URL_SAFE_NO_PAD.decode(part).unwrap();
        UnparsedPublicKey::new(&ECDSA_P256_SHA256_FIXED, read(key))
            .verify(signed.as_bytes(), &read(signature))
            .unwrap();
        let claims: serde_json::Value =
            serde_json::from_slice(&read(signed.split_once('.').unwrap().1)).unwrap();
        assert_eq!(claims["aud"], "https://web.push.apple.com");

        assert_eq!(notices.pass("https://web.push.apple.com").unwrap(), pass, "not signed anew each time");
        let restarted = Notices::new(&records, is_push_service).unwrap();
        assert_eq!(restarted.public_key(), notices.public_key(), "browsers hold on to it");
    }
}
