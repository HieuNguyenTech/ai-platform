import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { AnswerJudgeService } from './answer-judge.service';
import { TrainingController } from './training.controller';
import { TrainingService } from './training.service';

@Module({
  imports: [AuthModule, IngestionModule],
  controllers: [TrainingController],
  providers: [TrainingService, AnswerJudgeService],
  exports: [AnswerJudgeService],
})
export class TrainingModule {}
