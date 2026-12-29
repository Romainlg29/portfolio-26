-- The best of each pilot in each lesson of the school, as the server has seen it flown
CREATE TABLE lessons (
    pilot INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
    lesson TEXT NOT NULL,
    points INTEGER NOT NULL,
    stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 3),
    flown_at INTEGER NOT NULL,
    PRIMARY KEY (pilot, lesson)
) STRICT;
CREATE INDEX dailies_of_pilot ON dailies (pilot, day);
