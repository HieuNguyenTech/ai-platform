import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminKeyGuard } from '../auth/key.guards';
import { CaseInput, EvaluationService } from './evaluation.service';

/** Kiểm thử chất lượng chatbot: bộ câu hỏi chuẩn, chạy lại sau mỗi lần đổi prompt hoặc kiến thức, so sánh các lần chạy. */
@ApiTags('Evaluation')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/evaluation')
@UseGuards(AdminKeyGuard)
export class EvaluationController {
  constructor(private readonly evaluation: EvaluationService) {}

  /** Danh sách case. Lọc: slug, search; sort: created|question. */
  @Get('cases')
  listCases(@Query() q: Record<string, unknown>) {
    return this.evaluation.listCases(q);
  }

  /** Tạo case: { slug, question, expectedAnswer?, mustInclude?, mustNotInclude?, trainingItemId? }; cần ít nhất một tiêu chí chấm. */
  @Post('cases')
  createCase(@Body() body: CaseInput) {
    return this.evaluation.createCase(body ?? {});
  }

  @Put('cases/:id')
  updateCase(@Param('id') id: string, @Body() body: CaseInput) {
    return this.evaluation.updateCase(id, body ?? {});
  }

  @Delete('cases/:id')
  deleteCase(@Param('id') id: string) {
    return this.evaluation.deleteCase(id);
  }

  /** Bắt đầu một lần chạy (chạy nền): { slug, label?, caseIds? }. Trả { id, total }; theo dõi bằng GET runs/:id. */
  @Post('runs')
  @HttpCode(202)
  startRun(@Body() body: { slug?: string; label?: string; caseIds?: string[] }) {
    return this.evaluation.startRun(body ?? {});
  }

  @Get('runs')
  listRuns(@Query() q: Record<string, unknown>) {
    return this.evaluation.listRuns(q);
  }

  /** Chi tiết một lần chạy kèm so sánh với lần chạy trước (regressed = hỏng đi, fixed = được sửa). */
  @Get('runs/:id')
  getRun(@Param('id') id: string) {
    return this.evaluation.getRun(id);
  }

  @Delete('runs/:id')
  deleteRun(@Param('id') id: string) {
    return this.evaluation.deleteRun(id);
  }
}
