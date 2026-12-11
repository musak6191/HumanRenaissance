ALTER TABLE "art_groups" ADD COLUMN "home_latitude" REAL NOT NULL DEFAULT 0;
ALTER TABLE "art_groups" ADD COLUMN "home_longitude" REAL NOT NULL DEFAULT 0;

UPDATE "art_groups"
SET
    "home_latitude" = (abs(random() % 1600000) / 10000.0) - 80,
    "home_longitude" = (abs(random() % 3600000) / 10000.0) - 180;

CREATE TABLE "new_artscape_strokes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "art_group_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "points" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "min_lat" REAL NOT NULL,
    "max_lat" REAL NOT NULL,
    "min_lon" REAL NOT NULL,
    "max_lon" REAL NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "artscape_strokes_art_group_id_fkey"
      FOREIGN KEY ("art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "new_artscape_strokes" (
    "id",
    "art_group_id",
    "author_id",
    "points",
    "color",
    "min_lat",
    "max_lat",
    "min_lon",
    "max_lon",
    "created_at"
)
SELECT
    "strokes"."id",
    "memberships"."art_group_id",
    "strokes"."author_id",
    "strokes"."points",
    "strokes"."color",
    "strokes"."min_lat",
    "strokes"."max_lat",
    "strokes"."min_lon",
    "strokes"."max_lon",
    "strokes"."created_at"
FROM "artscape_strokes" AS "strokes"
JOIN "art_group_artists" AS "memberships"
  ON "memberships"."artist_id" = "strokes"."author_id";

DROP TABLE "artscape_strokes";
ALTER TABLE "new_artscape_strokes" RENAME TO "artscape_strokes";

CREATE INDEX "artscape_strokes_art_group_id_idx" ON "artscape_strokes"("art_group_id");
CREATE INDEX "artscape_strokes_min_lat_max_lat_idx" ON "artscape_strokes"("min_lat", "max_lat");
CREATE INDEX "artscape_strokes_min_lon_max_lon_idx" ON "artscape_strokes"("min_lon", "max_lon");
