/**
 * Inspect the legacy Ra database and prepare a read-only target discovery SQL.
 * Node >= 22.13. Never writes to either database.
 * Private outputs are written under gitignored .freebuff/ra-migration/.
 */
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const namespace = 'onito:boardgame-manage:ra:v1';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digits = value => String(value ?? '')
  .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
export function phones(value) {
  const text = digits(value);
  const single = text.replace(/[\s+().-]/g, '');
  const canonical = raw => {
    const match = /^(?:0098|98|0)?(9\d{9})$/.exec(raw);
    return match ? `0${match[1]}` : null;
  };
  if (canonical(single)) return [canonical(single)];
  return [...new Set([...text.matchAll(/(?<!\d)(?:\+?98|0098|0)?9\d{9}(?!\d)/g)]
    .map(match => canonical(match[0].replace('+', ''))).filter(Boolean))];
}
const sum = (rows, field) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
const date = value => {
  if (!value) return null;
  // Flask stored naive local times; preserve the calendar date in Tehran.
  const text = String(value).replace(' ', 'T');
  const result = new Date(`${text.length === 10 ? `${text}T00:00:00` : text}+03:30`);
  if (!Number.isFinite(result.getTime())) throw new Error(`Invalid source date: ${value}`);
  return result;
};

export function readSource(sourcePath) {
  const db = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    db.exec('BEGIN');
    const result = Object.fromEntries(['customers', 'board_games', 'accessories', 'sales', 'sale_accessories', 'installments']
      .map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY id`).all().map(row => ({ ...row }))]));
    db.exec('COMMIT');
    return result;
  } finally { db.close(); }
}

/** Apply explicit migration decisions to a copy, retaining original evidence. */
export function applyPaymentConfirmations(source, decisions = {}) {
  const result = structuredClone(source);
  const ids = decisions.completedAddonInstallmentIds ?? [];
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate payment confirmation IDs');
  for (const id of ids) {
    const installment = result.installments.find(row => row.id === id);
    const sale = installment && result.sales.find(row => row.id === installment.sale_id);
    if (!sale || sale.status !== 'completed' || sale.accessory_payment_mode !== 'separate'
      || installment.installment_number !== sale.installment_count + 1
      || !['unpaid', 'overdue'].includes(installment.status)) {
      throw new Error(`Payment confirmation ${id} no longer matches a completed sale's unpaid addon installment`);
    }
    installment.migration_confirmation = {
      reason: 'Data owner explicitly confirmed this completed order addon installment as paid',
      confirmed_on: decisions.confirmedOn,
      original_status: installment.status,
      original_paid_amount: installment.paid_amount,
      original_paid_date: installment.paid_date,
      payment_date_unknown: true,
    };
    installment.status = 'paid';
    installment.paid_amount = installment.amount;
    installment.paid_date = null;
  }
  const settledIds = decisions.fullyPaidSaleIds ?? [];
  if (new Set(settledIds).size !== settledIds.length) throw new Error('Duplicate settled sale IDs');
  for (const id of settledIds) {
    const sale = result.sales.find(row => row.id === id);
    if (!sale || sale.status === 'cancelled') throw new Error(`Invalid settled sale ${id}`);
    sale.migration_settlement = {
      reason: 'Data owner explicitly confirmed this entire contract as paid',
      confirmed_on: decisions.confirmedOn,
      original_status: sale.status,
      historical_amount_discrepancy_retained: true,
    };
    sale.status = 'completed';
    for (const installment of result.installments.filter(row => row.sale_id === id && ['unpaid', 'overdue'].includes(row.status))) {
      installment.migration_confirmation = {
        reason: 'Data owner explicitly confirmed the entire contract as paid',
        confirmed_on: decisions.confirmedOn,
        original_status: installment.status,
        original_paid_amount: installment.paid_amount,
        original_paid_date: installment.paid_date,
        payment_date_unknown: true,
      };
      installment.status = 'paid';
      installment.paid_amount = installment.amount;
      installment.paid_date = null;
    }
  }
  return result;
}

export function prepare(source, overrides = {}) {
  const games = source.board_games.filter(game => String(game.name_en).toLowerCase() === 'ra');
  if (games.length !== 1) throw new Error('Expected exactly one Ra game in source');
  const game = games[0];
  const sales = source.sales.filter(sale => sale.game_id === game.id);
  const ids = new Set(source.customers.map(customer => customer.id));
  const customers = source.customers;
  const blockers = [], warnings = [];
  const candidates = new Map();
  for (const customer of customers) {
    const options = phones(overrides[customer.id] ?? customer.phone);
    candidates.set(customer.id, options);
    if (!options.length) blockers.push({ customerId: customer.id, name: customer.name, reason: 'missing_valid_mobile' });
  }
  const contracts = sales.map(sale => {
    const installments = source.installments.filter(row => row.sale_id === sale.id);
    const addons = source.sale_accessories.filter(row => row.sale_id === sale.id);
    if (!ids.has(sale.customer_id) || !customers.some(row => row.id === sale.customer_id)) throw new Error('Missing customer');
    if (!['active', 'completed', 'cancelled'].includes(sale.status)) throw new Error(`Unknown sale status: ${sale.id}`);
    if (!installments.length) throw new Error(`No schedule for sale ${sale.id}; manual review required`);
    if (new Set(installments.map(row => row.installment_number)).size !== installments.length) throw new Error(`Duplicate installment numbers: ${sale.id}`);
    for (const row of installments) {
      if (!['paid', 'unpaid', 'overdue', 'cancelled'].includes(row.status)) throw new Error(`Unknown installment status: ${row.id}`);
      if (row.customer_id !== sale.customer_id) throw new Error(`Installment customer mismatch: ${row.id}`);
      date(row.due_date); date(row.paid_date);
      for (const field of ['amount', 'paid_amount']) {
        if (row[field] != null && (!Number.isSafeInteger(row[field]) || row[field] < 0)) throw new Error(`Invalid ${field}: ${row.id}`);
      }
      if (row.status === 'paid' && row.paid_amount != null && row.paid_amount !== row.amount) warnings.push({ saleId: sale.id, installmentId: row.id, reason: 'paid_amount_differs', scheduled: row.amount, paid: row.paid_amount });
    }
    for (const addon of addons) if (!source.accessories.some(row => row.id === addon.accessory_id && row.game_id === game.id)) throw new Error(`Missing accessory: ${addon.id}`);
    const payable = sale.prepayment + sum(installments, 'amount');
    const expected = sale.total_amount + sale.total_interest + (sale.late_interest_amount ?? 0);
    if (payable !== expected) warnings.push({ saleId: sale.id, reason: 'contract_schedule_difference', contract: expected, schedule: payable,
      resolution: sale.migration_settlement ? 'owner_confirmed_fully_paid; retain historical discrepancy without outstanding balance' : null });
    if (sum(addons, 'price_at_sale') !== sale.accessories_total) warnings.push({ saleId: sale.id, reason: 'accessory_total_difference', contract: sale.accessories_total, lines: sum(addons, 'price_at_sale') });
    if (sale.status === 'completed' && installments.some(row => ['unpaid', 'overdue'].includes(row.status))) warnings.push({ saleId: sale.id, reason: 'completed_with_unpaid_installments' });
    date(sale.created_at);
    return { sale, installments, addons, payable, fingerprint: digest({ sale, installments, addons }) };
  });
  return { game, customers, candidates, contracts, blockers, warnings };
}

const quote = value => `'${String(value).replaceAll("'", "''")}'`;
const money = value => Number(value).toLocaleString('en-US');
const cell = value => String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const table = (headers, rows) => [headers, headers.map(() => '---'), ...rows].map(row => `| ${row.map(cell).join(' | ')} |`).join('\n');

export function discoverySql(prepared) {
  const rows = prepared.customers.flatMap(customer => prepared.candidates.get(customer.id)
    .map(phone => `(${customer.id}, ${quote(customer.name)}, ${quote(phone)})`));
  return `-- READ ONLY: one query, one result cell. Copy/export migration_discovery in full.
-- No BEGIN/ROLLBACK required; no customer/order/product changes.
WITH source(source_customer_id, source_name, canonical_phone) AS (
  VALUES
  ${rows.join(',\n  ')}
), cleaned AS (
  SELECT id, status, phone, display_name,
    regexp_replace(translate(phone, '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[[:space:]+().-]', '', 'g') AS digits
  FROM users WHERE phone IS NOT NULL
), normalized AS (
  SELECT *, CASE WHEN digits ~ '^(0098|98|0)?9[0-9]{9}$' THEN '0' || right(digits, 10) END AS canonical_phone
  FROM cleaned
), account_matches AS (
  SELECT s.source_customer_id, s.source_name, s.canonical_phone,
       u.id AS existing_user_id, u.display_name, u.status, c.id AS existing_customer_id
FROM source s LEFT JOIN normalized u USING (canonical_phone)
LEFT JOIN customers c ON c.user_id = u.id
), ra_products AS (
  SELECT p.id, p.slug, p.title_fa, p.title_en, p.status, p.publisher_id, pub.name_fa AS publisher
  FROM products p JOIN publishers pub ON pub.id = p.publisher_id
  WHERE lower(coalesce(p.title_en, '')) = 'ra' OR p.slug IN ('ra', 'ra-manage-import')
     OR p.title_fa LIKE '%رع%' OR p.title_fa LIKE '%رَع%'
), available_publishers AS (
  SELECT id, slug, name_fa, status FROM publishers
), deployed_columns AS (
  SELECT table_name, column_name, data_type, is_nullable, column_default, ordinal_position
FROM information_schema.columns
WHERE table_schema = current_schema() AND table_name IN
 ('users','customers','roles','user_roles','products','product_addons','orders','order_items',
  'ordered_item_addons','payment_plans','payments','payment_installments','audit_logs','order_events')
)
SELECT jsonb_pretty(jsonb_build_object(
  'database', current_database(),
  'schema', current_schema(),
  'ra_products', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM ra_products p), '[]'::jsonb),
  'publishers', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.name_fa, p.id) FROM available_publishers p), '[]'::jsonb),
  'account_matches', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.source_customer_id, a.canonical_phone, a.existing_user_id) FROM account_matches a), '[]'::jsonb),
  'table_columns', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.table_name, c.ordinal_position) FROM deployed_columns c), '[]'::jsonb)
)) AS migration_discovery;
`;
}

export function reviewMarkdown(source, prepared) {
  const nameFor = sale => source.customers.find(row => row.id === sale.customer_id).name;
  const unpaidCompleted = prepared.contracts.filter(row => row.sale.status === 'completed')
    .flatMap(({ sale, installments }) => installments.filter(row => ['unpaid', 'overdue'].includes(row.status))
      .map(row => [sale.id, nameFor(sale), row.installment_number, money(row.amount), row.due_date,
        sale.accessory_payment_mode === 'separate' && row.installment_number === sale.installment_count + 1 ? 'قسط جداگانه افزونه‌ها' : 'نیازمند بررسی']));
  const saleIds = new Set(prepared.contracts.map(row => row.sale.id));
  const orphans = source.sale_accessories.filter(row => !saleIds.has(row.sale_id));
  const noSales = prepared.customers.filter(customer => !prepared.contracts.some(row => row.sale.customer_id === customer.id));
  const financial = prepared.warnings.filter(row => row.reason === 'contract_schedule_difference').map(row => {
    const sale = prepared.contracts.find(contract => contract.sale.id === row.saleId).sale;
    return [row.saleId, nameFor(sale), money(row.contract), money(row.schedule), money(row.contract - row.schedule), row.resolution ? 'تسویه کامل با تأیید مالک؛ اختلاف تاریخی حفظ شود' : 'نیازمند تصمیم'];
  });
  const paidDiffs = prepared.warnings.filter(row => row.reason === 'paid_amount_differs').map(row => {
    const sale = prepared.contracts.find(contract => contract.sale.id === row.saleId).sale;
    return [row.saleId, nameFor(sale), row.installmentId, money(row.scheduled), money(row.paid)];
  });
  const confirmations = source.installments.filter(row => row.migration_confirmation).map(row => {
    const sale = prepared.contracts.find(contract => contract.sale.id === row.sale_id).sale;
    return [sale.id, nameFor(sale), row.id, money(row.amount), 'پرداخت‌شده؛ تاریخ واقعی نامشخص'];
  });
  return `# بررسی انتقال Ra به اونیتو

این گزارش فقط از دیتابیس مبدأ خوانده شده است. هیچ داده‌ای در مبدأ یا مقصد تغییر نکرده است. همه مبالغ تومان هستند.

## موجودی واقعی داده‌ها

- ${prepared.customers.length} مشتری؛ ${prepared.contracts.length} سفارش برای ${new Set(prepared.contracts.map(row => row.sale.customer_id)).size} مشتری.
- ${prepared.contracts.reduce((total, row) => total + row.addons.length, 0)} افزونه قابل اتصال به سفارش؛ ${orphans.length} افزونه بدون سفارش موجود.
- ${source.installments.length} قسط؛ ${prepared.contracts.filter(row => row.sale.status === 'cancelled').length} سفارش لغوشده.
- مشتریان بدون سفارش: ${noSales.map(row => `${row.name} (شناسه ${row.id})`).join('، ')}. ایجاد حساب این دو مشتری قابل انجام است؛ سفارش از روی حدس ایجاد نمی‌شود.

## پرداخت‌های تأییدشده توسط مالک داده برای انتقال

${confirmations.length} قسط با دستور صریح مالک داده در بسته انتقال پرداخت‌شده لحاظ شده‌اند. تاریخ واقعی پرداخت اعلام نشده و خالی می‌ماند؛ تاریخ تأیید، جای تاریخ پرداخت ثبت نمی‌شود. اصل دیتابیس مبدأ و سایت آنلاین تغییر نکرده‌اند.

قراردادهای تأییدشده به‌عنوان تسویه کامل: ${prepared.contracts.filter(row => row.sale.migration_settlement).map(row => `${row.sale.id} (${nameFor(row.sale)})`).join('، ') || 'ندارد'}. برای این قراردادها بدهی جدید از اختلاف مبالغ ساخته نمی‌شود و اختلاف تاریخی در سوابق باقی می‌ماند.

${table(['قرارداد', 'مشتری', 'شناسه قسط', 'مبلغ', 'تصمیم انتقال'], confirmations)}

## سفارش تکمیل‌شده با قسط پرداخت‌نشده

${unpaidCompleted.length} مورد حل‌نشده. جمع اقساط زیر: ${money(unpaidCompleted.reduce((total, row) => total + Number(row[3].replaceAll(',', '')), 0))} تومان.
در صورت وجود ردیف در جدول زیر، وضعیت پرداخت آن باید پیش از انتقال تعیین شود.

${table(['قرارداد', 'مشتری', 'شماره قسط مبدأ', 'مبلغ', 'سررسید میلادی مبدأ', 'نوع'], unpaidCompleted)}

## اختلاف جمع قرارداد با برنامه اقساط

جمع قرارداد = اصل قرارداد + سود + دیرکرد. برنامه اقساط = پیش‌پرداخت + جمع مبلغ تمام اقساط ثبت‌شده.
ستون تصمیم مشخص می‌کند کدام موارد با دستور مالک داده تسویه شده‌اند. مبلغ‌های تاریخی بدون اصلاح حدسی حفظ می‌شوند.

${table(['قرارداد', 'مشتری', 'جمع قرارداد', 'جمع برنامه اقساط', 'اختلاف', 'تصمیم'], financial)}

## اختلاف مبلغ پرداخت واقعی با مبلغ قسط

${table(['قرارداد', 'مشتری', 'شناسه قسط', 'مبلغ قسط', 'پرداخت ثبت‌شده'], paidDiffs)}

پرداخت بیشتر به‌صورت خودکار به قسط دیگری تخصیص داده نمی‌شود؛ لطفاً نحوه لحاظ کردن آن را مشخص کنید.

## افزونه‌های بدون سفارش

${table(['شناسه افزونه فروخته‌شده', 'قرارداد ناموجود', 'مبلغ'], orphans.map(row => [row.id, row.sale_id, money(row.price_at_sale)]))}

این رکوردها متعلق به قرارداد شماره ۱ هستند که در جدول فروش وجود ندارد. برای انتقال آن‌ها باید مشتری و سفارش مربوط مشخص شود؛ در غیر این صورت فقط در گزارش حفظ می‌شوند.

## اصلاح شماره‌ها و تطبیق حساب

اصلاح‌های اعلام‌شده فقط در بسته انتقال لحاظ شده‌اند؛ فایل دیتابیس اصلی دست‌نخورده است.

${table(['شناسه مشتری', 'نام مبدأ', 'شماره مبنا'], prepared.customers.filter(row => [47, 50].includes(row.id)).map(row => [row.id, row.name, prepared.candidates.get(row.id).join(' / ')]))}

مشتریان با دو شماره معتبر: ${prepared.customers.filter(row => prepared.candidates.get(row.id).length > 1).map(row => `${row.name} (شناسه ${row.id})`).join('، ')}. هر دو شماره در مقصد بررسی می‌شوند؛ در صورت تطبیق با دو حساب متفاوت، انتخاب حساب نیازمند بررسی است.

## مرحله بعد

فایل discovery.sql فقط خواندنی است و یک خروجی با نام migration_discovery می‌دهد. محتوای کامل این سلول، شامل محصول، ناشر، تطبیق مشتریان و ساختار جدول‌ها، برای تهیه SQL نهایی کافی است؛ نیازی به رمز سرور نیست.
SQL نهایی پس از تعیین موارد بالا، مشتریان موجود را با شماره ملی/بین‌المللی ایران تطبیق می‌دهد و فقط برای افراد بدون حساب، حساب می‌سازد. سفارش‌ها و افزونه‌ها و اقساط باید با شناسه ثابت، تراکنش یکپارچه و قابلیت اجرای دوباره بدون تکرار ثبت شوند.
`;
}

async function main() {
  const args = process.argv.slice(2);
  const value = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
  const sourcePath = value('--source') ?? 'E:/Board Game/manage/boardgame_shop.db';
  const overrides = value('--phones') ? JSON.parse(fs.readFileSync(value('--phones'), 'utf8')) : {};
  const original = readSource(sourcePath);
  const decisions = value('--decisions') ? JSON.parse(fs.readFileSync(value('--decisions'), 'utf8')) : {};
  const source = applyPaymentConfirmations(original, decisions), prepared = prepare(source, overrides);
  const output = path.resolve(value('--output') ?? path.join(root, '.freebuff/ra-migration'));
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'review.md'), reviewMarkdown(source, prepared));
  fs.writeFileSync(path.join(output, 'discovery.sql'), discoverySql(prepared));
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({
    customers: prepared.customers.length, orders: prepared.contracts.length,
    warnings: prepared.warnings, blockers: prepared.blockers,
    fingerprint: digest(original), decisions,
  }, null, 2));
  console.log(JSON.stringify({ output, customers: prepared.customers.length, orders: prepared.contracts.length, warnings: prepared.warnings.length, blockers: prepared.blockers.length }));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

