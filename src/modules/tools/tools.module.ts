import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollectionsModule } from '../collections/collections.module';
import { ToolsAdminController, ToolsRuntimeController } from './tools.controller';
import { ToolsService } from './tools.service';

@Module({
  imports: [AuthModule, CollectionsModule],
  controllers: [ToolsAdminController, ToolsRuntimeController],
  providers: [ToolsService],
})
export class ToolsModule {}
