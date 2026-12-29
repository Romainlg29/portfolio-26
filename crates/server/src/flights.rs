//! Every fight that was flown, to show it again and to teach bots: its recording in a
//! file of its own, and who flew it in the records. None is ever deleted.
use crate::gallery::has_flown;
use crate::look::Paint;
use crate::protocol::Mode;
use crate::rating::Score;
use crate::records::{PilotId, Records, RecordsError, name, seen_by, unix_seconds};
use combat::fight::{Ending, Side};
use rusqlite::{Connection, Row, Transaction, params};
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
    /// None for a bot, and among many
    pub pilots: [Option<PilotId>; 2],
    pub callsigns: [String; 2],
    /// Among many everybody who was there, by the number of their side. Else nobody
    pub fliers: Vec<Flier>,
    /// How each jet was painted, by the number of its side. Empty if nobody said
    pub paints: Vec<Paint>,
    /// How it went for the first of the two
    pub score: Score,
    /// None for a fight that was cut short
    pub ending: Option<Ending>,
    pub seconds: u32,
    /// Flown in a page, which then sent it in
    pub is_uploaded: bool,
}

/// One of those in a flight of many.
pub struct Flier {
    /// None for a bot
    pub pilot: Option<PilotId>,
    pub callsign: String,
    pub score: Score,
    /// How it ended for this one, or none if the fight was cut short before
    pub ending: Option<Ending>,
}

/// A flight as one of its pilots remembers it.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastFlight {
    pub id: FlightId,
    pub mode: String,
    pub side: String,
    /// Among many, how many they were
    pub opponent: String,
    /// Among many the callsigns of all, by the number of their side. Else empty
    pub players: Vec<String>,
    /// By the number of the side. Empty for a flight from before that was kept
    pub paints: Vec<String>,
    pub score: String,
    pub ending: Option<String>,
    pub seconds: u32,
    pub ended_at: i64,
    /// Whether everybody can see it
    pub is_shared: bool,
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
        insert_fliers(&transaction, id, &flown.fliers)?;
        fs::rename(draft, self.flight_path(id))?;
        transaction.commit()?;

        Ok(id)
    }

    /// For flights that are no longer listed. One that cannot be removed is only told of.
    pub async fn remove_files(&self, flights: Vec<FlightId>) {
        for id in flights {
            match tokio::fs::remove_file(self.flight_path(id)).await {
                Err(error) if error.kind() != io::ErrorKind::NotFound => {
                    tracing::error!(id, %error, "could not remove a flight");
                }
                _ => {}
            }
        }
    }

    pub fn flight_path(&self, id: FlightId) -> PathBuf {
        self.flights().join(format!("{id}.flight"))
    }

    /// The newest first.
    pub async fn flights_of(&self, pilot: PilotId) -> Result<Vec<PastFlight>, RecordsError> {
        self.ask(move |connection| {
            let question = format!(
                "WITH seen AS (
                    SELECT id AS flight, ?1 AS pilot FROM flights WHERE one = ?1 OR two = ?1
                    UNION SELECT flight, pilot FROM fliers WHERE pilot = ?1
                    ORDER BY 1 DESC LIMIT ?2
                ) {SEEN} ORDER BY flights.id DESC"
            );
            let mut flights: Vec<PastFlight> = connection
                .prepare_cached(&question)?
                .query_map(params![pilot, MOST_LISTED], read_past)?
                .collect::<Result<_, _>>()?;

            for flight in &mut flights {
                flight.name_players(connection)?;
            }

            Ok(flights)
        })
        .await
    }

    /// Whether somebody may have the recording: who flew it, and everybody once it is shown.
    pub async fn may_see(&self, id: FlightId, pilot: Option<PilotId>) -> Result<bool, RecordsError> {
        self.ask(move |connection| {
            let question = "SELECT 1 FROM shares WHERE flight = ?1 AND is_shown = 1";

            if connection.prepare_cached(question)?.exists([id])? {
                return Ok(true);
            }

            pilot.map_or(Ok(false), |pilot| has_flown(connection, id, pilot))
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

/// Asks for flights as pilots have them, each `flight` as its `pilot` from the table `seen`.
/// `read_past` reads what comes of it.
pub const SEEN: &str = "
    SELECT flights.id, mode, one_callsign, two_callsign, one IS seen.pilot AS is_one, place, seconds,
    ended_at, paints, is_uploaded, callsign,
    iif(place IS NULL, flights.score, fliers.score) AS score,
    iif(place IS NULL, flights.ending, fliers.ending) AS ending,
    EXISTS (SELECT 1 FROM shares WHERE flight = flights.id AND is_shown = 1) AS is_shared
    FROM seen JOIN flights ON flights.id = seen.flight
    LEFT JOIN (SELECT flight, place, pilot, score, ending FROM fliers) AS fliers
    ON fliers.flight = seen.flight AND fliers.pilot = seen.pilot
    LEFT JOIN (SELECT id, callsign FROM pilots) AS pilots ON pilots.id = seen.pilot";

/// Of one among many `name_players` says the rest.
pub fn read_past(row: &Row) -> rusqlite::Result<PastFlight> {
    let is_one: bool = row.get("is_one")?;
    let place: Option<u8> = row.get("place")?;
    let side = place.unwrap_or(u8::from(!is_one));

    Ok(PastFlight {
        id: row.get("id")?,
        mode: row.get("mode")?,
        side: Side::ALL.get(usize::from(side)).map(name).unwrap_or_default(),
        opponent: match place {
            Some(_) => String::new(),
            None => row.get(if is_one { "two_callsign" } else { "one_callsign" })?,
        },
        players: Vec::new(),
        paints: split_paints(&row.get::<_, String>("paints")?),
        score: seen_by(is_one || place.is_some(), row.get("score")?),
        ending: row.get("ending")?,
        seconds: row.get("seconds")?,
        ended_at: row.get("ended_at")?,
        is_shared: row.get("is_shared")?,
    })
}

impl PastFlight {
    /// Among many, says who they were.
    pub fn name_players(&mut self, connection: &Connection) -> rusqlite::Result<()> {
        if self.opponent.is_empty() {
            self.players = connection
                .prepare_cached("SELECT callsign FROM fliers WHERE flight = ?1 ORDER BY place")?
                .query_map([self.id], |row| row.get(0))?
                .collect::<Result<_, _>>()?;
            self.opponent = others_of(self);
        }

        Ok(())
    }
}

/// All of them in one column, as nobody asks for one alone.
fn join_paints(paints: &[Paint]) -> String {
    paints.iter().map(name).collect::<Vec<_>>().join(",")
}

fn split_paints(column: &str) -> Vec<String> {
    column.split(',').filter(|paint| !paint.is_empty()).map(Into::into).collect()
}

/// Whom it was against, in a flight of many.
fn others_of(PastFlight { side, players, .. }: &PastFlight) -> String {
    let mut others = players.iter().zip(Side::ALL).filter(|(_, other)| name(other) != *side);

    match (others.next(), others.count()) {
        (Some((only, _)), 0) => only.clone(),
        (_, more) => format!("{} others", more + 1),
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
        is_uploaded, ended_at, paints) VALUES (?1, (SELECT id FROM pilots WHERE id = ?2),
        (SELECT id FROM pilots WHERE id = ?3), ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12) RETURNING id",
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
            unix_seconds(),
            join_paints(&flown.paints)
        ],
        |row| row.get(0),
    )
}

fn insert_fliers(transaction: &Transaction, id: FlightId, fliers: &[Flier]) -> rusqlite::Result<()> {
    for (place, flier) in (0u8..).zip(fliers) {
        transaction.execute(
            "INSERT INTO fliers (flight, place, pilot, callsign, score, ending)
            VALUES (?1, ?2, (SELECT id FROM pilots WHERE id = ?3), ?4, ?5, ?6)",
            params![id, place, flier.pilot, flier.callsign, name(flier.score), flier.ending.map(name)],
        )?;
    }

    Ok(())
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
            fliers: Vec::new(),
            paints: vec![Paint::Ocean, Paint::Grey],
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
        assert_eq!((of_one[0].id, of_one[0].side.as_str(), of_one[0].score.as_str()), (id, "one", "won"));
        assert_eq!((of_two[0].id, of_two[0].side.as_str(), of_two[0].score.as_str()), (id, "two", "lost"));
        assert_eq!((&of_one[0].opponent, &of_two[0].opponent), (&two.callsign, &one.callsign));
        assert_eq!((of_one[0].mode.as_str(), of_one[0].ending.as_deref()), ("friendly", Some("shotDown")));
        assert_eq!(
            (&of_one[0].paints, &of_two[0].paints),
            (&vec!["ocean".into(), "grey".into()], &of_one[0].paints)
        );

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
    async fn a_flight_of_many_is_kept_for_each_who_was_there() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (three, _) = records.enlist().await.unwrap();
        let flier = |pilot: Option<&Pilot>, callsign: &str, score, ending| Flier {
            pilot: pilot.map(|pilot| pilot.id),
            callsign: callsign.into(),
            score,
            ending,
        };
        let of_many = Flown {
            mode: Mode::Room,
            fliers: vec![
                flier(Some(&one), "Lynx", Score::Lost, Some(Ending::Crashed)),
                flier(None, "Ace 1", Score::Lost, Some(Ending::ShotDown)),
                flier(Some(&three), "Heron", Score::Won, Some(Ending::ShotDown)),
            ],
            paints: vec![Paint::Gold, Paint::Grey, Paint::Desert],
            ..flown([None, None])
        };
        let before = records.keep_flight(&flown([Some(&one), None]), b"flown").unwrap();
        let id = records.keep_flight(&of_many, b"flown").unwrap();

        let of_one = records.flights_of(one.id).await.unwrap();
        assert_eq!(of_one.iter().map(|flight| flight.id).collect::<Vec<_>>(), [id, before]);
        assert_eq!((of_one[0].side.as_str(), of_one[0].score.as_str()), ("one", "lost"));
        assert_eq!((of_one[0].mode.as_str(), of_one[0].ending.as_deref()), ("room", Some("crashed")));
        assert_eq!(of_one[0].players, ["Lynx", "Ace 1", "Heron"]);
        assert_eq!(of_one[0].paints, ["gold", "grey", "desert"]);
        assert_eq!(of_one[0].opponent, "2 others");
        assert!(of_one[1].players.is_empty(), "one between two has none");

        let of_three = records.flights_of(three.id).await.unwrap();
        assert_eq!((of_three[0].side.as_str(), of_three[0].score.as_str()), ("three", "won"));
        fs::remove_dir_all(records.flights()).unwrap();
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
