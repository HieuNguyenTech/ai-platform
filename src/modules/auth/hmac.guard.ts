import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { getConfig } from '../../common/config';
import { safeEqual } from '../../common/text';
import { SourcesService } from './sources.service';

/**
 * Chữ ký = HMAC-SHA256(secret, `${timestamp}\n${nonce}\n${METHOD}\n${url}\n${rawBody}`), hex.
 * `url` là path + query đúng như gửi đi; ký cả method/url để không ai đổi được tham số DELETE.
 */
@Injectable()
export class HmacGuard implements CanActivate {
  constructor(private readonly sources: SourcesService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const h = req.headers as Record<string, string | undefined>;
    const sourceId = h['x-source-id'];
    const timestamp = h['x-timestamp'];
    const signature = h['x-signature'];
    const nonce = h['x-nonce'] ?? '';
    if (!sourceId || !timestamp || !signature) throw new UnauthorizedException('Missing signature headers');

    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > getConfig().signatureWindowSec) {
      throw new UnauthorizedException('Timestamp outside allowed window');
    }

    const source = await this.sources.findActive(sourceId);
    if (!source) throw new UnauthorizedException('Unknown source');

    const raw: Buffer | string | undefined = req.rawBody;
    const body = raw === undefined ? '' : typeof raw === 'string' ? raw : raw.toString('utf8');
    const payload = [timestamp, nonce, req.method, req.url, body].join('\n');
    const expected = createHmac('sha256', source.secret).update(payload).digest('hex');
    if (!safeEqual(expected, signature.toLowerCase())) throw new UnauthorizedException('Bad signature');

    req.source = source;
    return true;
  }
}
