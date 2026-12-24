ALTER TABLE "art_groups" ADD COLUMN "artboard" TEXT;
ALTER TABLE "art_groups" ADD COLUMN "members_can_edit_board" BOOLEAN NOT NULL DEFAULT false;
