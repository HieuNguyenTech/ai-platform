import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminKeyGuard, CollectionKeyGuard } from '../auth/key.guards';
import { ToolInput, ToolsService } from './tools.service';

/** Quản trị Tool Registry: khai báo công cụ HTTP, gắn cho chatbot, thử và xem nhật ký gọi. */
@ApiTags('Tools')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/tools')
@UseGuards(AdminKeyGuard)
export class ToolsAdminController {
  constructor(private readonly tools: ToolsService) {}

  @Get()
  list(@Query() q: Record<string, unknown>) {
    return this.tools.list(q);
  }

  /** Nhật ký các lượt gọi. Lọc: search (tên), toolId, slug, ok=true|false. */
  @Get('calls')
  calls(@Query() q: Record<string, unknown>) {
    return this.tools.listCalls(q);
  }

  /** Lược đồ OpenAPI cho Dify (Tools → Custom → Create → dán schema). */
  @Get('openapi/:slug')
  openapi(@Param('slug') slug: string) {
    return this.tools.openapi(slug);
  }

  /** { name, description, method, url, headers?, params?, timeoutMs?, enabled?, slugs? }. headers chỉ ghi, không bao giờ trả ra. */
  @Post()
  create(@Body() body: ToolInput) {
    return this.tools.create(body ?? {});
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: ToolInput) {
    return this.tools.update(id, body ?? {});
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.tools.remove(id);
  }

  /** Gọi thử với tham số { args }. Có gọi API thật. */
  @Post(':id/test')
  @HttpCode(200)
  test(@Param('id') id: string, @Body() body: { args?: Record<string, unknown> }) {
    return this.tools.test(id, body?.args ?? {});
  }
}

/** Dify gọi công cụ bằng khóa của chatbot (cùng khóa với retrieval). Luôn trả 200 kèm { ok, status, data, error }. */
@ApiTags('Tools')
@ApiSecurity('bearer-key')
@Controller('api/v1/tools/:slug')
export class ToolsRuntimeController {
  constructor(private readonly tools: ToolsService) {}

  @Post(':name')
  @UseGuards(CollectionKeyGuard)
  @HttpCode(200)
  invoke(@Param('slug') slug: string, @Param('name') name: string, @Body() body: Record<string, unknown>) {
    return this.tools.invoke(slug, name, body && typeof body === 'object' ? body : {});
  }
}
