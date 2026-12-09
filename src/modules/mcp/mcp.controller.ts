import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Controller, Get, Delete, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { McpKeyGuard } from '../auth/key.guards';
import { ArticleFilters, ArticlesService } from '../articles/articles.service';
import { SearchService } from '../search/search.service';

/**
 * Quyền xem do HỆ THỐNG quyết định, không nhận từ tham số LLM.
 * Giai đoạn đầu: chỉ bài public. Về sau lấy từ context đã xác thực mà Gateway/Dify chuyển vào.
 */
const VISIBILITIES = ['public'];

/** Tham số đơn lẻ từ LLM -> bộ lọc dạng danh sách. */
const one = (p: { language?: string; category?: string; sourceType?: string }): ArticleFilters => ({
  languages: p.language ? [p.language] : undefined,
  categories: p.category ? [p.category] : undefined,
  sourceTypes: p.sourceType ? [p.sourceType] : undefined,
});

const text = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });

/** MCP chỉ là lớp mỏng: tool gọi thẳng service, không chứa nghiệp vụ hay query DB. */
@ApiTags('MCP')
@ApiSecurity('bearer-key')
@Controller('api/v1/mcp-server')
@UseGuards(McpKeyGuard)
export class McpController {
  constructor(
    private readonly search: SearchService,
    private readonly articles: ArticlesService,
  ) {}

  private buildServer(): McpServer {
    const server = new McpServer({ name: 'gst-ai-platform', version: '0.1.0' });
    // Tránh TS2589 (zod + MCP SDK generics quá sâu); input vẫn được zod validate lúc chạy.
    const reg = server.registerTool.bind(server) as (name: string, cfg: unknown, h: (a: any) => Promise<unknown>) => void;

    reg(
      'search_knowledge',
      {
        description:
          'Tìm các đoạn nội dung liên quan nhất trong kho bài viết (tìm theo ngữ nghĩa + từ khóa). ' +
          'Dùng để trả lời câu hỏi; luôn trích dẫn title và url của kết quả.',
        inputSchema: {
          query: z.string().min(1).max(500).describe('Câu hỏi hoặc từ khóa'),
          topK: z.number().int().min(1).max(10).optional().describe('Số đoạn trả về, mặc định 5'),
          language: z.string().max(10).optional().describe('vi hoặc en'),
          category: z.string().max(255).optional(),
          sourceType: z.string().max(100).optional(),
        },
      },
      async ({ query, topK, language, category, sourceType }) =>
        text(await this.search.search(query, topK ?? 5, one({ language, category, sourceType }), VISIBILITIES)),
    );

    reg(
      'get_article',
      {
        description: 'Lấy toàn bộ nội dung một bài viết theo id (id lấy từ kết quả search_knowledge/get_latest_articles).',
        inputSchema: { id: z.number().int().positive() },
      },
      async ({ id }) => text((await this.articles.get(id, VISIBILITIES)) ?? { error: 'Article not found' }),
    );

    reg(
      'get_latest_articles',
      {
        description: 'Danh sách bài viết mới nhất (không kèm nội dung đầy đủ).',
        inputSchema: {
          limit: z.number().int().min(1).max(20).optional().describe('Mặc định 5'),
          language: z.string().max(10).optional(),
          category: z.string().max(255).optional(),
        },
      },
      async ({ limit, language, category }) =>
        text(await this.articles.latest(limit ?? 5, one({ language, category }), VISIBILITIES)),
    );

    return server;
  }

  /**
   * Stateless: mỗi request một server + transport, không giữ session.
   * Dùng transport "web standard" (Request -> Response) thay vì ghi thẳng vào socket,
   * và JSON response thay vì SSE vì không cần stream.
   */
  @Post()
  async handle(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const server = this.buildServer();
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      const headers = new Headers();
      for (const k of ['content-type', 'accept', 'mcp-protocol-version', 'mcp-session-id']) {
        const v = req.headers[k];
        if (typeof v === 'string') headers.set(k, v);
      }
      const request = new Request(`http://${req.headers.host ?? 'localhost'}/api/v1/mcp-server`, {
        method: 'POST',
        headers,
        body: JSON.stringify(req.body ?? null),
      });
      const res = await transport.handleRequest(request, { parsedBody: req.body });
      res.headers.forEach((value, key) => reply.header(key, value));
      reply.status(res.status);
      return await res.text();
    } finally {
      void transport.close();
      void server.close();
    }
  }

  @Get()
  @HttpCode(405)
  notAllowedGet() {
    return { error: 'Method not allowed (stateless MCP server)' };
  }

  @Delete()
  @HttpCode(405)
  notAllowedDelete() {
    return { error: 'Method not allowed (stateless MCP server)' };
  }
}
