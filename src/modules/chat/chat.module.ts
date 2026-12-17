import { Module } from '@nestjs/common';
import { CollectionsModule } from '../collections/collections.module';
import { MemoryModule } from '../memory/memory.module';
import { MediaModule } from '../media/media.module';
import { QuestionsModule } from '../questions/questions.module';
import { TrainingModule } from '../training/training.module';
import { ChatSettingsService } from './chat-settings.service';
import { ChatAdminController, ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [CollectionsModule, MediaModule, MemoryModule, TrainingModule, QuestionsModule],
  controllers: [ChatController, ChatAdminController],
  providers: [ChatSettingsService, ChatService],
  exports: [ChatSettingsService, ChatService],
})
export class ChatModule {}
