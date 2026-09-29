-- Idempotency for system-generated wallet rows (cashback).
--
-- A cashback grant is keyed by the money event it pays for — the approved
-- payment or the settled installment — so a retried request, a re-run of the
-- same verification, or two parallel approvals can never credit the customer
-- twice. Existing rows keep NULL (NULLs do not collide in a unique index).
ALTER TABLE "wallet_transactions" ADD COLUMN "source_key" TEXT;

CREATE UNIQUE INDEX "wallet_transactions_source_key_key"
  ON "wallet_transactions"("source_key");
