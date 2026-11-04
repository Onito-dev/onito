/** Build a standalone, private PostgreSQL import. Never connects to a database. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readSource, prepare, applyPaymentConfirmations } from './inspect-ra.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function buildPayload(original, phones, decisions, discovery) {
  const effective = applyPaymentConfirmations(original, decisions);
  const prepared = prepare(effective, phones);
  if (prepared.blockers.length) throw new Error('Invalid customer phones remain');
  const unresolved = prepared.warnings.filter(row => row.reason !== 'paid_amount_differs' && !row.resolution);
  if (unresolved.length) throw new Error(`Unresolved migration decisions: ${JSON.stringify(unresolved)}`);
  const products = discovery.ra_products.filter(product => product.slug === 'ra' && product.status === 'active' && product.publisher_id === discovery.publishers.find(p => p.slug === 'bamboo')?.id);
  if (products.length !== 1) throw new Error('Expected one active Bamboo Ra product');
  const matches = Map.groupBy(discovery.account_matches, row => row.source_customer_id);
  const customers = prepared.customers.map(customer => {
    const expected = [...new Set((matches.get(customer.id) ?? []).map(row => row.existing_user_id).filter(Boolean))];
    if (expected.length > 1) throw new Error(`Ambiguous source customer ${customer.id}`);
    const requiredPhone = decisions.requiredExistingCustomers?.[customer.id];
    if (requiredPhone && !prepared.candidates.get(customer.id).includes(requiredPhone)) throw new Error('Required existing phone differs from override');
    return { ...customer, phones: prepared.candidates.get(customer.id), expectedUserId: expected[0] ?? null, requireExisting: Boolean(requiredPhone || expected.length) };
  });
  const sourceIds = new Set(prepared.contracts.map(row => row.sale.id));
  const body = {
    version: 1, namespace: 'onito:boardgame-manage:ra:v1', product: products[0], decisions,
    customers, contracts: prepared.contracts, accessories: effective.accessories,
    original, orphanAccessories: original.sale_accessories.filter(row => !sourceIds.has(row.sale_id)),
    warnings: prepared.warnings,
    counts: { customers: customers.length, orders: prepared.contracts.length,
      addons: prepared.contracts.reduce((n, row) => n + row.addons.length, 0),
      installments: prepared.contracts.reduce((n, row) => n + row.installments.length + (row.sale.prepayment > 0 ? 1 : 0), 0) },
  };
  return { ...body, fingerprint: sha(body) };
}

export function renderSql(payload) {
  const template = fs.readFileSync(path.join(root, 'scripts/lib/ra-import.sql'), 'utf8');
  const delimiter = `$ra_data_${payload.fingerprint.slice(0, 16)}$`;
  const json = JSON.stringify(payload);
  if (json.includes(delimiter) || json.includes('$ra_import$')) throw new Error('SQL dollar-quote collision');
  return template.replace('/*__RA_PAYLOAD__*/', () => `${delimiter}${json}${delimiter}::jsonb`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (flag, fallback) => args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback;
  const directory = path.resolve(value('--directory', path.join(root, '.freebuff/ra-migration')));
  const json = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
  const payload = buildPayload(readSource(value('--source', 'E:/Board Game/manage/boardgame_shop.db')), json('phones.json'), json('decisions.json'), json('target-discovery.json'));
  fs.writeFileSync(path.join(directory, 'import-ra-final.sql'), renderSql(payload));
  console.log(JSON.stringify({ output: path.join(directory, 'import-ra-final.sql'), counts: payload.counts, fingerprint: payload.fingerprint }));
}
