import { Module } from '@nestjs/common';
import { EngagementController } from './engagement.controller';
import { EngagementService } from './engagement.service';
import { IntegrationController } from './integration.controller';
import { EngagementService as IntegrationService } from './integration.service';
@Module({ controllers: [EngagementController, IntegrationController], providers: [EngagementService, IntegrationService] })
export class EngagementModule {}
