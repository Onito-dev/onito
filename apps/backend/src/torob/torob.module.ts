import { Module } from '@nestjs/common';
import { TorobService } from './torob.service';
import { TorobAdminController, TorobAdminGuard, TorobAttributionController, TorobFeedController, TorobTokenGuard } from './torob.controller';

@Module({ controllers: [TorobAdminController, TorobFeedController, TorobAttributionController], providers: [TorobService, TorobAdminGuard, TorobTokenGuard] })
export class TorobModule {}
