-- Flights that a pilot may still begin, or bring back, to be judged. Each is good for one
CREATE TABLE attempts (
    id TEXT PRIMARY KEY,
    pilot INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
    -- What a lesson has to be flown with
    seed TEXT NOT NULL,
    given_at INTEGER NOT NULL
) STRICT;
CREATE INDEX attempts_of_pilot ON attempts (pilot, given_at);
