ALTER TABLE "messages" ADD COLUMN "offer_status" TEXT;

UPDATE "messages"
SET "offer_status" = 'pending'
WHERE "type" = 'priceOffer';

CREATE TABLE "price_offer_responses" (
    "message_id" TEXT NOT NULL,
    "participant_id" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("message_id", "participant_id"),
    CONSTRAINT "price_offer_responses_message_id_fkey"
      FOREIGN KEY ("message_id") REFERENCES "messages" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "price_offer_responses_participant_id_fkey"
      FOREIGN KEY ("participant_id") REFERENCES "registrations" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "price_offer_responses_participant_id_idx"
ON "price_offer_responses"("participant_id");
