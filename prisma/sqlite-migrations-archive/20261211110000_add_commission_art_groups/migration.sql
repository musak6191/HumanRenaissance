CREATE TABLE "commission_art_groups" (
    "commission_id" TEXT NOT NULL,
    "art_group_id" TEXT NOT NULL,

    PRIMARY KEY ("commission_id", "art_group_id"),
    CONSTRAINT "commission_art_groups_commission_id_fkey" FOREIGN KEY ("commission_id") REFERENCES "commissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "commission_art_groups_art_group_id_fkey" FOREIGN KEY ("art_group_id") REFERENCES "art_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "commission_art_groups_art_group_id_commission_id_idx"
ON "commission_art_groups"("art_group_id", "commission_id");

CREATE TRIGGER "enforce_commission_art_group_limit"
BEFORE INSERT ON "commission_art_groups"
WHEN (
    SELECT COUNT(*)
    FROM "commission_art_groups"
    WHERE "commission_id" = NEW."commission_id"
) >= 2
BEGIN
    SELECT RAISE(ABORT, 'A commission can target at most two art groups.');
END;
