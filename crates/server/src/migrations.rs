//! Brings the file up to what this server knows, one numbered step after the other. The file
//! says itself how many it has had, in its `user_version`. Steps only go up: whoever has to go
//! back takes the copy from before.
//!
//! To change a table, add a step at the end of `STEPS`. One that has been on the server never
//! changes again.
use rusqlite::{Connection, OpenFlags, Transaction};
use std::fs::{self, File};
use std::io;
use std::path::Path;
use std::time::Duration;

/// How the copy from before a step is called, up to its number.
const BEFORE_STEP: &str = "before-step-";
/// The file of an earlier name, from which the records were taken over.
pub const EARLIER: &str = "pilots.db";

type Step = fn(&Transaction) -> rusqlite::Result<()>;

const STEPS: &[Step] = &[pilots, accounts, lessons, settings, shares, attempts, watch];

/// SQLite keeps it in 32 bits.
fn number_of(steps: &[Step]) -> u32 {
    u32::try_from(steps.len()).expect("nobody writes so many steps")
}

#[derive(Debug)]
pub enum MigrationError {
    /// A later server has had the file. This one could only spoil it
    FromLater {
        steps: u32,
    },
    /// A step has left rows that point at nothing
    LooseEnds {
        step: u32,
    },
    Records(rusqlite::Error),
    Disk(io::Error),
}

impl std::fmt::Display for MigrationError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::FromLater { steps } => write!(
                formatter,
                "the records have had {steps} steps, and this server knows {}: it is older than they are",
                STEPS.len()
            ),
            Self::LooseEnds { step } => write!(formatter, "step {step} leaves rows that point at nothing"),
            Self::Records(error) => write!(formatter, "the records could not be brought up to date: {error}"),
            Self::Disk(error) => write!(formatter, "the records could not be copied: {error}"),
        }
    }
}

impl std::error::Error for MigrationError {}

impl From<rusqlite::Error> for MigrationError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Records(error)
    }
}

impl From<io::Error> for MigrationError {
    fn from(error: io::Error) -> Self {
        Self::Disk(error)
    }
}

/// Goes on with the file of an earlier name, if there is none of the new one yet. The earlier
/// one stays as it is, until it goes as the copies do.
pub fn take_over(earlier: &Path, path: &Path) -> Result<(), MigrationError> {
    if path.exists() || !earlier.exists() {
        return Ok(());
    }

    // It may have a journal that is still to be read, so it is no matter of a new name
    let connection = Connection::open_with_flags(earlier, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    copy(&connection, path)?;
    tracing::info!(from = %earlier.display(), to = %path.display(), "took over the records");

    Ok(())
}

/// Takes all steps that the file has not had. Each is taken whole or not at all.
pub fn run(connection: &mut Connection, copies: Option<&Path>) -> Result<(), MigrationError> {
    take(connection, STEPS, copies)
}

fn take(connection: &mut Connection, steps: &[Step], copies: Option<&Path>) -> Result<(), MigrationError> {
    let known = number_of(steps);
    let had: u32 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;

    if had > known {
        return Err(MigrationError::FromLater { steps: had });
    }
    if had == known {
        return Ok(());
    }
    // One that has had none is new, or was just taken over and is still there as it was
    if let Some(folder) = copies.filter(|_| had > 0) {
        copy(connection, &folder.join(format!("{BEFORE_STEP}{}.db", had + 1)))?;
    }

    // Else a table could not be made anew without losing what points at it
    connection.pragma_update(None, "foreign_keys", false)?;

    for (number, step) in (1..).zip(steps).skip_while(|(number, _)| *number <= had) {
        let transaction = connection.transaction()?;
        step(&transaction)?;

        if transaction.prepare("PRAGMA foreign_key_check")?.exists([])? {
            return Err(MigrationError::LooseEnds { step: number });
        }

        transaction.pragma_update(None, "user_version", number)?;
        transaction.commit()?;
        tracing::info!(step = number, "brought the records up to date");
    }

    Ok(())
}

/// Removes the copies from before a step, and the file of the earlier name, once they are old:
/// somebody may have deleted their account since.
pub fn forget_copies(folder: &Path, oldest: Duration) -> io::Result<()> {
    for file in fs::read_dir(folder)? {
        let file = file?;
        let name = file.file_name();
        let name = name.to_string_lossy();
        // With its journal, if a server that was stopped has left one
        let is_copy = name.starts_with(BEFORE_STEP) || name.starts_with(EARLIER);

        if is_copy && file.metadata()?.modified()?.elapsed().is_ok_and(|age| age > oldest) {
            fs::remove_file(file.path())?;
        }
    }

    Ok(())
}

/// A file is there under its name once it is whole, and not before.
pub fn copy(connection: &Connection, path: &Path) -> Result<(), MigrationError> {
    let draft = path.with_extension("draft");

    // From a server that was stopped halfway
    if draft.exists() {
        fs::remove_file(&draft)?;
    }

    connection.execute("VACUUM INTO ?1", [draft.to_string_lossy()])?;
    File::open(&draft)?.sync_all()?;
    fs::rename(&draft, path)?;

    if let Some(folder) = path.parent().filter(|folder| !folder.as_os_str().is_empty()) {
        File::open(folder)?.sync_all()?;
    }

    Ok(())
}

/// What a file from before the steps may not have. Each goes to a table that the first one makes.
const ADDED: [(&str, &str, &str); 2] = [
    ("subscribers", "frequency", "TEXT NOT NULL DEFAULT 'hourly'"),
    // Of all jets by the numbers of their sides, with commas between them
    ("flights", "paints", "TEXT NOT NULL DEFAULT ''"),
];

fn pilots(transaction: &Transaction) -> rusqlite::Result<()> {
    transaction.execute_batch(include_str!("migrations/001_pilots.sql"))?;

    for (table, column, kind) in ADDED {
        if !transaction.column_exists(None, table, column)? {
            transaction.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {kind}"))?;
        }
    }

    Ok(())
}

fn accounts(transaction: &Transaction) -> rusqlite::Result<()> {
    transaction.execute_batch(include_str!("migrations/002_accounts.sql"))
}

fn lessons(transaction: &Transaction) -> rusqlite::Result<()> {
    transaction.execute_batch(include_str!("migrations/003_lessons.sql"))
}

fn settings(transaction: &Transaction) -> rusqlite::Result<()> {
    transaction.execute_batch(include_str!("migrations/004_settings.sql"))
}

fn shares(transaction: &Transaction) -> rusqlite::Result<()> {
    transaction.execute_batch(include_str!("migrations/005_shares.sql"))
}

fn attempts(transaction: &Transaction) -> rusqlite::Result<()> {
    transaction.execute_batch(include_str!("migrations/006_attempts.sql"))
}

fn watch(transaction: &Transaction) -> rusqlite::Result<()> {
    transaction.execute_batch(include_str!("migrations/007_watch.sql"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct Folder(PathBuf);

    impl Folder {
        fn new() -> Self {
            let name = format!("portfolio-steps-{:032x}", rand::random::<u128>());
            let path = std::env::temp_dir().join(name);
            fs::create_dir_all(&path).unwrap();

            Self(path)
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn steps_of(connection: &Connection) -> u32 {
        connection.query_row("PRAGMA user_version", [], |row| row.get(0)).unwrap()
    }

    fn add_note(transaction: &Transaction) -> rusqlite::Result<()> {
        transaction.execute_batch("ALTER TABLE pilots ADD COLUMN note TEXT")
    }

    fn fail_halfway(transaction: &Transaction) -> rusqlite::Result<()> {
        transaction.execute_batch("CREATE TABLE half (id INTEGER); SELECT * FROM nowhere")
    }

    fn lose_a_pilot(transaction: &Transaction) -> rusqlite::Result<()> {
        transaction.execute_batch("INSERT INTO dailies VALUES (1, 404, 1.0, 1)")
    }

    #[test]
    fn takes_each_step_once() {
        let mut connection = Connection::open_in_memory().unwrap();
        run(&mut connection, None).unwrap();
        assert_eq!(steps_of(&connection), number_of(STEPS));

        // It would fail the second time, as the column is there
        let steps: [Step; 2] = [pilots, add_note];
        let mut connection = Connection::open_in_memory().unwrap();
        take(&mut connection, &steps, None).unwrap();
        take(&mut connection, &steps, None).unwrap();
        assert_eq!(steps_of(&connection), 2);
    }

    #[test]
    fn leaves_a_file_from_a_later_server_alone() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection.pragma_update(None, "user_version", number_of(STEPS) + 1).unwrap();

        assert!(matches!(run(&mut connection, None), Err(MigrationError::FromLater { .. })));
        assert!(!connection.table_exists(None, "pilots").unwrap());
    }

    #[test]
    fn a_step_that_fails_changes_nothing() {
        for spoilt in [fail_halfway as Step, lose_a_pilot] {
            let mut connection = Connection::open_in_memory().unwrap();
            assert!(take(&mut connection, &[pilots, spoilt], None).is_err());
            assert_eq!(steps_of(&connection), 1);
            assert!(!connection.table_exists(None, "half").unwrap());

            let lost: u32 =
                connection.query_row("SELECT count(*) FROM dailies", [], |row| row.get(0)).unwrap();
            assert_eq!(lost, 0);
        }
    }

    #[test]
    fn keeps_a_copy_from_before_a_step() {
        let folder = Folder::new();
        let mut connection = Connection::open(folder.0.join("portfolio.db")).unwrap();
        take(&mut connection, &[pilots], Some(&folder.0)).unwrap();
        assert_eq!(fs::read_dir(&folder.0).unwrap().count(), 1, "a new file needs none");

        take(&mut connection, &[pilots, add_note], Some(&folder.0)).unwrap();
        let before = Connection::open(folder.0.join("before-step-2.db")).unwrap();
        assert_eq!(steps_of(&before), 1);
        assert!(!before.column_exists(None, "pilots", "note").unwrap());
        assert!(connection.column_exists(None, "pilots", "note").unwrap());

        forget_copies(&folder.0, Duration::from_secs(60)).unwrap();
        assert!(folder.0.join("before-step-2.db").exists());
        fs::write(folder.0.join(EARLIER), "taken over").unwrap();
        fs::write(folder.0.join("pilots.db-wal"), "its journal").unwrap();
        forget_copies(&folder.0, Duration::ZERO).unwrap();
        let left: Vec<_> = fs::read_dir(&folder.0).unwrap().map(|file| file.unwrap().file_name()).collect();
        assert_eq!(left, ["portfolio.db"]);
    }

    /// As the server left it before its steps were numbered.
    #[test]
    fn takes_over_the_earlier_file_with_all_that_is_in_it() {
        let folder = Folder::new();
        let (earlier, path) = (folder.0.join("pilots.db"), folder.0.join("portfolio.db"));
        let old = Connection::open(&earlier).unwrap();
        old.pragma_update(None, "journal_mode", "WAL").unwrap();
        old.execute_batch(include_str!("migrations/001_pilots.sql")).unwrap();
        old.execute_batch(
            "ALTER TABLE subscribers DROP COLUMN frequency;
            INSERT INTO pilots VALUES (7, 'hash', 'Silent Falcon 42', 1500, 350, 0.06, 1, 2, 3, NULL, 9);
            INSERT INTO subscribers (endpoint, pilot) VALUES ('one', 7);
            INSERT INTO flights (mode, one_callsign, two_callsign, score, seconds, bytes, is_uploaded, ended_at)
            VALUES ('ranked', 'Lynx', 'Heron', 'won', 60, 5, 0, 0);",
        )
        .unwrap();
        // Still open, so that all of it is in the journal
        fs::write(path.with_extension("draft"), "from a start that was cut short").unwrap();
        take_over(&earlier, &path).unwrap();

        let mut connection = Connection::open(&path).unwrap();
        run(&mut connection, None).unwrap();
        let question = "SELECT pilots.id, callsign, frequency, paints FROM pilots JOIN subscribers ON pilot = pilots.id, flights";
        let kept: (i64, String, String, String) = connection
            .query_row(question, [], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))
            .unwrap();
        assert_eq!(kept, (7, "Silent Falcon 42".into(), "hourly".into(), String::new()));

        // The next start leaves the new file as it is, whatever is in the earlier one
        old.execute("DELETE FROM subscribers", []).unwrap();
        take_over(&earlier, &path).unwrap();
        assert!(connection.prepare("SELECT 1 FROM subscribers").unwrap().exists([]).unwrap());
    }
}
