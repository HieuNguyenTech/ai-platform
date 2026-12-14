import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminKeyGuard } from '../auth/key.guards';
import { TenantsService } from './tenants.service';

/** Doanh nghiệp (tenant). Chỉ quản trị nền tảng (admin không thuộc tenant nào, hoặc khóa API). */
@ApiTags('Tenants')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/tenants')
@UseGuards(AdminKeyGuard)
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  list(@Query() q: Record<string, unknown>) {
    return this.tenants.list(q);
  }

  /** Chatbot và nguồn kèm chủ sở hữu hiện tại, để chọn gán. */
  @Get('resources')
  resources() {
    return this.tenants.resources();
  }

  /** { tenantId | null, collections?: slug[], sources?: sourceId[] }: gán (hoặc trả về nền tảng) chatbot và nguồn. */
  @Put('assign')
  assign(@Body() body: { tenantId?: unknown; collections?: unknown; sources?: unknown }) {
    return this.tenants.assign(body ?? {});
  }

  @Post()
  create(@Body() body: { slug?: unknown; name?: unknown; admin?: { username?: unknown; name?: unknown; password?: unknown } }) {
    return this.tenants.create(body ?? {});
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: { name?: unknown; active?: unknown }) {
    return this.tenants.update(id, body ?? {});
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.tenants.remove(id);
  }
}
