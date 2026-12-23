import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../common/guards/auth.guard';
import { OptionalAuthGuard } from '../common/guards/optional-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { type AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { CommunityGuard } from './community.guard';
import { CreatorContentService } from './creator-content.service';

const uuid = z.string().uuid();
const page = z.coerce.number().int().min(1).max(10000).default(1);
const game = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const url = z.string().trim().max(2048).url().refine(value => {
  const parsed = new URL(value);
  return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
}, 'لینک HTTPS معتبر وارد کن.');
const profile = z.object({ name: z.string().trim().min(2).max(80), bio: z.string().trim().max(600),
  avatar: url.nullable(), banner: url.nullable().optional(), publicProfile: z.boolean() }).strict();
const submission = z.object({
  id: uuid, creatorId: uuid, game, editionId: uuid.nullable(), kind: z.enum(['video', 'pdf', 'photo', 'article']),
  title: z.string().trim().min(3).max(120), body: z.string().trim().max(12000), language: z.string().trim().min(2).max(40),
  url: url.nullable(), image: z.string().max(200000).regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/).nullable(),
  thumbnail: url.nullable().optional(), durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  draft: z.boolean().optional(), revision: z.number().int().positive().optional(),
}).strict().refine(data => ((data.kind === 'photo') === Boolean(data.image)) &&
  (['pdf', 'video'].includes(data.kind) === Boolean(data.url)) && (data.kind !== 'article' || data.draft || data.body.length >= 10) &&
  (data.kind === 'video' || !data.durationMinutes),
  'برای این نوع محتوا فایل، لینک یا متن معتبر وارد کن.');
const review = z.object({ revision: z.number().int().positive(), status: z.enum(['published','rejected','archived']),
  featured: z.boolean(), reason: z.string().trim().max(500) }).strict()
  .refine(data => (!data.featured || data.status === 'published') && (data.status !== 'rejected' || data.reason.length > 0),
    'برای رد محتوا دلیل بنویس و فقط محتوای منتشرشده را برگزیده کن.');
const team = profile.extend({ memberId: uuid });
const flag = z.object({ value: z.boolean() }).strict();
const playlist = z.object({ id: uuid, creatorId: uuid, title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(800), postIds: z.array(uuid).max(30), publicPlaylist: z.boolean() }).strict();
const comment = z.object({ body: z.string().trim().min(10).max(2500) }).strict();
const pages = new ZodValidationPipe(page);
const wrap = <T>(data: T) => ({ success: true, data });

@Controller('v1/community/public/creators')
export class CreatorPublicController {
  constructor(private readonly service: CreatorContentService) {}
  @Get('highlights') async highlights() {
    return wrap(await this.service.highlights());
  }
  @Get() @UseGuards(OptionalAuthGuard) @Header('Cache-Control', 'private, no-store')
  async directory(@Query('page', pages) index: number, @CurrentUser() user?: AuthUser) {
    return wrap(await this.service.directory(index, user?.id));
  }
  @Get('posts') async posts(@Query(new ZodValidationPipe(z.object({ page, game, editionId: uuid.optional() }).strict()))
    filter: { page: number; game: string; editionId?: string }) {
    return wrap(await this.service.posts(filter.page, filter));
  }
  @Get('comments/:game') @UseGuards(OptionalAuthGuard) @Header('Cache-Control', 'private, no-store')
  async comments(@Param('game', new ZodValidationPipe(game)) slug: string, @Query('page', pages) index: number,
    @CurrentUser() user?: AuthUser) { return wrap(await this.service.gameComments(slug, index, user?.id)); }
  @Get(':id/playlists') async playlists(@Param('id', ParseUUIDPipe) id: string) {
    return wrap(await this.service.publicPlaylists(id));
  }
  @Get(':id') @UseGuards(OptionalAuthGuard) @Header('Cache-Control', 'private, no-store')
  async profile(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return wrap(await this.service.profile(id, user?.id));
  }
  @Get(':id/posts') async creatorPosts(@Param('id', ParseUUIDPipe) id: string, @Query('page', pages) index: number,
    @Query('kind', new ZodValidationPipe(z.enum(['video','article','photo','pdf']).optional())) kind?: string) {
    await this.service.profile(id);
    return wrap(await this.service.posts(index, { creatorId: id, kind }));
  }
}

@Controller('v1/community/creators') @UseGuards(AuthGuard, CommunityGuard)
export class CreatorAccountController {
  constructor(private readonly service: CreatorContentService) {}
  @Get('workspace') @Header('Cache-Control', 'private, no-store')
  async workspace(@CurrentUser() user: AuthUser, @Query('page', pages) index: number,
    @Query('kind', new ZodValidationPipe(z.literal('video').optional())) kind?: 'video') {
    return wrap(await this.service.workspace(user.id, index, kind));
  }
  @Put('profile') async profile(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(profile)) body: z.infer<typeof profile>) {
    return wrap(await this.service.saveProfile(user.id, body));
  }
  @Put('profile/:id') async teamProfile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(profile)) body: z.infer<typeof profile>) {
    return wrap(await this.service.updateTeam(id, body, user.id));
  }
  @Post('posts') async submit(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(submission)) body: z.infer<typeof submission>) {
    return wrap(await this.service.submit(user.id, body));
  }
  @Delete('posts/:id') async withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return wrap(await this.service.withdraw(user.id, id));
  }
  @Get('playlists') @Header('Cache-Control', 'private, no-store')
  async playlists(@CurrentUser() user: AuthUser) { return wrap(await this.service.studioPlaylists(user.id)); }
  @Put('playlists') async savePlaylist(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(playlist)) body: z.infer<typeof playlist>) {
    return wrap(await this.service.savePlaylist(user.id, body));
  }
  @Delete('playlists/:id') async deletePlaylist(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return wrap(await this.service.deletePlaylist(user.id, id));
  }
  @Put('comments/:game') async comment(@CurrentUser() user: AuthUser,
    @Param('game', new ZodValidationPipe(game)) slug: string, @Body(new ZodValidationPipe(comment)) body: z.infer<typeof comment>) {
    return wrap(await this.service.saveComment(slug, user.id, body.body));
  }
  @Get('following') @Header('Cache-Control', 'private, no-store')
  async following(@CurrentUser() user: AuthUser, @Query('page', pages) index: number) {
    return wrap(await this.service.following(user.id, index));
  }
  @Put(':id/follow') async follow(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(flag)) body: z.infer<typeof flag>) {
    return wrap(await this.service.follow(id, user.id, body.value));
  }
}

@Controller('v1/community/admin/creators') @UseGuards(AuthGuard, CommunityGuard, PermissionsGuard)
@Permissions('community.games.publish')
export class CreatorAdminController {
  constructor(private readonly service: CreatorContentService) {}
  @Put('approval/:user') async approval(@Param('user', ParseUUIDPipe) user: string, @Body(new ZodValidationPipe(flag)) body: z.infer<typeof flag>) {
    return wrap(await this.service.creatorApproval(user, body.value));
  }
  @Put('comments/:id') async comment(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(flag)) body: z.infer<typeof flag>) {
    return wrap(await this.service.moderateComment(id, body.value));
  }
  @Get('game-comments/:game') async gameComments(@Param('game', new ZodValidationPipe(game)) slug: string,
    @Query('page', pages) index: number) {
    return wrap(await this.service.adminGameComments(slug, index));
  }
  @Get('queue') async queue(@Query(new ZodValidationPipe(z.object({ page,
    status: z.enum(['pending','published','rejected','archived']).default('pending') }).strict()))
    filter: { page: number; status: string }) {
    return wrap(await this.service.queue(filter.page, filter.status));
  }
  @Patch('posts/:id') async moderate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(review)) body: z.infer<typeof review>) {
    return wrap(await this.service.moderate(id, user.id, body));
  }
  @Get('teams') async teams() { return wrap(await this.service.teams()); }
  @Post('teams') async create(@Body(new ZodValidationPipe(team)) body: z.infer<typeof team>) {
    return wrap(await this.service.createTeam(body));
  }
  @Put('teams/:id') async update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(profile)) body: z.infer<typeof profile>) {
    return wrap(await this.service.updateTeam(id, body));
  }
  @Put(':id/trusted') async trust(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(flag)) body: z.infer<typeof flag>) {
    return wrap(await this.service.trust(id, body.value));
  }
  @Put('teams/:id/members/:user') async member(@Param('id', ParseUUIDPipe) id: string, @Param('user', ParseUUIDPipe) user: string,
    @Body(new ZodValidationPipe(flag)) body: z.infer<typeof flag>) {
    return wrap(await this.service.member(id, user, body.value));
  }
}
