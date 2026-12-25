import { Module } from '@nestjs/common';
import { EngagementController } from './engagement.controller';
import { EngagementService } from './engagement.service';
import { IntegrationController } from './integration.controller';
import { EngagementService as IntegrationService } from './integration.service';
import { EngagementGateway } from './engagement.gateway';
import { ChatModule } from '../chat/chat.module';
@Module({ imports: [ChatModule], controllers: [EngagementController, IntegrationController], providers: [EngagementService, IntegrationService, EngagementGateway], exports: [EngagementGateway] })
export class EngagementModule {}
