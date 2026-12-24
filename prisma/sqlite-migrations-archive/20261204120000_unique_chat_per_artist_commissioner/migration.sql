CREATE TEMP TABLE "_chat_merge_map" AS
SELECT duplicate_chat_id, keeper_id
FROM (
    SELECT
        "id" AS duplicate_chat_id,
        FIRST_VALUE("id") OVER (
            PARTITION BY "artist_id", "commissioner_id"
            ORDER BY "created_at", "id"
        ) AS keeper_id,
        ROW_NUMBER() OVER (
            PARTITION BY "artist_id", "commissioner_id"
            ORDER BY "created_at", "id"
        ) AS row_number
    FROM "chats"
)
WHERE row_number > 1;

UPDATE "messages"
SET "chat_id" = (
    SELECT "keeper_id"
    FROM "_chat_merge_map"
    WHERE "duplicate_chat_id" = "messages"."chat_id"
)
WHERE "chat_id" IN (SELECT "duplicate_chat_id" FROM "_chat_merge_map");

UPDATE "chats"
SET "last_message_at" = (
    SELECT MAX("related"."last_message_at")
    FROM "chats" AS "related"
    WHERE "related"."artist_id" = "chats"."artist_id"
      AND "related"."commissioner_id" = "chats"."commissioner_id"
)
WHERE "id" IN (SELECT "keeper_id" FROM "_chat_merge_map");

DELETE FROM "chats"
WHERE "id" IN (SELECT "duplicate_chat_id" FROM "_chat_merge_map");

DROP TABLE "_chat_merge_map";

DROP INDEX "chats_commission_id_key";

CREATE INDEX "chats_commission_id_idx" ON "chats"("commission_id");

UPDATE "chats"
SET "commission_id" = (
    SELECT "commissions"."id"
    FROM "commissions"
    INNER JOIN "commission_artists"
        ON "commission_artists"."commission_id" = "commissions"."id"
    WHERE "commissions"."started" = 1
      AND "commission_artists"."artist_id" = "chats"."artist_id"
      AND "commissions"."commissioner_id" = "chats"."commissioner_id"
    ORDER BY COALESCE("commissions"."started_at", "commissions"."entered_at") DESC,
             "commissions"."id" DESC
    LIMIT 1
)
WHERE EXISTS (
    SELECT 1
    FROM "commissions"
    INNER JOIN "commission_artists"
        ON "commission_artists"."commission_id" = "commissions"."id"
    WHERE "commissions"."started" = 1
      AND "commission_artists"."artist_id" = "chats"."artist_id"
      AND "commissions"."commissioner_id" = "chats"."commissioner_id"
);

INSERT INTO "chats" (
    "id",
    "artist_id",
    "commissioner_id",
    "commission_id",
    "created_at",
    "last_message_at"
)
SELECT
    lower(hex(randomblob(16))),
    "active_pair_commissions"."artist_id",
    "active_pair_commissions"."commissioner_id",
    "active_pair_commissions"."commission_id",
    "active_pair_commissions"."created_at",
    "active_pair_commissions"."created_at"
FROM (
    SELECT
        "commission_artists"."artist_id",
        "commissions"."commissioner_id",
        "commissions"."id" AS "commission_id",
        COALESCE("commissions"."started_at", "commissions"."entered_at") AS "created_at",
        ROW_NUMBER() OVER (
            PARTITION BY "commission_artists"."artist_id", "commissions"."commissioner_id"
            ORDER BY COALESCE("commissions"."started_at", "commissions"."entered_at") DESC,
                     "commissions"."id" DESC
        ) AS "row_number"
    FROM "commissions"
    INNER JOIN "commission_artists"
        ON "commission_artists"."commission_id" = "commissions"."id"
    WHERE "commissions"."started" = 1
) AS "active_pair_commissions"
WHERE "active_pair_commissions"."row_number" = 1
  AND NOT EXISTS (
      SELECT 1
      FROM "chats"
      WHERE "chats"."artist_id" = "active_pair_commissions"."artist_id"
        AND "chats"."commissioner_id" = "active_pair_commissions"."commissioner_id"
  );

CREATE UNIQUE INDEX "chats_artist_id_commissioner_id_key"
ON "chats"("artist_id", "commissioner_id");
