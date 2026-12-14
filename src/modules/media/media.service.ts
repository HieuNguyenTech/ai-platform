import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { Pool } from 'pg';
import { getConfig } from '../../common/config';
import { Paginated, paginated, parseList } from '../../common/pagination';
import { InjectPool } from '../../db/db.module';
import { currentTenant, tenantScope } from '../../common/tenant';

export interface UploadMediaInput {
  filename: string;
  mimeType: string;
  /** Nội dung file, base64 (có thể kèm tiền tố data:...;base64,). */
  data: string;
  /** Thư mục con trong MEDIA_ROOT, ví dụ "avatars". */
  folder?: string;
}

export interface Media {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  folder: string;
  url: string;
  createdAt: string;
}

/** Loại file được nhận. Không nhận SVG vì có thể chứa script. */
const ALLOWED_MIME = /^(image\/(png|jpeg|webp|gif)|application\/pdf)$/;
const FOLDER_RE = /^[a-z0-9][a-z0-9_-]{0,40}$/i;

@Injectable()
export class MediaService {
  private readonly root = resolve(getConfig().mediaRoot);

  constructor(@InjectPool() private readonly pool: Pool) {}

  private view(r: any): Media {
    return {
      id: r.id,
      originalName: r.original_name,
      mimeType: r.mime_type,
      size: r.size,
      folder: r.folder,
      url: `${getConfig().publicBaseUrl}/media/${r.id}/file`,
      createdAt: r.created_at,
    };
  }

  private filePath(r: { folder: string; stored_name: string }) {
    return join(this.root, r.folder, r.stored_name);
  }

  async upload(input: UploadMediaInput): Promise<Media> {
    if (!input || typeof input.filename !== 'string' || typeof input.data !== 'string' || typeof input.mimeType !== 'string') {
      throw new BadRequestException('Cần filename, mimeType và data (base64)');
    }
    if (!ALLOWED_MIME.test(input.mimeType)) throw new BadRequestException('Chỉ nhận ảnh PNG, JPEG, WebP, GIF hoặc PDF');
    const folder = input.folder ?? '';
    if (folder && !FOLDER_RE.test(folder)) throw new BadRequestException('folder chỉ gồm chữ, số, - và _');
    const content = Buffer.from(input.data.replace(/^data:[^,]*,/, ''), 'base64');
    if (!content.length) throw new BadRequestException('File rỗng');
    const max = getConfig().mediaMaxMb * 1024 * 1024;
    if (content.length > max) throw new BadRequestException(`File vượt quá ${getConfig().mediaMaxMb}MB`);

    const id = randomUUID();
    const originalName = basename(input.filename).slice(0, 200) || 'file';
    const storedName = `${id}${extname(originalName).toLowerCase().slice(0, 10)}`;
    await mkdir(join(this.root, folder), { recursive: true });
    const path = join(this.root, folder, storedName);
    await writeFile(path, content, { flag: 'wx' });
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO media (id, original_name, stored_name, mime_type, size, folder, tenant_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [id, originalName, storedName, input.mimeType, content.length, folder, currentTenant()],
      );
      return this.view(rows[0]);
    } catch (e) {
      await unlink(path).catch(() => undefined);
      throw e;
    }
  }

  async list(q: Record<string, unknown>): Promise<Paginated<Media>> {
    const p = parseList(q, { createdAt: 'created_at', name: 'original_name', size: 'size' }, 'createdAt.desc');
    const folder = typeof q.folder === 'string' && q.folder ? q.folder : null;
    const where = `WHERE ($1::text IS NULL OR original_name ILIKE $1) AND ($2::text IS NULL OR folder = $2) AND ${tenantScope('tenant_id')}`;
    const [{ rows }, count] = await Promise.all([
      this.pool.query(`SELECT * FROM media ${where} ORDER BY ${p.orderBy} LIMIT $3 OFFSET $4`, [p.like, folder, p.limit, p.offset]),
      this.pool.query(`SELECT COUNT(*)::int AS n FROM media ${where}`, [p.like, folder]),
    ]);
    return paginated(rows.map((r) => this.view(r)), count.rows[0].n, p);
  }

  private async row(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Không tìm thấy file');
    const { rows } = await this.pool.query(`SELECT * FROM media WHERE id=$1`, [id]);
    if (!rows[0]) throw new NotFoundException('Không tìm thấy file');
    return rows[0];
  }

  async open(id: string) {
    const r = await this.row(id);
    return { media: this.view(r), stream: () => createReadStream(this.filePath(r)) };
  }

  async remove(id: string): Promise<void> {
    const r = await this.row(id);
    await this.pool.query(`DELETE FROM media WHERE id=$1`, [id]);
    await unlink(this.filePath(r)).catch(() => undefined);
  }

  /** Xóa file theo URL đã lưu ở module khác (ví dụ khi đổi ảnh đại diện). URL không phải media thì bỏ qua. */
  async removeByUrl(url: string | undefined | null): Promise<void> {
    const m = url && /\/media\/([0-9a-f-]{36})\/file(?:$|[?#])/i.exec(url);
    if (m) await this.remove(m[1]).catch(() => undefined);
  }
}
