-- Human Renaissance relational schema.
-- SQLite-compatible reference schema for the Prisma-backed API.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS registrations (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artists (
  id TEXT PRIMARY KEY,
  surname TEXT,
  name TEXT,
  biography TEXT,
  city TEXT,
  zip_code TEXT,
  country TEXT
);

CREATE TABLE IF NOT EXISTS artist_portfolio_pictures (
  artist_id TEXT NOT NULL,
  picture TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 3),
  PRIMARY KEY (artist_id, position),
  UNIQUE (artist_id, picture),
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS commissioners (
  id TEXT PRIMARY KEY,
  surname TEXT,
  name TEXT,
  biography TEXT,
  city TEXT,
  zip_code TEXT,
  country TEXT
);

CREATE TABLE IF NOT EXISTS commissions (
  id TEXT PRIMARY KEY,
  commissioner_id TEXT NOT NULL,
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
  budget NUMERIC,
  timeline TEXT,
  started INTEGER NOT NULL DEFAULT 0 CHECK (started IN (0, 1)),
  fusion_commission INTEGER NOT NULL DEFAULT 0 CHECK (fusion_commission IN (0, 1)),
  entered_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  FOREIGN KEY (commissioner_id) REFERENCES commissioners(id) ON DELETE CASCADE
);

-- artistIds in the commission API represents accepted artists; completed_at
-- records when the commissioner closes the commission.
CREATE TABLE IF NOT EXISTS commission_artists (
  commission_id TEXT NOT NULL,
  artist_id TEXT NOT NULL,
  PRIMARY KEY (commission_id, artist_id),
  FOREIGN KEY (commission_id) REFERENCES commissions(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

-- applicantIds in the API is projected from this table, separately from
-- accepted artists.
CREATE TABLE IF NOT EXISTS commission_applicants (
  commission_id TEXT NOT NULL,
  artist_id TEXT NOT NULL,
  PRIMARY KEY (commission_id, artist_id),
  FOREIGN KEY (commission_id) REFERENCES commissions(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS commission_declined_applicants (
  commission_id TEXT NOT NULL,
  artist_id TEXT NOT NULL,
  PRIMARY KEY (commission_id, artist_id),
  FOREIGN KEY (commission_id) REFERENCES commissions(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS commission_art_groups (
  commission_id TEXT NOT NULL,
  art_group_id TEXT NOT NULL,
  PRIMARY KEY (commission_id, art_group_id),
  FOREIGN KEY (commission_id) REFERENCES commissions(id) ON DELETE CASCADE,
  FOREIGN KEY (art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE
);

CREATE TRIGGER IF NOT EXISTS enforce_commission_art_group_limit
BEFORE INSERT ON commission_art_groups
WHEN (
  SELECT COUNT(*)
  FROM commission_art_groups
  WHERE commission_id = NEW.commission_id
) >= 2
BEGIN
  SELECT RAISE(ABORT, 'A commission can target at most two art groups.');
END;

CREATE TABLE IF NOT EXISTS art_groups (
  id TEXT PRIMARY KEY,
  art_style TEXT NOT NULL UNIQUE COLLATE NOCASE,
  visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private', 'invitation')),
  home_latitude REAL NOT NULL DEFAULT 51.5072,
  home_longitude REAL NOT NULL DEFAULT -0.1276
);

CREATE TABLE IF NOT EXISTS art_group_interests (
  art_group_id TEXT NOT NULL,
  interest TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 2),
  PRIMARY KEY (art_group_id, position),
  UNIQUE (art_group_id, interest),
  FOREIGN KEY (art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS art_group_artists (
  art_group_id TEXT NOT NULL,
  artist_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY (art_group_id, artist_id),
  FOREIGN KEY (art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS retainers (
  id TEXT PRIMARY KEY,
  commissioner_id TEXT NOT NULL,
  art_group_id TEXT NOT NULL,
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
  budget NUMERIC NOT NULL CHECK (budget >= 0),
  timeline TEXT,
  cadence TEXT NOT NULL CHECK (cadence IN ('WEEKLY', 'MONTHLY')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  approved_at TEXT,
  approved_by_id TEXT,
  next_cycle_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (commissioner_id) REFERENCES commissioners(id) ON DELETE CASCADE,
  FOREIGN KEY (art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (approved_by_id) REFERENCES registrations(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS retainer_cycles (
  id TEXT PRIMARY KEY,
  retainer_id TEXT NOT NULL,
  commission_id TEXT UNIQUE,
  cycle_number INTEGER NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OFFERING'
    CHECK (status IN ('OFFERING', 'ACTIVE', 'ROTATED', 'NO_ARTISTS')),
  current_artist_id TEXT,
  UNIQUE (retainer_id, cycle_number),
  FOREIGN KEY (retainer_id) REFERENCES retainers(id) ON DELETE CASCADE,
  FOREIGN KEY (commission_id) REFERENCES commissions(id) ON DELETE SET NULL,
  FOREIGN KEY (current_artist_id) REFERENCES artists(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS retainer_cycle_offers (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  artist_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED')),
  offered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at TEXT,
  UNIQUE (cycle_id, artist_id),
  FOREIGN KEY (cycle_id) REFERENCES retainer_cycles(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

-- Credit is captured when a commission is closed, so later group membership
-- changes cannot alter commission scores for an active or completed war.
CREATE TABLE IF NOT EXISTS commission_completion_credits (
  commission_id TEXT NOT NULL,
  art_group_id TEXT NOT NULL,
  PRIMARY KEY (commission_id, art_group_id),
  FOREIGN KEY (commission_id) REFERENCES commissions(id) ON DELETE CASCADE,
  FOREIGN KEY (art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS art_group_wars (
  id TEXT PRIMARY KEY,
  challenger_art_group_id TEXT NOT NULL,
  challenged_art_group_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  completed_at TEXT,
  challenger_score INTEGER,
  challenged_score INTEGER,
  winner_art_group_id TEXT,
  CHECK (challenger_art_group_id <> challenged_art_group_id),
  FOREIGN KEY (challenger_art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (challenged_art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (winner_art_group_id) REFERENCES art_groups(id) ON DELETE SET NULL
);

-- Active participation rows make it impossible for an art group to join
-- multiple wars at once. Rows are removed when a war expires.
CREATE TABLE IF NOT EXISTS art_group_active_wars (
  art_group_id TEXT PRIMARY KEY,
  war_id TEXT NOT NULL,
  FOREIGN KEY (art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (war_id) REFERENCES art_group_wars(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL,
  commissioner_id TEXT NOT NULL,
  commission_id TEXT,
  created_at TEXT NOT NULL,
  last_message_at TEXT,
  UNIQUE (commission_id),
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE,
  FOREIGN KEY (commissioner_id) REFERENCES commissioners(id) ON DELETE CASCADE,
  FOREIGN KEY (commission_id) REFERENCES commissions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('artist', 'commissioner')),
  type TEXT NOT NULL CHECK (type IN ('text', 'picture', 'speechMemo')),
  content TEXT,
  picture TEXT,
  speech_memo TEXT,
  sent_at TEXT NOT NULL,
  CHECK (
    (type = 'text' AND length(trim(content)) > 0 AND picture IS NULL AND speech_memo IS NULL)
    OR
    (type = 'picture' AND length(trim(picture)) > 0 AND content IS NULL AND speech_memo IS NULL)
    OR
    (type = 'speechMemo' AND length(trim(speech_memo)) > 0 AND content IS NULL AND picture IS NULL)
  ),
  FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_commissions_commissioner_id
  ON commissions (commissioner_id);

CREATE INDEX IF NOT EXISTS idx_commission_artists_artist_id
  ON commission_artists (artist_id);

CREATE INDEX IF NOT EXISTS idx_commission_applicants_artist_id
  ON commission_applicants (artist_id);

CREATE INDEX IF NOT EXISTS idx_commission_art_groups_art_group_id
  ON commission_art_groups (art_group_id, commission_id);

CREATE INDEX IF NOT EXISTS idx_retainers_commissioner_id
  ON retainers (commissioner_id);

CREATE INDEX IF NOT EXISTS idx_retainers_art_group_active
  ON retainers (art_group_id, active);

CREATE INDEX IF NOT EXISTS idx_retainers_active_next_cycle
  ON retainers (active, next_cycle_at);

CREATE INDEX IF NOT EXISTS idx_retainers_approved_by_id
  ON retainers (approved_by_id);

CREATE INDEX IF NOT EXISTS idx_retainer_cycles_retainer_status
  ON retainer_cycles (retainer_id, status);

CREATE INDEX IF NOT EXISTS idx_retainer_cycles_current_artist
  ON retainer_cycles (current_artist_id);

CREATE INDEX IF NOT EXISTS idx_retainer_cycle_offers_artist_status
  ON retainer_cycle_offers (artist_id, status);

CREATE INDEX IF NOT EXISTS idx_commission_completion_credits_art_group_commission
  ON commission_completion_credits (art_group_id, commission_id);

CREATE INDEX IF NOT EXISTS idx_art_group_wars_challenger_started
  ON art_group_wars (challenger_art_group_id, started_at);

CREATE INDEX IF NOT EXISTS idx_art_group_wars_challenged_started
  ON art_group_wars (challenged_art_group_id, started_at);

CREATE INDEX IF NOT EXISTS idx_art_group_wars_ends_completed
  ON art_group_wars (ends_at, completed_at);

CREATE INDEX IF NOT EXISTS idx_art_group_active_wars_war
  ON art_group_active_wars (war_id);

CREATE INDEX IF NOT EXISTS idx_art_group_artists_artist_id
  ON art_group_artists (artist_id);

CREATE INDEX IF NOT EXISTS idx_chats_artist_id
  ON chats (artist_id);

CREATE INDEX IF NOT EXISTS idx_chats_commissioner_id
  ON chats (commissioner_id);

CREATE INDEX IF NOT EXISTS idx_messages_chat_id_sent_at
  ON messages (chat_id, sent_at);

CREATE TABLE IF NOT EXISTS artscape_strokes (
  id TEXT PRIMARY KEY,
  art_group_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  points TEXT NOT NULL,
  color TEXT NOT NULL,
  min_lat REAL NOT NULL,
  max_lat REAL NOT NULL,
  min_lon REAL NOT NULL,
  max_lon REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (art_group_id) REFERENCES art_groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_artscape_strokes_art_group_id
  ON artscape_strokes (art_group_id);

CREATE INDEX IF NOT EXISTS idx_artscape_strokes_min_lat_max_lat
  ON artscape_strokes (min_lat, max_lat);

CREATE INDEX IF NOT EXISTS idx_artscape_strokes_min_lon_max_lon
  ON artscape_strokes (min_lon, max_lon);
