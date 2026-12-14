import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChatModule } from '../chat/chat.module';
import { CollectionsModule } from '../collections/collections.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { SearchModule } from '../search/search.module';
import { EvaluationController } from './evaluation.controller';
import { EvaluationService } from './evaluation.service';

@Module({
  imports: [AuthModule, ChatModule, CollectionsModule, IngestionModule, SearchModule],
  controllers: [EvaluationController],
  providers: [EvaluationService],
})
export class EvaluationModule {}
