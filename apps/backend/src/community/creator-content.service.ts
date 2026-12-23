import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';

export type Profile = { name: string; bio: string; avatar: string | null; banner?: string | null; publicProfile: boolean };
export type Submission = {
  id: string; creatorId: string; game: string; editionId: string | null; kind: string;
  title: string; body: string; language: string; url: string | null; image: string | null;
  thumbnail?: string | null; durationMinutes?: number | null; draft?: boolean; revision?: number;
};
export type Playlist = { id: string; creatorId: string; title: string; description: string; postIds: string[]; publicPlaylist: boolean };
export type Decision = { revision: number; status: string; featured: boolean; reason: string };
type Creator = Profile & { id: string; team: boolean; trusted: boolean; followed?: boolean; visible?: boolean };
type Post = Submission & { creatorName: string; gameTitle: string; editionName: string | null; publishedAt: Date | null; status: string; reason: string | null; featured: boolean; revision: number };

const creatorPublic = Prisma.sql`c.public_profile AND (c.team OR EXISTS (
  SELECT 1 FROM users u JOIN community_creator_approvals a ON a.user_id=u.id WHERE u.id=c.owner_id AND u.status='active'))`;
const postPublic = Prisma.sql`p.status='published' AND g.published_data IS NOT NULL AND g.status<>'archived'
  AND (p.edition_id IS NULL OR (e.game_id=g.id AND e.removed_at IS NULL))`;
const creatorFields = Prisma.sql`c.id,c.name,c.bio,c.avatar,c.banner,c.team,c.public_profile AS "publicProfile",c.trusted`;
const postFields = Prisma.sql`p.id,p.creator_id AS "creatorId",c.name AS "creatorName",g.slug AS game,
  coalesce(g.published_data->>'title',g.slug) AS "gameTitle",p.edition_id AS "editionId",e.name AS "editionName",
  p.kind,p.title,p.body,p.language,p.url,p.image,p.thumbnail,p.duration_minutes AS "durationMinutes",p.featured,p.published_at AS "publishedAt",p.status,p.reason,p.revision`;
const postTables = Prisma.sql`community_creator_posts p JOIN community_creators c ON c.id=p.creator_id
  JOIN community_documents g ON g.id=p.game_id LEFT JOIN community_editions e ON e.id=p.edition_id`;
const canManage = (user: string) => Prisma.sql`((c.owner_id=${user}::uuid AND EXISTS (
  SELECT 1 FROM community_creator_approvals a WHERE a.user_id=c.owner_id)) OR EXISTS (
  SELECT 1 FROM community_creator_members m WHERE m.creator_id=c.id AND m.user_id=${user}::uuid))`;
const followed = (user?: string) => Prisma.sql`EXISTS (SELECT 1 FROM community_creator_follows f
  WHERE f.creator_id=c.id AND f.user_id=${user ?? null}::uuid)`;
const size = 12;
const paging = (page: number) => Prisma.sql`LIMIT ${size + 1} OFFSET ${(page - 1) * size}`;
const pageOf = <T>(data: T[]) => ({ items: data.slice(0, size), hasMore: data.length > size });
const playlistFields = Prisma.sql`l.id,l.creator_id AS "creatorId",l.title,l.description,l.post_ids AS "postIds",l.public_playlist AS "publicPlaylist"`;

@Injectable()
export class CreatorContentService {
  constructor(private readonly db: PrismaService) {}

  async directory(page: number, user?: string) {
    return pageOf(await this.db.$queryRaw<Creator[]>`SELECT ${creatorFields},${followed(user)} AS followed FROM community_creators c
      WHERE ${creatorPublic} ORDER BY c.team DESC,c.name,c.id ${paging(page)}`);
  }

  async profile(id: string, user?: string) {
    const [profile] = await this.db.$queryRaw<Creator[]>`SELECT ${creatorFields},${followed(user)} AS followed
      FROM community_creators c WHERE c.id=${id}::uuid AND ${creatorPublic}`;
    if (!profile) throw new NotFoundException('پیج سازنده پیدا نشد.');
    return profile;
  }

  async publicPlaylists(id: string) {
    await this.profile(id);
    const playlists = await this.db.$queryRaw<Playlist[]>`SELECT ${playlistFields} FROM community_creator_playlists l
      WHERE l.creator_id=${id}::uuid AND l.public_playlist ORDER BY l.updated_at DESC,l.id LIMIT 30`;
    return Promise.all(playlists.map(async ({ postIds, ...list }) => ({
      ...list,
      items: await this.db.$queryRaw<Post[]>`SELECT ${postFields} FROM ${postTables}
        JOIN community_creator_playlists l ON l.id=${list.id}::uuid AND l.public_playlist
        WHERE c.id=l.creator_id AND p.id=ANY(l.post_ids) AND ${creatorPublic} AND ${postPublic}
        ORDER BY array_position(l.post_ids,p.id)`,
    })));
  }

  async studioPlaylists(user: string) {
    return this.db.$queryRaw<Playlist[]>`SELECT ${playlistFields} FROM community_creator_playlists l
      JOIN community_creators c ON c.id=l.creator_id WHERE ${canManage(user)} ORDER BY l.updated_at DESC,l.id LIMIT 100`;
  }

  async savePlaylist(user: string, list: Playlist) {
    return this.db.$transaction(async tx => {
      const [creator] = await tx.$queryRaw<{ id: string }[]>`SELECT c.id FROM community_creators c
        WHERE c.id=${list.creatorId}::uuid AND ${canManage(user)} FOR SHARE OF c`;
      if (!creator) throw new ForbiddenException('دسترسی به این کانال نداری.');
      const ids = [...new Set(list.postIds)];
      const idArray = ids.length ? Prisma.sql`ARRAY[${Prisma.join(ids)}]::uuid[]` : Prisma.sql`ARRAY[]::uuid[]`;
      const [found] = await tx.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM community_creator_posts
        WHERE creator_id=${list.creatorId}::uuid AND kind='video' AND id=ANY(${idArray})`;
      if (found.count !== ids.length) throw new BadRequestException('پلی‌لیست فقط ویدئوهای همین کانال را می‌پذیرد.');
      const [saved] = await tx.$queryRaw<{ id: string }[]>`INSERT INTO community_creator_playlists(id,creator_id,title,description,post_ids,public_playlist)
        VALUES (${list.id}::uuid,${list.creatorId}::uuid,${list.title},${list.description},${idArray},${list.publicPlaylist})
        ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,post_ids=excluded.post_ids,
          public_playlist=excluded.public_playlist,updated_at=now()
        WHERE community_creator_playlists.creator_id=excluded.creator_id RETURNING id`;
      if (!saved) throw new ConflictException('این شناسهٔ پلی‌لیست قابل استفاده نیست.');
      return saved;
    });
  }

  async deletePlaylist(user: string, id: string) {
    const rows = await this.db.$executeRaw`DELETE FROM community_creator_playlists l USING community_creators c
      WHERE l.id=${id}::uuid AND l.creator_id=c.id AND ${canManage(user)}`;
    if (!rows) throw new NotFoundException('پلی‌لیست پیدا نشد.');
    return { id };
  }

  async creatorApproval(user: string, value: boolean) {
    if (value) {
      await this.requireActive(user, this.db);
      await this.db.$executeRaw`INSERT INTO community_creator_approvals(user_id) VALUES(${user}::uuid) ON CONFLICT DO NOTHING`;
    } else await this.db.$executeRaw`DELETE FROM community_creator_approvals WHERE user_id=${user}::uuid`;
    return { value };
  }

  async highlights() {
    const [popular, comments, posts] = await Promise.all([
      this.db.$queryRaw<{ game: string; voters: number }[]>`
        SELECT g.slug AS game, count(DISTINCT r.user_id)::int AS voters
        FROM community_edition_ratings r JOIN community_editions e ON r.edition_id=e.id
        JOIN community_documents g ON e.game_id=g.id JOIN users u ON r.user_id=u.id
        WHERE r.updated_at >= now() - interval '7 days' AND u.status='active'
          AND g.kind='game' AND g.status<>'archived' AND g.published_data IS NOT NULL AND e.removed_at IS NULL
        GROUP BY g.slug ORDER BY voters DESC, g.slug LIMIT 3`,
      this.db.$queryRaw<{ game: string; author: string; body: string }[]>`
        SELECT g.slug AS game,coalesce(nullif(u.display_name,''),'بازیکن اونیتو') AS author,left(r.body,160) AS body
        FROM community_game_comments r JOIN community_documents g ON g.id=r.game_id JOIN users u ON u.id=r.user_id
        WHERE NOT r.hidden AND u.status='active' AND g.kind='game' AND g.status<>'archived' AND g.published_data IS NOT NULL
        ORDER BY r.updated_at DESC,r.id LIMIT 3`,
      this.db.$queryRaw<{ game: string; title: string; creatorName: string; creatorId: string }[]>`
        SELECT g.slug AS game,p.title,c.name AS "creatorName",c.id AS "creatorId" FROM ${postTables}
        WHERE ${creatorPublic} AND ${postPublic}
        ORDER BY p.published_at DESC,p.id DESC LIMIT 3`,
    ]);
    return { popular, comments, posts };
  }

  async gameComments(game: string, page: number, user?: string) {
    const [items, mine] = await Promise.all([
      this.db.$queryRaw<{ id: string; body: string; author: string; updatedAt: Date }[]>`
        SELECT r.id,r.body,coalesce(nullif(u.display_name,''),'بازیکن اونیتو') AS author,r.updated_at AS "updatedAt"
        FROM community_game_comments r JOIN community_documents g ON g.id=r.game_id JOIN users u ON u.id=r.user_id
        WHERE g.slug=${game} AND g.kind='game' AND g.status<>'archived' AND g.published_data IS NOT NULL
          AND NOT r.hidden AND u.status='active' ORDER BY r.updated_at DESC,r.id ${paging(page)}`,
      user ? this.db.$queryRaw<{ body: string; hidden: boolean }[]>`SELECT r.body,r.hidden FROM community_game_comments r
        JOIN community_documents g ON g.id=r.game_id WHERE r.user_id=${user}::uuid AND g.kind='game' AND g.slug=${game}
          AND g.status<>'archived' AND g.published_data IS NOT NULL` : [],
    ]);
    return { ...pageOf(items), mine: mine[0] ?? null };
  }

  async saveComment(game: string, user: string, body: string) {
    const [comment] = await this.db.$queryRaw<{ id: string }[]>`INSERT INTO community_game_comments(game_id,user_id,body)
      SELECT g.id,${user}::uuid,${body} FROM community_documents g WHERE g.slug=${game} AND g.kind='game'
        AND g.status<>'archived' AND g.published_data IS NOT NULL
      ON CONFLICT(game_id,user_id) DO UPDATE SET body=excluded.body,updated_at=now() RETURNING id`;
    if (!comment) throw new NotFoundException('بازی منتشرشده پیدا نشد.');
    return comment;
  }

  async moderateComment(id: string, value: boolean) {
    const changed = await this.db.$executeRaw`UPDATE community_game_comments SET hidden=${value} WHERE id=${id}::uuid`;
    if (!changed) throw new NotFoundException('نقد پیدا نشد.');
    return { id };
  }

  async adminGameComments(game: string, page: number) {
    const rows = await this.db.$queryRaw<{ id: string; body: string; author: string; updatedAt: Date; hidden: boolean }[]>`
      SELECT r.id,r.body,coalesce(nullif(u.display_name,''),'بازیکن اونیتو') AS author,r.updated_at AS "updatedAt",r.hidden
      FROM community_game_comments r JOIN community_documents g ON g.id=r.game_id JOIN users u ON u.id=r.user_id
      WHERE g.slug=${game} AND g.kind='game' ORDER BY r.updated_at DESC,r.id ${paging(page)}`;
    return pageOf(rows);
  }

  async posts(page: number, filter: { creatorId?: string; game?: string; editionId?: string; follower?: string; kind?: string }) {
    const conditions = [creatorPublic, postPublic];
    if (filter.creatorId) conditions.push(Prisma.sql`c.id=${filter.creatorId}::uuid`);
    if (filter.game) conditions.push(Prisma.sql`g.slug=${filter.game}`);
    if (filter.editionId) conditions.push(Prisma.sql`p.edition_id=${filter.editionId}::uuid`);
    if (filter.kind) conditions.push(Prisma.sql`p.kind=${filter.kind}`);
    if (filter.follower) conditions.push(followed(filter.follower));
    return pageOf(await this.db.$queryRaw<Post[]>`SELECT ${postFields} FROM ${postTables}
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY ${filter.game ? Prisma.sql`p.featured DESC,` : Prisma.empty} p.published_at DESC,p.id DESC ${paging(page)}`);
  }

  async following(user: string, page: number) {
    const [posts, creators] = await Promise.all([
      this.posts(page, { follower: user }),
      this.db.$queryRaw<Creator[]>`SELECT ${creatorFields},true AS followed FROM community_creators c
        WHERE ${followed(user)} AND ${creatorPublic} ORDER BY c.name,c.id ${paging(page)}`,
    ]);
    return { ...posts, creators: pageOf(creators) };
  }

  async follow(id: string, user: string, value: boolean) {
    if (value) {
      const added = await this.db.$executeRaw`INSERT INTO community_creator_follows(user_id,creator_id)
        SELECT ${user}::uuid,c.id FROM community_creators c WHERE c.id=${id}::uuid AND ${creatorPublic} ON CONFLICT DO NOTHING`;
      if (!added) await this.profile(id, user);
    } else await this.db.$executeRaw`DELETE FROM community_creator_follows WHERE creator_id=${id}::uuid AND user_id=${user}::uuid`;
    return { followed: value };
  }

  async workspace(user: string, page: number, kind?: 'video') {
    const filter = kind ? Prisma.sql`AND p.kind=${kind}` : Prisma.empty;
    const [creators, posts, approval] = await Promise.all([
      this.db.$queryRaw<Creator[]>`SELECT ${creatorFields},(${creatorPublic}) AS visible FROM community_creators c WHERE ${canManage(user)} ORDER BY c.team,c.name`,
      this.db.$queryRaw<Post[]>`SELECT ${postFields} FROM ${postTables} WHERE ${canManage(user)} ${filter}
        ORDER BY p.created_at DESC,p.id DESC ${paging(page)}`,
      this.db.$queryRaw<{ granted: boolean }[]>`SELECT EXISTS(SELECT 1 FROM community_creator_approvals WHERE user_id=${user}::uuid) AS granted`,
    ]);
    return { creators, creatorApproved: approval[0].granted, ...pageOf(posts) };
  }

  async saveProfile(user: string, data: Profile) {
    const [profile] = await this.db.$queryRaw<{ id: string }[]>`
      INSERT INTO community_creators(owner_id,name,bio,avatar,banner,public_profile)
      SELECT user_id,${data.name},${data.bio},${data.avatar},${data.banner ?? null},${data.publicProfile}
      FROM community_creator_approvals WHERE user_id=${user}::uuid
      ON CONFLICT(owner_id) DO UPDATE SET name=excluded.name,bio=excluded.bio,
      avatar=excluded.avatar,banner=excluded.banner,public_profile=excluded.public_profile RETURNING id`;
    if (!profile) throw new ForbiddenException('ساخت کانال نیاز به تأیید تحریریه دارد.');
    return profile;
  }

  async submit(user: string, post: Submission) {
    const image = post.image && await this.prepareImage(post.image);
    return this.db.$transaction(async tx => {
      const [creator] = await tx.$queryRaw<{ id: string; trusted: boolean }[]>`SELECT c.id,c.trusted FROM community_creators c
        WHERE c.id=${post.creatorId}::uuid AND ${canManage(user)} FOR SHARE OF c`;
      if (!creator) throw new NotFoundException('به این پیج دسترسی نداری.');
      const [game] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM community_documents
        WHERE kind='game' AND slug=${post.game} AND published_data IS NOT NULL AND status<>'archived' FOR SHARE`;
      if (!game) throw new NotFoundException('بازی منتشرشده پیدا نشد.');
      if (post.editionId) {
        const [edition] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM community_editions
          WHERE id=${post.editionId}::uuid AND game_id=${game.id}::uuid AND removed_at IS NULL FOR SHARE`;
        if (!edition) throw new BadRequestException('چاپ انتخابی مربوط به این بازی نیست.');
      }
      const status = post.draft ? 'draft' : creator.trusted ? 'published' : 'pending';
      if (post.revision !== undefined) {
        const [updated] = await tx.$queryRaw<{ id: string; status: string }[]>`UPDATE community_creator_posts
          SET game_id=${game.id}::uuid,edition_id=${post.editionId}::uuid,kind=${post.kind},title=${post.title},
              body=${post.body},language=${post.language},url=${post.url},image=${image},thumbnail=${post.thumbnail ?? null},
              duration_minutes=${post.durationMinutes ?? null},status=${status},featured=false,reason=null,
              published_at=CASE WHEN ${status}='published' THEN coalesce(published_at,now()) END,revision=revision+1
          WHERE id=${post.id}::uuid AND creator_id=${creator.id}::uuid AND revision=${post.revision} AND status<>'archived' RETURNING id,status`;
        if (!updated) throw new ConflictException('این محتوا تغییر کرده است. آن را دوباره باز کن.');
        return updated;
      }
      const written = await tx.$executeRaw`INSERT INTO community_creator_posts
        (id,creator_id,author_id,game_id,edition_id,kind,title,body,language,url,image,thumbnail,duration_minutes,status,published_at)
        VALUES (${post.id}::uuid,${creator.id}::uuid,${user}::uuid,${game.id}::uuid,${post.editionId}::uuid,
          ${post.kind},${post.title},${post.body},${post.language},${post.url},${image},${post.thumbnail ?? null},
          ${post.durationMinutes ?? null},${status},CASE WHEN ${status}='published' THEN now() END)
        ON CONFLICT DO NOTHING`;
      if (written) return { id: post.id, status };
      const [existing] = await tx.$queryRaw<{ id: string; status: string }[]>`SELECT id,status FROM community_creator_posts
        WHERE id=${post.id}::uuid AND author_id=${user}::uuid AND creator_id=${creator.id}::uuid`;
      if (!existing) throw new ConflictException('شناسهٔ ارسال قبلاً استفاده شده است.');
      return existing;
    });
  }

  async withdraw(user: string, id: string) {
    const changed = await this.db.$executeRaw`UPDATE community_creator_posts p
      SET status='archived',featured=false,published_at=null,revision=revision+1 FROM community_creators c
      WHERE p.creator_id=c.id AND p.id=${id}::uuid AND p.status<>'archived' AND ${canManage(user)}`;
    if (!changed) throw new NotFoundException('محتوای قابل جمع‌آوری پیدا نشد.');
    return { id };
  }

  async queue(page: number, status: string) {
    return pageOf(await this.db.$queryRaw<Post[]>`SELECT ${postFields} FROM ${postTables}
      WHERE p.status=${status} ORDER BY p.created_at DESC,p.id DESC ${paging(page)}`);
  }

  async moderate(id: string, actor: string, data: Decision) {
    const [result] = await this.db.$queryRaw<{ id: string; revision: number }[]>`
      WITH changed AS (UPDATE community_creator_posts SET status=${data.status},featured=${data.featured},
        reason=${data.reason || null},revision=revision+1,
        published_at=CASE WHEN ${data.status}='published' THEN coalesce(published_at,now()) END
        WHERE id=${id}::uuid AND revision=${data.revision} RETURNING id,revision,status,featured,reason),
      logged AS (INSERT INTO community_creator_moderation(post_id,revision,actor_id,status,featured,reason)
        SELECT id,revision,${actor}::uuid,status,featured,reason FROM changed RETURNING post_id)
      SELECT id,revision FROM changed JOIN logged ON logged.post_id=changed.id`;
    if (!result) throw new ConflictException('وضعیت محتوا تغییر کرده است. فهرست را دوباره بگیر.');
    return result;
  }

  async teams() {
    return this.db.$queryRaw<(Creator & { members: string[] })[]>`SELECT ${creatorFields},
      ARRAY(SELECT m.user_id FROM community_creator_members m WHERE m.creator_id=c.id ORDER BY m.user_id) AS members
      FROM community_creators c WHERE c.team ORDER BY c.name,c.id`;
  }

  async createTeam(data: Profile & { memberId: string }) {
    return this.db.$transaction(async tx => {
      await this.requireActive(data.memberId, tx);
      const [team] = await tx.$queryRaw<{ id: string }[]>`INSERT INTO community_creators(name,bio,avatar,banner,team,public_profile)
        VALUES (${data.name},${data.bio},${data.avatar},${data.banner ?? null},true,${data.publicProfile}) RETURNING id`;
      await tx.$executeRaw`INSERT INTO community_creator_members(creator_id,user_id) VALUES (${team.id}::uuid,${data.memberId}::uuid)`;
      return team;
    });
  }

  async updateTeam(id: string, data: Profile, user?: string) {
    const access = user ? canManage(user) : Prisma.sql`TRUE`;
    const rows = await this.db.$executeRaw`UPDATE community_creators c SET name=${data.name},bio=${data.bio},
      avatar=${data.avatar},banner=${data.banner ?? null},public_profile=${data.publicProfile}
      WHERE c.id=${id}::uuid AND c.team AND ${access}`;
    if (!rows) throw new NotFoundException('گروه پیدا نشد.');
    return { id };
  }

  async trust(id: string, trusted: boolean) {
    const rows = await this.db.$executeRaw`UPDATE community_creators SET trusted=${trusted} WHERE id=${id}::uuid`;
    if (!rows) throw new NotFoundException('سازنده پیدا نشد.');
    return { id, trusted };
  }

  async member(id: string, user: string, add: boolean) {
    return this.db.$transaction(async tx => {
      const [team] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM community_creators WHERE id=${id}::uuid AND team FOR UPDATE`;
      if (!team) throw new NotFoundException('گروه پیدا نشد.');
      if (add) {
        await this.requireActive(user, tx);
        await tx.$executeRaw`INSERT INTO community_creator_members(creator_id,user_id) VALUES (${id}::uuid,${user}::uuid) ON CONFLICT DO NOTHING`;
      } else await tx.$executeRaw`DELETE FROM community_creator_members WHERE creator_id=${id}::uuid AND user_id=${user}::uuid`;
      return { id };
    });
  }

  private async requireActive(id: string, tx: Prisma.TransactionClient) {
    const account = await tx.user.findFirst({ where: { id, status: 'active' }, select: { id: true } });
    if (!account) throw new NotFoundException('حساب فعال پیدا نشد.');
  }

  private async prepareImage(data: string) {
    try {
      const image = sharp(Buffer.from(data.slice('data:image/webp;base64,'.length), 'base64'), { limitInputPixels: 1_500_000 });
      const metadata = await image.metadata();
      if (metadata.format !== 'webp' || (metadata.pages ?? 1) !== 1) throw Error();
      const bytes = await image.webp({ quality: 70 }).toBuffer();
      if (bytes.length > 149_982) throw Error();
      return 'data:image/webp;base64,' + bytes.toString('base64');
    } catch {
      throw new BadRequestException('تصویر معتبر نیست یا حجم آن بیش از اندازه است.');
    }
  }
}
