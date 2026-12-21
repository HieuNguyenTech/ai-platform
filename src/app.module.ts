import { DealersModule } from './modules/dealers/dealers.controller';
import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { AdminModule } from './modules/admin/admin.module';
import { ArticlesModule } from './modules/articles/articles.module';
import { AuthModule } from './modules/auth/auth.module';
import { CollectionsModule } from './modules/collections/collections.module';
import { ContentViewModule } from './modules/content-view/content-view.module';
import { ExternalKnowledgeModule } from './modules/external-knowledge/external-knowledge.module';
import { IngestionModule } from './modules/ingestion/ingestion.module';
import { ChatModule } from './modules/chat/chat.module';
import { MediaModule } from './modules/media/media.module';
import { McpModule } from './modules/mcp/mcp.module';
import { TrainingModule } from './modules/training/training.module';
import { QuestionsModule } from './modules/questions/questions.module';
import { SearchModule } from './modules/search/search.module';
import { MemoryModule } from "./modules/memory/memory.module";
import { AnalyticsModule } from "./modules/analytics/analytics.module";
import { TenantsModule } from "./modules/tenants/tenants.module";
import { ToolsModule } from "./modules/tools/tools.module";
import { EvaluationModule } from './modules/evaluation/evaluation.module';
import { EngagementModule } from './modules/engagement/engagement.module';

@Module({
  imports: [DbModule, AuthModule, ArticlesModule, CollectionsModule, IngestionModule, SearchModule, McpModule, ExternalKnowledgeModule, ContentViewModule, AdminModule, ChatModule, MediaModule, TrainingModule, EvaluationModule, ToolsModule, DealersModule, MemoryModule, TenantsModule, AnalyticsModule, QuestionsModule, EngagementModule],
})
export class AppModule {}
