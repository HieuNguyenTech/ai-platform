import { ApiExcludeController } from '@nestjs/swagger';
import {
  BadRequestException,
  Body,
  CallHandler,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  HttpCode,
  HttpException,
  Injectable,
  NestInterceptor,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Observable, tap } from 'rxjs';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { safeEqual } from '../../common/text';
import { InjectPool } from '../../db/db.module';
import { RateLimiter } from '../chat/rate-limiter';
import { AdminKeyGuard } from './key.guards';
import { AdminUser, revokeSession } from './sessions';
import { UsersService } from './users.service';

type AdminReq = FastifyRequest & { adminUser?: AdminUser };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uid = (v: string) => {
  if (!UUID.test(v)) throw new BadRequestException('invalid id');
  return v;
};

/** Đăng nhập tài khoản quản trị (không cần khóa). Giới hạn số lần thử theo IP và tên đăng nhập. */
@ApiExcludeController()
@Controller('api/v1/auth')
export class AuthController {
  private readonly loginLimiter = new RateLimiter(10);
  private readonly setupLimiter = new RateLimiter(5);

  constructor(private readonly users: UsersService) {}

  @Get('status')
  async status() {
    return { needsSetup: await this.users.needsSetup() };
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { username?: string; password?: string }, @Req() req: FastifyRequest) {
    const username = String(body?.username ?? '');
    const password = String(body?.password ?? '');
    if (!username || !password) throw new BadRequestException('Nhập tên đăng nhập và mật khẩu');
    if (!this.loginLimiter.take(`${req.ip}|${username.toLowerCase()}`)) throw new HttpException('Thử quá nhiều lần, vui lòng đợi một phút.', 429);
    try {
      const r = await this.users.login(username, password);
      await this.users.audit({ userId: r.user.id, username: r.user.username, action: 'LOGIN', target: 'login', status: 200, ip: req.ip, tenantId: r.user.tenantId });
      return r;
    } catch (e) {
      await this.users.audit({ userId: null, username: username.slice(0, 50).toLowerCase(), action: 'LOGIN', target: 'login failed', status: 401, ip: req.ip });
      throw e;
    }
  }

  /** Tạo admin đầu tiên khi chưa có tài khoản nào; xác nhận bằng ADMIN_API_KEY của server. */
  @Post('setup')
  @HttpCode(200)
  async setup(@Body() body: { adminKey?: string; username?: string; name?: string; password?: string }, @Req() req: FastifyRequest) {
    if (!this.setupLimiter.take(req.ip)) throw new HttpException('Thử quá nhiều lần, vui lòng đợi một phút.', 429);
    if (!(await this.users.needsSetup())) throw new BadRequestException('Hệ thống đã có tài khoản, hãy đăng nhập');
    const key = getConfig().adminApiKey;
    if (!key || typeof body?.adminKey !== 'string' || !safeEqual(key, body.adminKey)) throw new HttpException('Khóa quản trị không đúng', 401);
    const user = await this.users.create({ username: body.username, name: body.name, password: body.password, role: 'admin' });
    await this.users.audit({ userId: user.id, username: user.username, action: 'SETUP', target: 'first admin', status: 200, ip: req.ip });
    return this.users.login(user.username, String(body.password));
  }
}

/** Tài khoản của chính người đang đăng nhập. */
@ApiExcludeController()
@Controller('api/v1/admin/me')
@UseGuards(AdminKeyGuard)
export class MeController {
  constructor(
    private readonly users: UsersService,
    @InjectPool() private readonly pool: Pool,
  ) {}

  @Get()
  me(@Req() req: AdminReq) {
    return req.adminUser;
  }

  @Post('password')
  @HttpCode(200)
  async password(@Req() req: AdminReq, @Body() body: { oldPassword?: string; newPassword?: string }) {
    if (!req.adminUser?.id) throw new BadRequestException('Đăng nhập bằng khóa API không có mật khẩu');
    await this.users.changePassword(req.adminUser.id, String(body?.oldPassword ?? ''), String(body?.newPassword ?? ''));
    return { ok: true };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: AdminReq) {
    const t = req.headers['x-session'];
    if (typeof t === 'string') await revokeSession(this.pool, t);
    return { ok: true };
  }
}

@ApiExcludeController()
@Controller('api/v1/admin')
@UseGuards(AdminKeyGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('users')
  list(@Query() q: Record<string, unknown>) {
    return this.users.list(q);
  }

  @Post('users')
  create(@Body() body: any) {
    return this.users.create(body ?? {});
  }

  @Put('users/:id')
  update(@Param('id') id: string, @Body() body: any, @Req() req: AdminReq) {
    return this.users.update(uid(id), req.adminUser?.id ?? null, body ?? {});
  }

  @Delete('users/:id')
  remove(@Param('id') id: string, @Req() req: AdminReq) {
    return this.users.remove(uid(id), req.adminUser?.id ?? null);
  }

  @Get('audit')
  audit(@Query() q: Record<string, unknown>) {
    return this.users.listAudit(q);
  }
}

/** Ghi nhật ký mọi thao tác thay đổi dữ liệu của quản trị viên (không ghi nội dung request). */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly users: UsersService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<AdminReq>();
    const reply = ctx.switchToHttp().getResponse();
    return next.handle().pipe(
      tap({
        next: () => this.log(req, reply?.statusCode),
        error: (e) => this.log(req, e?.getStatus?.() ?? 500),
      }),
    );
  }

  private log(req: AdminReq, status?: number) {
    const u = req.adminUser;
    const url = req.url.split('?')[0];
    if (!u || req.method === 'GET' || req.method === 'HEAD' || /\/admin\/me\/logout$|\/chat\/test$/.test(url)) return;
    void this.users.audit({ userId: u.id, username: u.username, action: req.method, target: url, status, ip: req.ip, tenantId: u.tenantId });
  }
}
