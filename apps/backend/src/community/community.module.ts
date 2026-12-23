import { CentralAiService } from './central-ai.service';
import { WorldGamesService } from './world-games.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MusicModule } from '../music/music.module';
import { ProductsModule } from '../products/products.module';
import { CommunityController, CommunityPublicController } from './community.controller';
import { CommunityService } from './community.service';
import { CommunityGuard } from './community.guard';
import { CommunityBggService } from './community-bgg.service';
import { CreatorPublicController, CreatorAccountController, CreatorAdminController } from './creator-content.controller';
import { CreatorContentService } from './creator-content.service';
@Module({ imports: [AuthModule, MusicModule, ProductsModule], controllers: [CommunityController, CommunityPublicController, CreatorPublicController, CreatorAccountController, CreatorAdminController], providers: [CentralAiService, WorldGamesService, CommunityService, CommunityGuard, CommunityBggService, CreatorContentService] })
export class CommunityModule {}
