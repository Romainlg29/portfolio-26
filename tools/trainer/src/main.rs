//! Trains the dogfight's pilot, outside of the server and the page. See `README.md`.
mod curves;
mod eval;
mod learn;
mod play;
mod tune;

use combat::battle::Battle;
use combat::bot::Network;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::atomic::Ordering;

const HELP: &str =
    "trainer train [--decisions 20000000] [--out FILE] [--run DIR] [--battle dogfight|bvr|both]
              [--threads N] [--gpu] [--resume] [--patience 10]
              [--from FILE] [--league DIR] [--against FILE] [--rate 0.0007] [--curiosity 0.0005] [--held-back 3] [--rivals DIR]
trainer eval FILE [--fights 200] [--threads N] [--rivals DIR]
trainer tune FILE [--rounds 15] [--threads N]
trainer tune-reflexes FILE [--rounds 12] [--threads N]

--guns: the guns-only battle. For train and eval; give train its own --out";

/// Where the game takes its model from.
const MODEL: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../crates/combat/models/pilot.bin");
const RUN: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/runs/pilot");

/// What follows `--name`.
struct Words(Vec<String>);

impl Words {
    fn take(&mut self, name: &str) -> Option<String> {
        let place = self.0.iter().position(|word| word == name)?;

        (place + 1 < self.0.len()).then(|| {
            self.0.remove(place);
            self.0.remove(place)
        })
    }

    fn number(&mut self, name: &str, otherwise: usize) -> Result<usize, String> {
        match self.take(name) {
            Some(word) => word.replace('_', "").parse().map_err(|_| format!("{name} takes a number")),
            None => Ok(otherwise),
        }
    }

    fn flag(&mut self, name: &str) -> bool {
        let place = self.0.iter().position(|word| word == name);
        place.map(|place| self.0.remove(place)).is_some()
    }
}

fn read(path: &Path) -> Result<Network, String> {
    let bytes = std::fs::read(path).map_err(|error| format!("{}: {error}", path.display()))?;

    Network::read(&bytes).map_err(|error| format!("{}: {error}", path.display()))
}

fn run() -> Result<(), String> {
    let mut words = Words(std::env::args().skip(1).collect());
    let cores = std::thread::available_parallelism().map_or(4, std::num::NonZero::get);
    let threads = words.number("--threads", cores)?.max(1);
    eval::IS_GUNS_ONLY.store(words.flag("--guns"), Ordering::Relaxed);

    match words.0.first().map(String::as_str) {
        Some("train") => {
            let settings = learn::Settings {
                decisions: words.number("--decisions", 20_000_000)?,
                out: words.take("--out").map_or_else(|| MODEL.into(), PathBuf::from),
                run: words.take("--run").map_or_else(|| RUN.into(), PathBuf::from),
                battle: match words.take("--battle").as_deref() {
                    None | Some("both") => None,
                    Some("dogfight") => Some(Battle::Dogfight),
                    Some("bvr") => Some(Battle::Bvr),
                    Some(other) => return Err(format!("no battle is called {other}")),
                },
                is_on_gpu: words.flag("--gpu"),
                is_resumed: words.flag("--resume"),
                threads,
                patience: words.number("--patience", 10)?,
                rate: match words.take("--rate") {
                    Some(word) => word.parse().map_err(|_| "--rate takes a number")?,
                    None => learn::RATE,
                },
                curiosity: match words.take("--curiosity") {
                    Some(word) => word.parse().map_err(|_| "--curiosity takes a number")?,
                    None => learn::CURIOSITY,
                },
                held_back: match words.take("--held-back") {
                    Some(word) => word.parse().map_err(|_| "--held-back takes a number")?,
                    None => 3.0,
                },
                from: words.take("--from").map(PathBuf::from),
                league: words.take("--league").map(PathBuf::from),
                against: words.take("--against").map(PathBuf::from),
                rivals: words.take("--rivals").map(PathBuf::from),
            };

            if words.0.len() > 1 {
                return Err(format!("not understood: {}\n{HELP}", words.0[1..].join(" ")));
            }

            learn::train(&settings)
        }
        Some("eval") => {
            let fights = words.number("--fights", 200)?;
            let rivals = words.take("--rivals").map(PathBuf::from);
            let rivals = rivals.as_ref().map(learn::named).transpose()?.unwrap_or_default();
            let path = words.0.get(1).map_or_else(|| MODEL.into(), PathBuf::from);
            eval::report(&read(&path)?, &rivals, fights, threads);

            Ok(())
        }
        Some("tune-reflexes") => {
            let rounds = words.number("--rounds", 12)?;
            let path = words.0.get(1).map_or_else(|| MODEL.into(), PathBuf::from);
            tune::tune_reflexes(&read(&path)?, rounds, threads);

            Ok(())
        }
        Some("tune") => {
            let rounds = words.number("--rounds", 15)?;
            let path = words.0.get(1).map_or_else(|| MODEL.into(), PathBuf::from);
            tune::tune(&read(&path)?, rounds, threads);

            Ok(())
        }
        _ => Err(HELP.into()),
    }
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");

            ExitCode::FAILURE
        }
    }
}
