import { musicRange } from "./music-audio";
import { Body, Controller, Get, Headers, Param, Patch, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import type { FastifyRequest, FastifyReply } from "fastify";
import { moderateMusicBodySchema, suggestMusicBodySchema, voteMusicBodySchema, type ModerateMusicBody, type SuggestMusicBody, type VoteMusicBody } from "@onito/shared-types";
import { AuthUser, CurrentUser } from "../common/decorators/current-user.decorator";
import { Permissions } from "../common/decorators/permissions.decorator";
import { AuthGuard } from "../common/guards/auth.guard";
import { OptionalAuthGuard } from "../common/guards/optional-auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { MusicService } from "./music.service";

@Controller("v1/music")
export class MusicController {
  constructor(private readonly music: MusicService) {}
  @Get("tracks") @UseGuards(OptionalAuthGuard)
  async list(@Query("gameSlug") gameSlug: string, @CurrentUser() user?: AuthUser) {
    return { success: true, data: await this.music.list(gameSlug, user) };
  }
  @Patch("tracks/:id/vote") @UseGuards(AuthGuard)
  async vote(@Param("id") id: string, @Body(new ZodValidationPipe(voteMusicBodySchema)) body: VoteMusicBody, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.music.vote(id, body.value, user) };
  }
  @Post("suggestions") @UseGuards(AuthGuard)
  async suggest(@Body(new ZodValidationPipe(suggestMusicBodySchema)) body: SuggestMusicBody, @CurrentUser() user: AuthUser, @Req() req: FastifyRequest) {
    return { success: true, data: await this.music.suggest(body, user, req.ip) };
  }
  @Post("suggestions/upload") @UseGuards(AuthGuard)
  async upload(@Headers("x-audio-metadata") metadata: string, @Headers("x-account-id") accountId: string, @Req() req: FastifyRequest, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.music.upload(metadata, accountId, req.body, String(req.headers["content-type"] || ""), user, req.ip) };
  }
  @Get("tracks/:id/audio") @UseGuards(OptionalAuthGuard)
  async audio(@Param("id") id: string, @Headers("range") range: string | undefined, @CurrentUser() user: AuthUser | undefined, @Res() reply: FastifyReply) {
    const file = await this.music.audio(id, user), part = musicRange(range, file.size);
    reply.header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff").header("Accept-Ranges", "bytes");
    if (!part) return reply.status(416).header("Content-Range", `bytes */${file.size}`).send();
    const bytes = Buffer.from(file.bytes).subarray(part.start, part.end + 1);
    if (part.partial) reply.status(206).header("Content-Range", `bytes ${part.start}-${part.end}/${file.size}`);
    return reply.header("Content-Type", file.mime).header("Content-Length", String(bytes.length)).send(bytes);
  }
  @Get("moderation/:id/audio") @UseGuards(AuthGuard, PermissionsGuard) @Permissions("music.moderate")
  async preview(@Param("id") id: string, @Headers("range") range: string | undefined, @CurrentUser() user: AuthUser, @Res() reply: FastifyReply) {
    return this.audio(id, range, user, reply);
  }
  @Get("suggestions/mine") @UseGuards(AuthGuard)
  async mine(@CurrentUser() user: AuthUser) { return { success: true, data: await this.music.mine(user) }; }
  @Get("moderation") @UseGuards(AuthGuard, PermissionsGuard) @Permissions("music.moderate")
  async moderation(@Query("status") status?: string, @Query("page") page?: string) { return { success: true, data: await this.music.moderation(status, page) }; }
  @Patch("moderation/:id") @UseGuards(AuthGuard, PermissionsGuard) @Permissions("music.moderate")
  async moderate(@Param("id") id: string, @Body(new ZodValidationPipe(moderateMusicBodySchema)) body: ModerateMusicBody, @CurrentUser() user: AuthUser, @Req() req: FastifyRequest) {
    return { success: true, data: await this.music.moderate(id, body, user, req.ip) };
  }
}
