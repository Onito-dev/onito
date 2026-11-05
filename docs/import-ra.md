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

## Build the final SQL

Keep `phones.json`, `decisions.json`, and the returned online discovery result as
`target-discovery.json` inside the private output directory. The
`requiredExistingCustomers` decision maps source customer IDs to corrected
phones that **must** resolve to existing active accounts. Snapshot account IDs
are checked again during execution; registrations made after discovery are
reused as well. Multiple matching identities abort the entire statement.

```powershell
node scripts/build-ra-import.mjs
```

This writes `.freebuff/ra-migration/import-ra-final.sql`. The reusable template
is `scripts/lib/ra-import.sql`; personal data is embedded only in the private
generated file. Run the **whole generated file** in the online database query
tool. Its final `ra_import_result` cell contains the saved import summary.

The write is a single atomic `DO` statement. Short table locks prevent a
registration race while phone identities are resolved. Stable IDs and a batch
fingerprint make retries safe; a changed source batch or conflicting preexisting
order aborts instead of overwriting data. Existing customer profile fields,
roles and catalog addon prices remain intact. Only new accounts receive the
customer role. No inventory, wallet, notification or shipping operations run.

Historical dates are interpreted in `Asia/Tehran`. Paid installments with known
payment dates have linked historical payments. Owner-confirmed payments and
advances without actual payment timestamps remain paid installments with null
`paid_at`/`payment_id`, which Onito's reports support as manual legacy payments;
they are not reported as newly received money on the migration day. Each source
schedule is retained exactly. Prepayments add separate paid stages. Historical
overpayments remain their actual receipt amount and do not reduce another
installment without an allocation instruction. Settled amount discrepancies
remain in the audit; the effective order payable follows the recorded schedule.

Source addresses are preserved in the audit and notes without inventing missing
province/city fields. Source orders marked completed are imported as processing
with their confirmed payment state; no delivery is inferred.

## Integration validation

The test creates and drops a randomly named disposable local database. It refuses
non-local database URLs. With local PostgreSQL on port 55432 running:

```powershell
node node_modules/prisma/build/index.js migrate diff --from-empty --to-schema-datamodel apps/backend/prisma/schema.prisma --script --output .freebuff/ra-migration/test-schema.sql
node scripts/test-ra-import.mjs
```

Checks include rollback after early and late failures, corrected existing
accounts, multi-format phone matching, duplicate source identities, all amounts
and dates, confirmed settlements, exact overpayments, unchanged catalog data,
absence of side effects, batch retry idempotency and changed-batch rejection.

## Address completion after the successful import

```powershell
node scripts/build-ra-address-repair.mjs
```

This reads the exact source snapshot embedded in the delivered
`import-ra-final.sql`, rather than re-reading a potentially changed SQLite file.
It writes private `repair-ra-addresses.sql`, `addresses-review.json`, and
`addresses-review.md`. The repair verifies the exact successful import audit
fingerprint, resolves the already-created accounts again, creates/reuses rows in
`customer_addresses`, and links the original imported orders through `address_id`.
It never creates users, orders, payments or installments.

Postal codes are separated from street text and Persian/Arabic digits are
normalized. Missing codes stay null. The source's eleven-digit postal code is
retained exactly and flagged for review. City/province values are populated only
when a city is explicitly present in the street text and maps unambiguously;
otherwise required text columns stay empty, without an invented location.
Placeholder addresses are skipped. A placeholder source row sharing an imported
account may use that account's one unambiguous real source address.

Existing same-place compatible addresses are reused and missing fields filled.
Different addresses, nonempty existing fields, existing defaults and orders with
an address assigned after import are retained. The final summary reports any
such order-address conflicts. The single atomic repair is idempotent and is
covered by the integration test, including rollback after a late failure.

Optional private `address-decisions.json` contains `skipAddressSourceIds` and
`postalCodeOverrides`. Explicitly corrected codes must have ten digits; the
original code remains in audit evidence. Address repair v2 supports both first
application and a database where the earlier v1 address repair already ran.
It reuses the same street address and changes only the original, explicitly
corrected postal code; it does not create another address for that correction.
