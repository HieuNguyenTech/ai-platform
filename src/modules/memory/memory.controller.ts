import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { qs } from '../../common/pagination';
import { AdminKeyGuard } from '../auth/key.guards';
import { MemoryField } from './extract';
import { MemoryService } from './memory.service';

/** Bộ nhớ dài hạn về từng người dùng: mỗi chatbot khai báo danh mục cần nhớ, mỗi người có một tài liệu điền theo danh mục. */
@ApiTags('Memory')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/memory')
@UseGuards(AdminKeyGuard)
export class MemoryController {
  constructor(private readonly memory: MemoryService) {}

  /** Các chatbot đang bật chat: trạng thái bộ nhớ, quy tắc, số danh mục, số người dùng. */
  @Get('settings')
  settings() {
    return this.memory.settings();
  }

  /** { enabled?, rules? }. rules = những gì không bao giờ được ghi nhớ (ngoài danh sách chặn mặc định). */
  @Put('settings/:slug')
  setSettings(@Param('slug') slug: string, @Body() body: { enabled?: unknown; rules?: unknown }) {
    return this.memory.setSettings(slug, body ?? {});
  }

  @Get('fields/:slug')
  getFields(@Param('slug') slug: string) {
    return this.memory.getFields(slug);
  }

  /** Thay toàn bộ danh mục: { fields: [{ key, label, description }] }, tối đa 15. */
  @Put('fields/:slug')
  putFields(@Param('slug') slug: string, @Body() body: { fields?: Partial<MemoryField>[] }) {
    return this.memory.putFields(slug, body ?? {});
  }

  /** Lọc: search (mã người dùng hoặc nội dung), slug. */
  @Get('docs')
  listDocs(@Query() q: Record<string, unknown>) {
    return this.memory.listDocs(q);
  }

  @Put('docs')
  putDoc(@Body() body: { slug?: string; userRef?: string; data?: Record<string, unknown> }) {
    return this.memory.putDoc(body ?? {});
  }

  @Post('docs/restore')
  restore(@Body() body: { slug?: string; userRef?: string }) {
    return this.memory.restoreDoc(qs(body?.slug), qs(body?.userRef));
  }

  /** Xóa toàn bộ ghi nhớ của một người dùng: ?slug=&user= */
  @Delete('docs')
  forget(@Query() q: Record<string, unknown>) {
    return this.memory.forget(qs(q.slug), qs(q.user));
  }
}
