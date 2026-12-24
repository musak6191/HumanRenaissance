CREATE TABLE "retainers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "commissioner_id" TEXT NOT NULL,
    "art_group_id" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "budget" REAL NOT NULL,
    "timeline" TEXT,
    "cadence" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "next_cycle_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "retainers_commissioner_id_fkey"
      FOREIGN KEY ("commissioner_id") REFERENCES "commissioners" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "retainers_art_group_id_fkey"
      FOREIGN KEY ("art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "retainers_budget_check" CHECK ("budget" >= 0),
    CONSTRAINT "retainers_cadence_check" CHECK ("cadence" IN ('WEEKLY', 'MONTHLY'))
);

CREATE TABLE "retainer_cycles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "retainer_id" TEXT NOT NULL,
    "commission_id" TEXT,
    "cycle_number" INTEGER NOT NULL,
    "starts_at" DATETIME NOT NULL,
    "ends_at" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OFFERING',
    "current_artist_id" TEXT,
    CONSTRAINT "retainer_cycles_retainer_id_fkey"
      FOREIGN KEY ("retainer_id") REFERENCES "retainers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "retainer_cycles_commission_id_fkey"
      FOREIGN KEY ("commission_id") REFERENCES "commissions" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "retainer_cycles_current_artist_id_fkey"
      FOREIGN KEY ("current_artist_id") REFERENCES "artists" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "retainer_cycles_status_check"
      CHECK ("status" IN ('OFFERING', 'ACTIVE', 'ROTATED', 'NO_ARTISTS')),
    CONSTRAINT "retainer_cycles_retainer_cycle_number_key"
      UNIQUE ("retainer_id", "cycle_number"),
    CONSTRAINT "retainer_cycles_commission_id_key"
      UNIQUE ("commission_id")
);

CREATE TABLE "retainer_cycle_offers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cycle_id" TEXT NOT NULL,
    "artist_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "offered_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" DATETIME,
    CONSTRAINT "retainer_cycle_offers_cycle_id_fkey"
      FOREIGN KEY ("cycle_id") REFERENCES "retainer_cycles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "retainer_cycle_offers_artist_id_fkey"
      FOREIGN KEY ("artist_id") REFERENCES "artists" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "retainer_cycle_offers_status_check"
      CHECK ("status" IN ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED')),
    CONSTRAINT "retainer_cycle_offers_cycle_artist_key"
      UNIQUE ("cycle_id", "artist_id")
);

CREATE INDEX "retainers_commissioner_id_idx"
ON "retainers"("commissioner_id");

CREATE INDEX "retainers_art_group_id_active_idx"
ON "retainers"("art_group_id", "active");

CREATE INDEX "retainers_active_next_cycle_at_idx"
ON "retainers"("active", "next_cycle_at");

CREATE INDEX "retainer_cycles_retainer_id_status_idx"
ON "retainer_cycles"("retainer_id", "status");

CREATE INDEX "retainer_cycles_current_artist_id_idx"
ON "retainer_cycles"("current_artist_id");

CREATE INDEX "retainer_cycle_offers_artist_id_status_idx"
ON "retainer_cycle_offers"("artist_id", "status");
