import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollectionsModule } from '../collections/collections.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { AdminArticlesController } from './admin-articles.controller';
import { HealthController } from './health.controller';
import { AdminController } from './admin.controller';
import { CrawlScheduleService } from './schedule.service';
import { ReviewService } from './review.service';

@Module({
  imports: [AuthModule, CollectionsModule, IngestionModule],
  controllers: [AdminController, AdminArticlesController, HealthController],
  providers: [CrawlScheduleService, ReviewService],
})
export class AdminModule {}
