//! `/v1/account`: every address that has to do with accounts. The README lists them.
use super::ceremonies::Ceremony;
use super::links::{Mismatch, Standing};
use super::offers::OfferStanding;
use super::settings::Changed;
use super::store::{Obstacle, SESSION_SECONDS, Session, SignedIn, read_code};
use super::usernames::Username;
use super::{Accounts, cookie, session_of};
use crate::lobby::Lobby;
use crate::records::RecordsError;
use crate::session::LONGEST_TOKEN;
use axum::extract::{DefaultBodyLimit, FromRequestParts, Path, State};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::Arc;
use tower_http::set_header::SetResponseHeaderLayer;
use uuid::Uuid;
use webauthn_rs::prelude::{
    CreationChallengeResponse, PublicKeyCredential, RegisterPublicKeyCredential, WebauthnError,
};
use webauthn_rs_proto::ResidentKeyRequirement;

const LARGEST: usize = 64 * 1024;
const LONGEST_NAME: usize = 40;

pub fn router() -> Router<Lobby> {
    Router::new()
        .route("/", get(show))
        .route("/create/begin", post(begin_create))
        .route("/create/finish", post(finish_create))
        .route("/sign-in/begin", post(begin_sign_in))
        .route("/sign-in/finish", post(finish_sign_in))
        .route("/recover/begin", post(begin_recover))
        .route("/recover/finish", post(finish_recover))
        .route("/link/begin", post(begin_link))
        .route("/link/finish", post(finish_link))
        .route("/link/look", post(look_at_link))
        .route("/link/approve", post(approve_link))
        .route("/offer/make", post(make_offer))
        .route("/offer/standing", post(offer_standing))
        .route("/offer/withdraw", post(withdraw_offer))
        .route("/offer/take", post(take_offer))
        .route("/confirm/begin", post(begin_confirm))
        .route("/confirm/finish", post(finish_confirm))
        .route("/passkeys/begin", post(begin_add))
        .route("/passkeys/finish", post(finish_add))
        .route("/passkeys/{id}/remove", post(remove_passkey))
        .route("/recovery-codes", post(renew_codes))
        .route("/username", post(change_username))
        .route("/settings", get(settings).post(keep_settings))
        .route("/export", post(export))
        .route("/sign-out", post(sign_out))
        .route("/sign-out-everywhere", post(sign_out_everywhere))
        .route("/delete", post(delete))
        .layer(DefaultBodyLimit::max(LARGEST))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        ))
}

/// Why something was not done, as the page is told.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
enum Refusal {
    /// This server has no accounts
    NoAccounts,
    /// From a page that has nothing to ask here
    NotWelcome,
    TooMany,
    /// Nobody is signed in
    SignedOut,
    /// Somebody is
    SignedIn,
    /// A passkey has to be shown first, at `confirm`
    Unconfirmed,
    BadUsername,
    BadSettings,
    UsernameTaken,
    HasAccount,
    /// A fight is on: it ends first
    Fighting,
    /// It took too long, or was answered already
    Expired,
    /// It is not from a passkey that is known here
    BadPasskey,
    BadCode,
    /// The browser that shows the code is somewhere else
    AnotherNetwork,
    MostPasskeys,
    LastPasskey,
    Gone,
    Full,
    /// Something is wrong here, not there
    Unavailable,
}

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        let status = match self {
            Self::NoAccounts | Self::Gone => StatusCode::NOT_FOUND,
            Self::NotWelcome | Self::Unconfirmed | Self::AnotherNetwork => StatusCode::FORBIDDEN,
            Self::TooMany => StatusCode::TOO_MANY_REQUESTS,
            Self::SignedOut | Self::BadPasskey | Self::BadCode => StatusCode::UNAUTHORIZED,
            Self::BadUsername | Self::BadSettings => StatusCode::UNPROCESSABLE_ENTITY,
            Self::SignedIn
            | Self::UsernameTaken
            | Self::HasAccount
            | Self::Fighting
            | Self::MostPasskeys
            | Self::LastPasskey => StatusCode::CONFLICT,
            Self::Expired => StatusCode::GONE,
            Self::Full | Self::Unavailable => StatusCode::SERVICE_UNAVAILABLE,
        };

        (status, Json(json!({ "reason": self }))).into_response()
    }
}

impl From<RecordsError> for Refusal {
    fn from(error: RecordsError) -> Self {
        tracing::error!(%error);

        Self::Unavailable
    }
}

impl From<Obstacle> for Refusal {
    fn from(obstacle: Obstacle) -> Self {
        match obstacle {
            Obstacle::UsernameTaken => Self::UsernameTaken,
            Obstacle::HasAccount => Self::HasAccount,
            Obstacle::Full => Self::Full,
            Obstacle::MostPasskeys => Self::MostPasskeys,
            Obstacle::LastPasskey => Self::LastPasskey,
            Obstacle::Gone => Self::Gone,
        }
    }
}

impl From<Mismatch> for Refusal {
    fn from(mismatch: Mismatch) -> Self {
        match mismatch {
            Mismatch::BadCode => Self::BadCode,
            Mismatch::AnotherNetwork => Self::AnotherNetwork,
        }
    }
}

/// What a passkey has said was not what was asked.
fn bad_passkey(error: WebauthnError) -> Refusal {
    tracing::info!(%error, "refused a passkey");

    Refusal::BadPasskey
}

/// A failure to ask, which is no fault of the visitor's.
fn cannot_ask(error: WebauthnError) -> Refusal {
    tracing::error!(%error, "could not ask for a passkey");

    Refusal::Unavailable
}

type Answer<T> = Result<T, Refusal>;

/// Some page of the site asks, and not too often. Every address here needs it.
struct Visit {
    accounts: Arc<Accounts>,
    headers: HeaderMap,
}

impl FromRequestParts<Lobby> for Visit {
    type Rejection = Refusal;

    async fn from_request_parts(parts: &mut Parts, lobby: &Lobby) -> Answer<Self> {
        let accounts = lobby.accounts().ok_or(Refusal::NoAccounts)?;
        lobby.guard().admit_account(&parts.headers).map_err(|status| match status {
            StatusCode::TOO_MANY_REQUESTS => Refusal::TooMany,
            _ => Refusal::NotWelcome,
        })?;

        Ok(Self { accounts, headers: parts.headers.clone() })
    }
}

/// Somebody who is signed in.
struct Owner {
    visit: Visit,
    session: Session,
    token: String,
}

impl FromRequestParts<Lobby> for Owner {
    type Rejection = Refusal;

    async fn from_request_parts(parts: &mut Parts, lobby: &Lobby) -> Answer<Self> {
        let visit = Visit::from_request_parts(parts, lobby).await?;
        let token = cookie::read(&visit.headers).ok_or(Refusal::SignedOut)?.to_owned();
        let session = lobby.records().session(&token).await?.ok_or(Refusal::SignedOut)?;

        Ok(Self { visit, session, token })
    }
}

/// And who has just shown a passkey, for what somebody at an open computer may not do. It is good
/// for one such thing: `use_up`.
struct SureOwner(Owner);

impl FromRequestParts<Lobby> for SureOwner {
    type Rejection = Refusal;

    async fn from_request_parts(parts: &mut Parts, lobby: &Lobby) -> Answer<Self> {
        let owner = Owner::from_request_parts(parts, lobby).await?;

        if owner.session.is_confirmed { Ok(Self(owner)) } else { Err(Refusal::Unconfirmed) }
    }
}

/// A question for a passkey, with the ticket to answer it by.
#[derive(Serialize)]
struct Asked<T> {
    ticket: String,
    #[serde(flatten)]
    options: T,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewPasskey {
    ticket: String,
    credential: RegisterPublicKeyCredential,
    /// What its owner knows it by, such as the kind of device
    #[serde(default)]
    name: String,
}

#[derive(Deserialize)]
struct ShownPasskey {
    ticket: String,
    credential: PublicKeyCredential,
}

#[derive(Deserialize)]
struct Named {
    username: String,
}

#[derive(Deserialize)]
struct Coded {
    code: String,
}

#[derive(Deserialize)]
struct Naming {
    /// What the browser is, such as the kind of device
    #[serde(default)]
    name: String,
}

#[derive(Deserialize)]
struct Taking {
    code: String,
    #[serde(default)]
    name: String,
}

#[derive(Deserialize)]
struct Ticketed {
    ticket: String,
}

impl Accounts {
    fn ask<T>(&self, options: T, ceremony: Ceremony) -> Answer<Json<Asked<T>>> {
        let ticket = self.ceremonies.begin(ceremony);

        Ok(Json(Asked { ticket, options }))
    }

    fn take(&self, ticket: &str) -> Answer<Ceremony> {
        self.ceremonies.take(ticket).ok_or(Refusal::Expired)
    }
}

/// Has the passkey remember whose it is, so that nobody types their name to sign in.
fn remembered(mut options: CreationChallengeResponse) -> CreationChallengeResponse {
    let selection = options.public_key.authenticator_selection.get_or_insert_default();
    selection.require_resident_key = true;
    selection.resident_key = Some(ResidentKeyRequirement::Required);

    options
}

fn read_name(text: &str) -> String {
    let name: String = text.chars().filter(|letter| !letter.is_control()).take(LONGEST_NAME).collect();

    match name.trim() {
        "" => "Passkey".into(),
        name => name.into(),
    }
}

/// It stands in a sentence that asks for trust, so there is room for one plain word only.
fn read_device(text: &str) -> String {
    let word: String = text.chars().take_while(char::is_ascii_alphanumeric).take(20).collect();

    if word.is_empty() { "Browser".into() } else { word }
}

fn signed_in(signed: &SignedIn, body: serde_json::Value) -> Response {
    ([(header::SET_COOKIE, cookie::write(&signed.token, SESSION_SECONDS))], Json(body)).into_response()
}

fn signed_out() -> Response {
    (StatusCode::NO_CONTENT, [(header::SET_COOKIE, cookie::clear())]).into_response()
}

async fn show(State(lobby): State<Lobby>, owner: Owner) -> Answer<Response> {
    let overview = lobby.records().overview(owner.session.account).await?.ok_or(Refusal::SignedOut)?;

    // It lasts from the last visit on
    Ok(([(header::SET_COOKIE, cookie::write(&owner.token, SESSION_SECONDS))], Json(overview)).into_response())
}

async fn begin_create(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(named): Json<Named>,
) -> Answer<impl IntoResponse> {
    if session_of(lobby.records(), &visit.headers).await?.is_some() {
        return Err(Refusal::SignedIn);
    }

    let username = Username::read(&named.username).ok_or(Refusal::BadUsername)?;

    if lobby.records().is_taken(&username).await? {
        return Err(Refusal::UsernameTaken);
    }

    let handle = Uuid::new_v4();
    let (options, asked) = visit
        .accounts
        .webauthn
        .start_passkey_registration(handle, username.as_str(), username.as_str(), None)
        .map_err(cannot_ask)?;

    visit.accounts.ask(remembered(options), Ceremony::Create { username, handle, asked })
}

async fn finish_create(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(new): Json<NewPasskey>,
) -> Answer<Response> {
    let Ceremony::Create { username, handle, asked } = visit.accounts.take(&new.ticket)? else {
        return Err(Refusal::Expired);
    };

    if !lobby.guard().may_create_account(&visit.headers) {
        return Err(Refusal::TooMany);
    }

    let passkey =
        visit.accounts.webauthn.finish_passkey_registration(&new.credential, &asked).map_err(bad_passkey)?;
    let pilot_token = bearer(&visit.headers);
    let (signed, codes) = lobby
        .records()
        .create_account(pilot_token, username, handle, passkey, read_name(&new.name))
        .await??;
    let body = json!({ "username": signed.username, "recoveryCodes": codes });

    Ok(signed_in(&signed, body))
}

/// The pilot that the browser has been until now.
fn bearer(headers: &HeaderMap) -> Option<String> {
    let token = headers.get(header::AUTHORIZATION)?.to_str().ok()?.strip_prefix("Bearer ")?;

    (token.len() <= LONGEST_TOKEN).then(|| token.into())
}

async fn begin_sign_in(visit: Visit) -> Answer<impl IntoResponse> {
    let (mut options, asked) =
        visit.accounts.webauthn.start_discoverable_authentication().map_err(cannot_ask)?;
    // A key is pressed for it. It does not wait in a field to be filled in
    options.mediation = None;

    visit.accounts.ask(options, Ceremony::SignIn { asked })
}

async fn finish_sign_in(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(shown): Json<ShownPasskey>,
) -> Answer<Response> {
    let Ceremony::SignIn { asked } = visit.accounts.take(&shown.ticket)? else {
        return Err(Refusal::Expired);
    };
    let webauthn = &visit.accounts.webauthn;
    let (handle, credential) =
        webauthn.identify_discoverable_authentication(&shown.credential).map_err(bad_passkey)?;
    let (account, mut passkey) =
        lobby.records().passkey_of(handle, credential).await?.ok_or(Refusal::BadPasskey)?;
    let result = webauthn
        .finish_discoverable_authentication_v2(&shown.credential, asked, &passkey)
        .map_err(bad_passkey)?;
    passkey.update_credential(&result);
    let signed = lobby.records().sign_in(account, passkey).await??;
    let body = json!({ "username": signed.username });

    Ok(signed_in(&signed, body))
}

/// For a browser without a passkey, which shows the code.
async fn begin_link(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(naming): Json<Naming>,
) -> Answer<impl IntoResponse> {
    if session_of(lobby.records(), &visit.headers).await?.is_some() {
        return Err(Refusal::SignedIn);
    }

    let address = lobby.guard().address(&visit.headers);
    let asked = visit.accounts.links.begin(read_device(&naming.name), address).ok_or(Refusal::TooMany)?;

    Ok(Json(json!({ "ticket": asked.ticket, "code": asked.code })))
}

/// Asked again and again by the browser that shows the code, until somebody has typed it.
async fn finish_link(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(ticketed): Json<Ticketed>,
) -> Answer<Response> {
    match visit.accounts.links.take(&ticketed.ticket) {
        Standing::Waiting => Ok((StatusCode::ACCEPTED, Json(json!({ "username": null }))).into_response()),
        Standing::Gone => Err(Refusal::Expired),
        Standing::Approved(account) => {
            let signed = lobby.records().sign_in_by_link(account).await??;
            let body = json!({ "username": signed.username });

            Ok(signed_in(&signed, body))
        }
    }
}

/// So that the owner sees whom they let in, before they do.
async fn look_at_link(
    State(lobby): State<Lobby>,
    owner: Owner,
    Json(coded): Json<Coded>,
) -> Answer<impl IntoResponse> {
    let address = lobby.guard().address(&owner.visit.headers);
    let name = owner.visit.accounts.links.look(&coded.code, address)?;

    Ok(Json(json!({ "name": name })))
}

async fn approve_link(
    State(lobby): State<Lobby>,
    SureOwner(owner): SureOwner,
    Json(coded): Json<Coded>,
) -> Answer<StatusCode> {
    let address = lobby.guard().address(&owner.visit.headers);
    owner.visit.accounts.links.approve(&coded.code, address, owner.session.account)?;
    lobby.records().use_up(&owner.token).await?;

    Ok(StatusCode::NO_CONTENT)
}

/// What the owner shows as a QR code, for a headset to read.
async fn make_offer(
    State(lobby): State<Lobby>,
    SureOwner(owner): SureOwner,
) -> Answer<Json<serde_json::Value>> {
    let address = lobby.guard().address(&owner.visit.headers);
    // Before it is made, so that no one passkey makes two
    lobby.records().use_up(&owner.token).await?;
    let code = owner.visit.accounts.offers.make(owner.session.account, address);

    Ok(Json(json!({ "code": code })))
}

/// Asked again and again by the page that shows it, until somebody has read it.
async fn offer_standing(owner: Owner) -> Answer<Json<serde_json::Value>> {
    match owner.visit.accounts.offers.standing(owner.session.account) {
        OfferStanding::Open => Ok(Json(json!({ "takenBy": null }))),
        OfferStanding::TakenBy(name) => Ok(Json(json!({ "takenBy": name }))),
        OfferStanding::Gone => Err(Refusal::Expired),
    }
}

async fn withdraw_offer(owner: Owner) -> StatusCode {
    owner.visit.accounts.offers.withdraw(owner.session.account);

    StatusCode::NO_CONTENT
}

/// By the headset that has read it. It has shown no passkey, as with a code.
async fn take_offer(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(taking): Json<Taking>,
) -> Answer<Response> {
    if session_of(lobby.records(), &visit.headers).await?.is_some() {
        return Err(Refusal::SignedIn);
    }

    let address = lobby.guard().address(&visit.headers);
    let account = visit.accounts.offers.take(&taking.code, address, read_device(&taking.name))?;
    let signed = lobby.records().sign_in_by_link(account).await??;
    let body = json!({ "username": signed.username });

    Ok(signed_in(&signed, body))
}

async fn begin_confirm(State(lobby): State<Lobby>, owner: Owner) -> Answer<impl IntoResponse> {
    let accounts = &owner.visit.accounts;
    let account = owner.session.account;
    let passkeys = lobby.records().passkeys_of(account).await?;
    let (options, asked) = accounts.webauthn.start_passkey_authentication(&passkeys).map_err(cannot_ask)?;

    accounts.ask(options, Ceremony::Confirm { account, asked })
}

async fn finish_confirm(
    State(lobby): State<Lobby>,
    owner: Owner,
    Json(shown): Json<ShownPasskey>,
) -> Answer<StatusCode> {
    let accounts = &owner.visit.accounts;
    let asked = match accounts.take(&shown.ticket)? {
        Ceremony::Confirm { account, asked } if account == owner.session.account => asked,
        _ => return Err(Refusal::Expired),
    };
    let result =
        accounts.webauthn.finish_passkey_authentication(&shown.credential, &asked).map_err(bad_passkey)?;
    let (account, mut passkey) = lobby
        .records()
        .passkey_of(owner.session.handle, result.cred_id())
        .await?
        .ok_or(Refusal::BadPasskey)?;
    passkey.update_credential(&result);
    lobby.records().confirm(&owner.token, account, passkey).await??;

    Ok(StatusCode::NO_CONTENT)
}

async fn begin_add(State(lobby): State<Lobby>, SureOwner(owner): SureOwner) -> Answer<impl IntoResponse> {
    let Session { account, handle, username, .. } = owner.session;
    let known = lobby.records().passkeys_of(account).await?;
    let known = known.iter().map(|passkey| passkey.cred_id().clone()).collect();
    let accounts = &owner.visit.accounts;
    let (options, asked) = accounts
        .webauthn
        .start_passkey_registration(handle, &username, &username, Some(known))
        .map_err(cannot_ask)?;

    accounts.ask(remembered(options), Ceremony::Add { account, asked })
}

async fn finish_add(
    State(lobby): State<Lobby>,
    SureOwner(owner): SureOwner,
    Json(new): Json<NewPasskey>,
) -> Answer<StatusCode> {
    let accounts = &owner.visit.accounts;
    let asked = match accounts.take(&new.ticket)? {
        Ceremony::Add { account, asked } if account == owner.session.account => asked,
        _ => return Err(Refusal::Expired),
    };
    let passkey =
        accounts.webauthn.finish_passkey_registration(&new.credential, &asked).map_err(bad_passkey)?;
    lobby.records().add_passkey(owner.session.account, passkey, read_name(&new.name)).await??;
    lobby.records().use_up(&owner.token).await?;

    Ok(StatusCode::NO_CONTENT)
}

async fn remove_passkey(
    State(lobby): State<Lobby>,
    SureOwner(owner): SureOwner,
    Path(id): Path<i64>,
) -> Answer<StatusCode> {
    lobby.records().remove_passkey(&owner.token, owner.session.account, id).await??;
    lobby.records().use_up(&owner.token).await?;
    // The page of whoever may stay comes back by itself
    lobby.dismiss(owner.session.pilot);

    Ok(StatusCode::NO_CONTENT)
}

async fn begin_recover(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(coded): Json<Coded>,
) -> Answer<impl IntoResponse> {
    let code_hash = read_code(&coded.code).ok_or(Refusal::BadCode)?;
    let owner = lobby.records().owner_of_code(code_hash.clone()).await?;
    let (account, handle, username) = owner.ok_or(Refusal::BadCode)?;
    let (options, asked) = visit
        .accounts
        .webauthn
        .start_passkey_registration(handle, &username, &username, None)
        .map_err(cannot_ask)?;

    visit.accounts.ask(remembered(options), Ceremony::Recover { account, code_hash, asked })
}

async fn finish_recover(
    State(lobby): State<Lobby>,
    visit: Visit,
    Json(new): Json<NewPasskey>,
) -> Answer<Response> {
    let Ceremony::Recover { account, code_hash, asked } = visit.accounts.take(&new.ticket)? else {
        return Err(Refusal::Expired);
    };
    let passkey =
        visit.accounts.webauthn.finish_passkey_registration(&new.credential, &asked).map_err(bad_passkey)?;
    let signed = lobby.records().recover(account, code_hash, passkey, read_name(&new.name)).await??;
    lobby.dismiss(signed.pilot);
    let body = json!({ "username": signed.username });

    Ok(signed_in(&signed, body))
}

async fn renew_codes(
    State(lobby): State<Lobby>,
    SureOwner(owner): SureOwner,
) -> Answer<Json<serde_json::Value>> {
    let codes = lobby.records().renew_codes(owner.session.account).await??;
    lobby.records().use_up(&owner.token).await?;

    Ok(Json(json!({ "recoveryCodes": codes })))
}

async fn change_username(
    State(lobby): State<Lobby>,
    SureOwner(owner): SureOwner,
    Json(named): Json<Named>,
) -> Answer<Json<serde_json::Value>> {
    let username = Username::read(&named.username).ok_or(Refusal::BadUsername)?;

    // The fight would be kept under the old one
    if lobby.is_fighting(owner.session.pilot) {
        return Err(Refusal::Fighting);
    }

    lobby.records().change_username(owner.session.account, username.clone()).await??;
    lobby.records().use_up(&owner.token).await?;

    Ok(Json(json!({ "username": username.as_str() })))
}

async fn settings(State(lobby): State<Lobby>, owner: Owner) -> Answer<impl IntoResponse> {
    Ok(Json(lobby.records().settings(owner.session.account).await?))
}

async fn keep_settings(
    State(lobby): State<Lobby>,
    owner: Owner,
    Json(changed): Json<Changed>,
) -> Answer<StatusCode> {
    let is_kept = lobby.records().keep_settings(owner.session.account, changed).await?;

    if is_kept { Ok(StatusCode::NO_CONTENT) } else { Err(Refusal::BadSettings) }
}

async fn export(State(lobby): State<Lobby>, SureOwner(owner): SureOwner) -> Answer<Response> {
    let all = lobby.records().export(owner.session.account).await?.ok_or(Refusal::Gone)?;
    lobby.records().use_up(&owner.token).await?;
    let name = HeaderValue::from_static("attachment; filename=\"account.json\"");

    Ok(([(header::CONTENT_DISPOSITION, name)], Json(all)).into_response())
}

/// Also for whoever is signed out already, so that the cookie goes.
async fn sign_out(State(lobby): State<Lobby>, visit: Visit) -> Answer<Response> {
    if let Some(token) = cookie::read(&visit.headers) {
        lobby.records().sign_out(token).await?;
    }

    Ok(signed_out())
}

async fn sign_out_everywhere(State(lobby): State<Lobby>, owner: Owner) -> Answer<Response> {
    lobby.records().sign_out_everywhere(owner.session.account).await?;
    lobby.dismiss(owner.session.pilot);

    Ok(signed_out())
}

async fn delete(State(lobby): State<Lobby>, SureOwner(owner): SureOwner) -> Answer<Response> {
    if lobby.is_fighting(owner.session.pilot) {
        return Err(Refusal::Fighting);
    }

    lobby.dismiss(owner.session.pilot);
    lobby.records().delete_account(owner.session.account).await??;

    Ok(signed_out())
}
