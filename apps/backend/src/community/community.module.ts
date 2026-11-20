import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MusicModule } from '../music/music.module';
import { ProductsModule } from '../products/products.module';
import { CommunityController, CommunityPublicController } from './community.controller';
import { CommunityService } from './community.service';
import { CommunityGuard } from './community.guard';
import { CommunityBggService } from './community-bgg.service';
@Module({ imports: [AuthModule, MusicModule, ProductsModule], controllers: [CommunityController, CommunityPublicController], providers: [CommunityService, CommunityGuard, CommunityBggService] })
export class CommunityModule {}
