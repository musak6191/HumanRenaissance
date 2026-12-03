CREATE TABLE "art_group_join_requests" (
    "art_group_id" TEXT NOT NULL,
    "artist_id" TEXT NOT NULL,
    "requested_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "art_group_join_requests_pkey" PRIMARY KEY ("art_group_id", "artist_id"),
    CONSTRAINT "art_group_join_requests_art_group_id_fkey"
        FOREIGN KEY ("art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "art_group_join_requests_artist_id_fkey"
        FOREIGN KEY ("artist_id") REFERENCES "artists" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "art_group_join_requests_artist_id_idx"
ON "art_group_join_requests"("artist_id");
