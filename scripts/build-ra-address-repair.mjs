/** Prepare a standalone address repair for the exact, already-applied Ra batch. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ascii = text => String(text).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const places = [
  ['اهواز', 'خوزستان'], ['بهبهان', 'خوزستان'], ['آبادان', 'خوزستان'], ['تهران', 'تهران'],
  ['کرمان', 'کرمان'], ['ساری', 'مازندران'], ['کاشان', 'اصفهان'], ['کرج', 'البرز'],
  ['مشهد', 'خراسان رضوی'], ['بندرعباس', 'هرمزگان'], ['بندر عباس', 'هرمزگان'],
  ['شاهرود', 'سمنان'], ['تبریز', 'آذربایجان شرقی'], ['قم', 'قم'], ['رشت', 'گیلان'],
  ['اصفهان', 'اصفهان'], ['کازرون', 'فارس'], ['قزوین', 'قزوین'], ['بوشهر', 'بوشهر'],
  ['فردیس', 'البرز'], ['سرخس', 'خراسان رضوی'], ['زنجان', 'زنجان'], ['شیراز', 'فارس'],
];
export function extractAddress(raw) {
  const original = String(raw ?? '');
  if (!original.trim() || ['.', '0', 'd'].includes(original.trim())) return null;
  const runs = [...original.matchAll(/(?<![0-9۰-۹٠-٩])[0-9۰-۹٠-٩]{10,}(?![0-9۰-۹٠-٩])/g)];
  if (runs.length > 1) throw new Error('Multiple possible postal codes need review');
  const code = runs[0];
  const postalCode = code ? ascii(code[0]) : null;
  let street = code ? original.slice(0, code.index) + original.slice(code.index + code[0].length) : original;
  street = street.replace(/کد[\s\u200c]*پستی\s*[:：]?\s*/g, '')
    .replace(/^\s*(?:آدرس|ادرس)\s*[:：]\s*/, '').replace(/\r\n/g, '\n').trim();
  const place = places.find(([city]) => new RegExp(`(?<![\\p{L}])${city}(?![\\p{L}])`, 'u').test(street));
  return { fullAddress: street, postalCode, city: place ? place[0].replace('بندر عباس', 'بندرعباس') : '',
    province: place?.[1] ?? '', original,
    warnings: [...(postalCode && postalCode.length !== 10 ? ['postal_code_not_10_digits_preserved_verbatim'] : []),
      ...(!postalCode ? ['postal_code_not_in_source'] : []), ...(!place ? ['city_province_unknown'] : [])] };
}

export function buildAddressPayload(importPayload, decisions = {}) {
  const people = importPayload.customers.map(person => {
    const raw = importPayload.original.customers.find(row => row.id === person.id);
    const address = extractAddress(raw.address);
    const correctedCode = decisions.postalCodeOverrides?.[person.id];
    if (correctedCode !== undefined) {
      if (!address || !/^\d{10}$/.test(correctedCode)) throw new Error(`Invalid postal correction for ${person.id}`);
      address.postalCorrection = { from: address.postalCode, to: correctedCode, reason: 'Explicit owner correction' };
      address.postalCode = correctedCode;
      address.warnings = address.warnings.filter(w=>w!=='postal_code_not_10_digits_preserved_verbatim');
    }
    return { sourceId: person.id, name: raw.name, phones: person.phones,
      expectedUserId: person.expectedUserId, address, skipAddress: (decisions.skipAddressSourceIds ?? []).includes(person.id) };
  });
  const body = { importFingerprint: importPayload.fingerprint, people, decisions,
    contracts: importPayload.contracts.map(contract => ({ sourceId: contract.sale.id, customerSourceId: contract.sale.customer_id })),
    counts: { sourcePeople: people.length, usableAddresses: people.filter(p => p.address).length,
      postalCodes: people.filter(p => p.address?.postalCode).length } };
  return { ...body, fingerprint: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
}
export function renderAddressSql(payload) {
  const json = JSON.stringify(payload), delimiter = `$ra_addresses_${payload.fingerprint.slice(0,16)}$`;
  if (json.includes(delimiter) || json.includes('$ra_addresses$')) throw new Error('Dollar quote collision');
  return fs.readFileSync(path.join(root, 'scripts/lib/ra-address-repair.sql'), 'utf8')
    .replace('/*__RA_ADDRESSES__*/', () => `${delimiter}${json}${delimiter}::jsonb`);
}
export function readImportPayload(file) {
  const match = fs.readFileSync(file, 'utf8').match(/\$ra_data_[a-f0-9]+\$([\s\S]*?)\$ra_data_[a-f0-9]+\$::jsonb/);
  if (!match) throw new Error('Original final import file not recognized');
  return JSON.parse(match[1]);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = path.join(root, '.freebuff/ra-migration');
  const decisionsPath = path.join(directory, 'address-decisions.json');
  const decisions = fs.existsSync(decisionsPath) ? JSON.parse(fs.readFileSync(decisionsPath, 'utf8')) : {};
  const payload = buildAddressPayload(readImportPayload(path.join(directory, 'import-ra-final.sql')), decisions);
  fs.writeFileSync(path.join(directory, 'repair-ra-addresses.sql'), renderAddressSql(payload));
  const report = payload.people.map(p => ({ sourceId: p.sourceId, name: p.name, ...p.address,
    missingAddress: !p.address }));
  fs.writeFileSync(path.join(directory, 'addresses-review.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(directory, 'addresses-review.md'), `# تکمیل نشانی‌های انتقال رع\n\n` +
    `۴۶ نشانی واقعی و ۴۱ کدپستی از همان داده اجرای موفق استخراج شده است. متن خیابان حفظ شده و برچسب آدرس و بخش کدپستی از آن جدا شده‌اند.\n\n` +
    `نشانی‌های قبلی حساب‌ها و پیش‌فرض آن‌ها حفظ می‌شوند. سفارش‌های منتقل‌شده که آدرس ندارند به نشانی مبدأ متصل می‌شوند. دو رکورد سجاد ادراکی و نصیری با متن آدرس نامعتبر، از نشانی معتبر رکورد دیگر همان حساب استفاده می‌کنند.\n\n` +
    `## آدرس واقعی موجود نیست\n\nنیما محمودی؛ حامد اسکندری. برای این دو نفر نشانی حدسی ثبت نمی‌شود.\n\n` +
    `## کدپستی در مبدأ موجود نیست\n\n${report.filter(p=>!p.missingAddress&&!p.postalCode).map(p=>`- ${p.name}`).join('\n')}\n\n` +
    `## اصلاح کدپستی با تأیید مالک\n\n${report.filter(p=>p.postalCorrection).map(p=>`- ${p.name}: ${p.postalCorrection.from} ← ${p.postalCode}`).join('\n') || 'ندارد'}\n\n` +
    `## کدپستی نیازمند بررسی\n\n${report.filter(p=>p.postalCode&&p.postalCode.length!==10).map(p=>`- ${p.name}: ${p.postalCode} — عین مقدار مبدأ حفظ شده است.`).join('\n') || 'ندارد'}\n\n` +
    `## شهر و استان در مبدأ مشخص نیست\n\n${report.filter(p=>!p.missingAddress&&!p.city).map(p=>`- ${p.name} — متن خیابان ثبت می‌شود؛ شهر و استان خالی می‌ماند.`).join('\n')}\n`);
  console.log(JSON.stringify({ output: path.join(directory, 'repair-ra-addresses.sql'), counts: payload.counts,
    missing: report.filter(p=>p.missingAddress).map(p=>({id:p.sourceId,name:p.name})),
    unusualCodes: report.filter(p=>p.postalCode && p.postalCode.length!==10).map(p=>({id:p.sourceId,name:p.name,postalCode:p.postalCode})) }));
}
