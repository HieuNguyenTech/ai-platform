import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { setupSwagger } from './swagger';
import { getConfig, loadEnv } from './common/config';
import { corsHeaders } from './common/cors';
import { EngagementGateway } from './modules/engagement/engagement.gateway';

async function bootstrap() {
  loadEnv();
  // `--worker`: chỉ chạy worker (không mở HTTP); bình thường API và worker chạy chung process.
  if (process.argv.includes('--worker')) process.env.WORKER_ENABLED = 'true';
  const cfg = getConfig();

  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ bodyLimit: cfg.maxBodyMb * 1024 * 1024, trustProxy: cfg.trustProxy as any }),
    { rawBody: true }, // HMAC cần body gốc
  );
  app.enableShutdownHooks();
  // CORS chỉ cho API chat và widget.js (nhúng trên site khác). Quyền thật kiểm tra ở controller (khóa + Origin).
  app.getHttpAdapter().getInstance().addHook('onRequest', (req, reply, done) => {
    const url = req.url ?? '';
    if (!url.startsWith('/api/v1/chat/') && !url.startsWith('/widget.js')) return done();
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    reply.headers(corsHeaders(origin));
    if (req.method === 'OPTIONS') return reply.code(204).send();
    done();
  });
  setupSwagger(app);

  if (process.argv.includes('--worker')) {
    await app.init();
    new Logger('Bootstrap').log('worker-only mode');
    return;
  }
  await app.listen(cfg.port, '0.0.0.0');
  app.get(EngagementGateway).attach(app.getHttpAdapter().getInstance().server);
  new Logger('Bootstrap').log(`listening on :${cfg.port}`);
}

bootstrap().catch((e) => {
  console.error(e);
  process.exit(1);
});
