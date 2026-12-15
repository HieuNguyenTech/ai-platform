import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminKeyGuard } from '../auth/key.guards';
import { ResolveInput, TrainingService } from './training.service';

/** Hàng đợi huấn luyện bot: câu hỏi cần bổ sung kiến thức, và cách đã xử lý chúng. */
@ApiTags('Training')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/training')
@UseGuards(AdminKeyGuard)
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  /** Danh sách mục. Lọc: status (open|resolved|ignored|all, mặc định open), source, cause, slug, search; sort: occurrences|last|created. */
  @Get('items')
  list(@Query() q: Record<string, unknown>) {
    return this.training.list(q);
  }

  /** Số mục theo trạng thái và nguồn (cho huy hiệu trên menu / thẻ thống kê). */
  @Get('counts')
  counts(@Query('slug') slug?: string) {
    return this.training.counts(slug);
  }

  /** Các mục đang mở gom theo nguyên nhân dự đoán (no_knowledge, weak_match, bad_answer, ...) và cách sửa đề xuất. */
  @Get('insights')
  insights(@Query('slug') slug?: string) {
    return this.training.insights(slug);
  }

  /** Quét log hội thoại và đưa câu hỏi cần xử lý vào hàng đợi. Body: { sources?: ["feedback","unanswered","error"] }. */
  @Post('collect')
  collect(@Body() body: { sources?: string[] }) {
    return this.training.collect(Array.isArray(body?.sources) ? body.sources : undefined);
  }

  /** Thêm tay: { slug, query, note? } hoặc { messageId, note? } để đưa một lượt chat vào (giữ câu trả lời và bằng chứng truy xuất). */
  @Post('items')
  add(@Body() body: { slug?: string; query?: string; note?: string; messageId?: string }) {
    if (body?.messageId) return this.training.addFromMessage(String(body.messageId), body.note);
    return this.training.add(body);
  }

  /** Xử lý một mục: { resolution: "faq", sourceId, answer, question?, category? } | "article_update" | "ignored". */
  @Post('items/:id/resolve')
  resolve(@Param('id') id: string, @Body() body: ResolveInput) {
    return this.training.resolve(id, body ?? {});
  }

  @Post('items/:id/reopen')
  reopen(@Param('id') id: string) {
    return this.training.reopen(id);
  }
}
