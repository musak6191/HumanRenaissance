ALTER TABLE "art_groups" ADD COLUMN "home_latitude" REAL NOT NULL DEFAULT 51.5072;
ALTER TABLE "art_groups" ADD COLUMN "home_longitude" REAL NOT NULL DEFAULT -0.1276;

CREATE TEMP TABLE "_artscape_land_locations" (
    "position" INTEGER PRIMARY KEY,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL
);

-- Backfill existing groups with known land points; new groups sample the land map.
INSERT INTO "_artscape_land_locations" ("position", "latitude", "longitude") VALUES
    (0, 47.303256, 50.181044),
    (1, -79.127761, 151.242196),
    (2, 58.661848, 82.392809),
    (3, 34.942215, 92.870931),
    (4, 2.834220, -61.982619),
    (5, -20.714615, 143.736750),
    (6, 23.856524, 56.637421),
    (7, 8.341854, -70.926068),
    (8, 67.870712, 69.860507),
    (9, 52.532157, 116.650397),
    (10, 33.490130, 118.280131),
    (11, 25.222291, 1.215625),
    (12, 50.439460, -121.552551),
    (13, 69.148208, 96.879449),
    (14, -74.229904, 140.582573),
    (15, -27.017040, 27.434184),
    (16, 33.234144, 60.156807),
    (17, 53.654837, 42.256585),
    (18, 28.311547, 65.614467),
    (19, 53.896197, 14.181785),
    (20, -68.613873, 79.120183),
    (21, 9.123114, -65.470692),
    (22, 38.446564, -123.037334),
    (23, 58.774273, 26.477445),
    (24, 18.627725, 95.432870),
    (25, -8.711987, -71.060244),
    (26, 73.521003, -118.207422),
    (27, 60.937862, 117.467271),
    (28, -25.063423, 15.830716),
    (29, -10.937488, -42.151987),
    (30, 60.508342, -132.816272),
    (31, -78.864340, 77.325303),
    (32, 49.245372, -90.699359),
    (33, 54.338439, 159.874555),
    (34, -73.124788, 95.683721),
    (35, 22.815007, 3.144831),
    (36, -10.083799, -72.307647),
    (37, 66.580129, 52.855557),
    (38, 25.445806, -6.230980),
    (39, 16.780432, -10.148688);

UPDATE "art_groups"
SET
    "home_latitude" = (
        SELECT "latitude"
        FROM "_artscape_land_locations"
        WHERE "position" = ("art_groups".rowid - 1) % 40
    ),
    "home_longitude" = (
        SELECT "longitude"
        FROM "_artscape_land_locations"
        WHERE "position" = ("art_groups".rowid - 1) % 40
    );

DROP TABLE "_artscape_land_locations";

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
