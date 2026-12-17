import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollectionsModule } from '../collections/collections.module';
import { QuestionWorkerService } from './question-worker.service';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';

@Module({
  imports: [AuthModule, CollectionsModule],
  controllers: [QuestionsController],
  providers: [QuestionsService, QuestionWorkerService],
  exports: [QuestionsService],
})
export class QuestionsModule {}
