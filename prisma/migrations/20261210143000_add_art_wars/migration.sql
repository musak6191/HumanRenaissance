CREATE TABLE "commission_completion_credits" (
  "commission_id" TEXT NOT NULL,
  "art_group_id" TEXT NOT NULL,
  PRIMARY KEY ("commission_id", "art_group_id"),
  CONSTRAINT "commission_completion_credits_commission_id_fkey"
    FOREIGN KEY ("commission_id") REFERENCES "commissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "commission_completion_credits_art_group_id_fkey"
    FOREIGN KEY ("art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "commission_completion_credits_art_group_id_commission_id_idx"
  ON "commission_completion_credits" ("art_group_id", "commission_id");

CREATE TABLE "art_group_wars" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "challenger_art_group_id" TEXT NOT NULL,
  "challenged_art_group_id" TEXT NOT NULL,
  "started_at" DATETIME NOT NULL,
  "ends_at" DATETIME NOT NULL,
  "completed_at" DATETIME,
  "challenger_score" INTEGER,
  "challenged_score" INTEGER,
  "winner_art_group_id" TEXT,
  CONSTRAINT "art_group_wars_different_groups_check"
    CHECK ("challenger_art_group_id" <> "challenged_art_group_id"),
  CONSTRAINT "art_group_wars_challenger_art_group_id_fkey"
    FOREIGN KEY ("challenger_art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "art_group_wars_challenged_art_group_id_fkey"
    FOREIGN KEY ("challenged_art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "art_group_wars_winner_art_group_id_fkey"
    FOREIGN KEY ("winner_art_group_id") REFERENCES "art_groups" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "art_group_wars_challenger_art_group_id_started_at_idx"
  ON "art_group_wars" ("challenger_art_group_id", "started_at");
CREATE INDEX "art_group_wars_challenged_art_group_id_started_at_idx"
  ON "art_group_wars" ("challenged_art_group_id", "started_at");
CREATE INDEX "art_group_wars_ends_at_completed_at_idx"
  ON "art_group_wars" ("ends_at", "completed_at");

CREATE TABLE "art_group_active_wars" (
  "art_group_id" TEXT NOT NULL PRIMARY KEY,
  "war_id" TEXT NOT NULL,
  CONSTRAINT "art_group_active_wars_art_group_id_fkey"
    FOREIGN KEY ("art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "art_group_active_wars_war_id_fkey"
    FOREIGN KEY ("war_id") REFERENCES "art_group_wars" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "art_group_active_wars_war_id_idx" ON "art_group_active_wars" ("war_id");
