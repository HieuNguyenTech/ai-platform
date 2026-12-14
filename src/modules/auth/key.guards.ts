import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';
import { lookupSession, requiredRole, ROLE_RANK, type AdminUser } from './sessions';
import { getConfig } from '../../common/config';
import { safeEqual } from '../../common/text';
import { CollectionsService } from '../collections/collections.service';
import { authorizeTenant } from './tenant-access';

function bearer(req: { headers: Record<string, string | string[] | undefined> }): string {
  const v = req.headers['authorization'];
  const s = Array.isArray(v) ? v[0] : v;
  return s?.startsWith('Bearer ') ? s.slice(7) : '';
}

/**
 * Quản trị: đăng nhập bằng phiên (header `X-Session`, từ tài khoản) hoặc khóa `X-Admin-Key` (script/API, quyền admin).
 * Quyền theo vai trò: viewer chỉ xem, editor sửa dữ liệu và chatbot, admin thêm người dùng, khóa bí mật, xóa.
 */
@Injectable()
export class AdminKeyGuard implements CanActivate {
  constructor(@InjectPool() private readonly pool: Pool) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const key = getConfig().adminApiKey;
    const gotKey = req.headers['x-admin-key'];
    const session = req.headers['x-session'];
    let user: AdminUser | null = null;
    if (key && typeof gotKey === 'string' && safeEqual(key, gotKey)) {
      user = { id: null, username: 'api-key', name: 'Khóa API', role: 'admin', tenantId: null };
    } else if (typeof session === 'string') {
      user = await lookupSession(this.pool, session);
    }
    if (!user) throw new UnauthorizedException();
    if (ROLE_RANK[user.role] < ROLE_RANK[requiredRole(req.method, req.url)]) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }
    await authorizeTenant(this.pool, user, req);
    req.adminUser = user;
    return true;
  }
}

/** Khóa cho External Knowledge API của Dify; lỗi theo quy ước 1001/1002 trong tài liệu Dify. */
@Injectable()
export class DifyKeyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const key = getConfig().mcpApiKey;
    const req = ctx.switchToHttp().getRequest();
    const header = req.headers['authorization'];
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException({ error_code: 1001, error_msg: 'Invalid Authorization header format' });
    }
    if (!key || !safeEqual(key, header.slice(7))) {
      throw new UnauthorizedException({ error_code: 1002, error_msg: 'Authorization failed. Please check your API key.' });
    }
    return true;
  }
}

/** Khóa riêng của từng collection (Dify trỏ vào /api/v1/kb/:slug). Gắn luật lọc vào request. */
@Injectable()
export class CollectionKeyGuard implements CanActivate {
  constructor(private readonly collections: CollectionsService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const header = req.headers['authorization'];
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException({ error_code: 1001, error_msg: 'Invalid Authorization header format' });
    }
    const rules = await this.collections.verifyKey(String(req.params.slug), header.slice(7));
    if (!rules) throw new UnauthorizedException({ error_code: 1002, error_msg: 'Authorization failed. Please check your API key.' });
    req.collectionRules = rules;
    return true;
  }
}

/** Khóa MCP: `Authorization: Bearer <MCP_API_KEY>`. Chưa cấu hình thì từ chối tất cả. */
@Injectable()
export class McpKeyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const key = getConfig().mcpApiKey;
    const got = bearer(ctx.switchToHttp().getRequest());
    if (!key || !got || !safeEqual(key, got)) throw new UnauthorizedException();
    return true;
  }
}
