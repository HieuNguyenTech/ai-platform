import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminKeyGuard } from '../auth/key.guards';
import { QuestionsService } from './questions.service';

const ID = (v: string) => {
  if (!/^\d+$/.test(v)) throw new BadRequestException('invalid id');
  return Number(v);
};

/** Quản lý câu hỏi gợi ý. Sửa hoặc ẩn một câu áp dụng cho mọi chatbot đang dùng bài đó. */
@ApiTags('Admin')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/questions')
@UseGuards(AdminKeyGuard)
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Get()
  list(@Query() q: Record<string, unknown>) {
    return this.questions.list(q);
  }

  @Get('articles')
  articles(@Query() q: Record<string, unknown>) {
    return this.questions.articles(q);
  }

  @Post()
  add(@Body() body: { articleId?: number; question?: string }) {
    return this.questions.add(body?.articleId, body?.question);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: { question?: string; status?: string }) {
    return this.questions.update(ID(id), body ?? {});
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.questions.remove(ID(id));
  }
}
