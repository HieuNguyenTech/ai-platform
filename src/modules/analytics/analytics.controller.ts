import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminKeyGuard } from '../auth/key.guards';
import { AnalyticsService } from './analytics.service';

/** Thống kê hoạt động chatbot. Tài khoản thuộc doanh nghiệp chỉ thấy số liệu của chatbot doanh nghiệp mình. */
@ApiTags('Analytics')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/analytics')
@UseGuards(AdminKeyGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** ?slug= (một chatbot, bỏ trống = tất cả) &days= (1–90, mặc định 30). */
  @Get('overview')
  overview(@Query() q: Record<string, unknown>) {
    return this.analytics.overview(q);
  }
}
