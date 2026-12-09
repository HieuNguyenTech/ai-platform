import { Module } from '@nestjs/common';
import { HmacGuard } from './hmac.guard';
import { CollectionsModule } from '../collections/collections.module';
import { AdminKeyGuard, CollectionKeyGuard, DifyKeyGuard, McpKeyGuard } from './key.guards';
import { SourcesService } from './sources.service';

@Module({
  imports: [CollectionsModule],
  providers: [SourcesService, HmacGuard, AdminKeyGuard, McpKeyGuard, DifyKeyGuard, CollectionKeyGuard],
  exports: [SourcesService, HmacGuard, AdminKeyGuard, McpKeyGuard, DifyKeyGuard, CollectionKeyGuard],
})
export class AuthModule {}
