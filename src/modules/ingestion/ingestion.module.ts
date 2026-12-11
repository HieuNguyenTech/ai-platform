import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmbedderService } from './embedder.service';
import { IngestionController } from './ingestion.controller';
import { IngestionService } from './ingestion.service';
import { WorkerService } from './worker.service';

@Module({
  imports: [AuthModule],
  controllers: [IngestionController],
  providers: [IngestionService, WorkerService, EmbedderService],
  exports: [EmbedderService, IngestionService],
})
export class IngestionModule {}
