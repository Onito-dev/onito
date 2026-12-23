import { inflateRawSync } from 'node:zlib';

export const maxBggUpload = 24 * 1024 * 1024;
const maxCsv = 64 * 1024 * 1024;
export type BggRating = {
  id: number;
  rank: number | null;
  average: number | null;
  weighted: number | null;
  votes: number;
};

// Read only the official CSV member. Never extract archive paths to disk.
function csvFromZip(bytes: Buffer): Buffer {
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65535);
  while (end >= earliest && (bytes.readUInt32LE(end) !== 0x06054b50 ||
    end + 22 + bytes.readUInt16LE(end + 20) !== bytes.length)) end--;
  if (end < earliest || bytes.readUInt32LE(end + 4) !== 0) throw Error('آرشیو ZIP معتبر نیست.');

  let offset = bytes.readUInt32LE(end + 16);
  const directoryEnd = offset + bytes.readUInt32LE(end + 12);
  const entries = bytes.readUInt16LE(end + 10);
  if (directoryEnd > end || entries > 100) throw Error('آرشیو ZIP معتبر نیست.');
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > directoryEnd || bytes.readUInt32LE(offset) !== 0x02014b50) throw Error('آرشیو ZIP معتبر نیست.');
    const nameLength = bytes.readUInt16LE(offset + 28);
    const next = offset + 46 + nameLength + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
    if (next > directoryEnd) throw Error('آرشیو ZIP معتبر نیست.');
    const name = bytes.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (/^boardgames_ranks(?:_\d{4}-\d{2}-\d{2})?\.csv$/i.test(name)) {
      const compressedSize = bytes.readUInt32LE(offset + 20);
      const size = bytes.readUInt32LE(offset + 24);
      const local = bytes.readUInt32LE(offset + 42);
      const method = bytes.readUInt16LE(offset + 10);
      if (bytes.readUInt16LE(offset + 8) & 1 || size > maxCsv ||
        local + 30 > offset || bytes.readUInt32LE(local) !== 0x04034b50) throw Error('عضو CSV معتبر نیست.');
      const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
      if (start + compressedSize > offset || ![0, 8].includes(method)) throw Error('عضو CSV معتبر نیست.');
      const compressed = bytes.subarray(start, start + compressedSize);
      const result = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: maxCsv });
      if (result.length !== size) throw Error('عضو CSV ناقص است.');
      return result;
    }
    offset = next;
  }
  throw Error('فایل boardgames_ranks.csv در ZIP پیدا نشد.');
}

function* csvRows(text: string): Generator<string[]> {
  // Sticky match respects quoted commas, newlines, and doubled quote escapes.
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\r|\n|$)/y;
  let row: string[] = [];
  while (field.lastIndex < text.length) {
    const match = field.exec(text);
    if (!match || !match[0].length) throw Error('ساختار CSV معتبر نیست.');
    row.push(match[1] === undefined ? match[2] : match[1].replaceAll('""', '"'));
    if (match[3] !== ',') {
      if (row.length !== 1 || row[0] !== '') yield row;
      row = [];
    }
  }
  if (row.length) yield [...row, ''];
}

function integer(value: string) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : NaN;
}

function score(value: string): number | null {
  if (value === '') return null;
  const result = /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
  if (!(result >= 0 && result <= 10)) throw Error('امتیاز BGG معتبر نیست.');
  return result || null;
}

function openCsv(bytes: Buffer) {
  if (!bytes.length || bytes.length > maxBggUpload) throw Error('اندازهٔ فایل آمار معتبر نیست.');
  const csv = bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50 ? csvFromZip(bytes) : bytes;
  const rows = csvRows(new TextDecoder('utf-8', { fatal: true }).decode(csv));
  const header = (rows.next().value as string[] | undefined)?.map(value => {
    const key = value.trim().toLowerCase().replaceAll(' ', '');
    return key === 'year' ? 'yearpublished' : key;
  });
  if (!header || new Set(header).size !== header.length) throw Error('ستون‌های فایل BGG پیدا نشدند.');
  return { rows, header, historical: header.includes('thumbnail') && header.includes('url') };
}

export type BggCatalogEntry = { id: number; name: string; year: number | null; thumbnail?: string; rank: number | null };

export function readBggCatalog(bytes: Buffer): BggCatalogEntry[] {
  const { header, rows, historical } = openCsv(bytes);
  const [idColumn, nameColumn, yearColumn, rankColumn] = ['id', 'name', 'yearpublished', 'rank'].map(column => header.indexOf(column));
  if (idColumn < 0 || nameColumn < 0 || rankColumn < 0) throw Error('ستون شناسه، نام یا رتبه در فایل BGG موجود نیست.');
  const imageColumn = header.indexOf("thumbnail");
  const entries = new Map<number, BggCatalogEntry>();
  for (const row of rows) {
    const id = integer(row[idColumn] ?? '');
    const name = row[nameColumn]?.trim();
    if (!(id > 0 && id <= 99999999) || !name) continue;
    const year = integer(row[yearColumn] ?? '');
    const rank = integer(row[rankColumn] ?? '');
    if (entries.size >= 500_000) throw Error('تعداد ردیف‌های فهرست BGG از حد مجاز بیشتر است.');
    if (historical && entries.has(id)) continue;
    const image = row[imageColumn];
    const thumbnail = image?.startsWith("https://cf.geekdo-images.com/") && image.length < 1024 ? image : undefined;
    entries.set(id, { id, name, ...(thumbnail ? {thumbnail} : {}), year: year >= 1000 && year <= 2200 ? year : null, rank: rank > 0 ? rank : null });
  }
  return [...entries.values()].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name));
}

export function readBggRanks(bytes: Buffer, wanted: ReadonlySet<number>, allowUnmatched = false) {
  const { header, rows, historical } = openCsv(bytes);
  const columns = ['id', 'rank', 'average', 'bayesaverage', 'usersrated'].map(name => header?.indexOf(name) ?? -1);
  if (columns.includes(-1) || (allowUnmatched && !header.includes('name'))) throw Error('ستون‌های فایل BGG پیدا نشدند.');
  const [idColumn, rankColumn, averageColumn, weightedColumn, votesColumn] = columns;
  const matched = new Map<number, BggRating>();
  let total = 0;
  for (const row of rows) {
    const id = integer(row[idColumn] ?? '');
    if (row.length !== header.length || !(id > 0)) throw Error('ردیف CSV معتبر نیست.');
    total++;
    if (!wanted.has(id) || (historical && matched.has(id))) continue;
    const rankValue = row[rankColumn];
    const rank = rankValue === '' ? 0 : integer(rankValue);
    const votes = integer(row[votesColumn]);
    if (!Number.isFinite(rank) || !Number.isFinite(votes) || rank > 2147483647 || votes > 2147483647 || matched.has(id)) {
      throw Error('رتبه، تعداد رأی یا شناسهٔ تکراری در فایل معتبر نیست.');
    }
    matched.set(id, { id, rank: rank || null, average: score(row[averageColumn]), weighted: score(row[weightedColumn]), votes });
  }
  if (!total || (!allowUnmatched && wanted.size && !matched.size)) throw Error('هیچ بازی مطابقی در فایل یافت نشد.');
  return { total, ratings: [...matched.values()] };
}
