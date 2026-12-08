CREATE TABLE "commission_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "commission_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "commission_tasks_commission_id_fkey"
      FOREIGN KEY ("commission_id") REFERENCES "commissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "commission_tasks_commission_id_created_at_idx"
ON "commission_tasks"("commission_id", "created_at");
