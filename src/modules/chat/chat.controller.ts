import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBody, ApiExcludeEndpoint, ApiHeader, ApiProperty, ApiPropertyOptional, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getConfig } from '../../common/config';
import { corsHeaders } from '../../common/cors';
import { AdminKeyGuard } from '../auth/key.guards';
import { CollectionsService } from '../collections/collections.service';
import { ChatSettingsInput, ChatSettingsService, originAllowed } from './chat-settings.service';
import { ChatEvent, ChatService } from './chat.service';
import { RateLimiter } from './rate-limiter';

class ChatBodyDto {
  @ApiProperty({ example: 'Khi nào nên gieo mạ vụ xuân?' }) message!: string;
  @ApiPropertyOptional({ description: 'conversationId nhận ở sự kiện start/done của lượt trước; bỏ trống = hội thoại mới' })
  conversationId?: string;
  @ApiPropertyOptional({ example: 'user-123', description: 'Mã người dùng phía bạn (tách lịch sử hội thoại theo người)' })
  user?: string;
  @ApiPropertyOptional({ example: true, description: 'true (mặc định) = SSE; false = trả JSON một lần' }) stream?: boolean;
}

class WidgetDto {
  @ApiPropertyOptional({ example: 'Trợ lý GST' }) title?: string;
  @ApiPropertyOptional({ example: 'Thường trả lời trong vài giây' }) subtitle?: string;
  @ApiPropertyOptional({ example: 'https://ai.gst.vn/media/<id>/file', description: 'Ảnh đại diện bot; bỏ trống = biểu tượng mặc định' }) avatarUrl?: string;
  @ApiPropertyOptional({ example: 'Xin chào! Tôi có thể giúp gì cho bạn?' }) greeting?: string;
  @ApiPropertyOptional({ type: [String], example: ['Gieo mạ khi nào?', 'Bón phân cho ngô thế nào?'] }) suggestions?: string[];
  @ApiPropertyOptional({ description: 'Gợi ý câu hỏi liên quan sau mỗi câu trả lời' }) followUps?: boolean;
  @ApiPropertyOptional({ example: 'Nhập câu hỏi…' }) placeholder?: string;
  @ApiPropertyOptional({ example: '#16a34a' }) color?: string;
  @ApiPropertyOptional({ enum: ['right', 'left'] }) position?: 'right' | 'left';
}

class ChatSettingsDto {
  @ApiPropertyOptional({ example: true }) enabled?: boolean;
  @ApiPropertyOptional({ example: 'app-xxxxxxxx', description: 'Khóa API của app Dify. null/"" = xóa, bỏ trống = giữ nguyên' })
  difyAppKey?: string | null;
  @ApiPropertyOptional({ type: [String], example: ['https://gst.vn', 'https://*.gst.vn'] }) allowedOrigins?: string[];
  @ApiPropertyOptional({ type: WidgetDto }) widget?: WidgetDto;
  @ApiPropertyOptional({ description: 'Prompt hệ thống, gửi sang Dify qua biến system_prompt. null/"" = xóa, bỏ trống = giữ nguyên' })
  systemPrompt?: string | null;
  @ApiPropertyOptional({ example: 0.65, description: 'Độ khớp tối thiểu (0.3–0.95) để gắn dòng "Nguồn". null = mặc định 0.65, bỏ trống = giữ nguyên' })
  citationMinSimilarity?: number | null;
}

const USER_RE = /^[A-Za-z0-9_.:@-]{1,200}$/;
const WIDGET_JS_PATH = join(__dirname, '..', '..', '..', 'public', 'widget.js');

function header(req: FastifyRequest, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function refererOrigin(ref: string | undefined): string | undefined {
  if (!ref) return undefined;
  try {
    return new URL(ref).origin;
  } catch {
    return undefined;
  }
}

@ApiTags('Chat')
@Controller()
export class ChatController {
  private readonly limiter = new RateLimiter(getConfig().chatRateLimitPerMin);
  private widgetJs?: string;

  constructor(
    private readonly settings: ChatSettingsService,
    private readonly chatService: ChatService,
    private readonly collections: CollectionsService,
  ) {}

  /** Xác thực: khóa bí mật của collection (server gọi) hoặc khóa công khai + Origin hợp lệ (widget). */
  private async authorize(slug: string, req: FastifyRequest) {
    const rt = await this.settings.runtime(slug);
    if (!rt) throw new NotFoundException('Chatbot không tồn tại');
    // Trình duyệt không gửi Origin cho GET cùng domain (khi widget được proxy chung domain với trang),
    // nên lấy origin từ Referer làm dự phòng.
    const origin = header(req, 'origin') ?? refererOrigin(header(req, 'referer'));
    const auth = header(req, 'authorization');
    let channel: 'api' | 'widget';
    if (auth?.startsWith('Bearer ')) {
      if (!(await this.collections.verifyKey(slug, auth.slice(7)))) throw new UnauthorizedException('Khóa không hợp lệ');
      channel = 'api';
    } else {
      const pk = header(req, 'x-widget-key');
      if (!pk || pk !== rt.publicKey) throw new UnauthorizedException('Khóa không hợp lệ');
      if (!originAllowed(origin, rt.allowedOrigins)) throw new UnauthorizedException('Trang web này chưa được phép nhúng chatbot');
      channel = header(req, 'x-chat-channel')?.toLowerCase() === 'api' ? 'api' : 'widget';
    }
    return { rt, channel, origin };
  }

  @Get('api/v1/chat/:slug/config')
  @ApiHeader({ name: 'X-Widget-Key', required: true })
  async config(@Param('slug') slug: string, @Req() req: FastifyRequest) {
    const { rt } = await this.authorize(slug, req);
    if (!rt.chatEnabled) throw new ServiceUnavailableException('Chatbot chưa được bật');
    return { slug, title: rt.widget.title ?? rt.name, ...rt.widget };
  }

  @Get('api/v1/chat/:slug/conversations/:id')
  @ApiHeader({ name: 'X-Widget-Key', required: true })
  async publicConversation(@Param('slug') slug: string, @Param('id') id: string, @Query('user') user: string, @Req() req: FastifyRequest) {
    await this.authorize(slug, req);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !USER_RE.test(user ?? '')) throw new BadRequestException('invalid conversation or user');
    return this.chatService.publicConversation(slug, id, user);
  }

  @Post('api/v1/chat/:slug/conversations/:id/end')
  @ApiHeader({ name: 'X-Widget-Key', required: true })
  async endPublicConversation(@Param('slug') slug: string, @Param('id') id: string, @Body('user') user: string, @Req() req: FastifyRequest) {
    await this.authorize(slug, req);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !USER_RE.test(user ?? '')) throw new BadRequestException('invalid conversation or user');
    return this.chatService.endPublicConversation(slug, id, user);
  }

  @Post('api/v1/chat/:slug')
  @ApiBody({ type: ChatBodyDto })
  @ApiHeader({ name: 'X-Widget-Key', required: false, description: 'Widget: khóa công khai widget_… (kèm Origin hợp lệ)' })
  @ApiSecurity('bearer')
  async chat(
    @Param('slug') slug: string,
    @Body() body: ChatBodyDto,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const cfg = getConfig();
    const { rt, channel, origin } = await this.authorize(slug, req);
    if (!rt.chatEnabled || !rt.difyAppKey) throw new ServiceUnavailableException('Chatbot chưa được bật');
    if (!cfg.difyBaseUrl) throw new ServiceUnavailableException('DIFY_BASE_URL chưa được cấu hình');
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) throw new BadRequestException('message is required');
    if (message.length > cfg.chatMaxQueryChars) throw new BadRequestException(`message dài quá ${cfg.chatMaxQueryChars} ký tự`);
    const user = body.user === undefined ? channel : String(body.user);
    if (!USER_RE.test(user)) throw new BadRequestException('user must match [A-Za-z0-9_.:@-], <= 200 chars');
    if (!this.limiter.take(`${slug}|${req.ip}`)) {
      throw new HttpException('Bạn gửi quá nhanh, vui lòng đợi một chút.', 429);
    }

    const blocked = await this.chatService.budgetBlock(slug, rt.limits.dailyMessages, rt.limits.monthlyTokens);
    if (blocked) throw new HttpException(blocked, 429);

    const abort = new AbortController();
    const events = this.chatService.chat(
      {
        slug,
        difyAppKey: rt.difyAppKey,
        systemPrompt: rt.systemPrompt,
        citationMinSimilarity: rt.citationMinSimilarity,
        followUps: rt.widget.followUps,
        query: message,
        conversationId: typeof body.conversationId === 'string' ? body.conversationId : undefined,
        userRef: user,
        channel,
        origin,
        ip: req.ip,
      },
      abort.signal,
    );

    if (body.stream === false) {
      let answer = '';
      let last: ChatEvent | undefined;
      for await (const ev of events) {
        if (ev.type === 'delta') answer += ev.text;
        else if (ev.type === 'replace') answer = ev.text;
        else last = ev;
      }
      if (last?.type === 'error') throw new HttpException(last.message, 502);
      const done = last as Extract<ChatEvent, { type: 'done' }>;
      return reply.send({ answer, conversationId: done.conversationId, messageId: done.messageId, usage: done.usage, citations: done.citations, suggestions: done.suggestions });
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      ...corsHeaders(origin),
    });
    raw.on('close', () => {
      if (!raw.writableEnded) abort.abort();
    });
    for await (const ev of events) {
      if (raw.destroyed) break;
      const { type, ...data } = ev;
      raw.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    }
    raw.end();
  }

  /** Người dùng chấm câu trả lời (widget hoặc server): value = 1 | -1 | 0. */
  @Post('api/v1/chat/:slug/messages/:id/feedback')
  @HttpCode(200)
  @ApiHeader({ name: 'X-Widget-Key', required: false })
  async feedback(@Param('slug') slug: string, @Param('id') id: string, @Body() body: { value?: number }, @Req() req: FastifyRequest) {
    await this.authorize(slug, req);
    if (!this.limiter.take(`fb|${slug}|${req.ip}`)) throw new HttpException('Bạn thao tác quá nhanh.', 429);
    if (!(await this.chatService.setFeedback(slug, id, Number(body?.value)))) throw new NotFoundException('Không tìm thấy tin nhắn');
    return { ok: true };
  }

  @Get('widget.js')
  @ApiExcludeEndpoint()
  @Header('content-type', 'application/javascript; charset=utf-8')
  @Header('cache-control', 'public, max-age=300')
  widget() {
    this.widgetJs ??= readFileSync(WIDGET_JS_PATH, 'utf8');
    return this.widgetJs;
  }
}

@ApiTags('Admin')
@ApiSecurity('admin-key')
@Controller('api/v1/admin')
@UseGuards(AdminKeyGuard)
export class ChatAdminController {
  constructor(
    private readonly settings: ChatSettingsService,
    private readonly chatService: ChatService,
  ) {}

  private withSnippet<T extends Parameters<ChatSettingsService['embedSnippet']>[0]>(s: T) {
    return { ...s, embedSnippet: this.settings.embedSnippet(s), difyConfigured: !!getConfig().difyBaseUrl };
  }

  @Get('collections/:slug/chat')
  async get(@Param('slug') slug: string) {
    return this.withSnippet(await this.settings.get(slug));
  }

  /** Bật/tắt chat, gắn khóa app Dify, domain được nhúng, giao diện widget. */
  @Put('collections/:slug/chat')
  @ApiBody({ type: ChatSettingsDto })
  async put(@Param('slug') slug: string, @Body() body: ChatSettingsInput) {
    return this.withSnippet(await this.settings.update(slug, body ?? {}));
  }

  /** Cấp khóa công khai mới cho widget (đoạn mã nhúng cũ ngừng hoạt động). */
  @Post('collections/:slug/chat/public-key')
  async rotate(@Param('slug') slug: string) {
    return this.withSnippet(await this.settings.rotatePublicKey(slug));
  }

  /** Chat thử từ trang quản trị (không cần khóa công khai hay Origin). Vẫn tính vào hạn mức và nhật ký hội thoại. */
  @Post('collections/:slug/chat/test')
  @HttpCode(200)
  async test(
    @Param('slug') slug: string,
    @Body() body: { message?: string; conversationId?: string },
    @Req() req: FastifyRequest & { adminUser?: { username: string } },
  ) {
    const cfg = getConfig();
    const rt = await this.settings.runtime(slug);
    if (!rt) throw new NotFoundException('Chatbot không tồn tại');
    if (!rt.chatEnabled || !rt.difyAppKey) throw new ServiceUnavailableException('Chatbot chưa được bật hoặc chưa có khóa Dify');
    if (!cfg.difyBaseUrl) throw new ServiceUnavailableException('DIFY_BASE_URL chưa được cấu hình');
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) throw new BadRequestException('message is required');
    if (message.length > cfg.chatMaxQueryChars) throw new BadRequestException(`message dài quá ${cfg.chatMaxQueryChars} ký tự`);
    const blocked = await this.chatService.budgetBlock(slug, rt.limits.dailyMessages, rt.limits.monthlyTokens);
    if (blocked) throw new HttpException(blocked, 429);

    const user = `admin-${(req.adminUser?.username ?? 'test').replace(/[^A-Za-z0-9_.@-]/g, '_')}`.slice(0, 200);
    const abort = new AbortController();
    let answer = '';
    let last: ChatEvent | undefined;
    for await (const ev of this.chatService.chat(
      {
        slug,
        difyAppKey: rt.difyAppKey,
        systemPrompt: rt.systemPrompt,
        citationMinSimilarity: rt.citationMinSimilarity,
        followUps: rt.widget.followUps,
        query: message,
        conversationId: typeof body.conversationId === 'string' ? body.conversationId : undefined,
        userRef: user,
        channel: 'api',
        ip: req.ip,
      },
      abort.signal,
    )) {
      if (ev.type === 'delta') answer += ev.text;
      else if (ev.type === 'replace') answer = ev.text;
      else last = ev;
    }
    if (last?.type === 'error') throw new HttpException(last.message, 502);
    const done = last as Extract<ChatEvent, { type: 'done' }>;
    return { answer, conversationId: done.conversationId, messageId: done.messageId, usage: done.usage, citations: done.citations, suggestions: done.suggestions };
  }

  @Get('chat/messages')
  messages(@Query() q: Record<string, unknown>) {
    return this.chatService.listMessages(q);
  }

  @Get('chat/conversations/:id')
  conversation(@Param('id') id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('invalid id');
    return this.chatService.conversation(id);
  }

  @Get('chat/unanswered')
  unanswered(@Query() q: Record<string, unknown>) {
    return this.chatService.unanswered(q);
  }

  @Get('chat/stats')
  stats(@Query('slug') slug?: string) {
    return this.chatService.stats(slug);
  }
}
