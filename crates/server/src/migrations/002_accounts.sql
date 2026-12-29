-- Whoever has one signs in with a passkey. Their username is the callsign of their pilot
CREATE TABLE accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- By which a passkey knows the account. It says nothing of who that is
    handle TEXT NOT NULL UNIQUE,
    pilot INTEGER NOT NULL UNIQUE REFERENCES pilots (id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE,
    -- The username as `usernames.rs` compares it, so that none looks like another
    likeness TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
) STRICT;
-- Only the public half of each: nobody can sign in with what is in here
CREATE TABLE passkeys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    credential TEXT NOT NULL UNIQUE,
    passkey TEXT NOT NULL,
    name TEXT NOT NULL,
    added_at INTEGER NOT NULL,
    used_at INTEGER NOT NULL
) STRICT;
CREATE TABLE recovery_codes (
    code_hash TEXT PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE
) STRICT;
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    seen_at INTEGER NOT NULL,
    -- When a passkey was last shown in it
    confirmed_at INTEGER NOT NULL
) STRICT;
CREATE INDEX passkeys_of_account ON passkeys (account);
CREATE INDEX recovery_codes_of_account ON recovery_codes (account);
CREATE INDEX sessions_of_account ON sessions (account);
CREATE INDEX subscribers_of_pilot ON subscribers (pilot);
