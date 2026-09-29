-- Publisher bank details: payload → normalized columns.
--
-- Store-seeded publishers kept their bank info in the storefront `payload`
-- (`payload.bankCardInfo`), while the admin panel writes the normalized columns
-- (bank_card_number / bank_sheba / bank_account_holder). The public catalog now
-- reads ONLY the columns — that is what makes an admin edit (or an emptied card
-- input) always win instead of being overridden by the frozen payload copy — so
-- any value that only ever existed in the payload is copied over here, once.
--
-- Only NULL columns are filled: a value the panel has set (or deliberately
-- cleared to NULL) is never overwritten.

UPDATE "publishers"
SET "bank_card_number" = NULLIF(regexp_replace("payload"->'bankCardInfo'->>'cardNumber', '\D', '', 'g'), '')
WHERE "bank_card_number" IS NULL
  AND jsonb_typeof("payload"->'bankCardInfo') = 'object'
  AND COALESCE("payload"->'bankCardInfo'->>'cardNumber', '') <> '';

UPDATE "publishers"
SET "bank_sheba" = NULLIF(trim("payload"->'bankCardInfo'->>'shebaNumber'), '')
WHERE "bank_sheba" IS NULL
  AND jsonb_typeof("payload"->'bankCardInfo') = 'object'
  AND COALESCE(trim("payload"->'bankCardInfo'->>'shebaNumber'), '') <> '';

UPDATE "publishers"
SET "bank_account_holder" = NULLIF(trim("payload"->'bankCardInfo'->>'accountHolderName'), '')
WHERE "bank_account_holder" IS NULL
  AND jsonb_typeof("payload"->'bankCardInfo') = 'object'
  AND COALESCE(trim("payload"->'bankCardInfo'->>'accountHolderName'), '') <> '';
