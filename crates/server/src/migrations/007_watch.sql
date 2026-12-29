-- How the server fares, once a minute
CREATE TABLE metrics (
    -- Unix seconds
    at INTEGER PRIMARY KEY,
    -- Shares of what it may use, up to 1. NULL where the machine does not say
    cpu REAL,
    memory REAL,
    memory_bytes INTEGER,
    -- The same of the whole machine, whatever else runs there
    machine_cpu REAL,
    machine_memory REAL,
    disk REAL,
    disk_free_bytes INTEGER,
    pilots_online INTEGER NOT NULL,
    pilots_fighting INTEGER NOT NULL,
    -- Since the row before
    requests INTEGER NOT NULL,
    refused INTEGER NOT NULL,
    failed INTEGER NOT NULL
) STRICT;

-- What somebody should look at
CREATE TABLE alerts (
    kind TEXT NOT NULL,
    -- The address it came from, or empty: from many, or from the machine itself
    source TEXT NOT NULL,
    began_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    times INTEGER NOT NULL,
    PRIMARY KEY (kind, source, began_at)
) STRICT, WITHOUT ROWID;
CREATE INDEX alerts_by_time ON alerts (last_at);
