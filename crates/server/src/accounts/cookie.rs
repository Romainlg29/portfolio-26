//! Who is signed in says so by a cookie that no script can read, that is sent over HTTPS only,
//! and never from the page of another site.
use axum::http::{HeaderMap, HeaderValue, header};

/// Browsers take one of such a name only from this very host, over HTTPS and for all of it.
const NAME: &str = "__Host-session";
const LONGEST: usize = 64;

pub fn read(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|cookies| cookies.to_str().ok())
        .flat_map(|cookies| cookies.split(';'))
        .find_map(|cookie| cookie.trim().strip_prefix(NAME)?.strip_prefix('='))
        .filter(|token| !token.is_empty() && token.len() <= LONGEST)
}

pub fn write(token: &str, seconds: i64) -> HeaderValue {
    let cookie = format!("{NAME}={token}; Path=/; Max-Age={seconds}; HttpOnly; Secure; SameSite=Strict");

    cookie.parse().expect("a token is plain letters and digits")
}

pub fn clear() -> HeaderValue {
    write("", 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_its_own_among_others() {
        let read = |text: &str| {
            let headers = HeaderMap::from_iter([(header::COOKIE, text.parse().unwrap())]);

            super::read(&headers).map(str::to_owned)
        };

        assert_eq!(read("a=1; __Host-session=abc; b=2").as_deref(), Some("abc"));
        assert_eq!(read("x__Host-session=abc"), None);
        assert_eq!(read("__Host-session2=abc"), None);
        assert_eq!(read("__Host-session="), None);
        assert_eq!(read(&format!("__Host-session={}", "a".repeat(65))), None);
    }
}
