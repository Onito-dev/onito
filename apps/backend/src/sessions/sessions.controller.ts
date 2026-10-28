import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AuthGuard } from '../common/guards/auth.guard';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { createSchema, commandSchema, joinSchema, CreateBody, CommandBody } from './sessions.schema';
import { SessionsService } from './sessions.service';
@Controller('v1/tools/sessions') @UseGuards(AuthGuard)
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}
  @Get() async list(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('Cache-Control', 'private, no-store'); return { success: true, data: await this.sessions.list(user.id) };
  }
  @Post() async create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(createSchema)) body: CreateBody) { return { success: true, data: await this.sessions.create(user.id, body) }; }
  @Post('join') async join(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(joinSchema)) body: { code: string; accountId: string }) { return { success: true, data: await this.sessions.join(user.id, body.code, body.accountId) }; }
  @Get(':id') async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('Cache-Control', 'private, no-store'); return { success: true, data: await this.sessions.get(user.id, id) };
  }
  @Post(':id/commands') async command(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(commandSchema)) body: CommandBody) { return { success: true, data: await this.sessions.command(user.id, id, body) }; }
}
