import { Body, Controller, Delete, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiProperty, ApiPropertyOptional, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { AdminKeyGuard } from '../auth/key.guards';
import { MediaService, UploadMediaInput } from './media.service';

class UploadMediaDto {
  @ApiProperty({ example: 'avatar.png' }) filename!: string;
  @ApiProperty({ example: 'image/png' }) mimeType!: string;
  @ApiProperty({ description: 'Nội dung file dạng base64' }) data!: string;
  @ApiPropertyOptional({ example: 'avatars' }) folder?: string;
}

/** `Content-Disposition` an toàn cho tên file có dấu. */
function inlineDisposition(name: string): string {
  const plain = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return `inline; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

@ApiTags('Media')
@ApiSecurity('admin-key')
@Controller('api/v1/admin/media')
@UseGuards(AdminKeyGuard)
export class MediaAdminController {
  constructor(private readonly media: MediaService) {}

  @Post()
  @ApiBody({ type: UploadMediaDto })
  upload(@Body() body: UploadMediaInput) {
    return this.media.upload(body);
  }

  @Get()
  list(@Query() q: Record<string, unknown>) {
    return this.media.list(q);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.media.remove(id);
    return { ok: true };
  }
}

/** Phục vụ file công khai (ảnh đại diện hiện trên widget ở website khác). */
@ApiTags('Media')
@Controller('media')
export class MediaFileController {
  constructor(private readonly media: MediaService) {}

  @Get(':id/file')
  async file(@Param('id') id: string, @Res() reply: FastifyReply) {
    const { media, stream } = await this.media.open(id);
    return reply
      .code(200)
      .type(media.mimeType)
      .header('Content-Length', media.size)
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', inlineDisposition(media.originalName))
      .send(stream());
  }
}
