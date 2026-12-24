ALTER TABLE "retainers"
ADD COLUMN "approved_at" DATETIME;

ALTER TABLE "retainers"
ADD COLUMN "approved_by_id" TEXT
REFERENCES "registrations" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "retainers_approved_by_id_idx"
ON "retainers"("approved_by_id");
