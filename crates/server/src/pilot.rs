//! The networks that the trained bot flies by: those in the repository, or for all but
//! guns only a file that `PILOT_FILE` names, to try one without a build.
use combat::bot::{ModelError, Network};
use std::fs;
use std::sync::Arc;

const BUILT_IN: &[u8] = include_bytes!("../../combat/models/pilot.bin");
/// Of `Battle::Guns`, which takes a way of flying of its own.
const BUILT_IN_GUNS: &[u8] = include_bytes!("../../combat/models/guns.bin");

/// None if this server's rules cannot fly the model, and then the bot flies as an ace does.
pub fn built_in() -> Option<Arc<Network>> {
    load(BUILT_IN)
}

pub fn built_in_guns() -> Option<Arc<Network>> {
    load(BUILT_IN_GUNS)
}

fn load(bytes: &[u8]) -> Option<Arc<Network>> {
    Network::read(bytes)
        .inspect_err(|error: &ModelError| tracing::warn!(%error, "the trained bot flies as an ace"))
        .ok()
        .map(Arc::new)
}

/// The one in the file, if one is named. An error says what to put right.
pub fn read(file: Option<&str>) -> Result<Option<Arc<Network>>, String> {
    // Compose hands on an empty one for what is not set
    let Some(path) = file.filter(|path| !path.trim().is_empty()) else { return Ok(None) };
    let bytes = fs::read(path).map_err(|error| format!("PILOT_FILE: cannot read {path}: {error}"))?;
    let network = Network::read(&bytes).map_err(|error| format!("PILOT_FILE: {path}: {error}"))?;

    Ok(Some(Arc::new(network)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flies_the_model_that_is_in_the_repository() {
        assert!(built_in().is_some() && built_in_guns().is_some());
    }

    #[test]
    fn says_what_is_wrong_with_a_file() {
        assert_eq!(read(Some(" ")), Ok(None));
        assert!(read(Some("/nowhere")).is_err_and(|error| error.contains("cannot read")));
    }
}
