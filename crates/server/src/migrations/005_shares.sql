-- Flights that a pilot shows to everybody, or that are not to be shown again
CREATE TABLE shares (
    flight INTEGER PRIMARY KEY REFERENCES flights (id) ON DELETE CASCADE,
    -- Who has shown or hidden it last. None where the site has hidden it for good
    pilot INTEGER REFERENCES pilots (id) ON DELETE CASCADE,
    is_shown INTEGER NOT NULL,
    -- Of its recording, by which a copy of it is known again
    seed TEXT NOT NULL,
    changed_at INTEGER NOT NULL
) STRICT;
CREATE INDEX shares_by_time ON shares (changed_at) WHERE is_shown = 1;
CREATE INDEX shares_by_seed ON shares (seed);
CREATE INDEX shares_of_pilot ON shares (pilot);
