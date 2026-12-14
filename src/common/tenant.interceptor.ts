import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { runWithTenant } from './tenant';

/** Đưa tenant của người dùng (do AdminKeyGuard gắn vào request) vào AsyncLocalStorage cho cả chuỗi xử lý của handler. */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest();
    const tenantId: string | null = req?.adminUser?.tenantId ?? null;
    if (!tenantId) return next.handle();
    // Subscribe bên trong run() để mọi async của handler thừa hưởng context.
    return new Observable((sub) => runWithTenant(tenantId, () => next.handle().subscribe(sub)));
  }
}
