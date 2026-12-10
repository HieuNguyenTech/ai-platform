import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollectionsModule } from '../collections/collections.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { AdminArticlesController } from './admin-articles.controller';
import { AdminController } from './admin.controller';

@Module({
  imports: [AuthModule, CollectionsModule, IngestionModule],
  controllers: [AdminController, AdminArticlesController],
})
export class AdminModule {}
