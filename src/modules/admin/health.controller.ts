import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';

/** Kiểm tra sống cho Docker/load balancer: chỉ trả ok khi DB trả lời. Không lộ thông tin nội bộ. */
@ApiExcludeController()
@Controller('health')
export class HealthController {
  constructor(@InjectPool() private readonly pool: Pool) {}

  @Get()
  async health() {
    try {
      await this.pool.query('SELECT 1');
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException({ ok: false });
    }
  }
}
