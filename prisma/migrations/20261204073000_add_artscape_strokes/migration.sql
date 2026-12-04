CREATE TABLE "artscape_strokes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "author_id" TEXT NOT NULL,
    "points" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "min_lat" REAL NOT NULL,
    "max_lat" REAL NOT NULL,
    "min_lon" REAL NOT NULL,
    "max_lon" REAL NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "artscape_strokes_min_lat_max_lat_idx" ON "artscape_strokes"("min_lat", "max_lat");
CREATE INDEX "artscape_strokes_min_lon_max_lon_idx" ON "artscape_strokes"("min_lon", "max_lon");
