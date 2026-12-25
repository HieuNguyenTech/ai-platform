import { Body, Controller, Headers, HttpCode, Param, Post, Req } from '@nestjs/common';
import { EngagementService } from './integration.service';
@Controller('api/v1')
export class IntegrationController {
  constructor(private readonly service: EngagementService) {}
  @Post('webhooks/:channel/:connectionId')
  @HttpCode(200)
  webhook(@Param('channel') channel:string,@Param('connectionId') id:string,@Body() body:any,@Headers('x-zevent-signature') signature?:string) { return this.service.webhook(channel,id,body,signature); }
  @Post('public/conversations/:id/messages') message(@Param('id') id:string,@Body() body:any,@Headers('x-api-key') key:string) { return this.service.publicMessage(key,id,body); }
}
