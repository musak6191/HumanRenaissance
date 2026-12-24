CREATE TABLE "chat_reads" (
    "chat_id" TEXT NOT NULL,
    "participant_id" TEXT NOT NULL,
    "last_read_at" DATETIME NOT NULL,
    "last_read_message_id" TEXT,
    CONSTRAINT "chat_reads_pkey" PRIMARY KEY ("chat_id", "participant_id"),
    CONSTRAINT "chat_reads_chat_id_fkey"
      FOREIGN KEY ("chat_id") REFERENCES "chats" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "chat_reads_participant_id_fkey"
      FOREIGN KEY ("participant_id") REFERENCES "registrations" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "chat_reads_participant_id_idx"
ON "chat_reads"("participant_id");
