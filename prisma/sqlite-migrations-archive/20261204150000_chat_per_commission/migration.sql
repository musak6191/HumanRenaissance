CREATE TEMP TABLE "_chat_reassociate_map" AS
SELECT
    "chat_id",
    "current_commission_id",
    "previous_commission_id",
    "current_started_at"
FROM (
    SELECT
        "chats"."id" AS "chat_id",
        "current_commission"."id" AS "current_commission_id",
        "previous_commission"."id" AS "previous_commission_id",
        COALESCE("current_commission"."started_at", "current_commission"."entered_at") AS "current_started_at",
        ROW_NUMBER() OVER (
            PARTITION BY "chats"."id"
            ORDER BY
                COALESCE("previous_commission"."started_at", "previous_commission"."entered_at") DESC,
                "previous_commission"."id" DESC
        ) AS "row_number"
    FROM "chats"
    INNER JOIN "commissions" AS "current_commission"
        ON "current_commission"."id" = "chats"."commission_id"
    INNER JOIN "commission_artists" AS "current_artist"
        ON "current_artist"."commission_id" = "current_commission"."id"
       AND "current_artist"."artist_id" = "chats"."artist_id"
    INNER JOIN "commissions" AS "previous_commission"
        ON "previous_commission"."commissioner_id" = "chats"."commissioner_id"
       AND "previous_commission"."id" <> "current_commission"."id"
       AND "previous_commission"."started" = 1
       AND COALESCE("previous_commission"."started_at", "previous_commission"."entered_at")
           <= "chats"."created_at"
       AND COALESCE("previous_commission"."started_at", "previous_commission"."entered_at")
           < COALESCE("current_commission"."started_at", "current_commission"."entered_at")
    INNER JOIN "commission_artists" AS "previous_artist"
        ON "previous_artist"."commission_id" = "previous_commission"."id"
       AND "previous_artist"."artist_id" = "chats"."artist_id"
    WHERE "current_commission"."started" = 1
      AND "chats"."created_at" <
          COALESCE("current_commission"."started_at", "current_commission"."entered_at")
)
WHERE "row_number" = 1;

DROP INDEX "chats_artist_id_commissioner_id_key";

UPDATE "chats"
SET "commission_id" = (
    SELECT "previous_commission_id"
    FROM "_chat_reassociate_map"
    WHERE "chat_id" = "chats"."id"
)
WHERE "id" IN (SELECT "chat_id" FROM "_chat_reassociate_map");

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
    (
        SELECT "commission_artists"."artist_id"
        FROM "commission_artists"
        WHERE "commission_artists"."commission_id" = "commissions"."id"
        ORDER BY "commission_artists"."artist_id"
        LIMIT 1
    ),
    "commissions"."commissioner_id",
    "commissions"."id",
    COALESCE("commissions"."started_at", "commissions"."entered_at"),
    COALESCE("commissions"."started_at", "commissions"."entered_at")
FROM "commissions"
WHERE "commissions"."id" IN (
    SELECT DISTINCT "current_commission_id"
    FROM "_chat_reassociate_map"
)
  AND NOT EXISTS (
      SELECT 1
      FROM "chats"
      WHERE "chats"."commission_id" = "commissions"."id"
  );

UPDATE "messages"
SET "chat_id" = (
    SELECT "target_chat"."id"
    FROM "_chat_reassociate_map"
    INNER JOIN "chats" AS "target_chat"
        ON "target_chat"."commission_id" = "_chat_reassociate_map"."current_commission_id"
    WHERE "_chat_reassociate_map"."chat_id" = "messages"."chat_id"
    ORDER BY "target_chat"."created_at", "target_chat"."id"
    LIMIT 1
)
WHERE "chat_id" IN (SELECT "chat_id" FROM "_chat_reassociate_map")
  AND "sent_at" >= (
      SELECT "current_started_at"
      FROM "_chat_reassociate_map"
      WHERE "chat_id" = "messages"."chat_id"
  );

UPDATE "chats"
SET "last_message_at" = COALESCE(
    (SELECT MAX("sent_at") FROM "messages" WHERE "chat_id" = "chats"."id"),
    "created_at"
)
WHERE "id" IN (SELECT "chat_id" FROM "_chat_reassociate_map");

DROP TABLE "_chat_reassociate_map";

CREATE TEMP TABLE "_chat_merge_map" AS
SELECT "duplicate_chat_id", "keeper_id"
FROM (
    SELECT
        "id" AS "duplicate_chat_id",
        FIRST_VALUE("id") OVER (
            PARTITION BY "commission_id"
            ORDER BY "created_at", "id"
        ) AS "keeper_id",
        ROW_NUMBER() OVER (
            PARTITION BY "commission_id"
            ORDER BY "created_at", "id"
        ) AS "row_number"
    FROM "chats"
    WHERE "commission_id" IS NOT NULL
)
WHERE "row_number" > 1;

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
    WHERE "related"."commission_id" = "chats"."commission_id"
)
WHERE "id" IN (SELECT "keeper_id" FROM "_chat_merge_map");

DELETE FROM "chats"
WHERE "id" IN (SELECT "duplicate_chat_id" FROM "_chat_merge_map");

DROP TABLE "_chat_merge_map";

DROP INDEX "chats_commission_id_idx";
CREATE UNIQUE INDEX "chats_commission_id_key" ON "chats"("commission_id");
