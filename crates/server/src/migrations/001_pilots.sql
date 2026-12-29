-- As files were before their steps were numbered, so every table may be there already
CREATE TABLE IF NOT EXISTS pilots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    callsign TEXT NOT NULL UNIQUE,
    rating REAL NOT NULL,
    deviation REAL NOT NULL,
    volatility REAL NOT NULL,
    wins INTEGER NOT NULL DEFAULT 0,
    draws INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    fought_at INTEGER,
    seen_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS fights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    one INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
    two INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
    -- How it went for the first of the two
    score TEXT NOT NULL,
    ending TEXT NOT NULL,
    seconds INTEGER NOT NULL,
    one_change REAL NOT NULL,
    two_change REAL NOT NULL,
    ended_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS subscribers (
    -- Where the push service of their browser takes a notice for them
    endpoint TEXT PRIMARY KEY,
    pilot INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
    told_at INTEGER NOT NULL DEFAULT 0,
    frequency TEXT NOT NULL DEFAULT 'hourly'
) STRICT;
-- Signs the notices. Browsers take them from this one only
CREATE TABLE IF NOT EXISTS push_key (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    pkcs8 BLOB NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS flights (
    -- Also the name of the file with its recording
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mode TEXT NOT NULL,
    -- None for a bot, and for a pilot who has been forgotten
    one INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
    two INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
    one_callsign TEXT NOT NULL,
    two_callsign TEXT NOT NULL,
    -- How it went for the first of the two
    score TEXT NOT NULL,
    -- None for a fight that was cut short
    ending TEXT,
    seconds INTEGER NOT NULL,
    bytes INTEGER NOT NULL,
    is_uploaded INTEGER NOT NULL,
    ended_at INTEGER NOT NULL
) STRICT;
-- Everybody in a flight of many. One between two has both in its own row
CREATE TABLE IF NOT EXISTS fliers (
    flight INTEGER NOT NULL REFERENCES flights (id) ON DELETE CASCADE,
    -- The number of their side, from 0
    place INTEGER NOT NULL,
    pilot INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
    callsign TEXT NOT NULL,
    score TEXT NOT NULL,
    ending TEXT,
    PRIMARY KEY (flight, place)
) STRICT;
-- The best of each pilot in the task of a day, whose days count from 1970
CREATE TABLE IF NOT EXISTS dailies (
    day INTEGER NOT NULL,
    pilot INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
    seconds REAL NOT NULL,
    flown_at INTEGER NOT NULL,
    PRIMARY KEY (day, pilot)
) STRICT;
CREATE INDEX IF NOT EXISTS pilots_by_standing ON pilots (rating - 2 * deviation) WHERE fought_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS fights_of_one ON fights (one, id);
CREATE INDEX IF NOT EXISTS fights_of_two ON fights (two, id);
CREATE INDEX IF NOT EXISTS flights_of_one ON flights (one, id);
CREATE INDEX IF NOT EXISTS flights_of_two ON flights (two, id);
CREATE INDEX IF NOT EXISTS fliers_of_pilot ON fliers (pilot, flight);
CREATE INDEX IF NOT EXISTS uploaded_flights ON flights (bytes) WHERE is_uploaded = 1;
