//! Every fight that was flown, to show it again and to teach bots: its recording in a
//! file of its own, and who flew it in the records. None is ever deleted.
use crate::protocol::Mode;
use crate::rating::Score;
use crate::records::{PilotId, Records, RecordsError, name, seen_by, unix_seconds};
use combat::fight::Ending;
use rusqlite::{Transaction, params};
use serde::Serialize;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use tokio::fs::File;

pub type FlightId = i64;

const MOST_LISTED: u32 = 50;
/// Bytes that all flights sent in by pages may take up together: 5 GB.
const MOST_UPLOADED: i64 = 5_000_000_000;

/// What is known of a flight beside its recording.
pub struct Flown {
    pub mode: Mode,
    /// None for a bot
    pub pilots: [Option<PilotId>; 2],
    pub callsigns: [String; 2],
    /// How it went for the first of the two
    pub score: Score,
    /// None for a fight that was cut short
    pub ending: Option<Ending>,
    pub seconds: u32,
    /// Flown in a page, which then sent it in
    pub is_uploaded: bool,
}

/// A flight as one of its pilots remembers it.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastFlight {
    pub id: FlightId,
    pub mode: String,
    pub side: &'static str,
    pub opponent: String,
    pub score: String,
    pub ending: Option<String>,
    pub seconds: u32,
    pub ended_at: i64,
}

#[derive(Debug)]
pub enum FlightError {
    /// Pages have sent in as much as there is room for
    Full,
    Records(RecordsError),
    Disk(io::Error),
}

impl std::fmt::Display for FlightError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Full => write!(formatter, "there is no room for more flights from pages"),
            Self::Records(error) => error.fmt(formatter),
            Self::Disk(error) => write!(formatter, "the disk does not take or give a flight: {error}"),
        }
    }
}

impl std::error::Error for FlightError {}

impl From<RecordsError> for FlightError {
    fn from(error: RecordsError) -> Self {
        Self::Records(error)
    }
}

impl From<rusqlite::Error> for FlightError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Records(error.into())
    }
}

impl From<io::Error> for FlightError {
    fn from(error: io::Error) -> Self {
        Self::Disk(error)
    }
}

impl Records {
    /// Waits for the disk, so it is not for a thread that others wait for.
    pub fn keep_flight(&self, flown: &Flown, recording: &[u8]) -> Result<FlightId, FlightError> {
        fs::create_dir_all(self.flights())?;
        let draft = self.flights().join(format!("{:032x}.part", rand::random::<u128>()));
        let kept = write_whole(&draft, recording)
            .map_err(FlightError::from)
            .and_then(|()| self.enter_flight(flown, recording.len(), &draft));

        if kept.is_err() {
            let _ = fs::remove_file(&draft);
        }

        kept
    }

    /// Gives the draft its number. All of it or nothing: should the last step fail, the
    /// number is free again, and the next flight takes the place of the file.
    fn enter_flight(&self, flown: &Flown, bytes: usize, draft: &Path) -> Result<FlightId, FlightError> {
        let mut connection = self.connection();
        let transaction = connection.transaction()?;
        let bytes = i64::try_from(bytes).unwrap_or(i64::MAX);

        if flown.is_uploaded && uploaded_bytes(&transaction)?.saturating_add(bytes) > MOST_UPLOADED {
            return Err(FlightError::Full);
        }

        let id = insert(&transaction, flown, bytes)?;
        fs::rename(draft, self.flight_path(id))?;
        transaction.commit()?;

        Ok(id)
    }

    fn flight_path(&self, id: FlightId) -> PathBuf {
        self.flights().join(format!("{id}.flight"))
    }

    /// The newest first.
    pub async fn flights_of(&self, pilot: PilotId) -> Result<Vec<PastFlight>, RecordsError> {
        self.ask(move |connection| {
            let question = "
                SELECT id, mode, iif(one = ?1, two_callsign, one_callsign), score, ending, seconds, ended_at,
                one IS ?1 FROM flights WHERE one = ?1 OR two = ?1 ORDER BY id DESC LIMIT ?2";

            connection
                .prepare_cached(question)?
                .query_map(params![pilot, MOST_LISTED], |row| {
                    let is_first = row.get(7)?;

                    Ok(PastFlight {
                        id: row.get(0)?,
                        mode: row.get(1)?,
                        side: if is_first { "one" } else { "two" },
                        opponent: row.get(2)?,
                        score: seen_by(is_first, row.get(3)?),
                        ending: row.get(4)?,
                        seconds: row.get(5)?,
                        ended_at: row.get(6)?,
                    })
                })?
                .collect()
        })
        .await
    }

    /// The recording, to be read bit by bit, and how many bytes it has.
    pub async fn open_flight(&self, id: FlightId) -> Result<Option<(File, u64)>, FlightError> {
        let question = "SELECT EXISTS (SELECT 1 FROM flights WHERE id = ?1)";
        let is_known: bool =
            self.ask(move |connection| connection.query_row(question, [id], |row| row.get(0))).await?;

        if !is_known {
            return Ok(None);
        }

        match File::open(self.flight_path(id)).await {
            Ok(file) => {
                let bytes = file.metadata().await?.len();

                Ok(Some((file, bytes)))
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.into()),
        }
    }
}

fn write_whole(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = fs::File::create_new(path)?;
    file.write_all(bytes)?;

    file.sync_all()
}

fn uploaded_bytes(transaction: &Transaction) -> rusqlite::Result<i64> {
    let question = "SELECT coalesce(sum(bytes), 0) FROM flights WHERE is_uploaded = 1";

    transaction.query_row(question, [], |row| row.get(0))
}

/// A pilot who has been forgotten meanwhile stays only as a callsign.
fn insert(transaction: &Transaction, flown: &Flown, bytes: i64) -> rusqlite::Result<FlightId> {
    transaction.query_row(
        "INSERT INTO flights (mode, one, two, one_callsign, two_callsign, score, ending, seconds, bytes,
        is_uploaded, ended_at) VALUES (?1, (SELECT id FROM pilots WHERE id = ?2),
        (SELECT id FROM pilots WHERE id = ?3), ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) RETURNING id",
        params![
            name(flown.mode),
            flown.pilots[0],
            flown.pilots[1],
            flown.callsigns[0],
            flown.callsigns[1],
            name(flown.score),
            flown.ending.map(name),
            flown.seconds,
            bytes,
            flown.is_uploaded,
            unix_seconds()
        ],
        |row| row.get(0),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::records::Pilot;
    use tokio::io::AsyncReadExt;

    fn flown(pilots: [Option<&Pilot>; 2]) -> Flown {
        Flown {
            mode: Mode::Friendly,
            pilots: pilots.map(|pilot| pilot.map(|pilot| pilot.id)),
            callsigns: pilots.map(|pilot| pilot.map_or("Simulator".into(), |pilot| pilot.callsign.clone())),
            score: Score::Won,
            ending: Some(Ending::ShotDown),
            seconds: 61,
            is_uploaded: false,
        }
    }

    /// What lies in the folder of the flights.
    fn files(records: &Records) -> Vec<String> {
        let entries = fs::read_dir(records.flights()).unwrap();
        let mut names: Vec<_> =
            entries.map(|entry| entry.unwrap().file_name().into_string().unwrap()).collect();
        names.sort();

        names
    }

    #[tokio::test]
    async fn a_flight_is_kept_for_both_and_outlives_them() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        let id = records.keep_flight(&flown([Some(&one), Some(&two)]), b"flown").unwrap();

        let [of_one, of_two] =
            [records.flights_of(one.id).await.unwrap(), records.flights_of(two.id).await.unwrap()];
        assert_eq!((of_one[0].id, of_one[0].side, of_one[0].score.as_str()), (id, "one", "won"));
        assert_eq!((of_two[0].id, of_two[0].side, of_two[0].score.as_str()), (id, "two", "lost"));
        assert_eq!((&of_one[0].opponent, &of_two[0].opponent), (&two.callsign, &one.callsign));
        assert_eq!((of_one[0].mode.as_str(), of_one[0].ending.as_deref()), ("friendly", Some("shotDown")));

        records
            .ask(move |connection| connection.execute("DELETE FROM pilots WHERE id = ?1", [one.id]))
            .await
            .unwrap();
        assert!(records.flights_of(one.id).await.unwrap().is_empty());
        assert_eq!(records.flights_of(two.id).await.unwrap()[0].opponent, one.callsign);

        let (mut file, bytes) = records.open_flight(id).await.unwrap().unwrap();
        let mut read = Vec::new();
        file.read_to_end(&mut read).await.unwrap();
        assert_eq!((read.as_slice(), bytes), (b"flown".as_slice(), 5));
        assert_eq!(files(&records), [format!("{id}.flight")]);
        assert!(records.open_flight(id + 1).await.unwrap().is_none());

        // Flown by somebody who is forgotten before it is kept
        records.keep_flight(&flown([Some(&one), None]), b"late").unwrap();
        fs::remove_dir_all(records.flights()).unwrap();
        assert!(records.open_flight(id).await.unwrap().is_none(), "its file is gone");
    }

    #[tokio::test]
    async fn lists_the_newest_and_not_all() {
        let records = Records::in_memory();
        let (pilot, _) = records.enlist().await.unwrap();
        let ids: Vec<_> = (0..=MOST_LISTED)
            .map(|_| records.keep_flight(&flown([Some(&pilot), None]), b"flown").unwrap())
            .collect();

        let listed: Vec<_> =
            records.flights_of(pilot.id).await.unwrap().iter().map(|flight| flight.id).collect();
        assert!(listed.iter().eq(ids[1..].iter().rev()), "{listed:?}");
        fs::remove_dir_all(records.flights()).unwrap();
    }

    #[tokio::test]
    async fn pages_may_not_fill_the_disk() {
        let records = Records::in_memory();
        let uploaded = Flown { is_uploaded: true, ..flown([None, None]) };
        records.keep_flight(&uploaded, b"flown").unwrap();
        records
            .ask(|connection| connection.execute("UPDATE flights SET bytes = ?1", [MOST_UPLOADED - 5]))
            .await
            .unwrap();

        assert!(matches!(records.keep_flight(&uploaded, b"longer"), Err(FlightError::Full)));
        assert_eq!(files(&records).len(), 1, "nothing is left of it");
        records.keep_flight(&uploaded, b"flown").unwrap();
        records.keep_flight(&flown([None, None]), b"the server's own").unwrap();
        fs::remove_dir_all(records.flights()).unwrap();
    }
}
