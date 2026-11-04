# Ra legacy data review

`scripts/inspect-ra.mjs` reads the Flask project's SQLite database in read-only
mode, inspects the actual installment schedule, and generates private review
artifacts. It does not connect to or modify the Onito database.

Requires Node.js 22.13 or later (built-in `node:sqlite`). Run from the repository:

```powershell
node scripts/inspect-ra.mjs --source "E:/Board Game/manage/boardgame_shop.db" --phones .freebuff/ra-migration/phones.json
```

The optional `--phones` argument accepts a JSON object mapping **source customer
IDs**, not sale IDs, to corrected mobiles. Keep this file under `.freebuff/`,
which is gitignored. `--output` changes the private output directory.

`--decisions` accepts a private JSON file containing `completedAddonInstallmentIds`
and `confirmedOn`. Only explicit owner confirmations belong in that file. These
decisions mark the selected completed orders' separate addon installments paid
in a copy used for migration preparation, retain the original state as evidence,
and leave unknown payment dates null. The SQLite source is never updated.
`fullyPaidSaleIds` records explicit confirmations that entire contracts are
settled. Unpaid scheduled installments are marked paid in the migration copy;
original amounts and discrepancies remain preserved as evidence. No extra debt
or historical payment date is inferred from a discrepancy.

Outputs:

- `review.md`: customers with contradictory payment states, amount discrepancies,
  orphaned accessories, customers without sales, and phone corrections.
- `report.json`: structured warnings and the source snapshot fingerprint.
- `discovery.sql`: one read-only PostgreSQL query that finds existing Ra
  products, publishers, account matches, and deployed table definitions. It
  returns all sections in one JSON text cell named `migration_discovery`;
  copy or export the full cell from the results grid. No transaction control
  statements are used, so clients that show only the final result retain all
  discovery sections.

Phone matching accepts `09…`, `989…`, `+989…`, `00989…`, Persian and Arabic
digits. Multiple valid mobiles are checked separately. Ambiguous existing
accounts must be resolved before writing an import.

Review payment discrepancies with the data owner before preparing the final
write SQL. Do not infer payment from a sale's `completed` flag, manufacture a
payment date, regenerate historical schedules, or attach orphaned accessories
to a guessed customer. The final migration must keep actual payments and their
dates, addon prices at sale, cancellation states and source references, reuse
existing customer accounts, and avoid duplicate imports and inventory changes.

The discovery output contains personal data. Keep source data and generated
artifacts out of version control.
