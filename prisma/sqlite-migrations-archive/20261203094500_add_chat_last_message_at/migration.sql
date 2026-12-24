ALTER TABLE "chats"
ADD COLUMN "last_message_at" DATETIME;

UPDATE "chats"
SET "last_message_at" = COALESCE(
    (SELECT MAX("sent_at") FROM "messages" WHERE "messages"."chat_id" = "chats"."id"),
    "created_at"
);

CREATE INDEX "chats_last_message_at_id_idx"
ON "chats"("last_message_at", "id");
