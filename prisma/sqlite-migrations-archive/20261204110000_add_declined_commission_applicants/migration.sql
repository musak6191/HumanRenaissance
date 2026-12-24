CREATE TABLE "commission_declined_applicants" (
    "commission_id" TEXT NOT NULL,
    "artist_id" TEXT NOT NULL,

    PRIMARY KEY ("commission_id", "artist_id"),
    CONSTRAINT "commission_declined_applicants_commission_id_fkey" FOREIGN KEY ("commission_id") REFERENCES "commissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "commission_declined_applicants_artist_id_fkey" FOREIGN KEY ("artist_id") REFERENCES "artists" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "commission_declined_applicants_artist_id_idx" ON "commission_declined_applicants"("artist_id");
