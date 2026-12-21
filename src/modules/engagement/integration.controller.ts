import { Body, Controller, Headers, Param, Post, Req } from '@nestjs/common';
import { EngagementService } from './integration.service';
@Controller('api/v1')
export class IntegrationController {
  constructor(private readonly service: EngagementService) {}
  @Post('webhooks/:channel/:connectionId') webhook(@Param('channel') channel:string,@Param('connectionId') id:string,@Body() body:any) { return this.service.webhook(channel,id,body); }
  @Post('public/conversations/:id/messages') message(@Param('id') id:string,@Body() body:any,@Headers('x-api-key') key:string) { return this.service.publicMessage(key,id,body); }
}
