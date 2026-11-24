import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthGuard } from '../common/guards/auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { parseReward } from './reward-rules';
import { RewardsService } from './rewards.service';

@Controller('v1/rewards')
@UseGuards(AuthGuard, PermissionsGuard)
export class RewardsController {
  constructor(private readonly rewards: RewardsService) {}

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  async dashboard(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.rewards.dashboard(user.id) };
  }

  @Post('me/:id/claim')
  @Header('Cache-Control', 'private, no-store')
  async claim(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return { success: true, data: await this.rewards.claim(user.id, id) };
  }

  @Get('me/:id/report')
  @Header('Cache-Control', 'private, no-store')
  async report(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return { success: true, data: await this.rewards.report(user.id, id) };
  }

  @Get('manage')
  @Permissions('rewards.read')
  @Header('Cache-Control', 'private, no-store')
  async list(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.rewards.list(user) };
  }

  @Get('manage/publishers')
  @Permissions('rewards.read')
  @Header('Cache-Control', 'private, no-store')
  async publishers(@CurrentUser() user: AuthUser) {
    return { success: true, data: await this.rewards.publishers(user) };
  }

  @Post('manage/publisher-gold')
  @Permissions('rewards.manage')
  @Header('Cache-Control', 'private, no-store')
  async awardPublisherGold(@CurrentUser() user: AuthUser, @Body() body: unknown, @Req() req: FastifyRequest) {
    return { success: true, data: await this.rewards.awardPublisherGold(user, body, req.ip) };
  }

  @Post('manage')
  @Permissions('rewards.manage')
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown, @Req() req: FastifyRequest) {
    return { success: true, data: await this.rewards.save(parseReward(body), user, undefined, req.ip) };
  }

  @Patch('manage/:id')
  @Permissions('rewards.manage')
  async update(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: unknown, @Req() req: FastifyRequest) {
    return { success: true, data: await this.rewards.save(parseReward(body), user, id, req.ip) };
  }
}
