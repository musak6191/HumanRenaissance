ALTER TABLE "chats"
ADD COLUMN "commission_id" TEXT REFERENCES "commissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "chats_commission_id_key" ON "chats"("commission_id");

INSERT INTO "chats" ("id", "artist_id", "commissioner_id", "commission_id", "created_at")
SELECT
    lower(hex(randomblob(16))),
    (
        SELECT "artist_id"
        FROM "commission_artists"
        WHERE "commission_id" = "commissions"."id"
        ORDER BY "artist_id"
        LIMIT 1
    ),
    "commissioner_id",
    "id",
    COALESCE("started_at", "entered_at")
FROM "commissions"
WHERE "started" = 1
  AND (
      ("fusion_commission" = 0 AND
       (SELECT COUNT(*) FROM "commission_artists" WHERE "commission_id" = "commissions"."id") = 1)
      OR
      ("fusion_commission" = 1 AND
       (SELECT COUNT(*) FROM "commission_artists" WHERE "commission_id" = "commissions"."id") >= 2)
  )
  AND NOT EXISTS (
      SELECT 1 FROM "chats"
      WHERE "commission_id" = "commissions"."id"
  );
