import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { EngagementService } from './integration.service';
@Controller('api/v1')
export class IntegrationController {
  constructor(private readonly service: EngagementService) {}
  @Post('webhooks/:channel/:connectionId')
  @HttpCode(200)
  webhook(@Param('channel') channel:string,@Param('connectionId') id:string,@Body() body:any,@Req() req:any,@Headers('x-zevent-signature') signature?:string,@Headers('x-hub-signature-256') fbSignature?:string) { return channel === 'facebook' ? this.service.facebookWebhookV2(id,body,fbSignature,req.rawBody) : this.service.webhook(channel,id,body,signature); }
  @Get('webhooks/:channel/:connectionId')
  verify(@Param('channel') channel:string,@Param('connectionId') id:string,@Query('hub.mode') mode:string,@Query('hub.verify_token') token:string,@Query('hub.challenge') challenge:string) { return this.service.verifyWebhook(channel,id,mode,token,challenge); }
  @Post('public/conversations/:id/messages') message(@Param('id') id:string,@Body() body:any,@Headers('x-api-key') key:string) { return this.service.publicMessage(key,id,body); }
}

