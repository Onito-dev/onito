-- A wallet can never pay out more than it holds. The service code debits with
-- a conditional UPDATE; this constraint is the backstop for any path that
-- forgets to. NOT VALID: existing rows are not re-checked (so a historical
-- negative balance cannot block the deploy), every new write is.
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_balance_nonnegative" CHECK ("balance_toman" >= 0) NOT VALID;
