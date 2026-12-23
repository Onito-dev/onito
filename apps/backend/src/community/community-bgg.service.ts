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

const hour = 3600000;
const dateKey = (date: Date) => date.toISOString().slice(0,10);

async function downloadRanks(previous?: Date) {
  const signal=AbortSignal.timeout(120000);
  for (const offset of [0,1]) {
    const snapshot = dateKey(new Date(Date.now() - offset * 24 * hour));
    if (previous && snapshot <= dateKey(previous)) break;
    const url = 'https://raw.githubusercontent.com/beefsack/bgg-ranking-historicals/master/' + snapshot + '.csv';
    const response = await fetch(url, {redirect:'error', signal});
    if (response.status === 404) { await response.body?.cancel(); continue; }
    if (!response.ok || !response.body) throw Error('خطای دریافت GitHub ' + response.status);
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
    return { file: Buffer.concat(chunks, size), snapshot };
  }
  throw Error('فایل تازه هنوز در گیت‌هاب منتشر نشده است.');
}

@Injectable()
export class CommunityBggService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommunityBggService.name);
  private timer?: NodeJS.Timeout;
  private catalog?: { version: number; entries: BggCatalogEntry[] };

  constructor(private readonly db: PrismaService) {}



  onModuleInit() {

    const tick = () => void this.sync('download').catch(() => this.logger.warn('Scheduled BGG rank sync failed.'));
    this.timer = setInterval(tick, 60_000).unref();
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
    const [settings] = await this.db.$queryRaw<{auto_sync:boolean|null}[]>`SELECT auto_sync FROM community_world_settings`;
    return { ...state, ...coverage, configured: true, automatic: settings.auto_sync === true };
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

    const scheduled = !actor;
    const result = await this.db.$transaction(async tx => {
      const [{ locked }] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(7291028) AS locked`;
      if (!locked) {
        if (scheduled) return null;
        throw new ConflictException('همگام‌سازی دیگری در حال اجراست.');
      }
      const [settings] = await tx.$queryRaw<{snapshot:Date|null;due:boolean}[]>`
        SELECT snapshot, (auto_sync AND github_due <= clock_timestamp()) AS due
        FROM community_world_settings WHERE id=1`;
      if (scheduled && !settings.due) return null;
      // The advisory lock serializes downloads. Keep settings editable while GitHub is responding.
      const advance = async (retry=false) => {
        if (!scheduled) return;
        await tx.$executeRaw`UPDATE community_world_settings SET github_due=
          least(community_next_daily(github_time,clock_timestamp()),
            CASE WHEN ${retry} THEN clock_timestamp()+interval '1 hour' END)
          WHERE id=1 AND auto_sync AND github_due<=clock_timestamp()`;
      };
      const current = settings.snapshot && dateKey(settings.snapshot) === dateKey(new Date());
      if (scheduled && current) { await advance(); return null; }
      const [stats] = await tx.$queryRaw<{previous:number}[]>`SELECT count(*)::int AS previous
        FROM community_world_games WHERE snapshot=${settings.snapshot}::date`;
      if (!file && current) return {error:null,total:stats.previous,matched:0,current:true};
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
        if (file) {
          catalogFile = file;
          parsed = readBggRanks(file, new Set(ids.ids), true);
        } else {
          const download = await downloadRanks(settings.snapshot ?? undefined);
          catalogFile = download.file;
          const games = readBggCatalog(catalogFile);
          if (games.length < Math.max(10000, stats.previous * 0.95) || games.some(g => !g.rank)) {
            throw Error('فهرست روزانه ناقص است.');
          }
          const all = readBggRanks(catalogFile,new Set(games.map(g => g.id)),true);
          const linked = new Set(ids.ids);
          const byId = new Map(all.ratings.map(r => [r.id,r]));
          parsed = { total: games.length, ratings: all.ratings.filter(r=>linked.has(r.id)) };
          const payload = games.map(g => ({ ...g,...byId.get(g.id) }));
          await tx.$executeRaw`
            INSERT INTO community_world_games(id,name,year,thumbnail,rank,average,weighted,votes,snapshot)
            SELECT id,name,year,thumbnail,rank,average,weighted,votes,${download.snapshot}::date
            FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb)
              AS r(id int,name text,year int,thumbnail text,rank int,average float8,weighted float8,votes int)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name,year=excluded.year,thumbnail=excluded.thumbnail,
              rank=excluded.rank,average=excluded.average,weighted=excluded.weighted,votes=excluded.votes,snapshot=excluded.snapshot`;
          await advance();
          await tx.$executeRaw`UPDATE community_world_settings SET snapshot=${download.snapshot}::date,downloaded_at=clock_timestamp() WHERE id=1`;
          await tx.$executeRaw`INSERT INTO community_world_events(kind,success,amount,bytes,note)
            VALUES('github',true,${games.length},${catalogFile.length},${download.snapshot+' · تکراری '+(all.total-games.length)})`;
        }
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) throw error;
        await advance(true);
        // Do not persist transport URLs, request headers or signed download links.
        const message = error instanceof Error && ['AbortError','TimeoutError'].includes(error.name) ? 'مهلت دریافت فایل گیت‌هاب تمام شد.' :
          error instanceof TypeError && !file ? 'دریافت فایل گیت‌هاب قطع شد.' :
          error instanceof Error && /[آ-ی]/.test(error.message) ? error.message : 'خواندن فایل آمار BGG انجام نشد.';
        await tx.$executeRaw`
          UPDATE community_bgg_sync SET last_attempt = ${attempted}, error = ${message},
            last_automatic_attempt = CASE WHEN ${source === 'download'} THEN ${attempted} ELSE last_automatic_attempt END
          WHERE id = 1
        `;
        await tx.$executeRaw`INSERT INTO community_world_events(kind,success,note)
          VALUES(${file?'upload':'github'},false,${message})`;
        return { error: message };
      }
      if (file) await tx.$executeRaw`INSERT INTO community_world_events(kind,success,amount,bytes) VALUES('upload',true,${parsed.total},${file.length})`;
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
    }, { timeout: 145_000 });
    if (result?.error && !scheduled) throw new BadRequestException(result.error);
    return result;
  }
}
