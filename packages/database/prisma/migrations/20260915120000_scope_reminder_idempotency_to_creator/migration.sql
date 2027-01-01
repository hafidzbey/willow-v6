-- Scope a reminder's idempotency key to the user who supplied it.
--
-- The column was unique across the whole table, and `RemindersService.create` looked a key up on its
-- own. A key that one user had already used therefore resolved to *their* reminder, and the caller
-- received it — body, schedule and author included. Two clients that happen to generate the same
-- key were enough; nothing had to be guessed, only reused.
--
-- The constraint becomes (created_by_id, idempotency_key), which is what a retry actually is: a
-- property of the client that retried.
--
-- No data migration. The old constraint was strictly stronger than the new one, so every existing
-- row already satisfies it — the only rows that could conflict are ones the old index prevented.

-- DropIndex
DROP INDEX "reminders_idempotency_key_key";

-- CreateIndex
CREATE UNIQUE INDEX "reminders_created_by_id_idempotency_key_key" ON "reminders" ("created_by_id", "idempotency_key");
