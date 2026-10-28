import { Body, Controller, Get, Headers, Param, Post, Put, Query, Req, Res, UseGuards } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AuthGuard } from "../common/guards/auth.guard";
import { CurrentUser, AuthUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { syncSchema, SyncBody } from "./tools.schema";
import { ToolsService } from "./tools.service";

@Controller("v1/tools") @UseGuards(AuthGuard)
export class ToolsController {
  constructor(private readonly tools: ToolsService) {}
  @Get("state")
  async state(@Query("since") since: string | undefined, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) reply: FastifyReply) {
    reply.header("Cache-Control", "private, no-store");
    return { success: true, data: await this.tools.state(user.id, since) };
  }
  @Post("sync")
  async sync(@Body(new ZodValidationPipe(syncSchema)) body: SyncBody, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) reply: FastifyReply) {
    reply.header("Cache-Control", "private, no-store");
    return { success: true, data: await this.tools.sync(user.id, body) };
  }
  @Put("audio/:id")
  async upload(@Param("id") id: string, @Headers("x-audio-metadata") metadata: string, @Headers("x-account-id") accountId: string, @Req() req: FastifyRequest, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.tools.upload(user.id, accountId, id, metadata, req.body, String(req.headers["content-type"] || "")) };
  }
  @Get("audio/:id")
  async audio(@Param("id") id: string, @CurrentUser() user: AuthUser, @Res() reply: FastifyReply) {
    const file = await this.tools.audio(user.id, id);
    return reply.header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff").header("Content-Type", file.mime).header("Content-Length", String(file.size)).send(Buffer.from(file.bytes));
  }
}
