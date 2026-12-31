import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AdminKeyGuard } from '../auth/key.guards';
import { EngagementService } from './engagement.service';
@Controller('api/v1/admin/engagement')
@UseGuards(AdminKeyGuard)
export class EngagementController {
  constructor(private readonly service: EngagementService) {}
  @Get('conversations') conversations(@Query() q:Record<string,unknown>) { return this.service.conversations(q); }
  @Get('conversations/:id') conversation(@Param('id') id:string) { return this.service.conversation(id); }
  @Post('conversations/:id/messages') message(@Param('id') id:string,@Body() b:any,@Req() req:any) { return this.service.createMessage(id,{...b,userId:req.adminUser?.id}); }
  @Post('conversations/:id/typing') typing(@Param('id') id:string,@Body() b:any) { return this.service.typing(id,b?.active !== false); }
  @Post('conversations/:id/handover') handover(@Param('id') id:string,@Body() b:any,@Req() req:any) { return this.service.handover(id,String(b?.mode??''),req.adminUser?.id??null,b?.reason); }
  @Post('conversations/:id/status') status(@Param('id') id:string,@Body() b:any,@Req() req:any) { return this.service.setStatus(id,String(b?.status??''),req.adminUser?.id??null); }
  @Get('conversations/:id/notes') notes(@Param('id') id:string) { return this.service.notes(id); }
  @Post('conversations/:id/notes') note(@Param('id') id:string,@Body() b:any,@Req() req:any) { return this.service.addNote(id,String(b?.content??''),req.adminUser?.id??null); }
  @Get('contacts') contacts() { return this.service.contacts(); }
  @Get('contacts/:id') contact(@Param('id') id:string) { return this.service.contact(id); }
  @Put('contacts/:id') updateContact(@Param('id') id:string,@Body() b:any) { return this.service.updateContact(id,b); }
  @Get('channels') channels() { return this.service.channels(); }
  @Post('channels') createChannel(@Body() b:any) { return this.service.createChannel(b); }
  @Put('channels/:id') updateChannel(@Param('id') id:string,@Body() b:any) { return this.service.updateChannel(id,b); }
  @Post('channels/:id/test') @HttpCode(200) testChannel(@Param('id') id:string) { return this.service.testChannel(id); }
  @Delete('channels/:id') deleteChannel(@Param('id') id:string) { return this.service.deleteChannel(id); }
}
