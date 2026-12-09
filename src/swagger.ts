import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Swagger UI tại /docs, JSON tại /docs-json. Tắt bằng SWAGGER_ENABLED=false (khuyên tắt hoặc chặn ở reverse proxy nếu lộ ra internet). */
export function setupSwagger(app: NestFastifyApplication) {
  if ((process.env.SWAGGER_ENABLED ?? 'true').toLowerCase() === 'false') return;
  const doc = new DocumentBuilder()
    .setTitle('GST AI Platform')
    .setDescription(
      [
        'Kho kiến thức cho chatbot: hệ thống nguồn đẩy bài lên (ingest), mỗi chatbot là một collection có key riêng.',
        '',
        '**Xác thực theo nhóm API:**',
        '- Admin: header `X-Admin-Key`.',
        '- Ingest / content-view theo nguồn: HMAC, các header `X-Source-Id`, `X-Timestamp`, `X-Nonce`, `X-Signature` (HMAC-SHA256 của `timestamp\nnonce\nMETHOD\npathAndQuery\nrawBody`). Swagger không tự ký được, dùng client/script để thử.',
        '- Collection (`/api/v1/kb/:slug/*`, Dify retrieval, MCP): `Authorization: Bearer <key>`.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addApiKey({ type: 'apiKey', name: 'X-Admin-Key', in: 'header' }, 'admin-key')
    .addApiKey({ type: 'apiKey', name: 'X-Source-Id', in: 'header' }, 'hmac-source-id')
    .addApiKey({ type: 'apiKey', name: 'X-Timestamp', in: 'header' }, 'hmac-timestamp')
    .addApiKey({ type: 'apiKey', name: 'X-Nonce', in: 'header' }, 'hmac-nonce')
    .addApiKey({ type: 'apiKey', name: 'X-Signature', in: 'header' }, 'hmac-signature')
    .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'bearer-key')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc), {
    swaggerOptions: { persistAuthorization: true },
  });
}
