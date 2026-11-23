import { BadRequestException, ConflictException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { maxBggUpload, readBggCatalog, readBggRanks, type BggCatalogEntry } from './bgg-ranks';

type SyncState = {
  lastAttempt: Date | null;
  lastSuccess: Date | null;
  lastAutomaticAttempt: Date | null;
  lastAutomaticSuccess: Date | null;
  source: 'upload' | 'download' | null;
  total: number | null;
  matched: number | null;
  error: string | null;
};

export type CommunityBggRating = {
  bggId: number;
  rank: number | null;
  average: number | null;
  weighted: number | null;
  votes: number;
  importedAt: Date;
};

const day = 24 * 60 * 60 * 1000;
const hour = day / 24;
const officialOrigin = 'https://boardgamegeek.com';
const archiveOrigins = new Set([officialOrigin, 'https://geek-export-stats.s3.amazonaws.com']);

function downloadUrl() {
  try {
    const url = new URL(process.env.BGG_RANKS_URL || `${officialOrigin}/data_dumps/bg_ranks`);
    if (url.origin === officialOrigin && !url.username && !url.password && !url.hash) return url;
  } catch {
    // An invalid address is surfaced as an unconfigured connection.
  }
  return null;
}

async function downloadRanks(): Promise<Buffer> {
  let url = downloadUrl();
  const token = process.env.BGG_API_TOKEN?.trim();
  if (!url || !token) throw Error('نشانی رسمی یا توکن BGG تنظیم نشده است.');
  const signal = AbortSignal.timeout(30_000);
  for (let redirect = 0; redirect < 4; redirect++) {
    const response: Response = await fetch(url, {
      redirect: 'manual', signal,
      headers: url.origin === officialOrigin ? { Authorization: `Bearer ${token}` } : {},
    }).catch(() => { throw Error('ارتباط با BGG برقرار نشد.'); });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw Error('نشانی دانلود BGG پیدا نشد.');
      url = new URL(location, url);
      if (!archiveOrigins.has(url.origin) || url.username || url.password) throw Error('مقصد دانلود BGG معتبر نیست.');
      continue;
    }
    if (!response.ok || !response.body || response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel();
      throw Error(`BGG فایل رتبه‌بندی را تحویل نداد (HTTP ${response.status}). دسترسی یا نشانی دانلود را بررسی کنید.`);
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBggUpload) {
        await reader.cancel();
        throw Error('فایل دریافتی بیش از حد بزرگ است.');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  }
  throw Error('زنجیرهٔ انتقال دانلود BGG بیش از حد طولانی است.');
}

@Injectable()
export class CommunityBggService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommunityBggService.name);
  private timer?: NodeJS.Timeout;
  private catalog?: { version: number; entries: BggCatalogEntry[] };

  constructor(private readonly db: PrismaService) {}

  private get configured() { return Boolean(process.env.BGG_API_TOKEN?.trim() && downloadUrl()); }
  private get automatic() { return this.configured && process.env.BGG_RANKS_AUTO_SYNC === 'true'; }

  onModuleInit() {
    if (!this.automatic) return;
    const tick = () => void this.sync('download').catch(() => this.logger.warn('Scheduled BGG rank sync failed.'));
    this.timer = setInterval(tick, 15 * 60_000).unref();
    tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async state(db: Pick<Prisma.TransactionClient, '$queryRaw'>) {
    const [state] = await db.$queryRaw<SyncState[]>`
      SELECT last_attempt AS "lastAttempt", last_success AS "lastSuccess",
        last_automatic_attempt AS "lastAutomaticAttempt", last_automatic_success AS "lastAutomaticSuccess",
        source, total, matched, error FROM community_bgg_sync WHERE id = 1
    `;
    return state;
  }

  async status() {
    const [state, [coverage]] = await Promise.all([
      this.state(this.db),
      this.db.$queryRaw<{ linked: number; rated: number }[]>`
        SELECT count(DISTINCT coalesce(d.data->>'bggId', d.published_data->>'bggId'))::int AS linked,
          count(DISTINCT r.bgg_id)::int AS rated
        FROM community_documents d LEFT JOIN community_bgg_ratings r
          ON r.bgg_id::text = coalesce(d.data->>'bggId', d.published_data->>'bggId')
        WHERE d.kind = 'game' AND d.status <> 'archived'
      `,
    ]);
    return { ...state, ...coverage, configured: this.configured, automatic: this.automatic };
  }

  ratings(ids: number[]) {
    if (!ids.length) return Promise.resolve([]);
    return this.db.$queryRaw<CommunityBggRating[]>`
      SELECT bgg_id AS "bggId", rank, average, weighted, votes, imported_at AS "importedAt"
      FROM community_bgg_ratings WHERE bgg_id IN (${Prisma.join([...new Set(ids)])})
    `;
  }

  async search(query: string, page: number) {
    const [version] = await this.db.$queryRaw<{ imported: Date }[]>`
      SELECT last_success AS imported FROM community_bgg_sync WHERE id = 1 AND catalog_file IS NOT NULL
    `;
    if (!version) return { ready: false, data: [], total: 0, page, totalPages: 0 };
    if (this.catalog?.version !== version.imported.getTime()) {
      const [stored] = await this.db.$queryRaw<{ file: Uint8Array; imported: Date }[]>`
        SELECT catalog_file AS file, last_success AS imported FROM community_bgg_sync WHERE id = 1
      `;
      this.catalog = { version: stored.imported.getTime(), entries: readBggCatalog(Buffer.from(stored.file)) };
    }
    const term = query.toLowerCase().normalize('NFKC').replace(/[۰-۹٠-٩]/g, digit =>
      String('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(digit) % 10));
    const matches = term ? this.catalog.entries.filter(entry => /^\d+$/.test(term) ?
      entry.id === Number(term) : entry.name.toLowerCase().normalize('NFKC').includes(term)) : this.catalog.entries;
    const size = 25;
    const rows = matches.slice((page - 1) * size, page * size);
    const linked = rows.length ? await this.db.$queryRaw<{ bgg_id: string }[]>`
      SELECT data->>'bggId' AS bgg_id FROM community_documents WHERE kind = 'game' AND status <> 'archived'
      AND data->>'bggId' IN (${Prisma.join(rows.map(row => String(row.id)))})
    ` : [];
    const found = new Set(linked.map(row => Number(row.bgg_id)));
    return {
      ready: true, data: rows.map(row => ({ ...row, linked: found.has(row.id) })),
      total: matches.length, page, totalPages: Math.ceil(matches.length / size),
    };
  }

  async sync(source: 'upload' | 'download', actor?: AuthUser, file?: Buffer) {
    if (source === 'download' && !this.configured) throw new BadRequestException('اتصال BGG تنظیم نشده است.');
    const scheduled = !actor;
    const result = await this.db.$transaction(async tx => {
      const [{ locked }] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(7291028) AS locked`;
      if (!locked) {
        if (scheduled) return null;
        throw new ConflictException('همگام‌سازی دیگری در حال اجراست.');
      }
      const state = await this.state(tx);
      const now = Date.now();
      // A manual download can satisfy the daily fetch. An upload can be used
      // independently and does not change when the next automated fetch is due.
      if (scheduled && (now - (state.lastAutomaticSuccess?.getTime() ?? 0) < day ||
        now - (state.lastAutomaticAttempt?.getTime() ?? 0) < hour)) return null;
      const [ids] = await tx.$queryRaw<{ ids: number[] }[]>`
        SELECT ARRAY(SELECT DISTINCT (bgg_id)::int FROM (
          SELECT data->>'bggId' AS bgg_id FROM community_documents WHERE kind = 'game' AND status <> 'archived'
          UNION ALL
          SELECT published_data->>'bggId' FROM community_documents WHERE kind = 'game' AND status <> 'archived'
        ) games WHERE bgg_id ~ '^[1-9][0-9]{0,7}$') AS ids
      `;
      const attempted = new Date();
      let parsed: ReturnType<typeof readBggRanks>;
      let catalogFile: Buffer;
      try {
        catalogFile = file ?? await downloadRanks();
        parsed = readBggRanks(catalogFile, new Set(ids.ids), true);
      } catch (error) {
        // Do not persist transport URLs, request headers or signed download links.
        const message = error instanceof Error && /[آ-ی]/.test(error.message) ? error.message : 'خواندن فایل آمار BGG انجام نشد.';
        await tx.$executeRaw`
          UPDATE community_bgg_sync SET last_attempt = ${attempted}, error = ${message},
            last_automatic_attempt = CASE WHEN ${source === 'download'} THEN ${attempted} ELSE last_automatic_attempt END
          WHERE id = 1
        `;
        return { error: message };
      }
      const importedAt = new Date();
      await tx.$executeRaw`
        INSERT INTO community_bgg_ratings (bgg_id, rank, average, weighted, votes, imported_at)
        SELECT id, rank, average, weighted, votes, ${importedAt}
        FROM jsonb_to_recordset(${JSON.stringify(parsed.ratings)}::jsonb)
          AS r(id int, rank int, average double precision, weighted double precision, votes int)
        ON CONFLICT (bgg_id) DO UPDATE SET rank = EXCLUDED.rank, average = EXCLUDED.average,
          weighted = EXCLUDED.weighted, votes = EXCLUDED.votes, imported_at = EXCLUDED.imported_at
      `;
      await tx.$executeRaw`
        UPDATE community_bgg_sync SET last_attempt = ${attempted}, last_success = ${importedAt}, source = ${source},
          total = ${parsed.total}, matched = ${parsed.ratings.length}, catalog_file = ${catalogFile}, error = NULL,
          last_automatic_attempt = CASE WHEN ${source === 'download'} THEN ${attempted} ELSE last_automatic_attempt END,
          last_automatic_success = CASE WHEN ${source === 'download'} THEN ${importedAt} ELSE last_automatic_success END
        WHERE id = 1
      `;
      if (actor) await tx.auditLog.create({ data: {
        userId: actor.id, roleSlug: actor.roles[0], action: 'community.bgg.sync', entityKind: 'community_bgg',
        newValue: { source, total: parsed.total, matched: parsed.ratings.length },
      } });
      return { error: null, total: parsed.total, matched: parsed.ratings.length };
    }, { timeout: 55_000 });
    if (result?.error && !scheduled) throw new BadRequestException(result.error);
    return result;
  }
}
