import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollectionsModule } from '../collections/collections.module';
import { SearchModule } from '../search/search.module';
import { ExternalKnowledgeController } from './external-knowledge.controller';

@Module({
  imports: [AuthModule, SearchModule, CollectionsModule],
  controllers: [ExternalKnowledgeController],
})
export class ExternalKnowledgeModule {}
