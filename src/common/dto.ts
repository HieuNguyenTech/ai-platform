import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * DTO chỉ để Swagger hiện mẫu JSON. Việc kiểm tra dữ liệu vẫn do code thủ công trong controller/service
 * (không dùng class-validator), nên các lớp này không thay đổi hành vi chạy.
 */

/** Mẫu chuẩn. Cũng có thể gửi nguyên bản ghi với tên field bất kỳ: xem ingestion/normalize.ts. */
export class IngestItemDto {
  @ApiProperty({ example: '1234', description: 'ID bài ở hệ thống nguồn (chuỗi)' }) id!: string;
  @ApiProperty({ example: 'vi' }) language!: string;
  @ApiProperty({ example: 'Kỹ thuật canh tác giống lúa GS55' }) title!: string;
  @ApiProperty({ example: '<h2>Gieo mạ</h2><p>Gieo mạ sớm vào đầu vụ xuân.</p>', description: 'HTML hoặc văn bản; thẻ h1-h3 được dùng để chia đoạn' }) content!: string;
  @ApiPropertyOptional({ example: 'Tóm tắt ngắn' }) summary?: string | null;
  @ApiPropertyOptional({ example: 'Quy trình canh tác' }) category?: string | null;
  @ApiPropertyOptional({ example: 'public' }) visibility?: string;
  @ApiPropertyOptional({ example: { tags: ['lúa'], url: 'https://example.com/ky-thuat/gs55' } }) metadata?: Record<string, unknown>;
  @ApiPropertyOptional({ example: '2026-12-01T00:00:00.000Z' }) publishedAt?: string | null;
  @ApiPropertyOptional({ example: '2026-12-02T10:00:00.000Z' }) updatedAt?: string | null;
  @ApiProperty({ example: 1764669600000, description: 'Số tăng dần (thường là updatedAt tính bằng ms). Bản có version <= bản hiện có sẽ bị bỏ qua' }) version!: number;
}

export class IngestBodyDto {
  @ApiProperty({ example: 'gst-cms', description: 'Phải trùng nguồn trong X-Source-Id' }) sourceId!: string;
  @ApiProperty({ example: 'cultivation-post' }) sourceType!: string;
  @ApiProperty({ type: [IngestItemDto], description: 'Tối đa MAX_ITEMS_PER_REQUEST (mặc định 50). Có thể gửi nguyên bản ghi với tên field tùy ý; platform tự tìm id, tiêu đề, updatedAt và quét các field còn lại' }) items!: IngestItemDto[];
}

export class CreateSourceDto {
  @ApiProperty({ example: 'gst-cms', description: '2-100 ký tự: a-z, 0-9, _ hoặc -' }) sourceId!: string;
  @ApiProperty({ example: 'GST CMS' }) name!: string;
}

export class CollectionRulesDto {
  @ApiPropertyOptional({ type: [String], example: ['gst-cms'] }) sourceIds?: string[];
  @ApiPropertyOptional({ type: [String], example: ['cultivation-post'] }) sourceTypes?: string[];
  @ApiPropertyOptional({ type: [String], example: ['vi'] }) languages?: string[];
  @ApiPropertyOptional({ type: [String], example: ['Quy trình canh tác'] }) categories?: string[];
  @ApiPropertyOptional({ type: [String], example: ['lúa'] }) tags?: string[];
}

export class PutCollectionDto {
  @ApiProperty({ example: 'Chatbot kỹ thuật canh tác' }) name!: string;
  @ApiPropertyOptional({ type: CollectionRulesDto, description: 'Bộ lọc dữ liệu cho chatbot này' }) rules?: CollectionRulesDto;
  @ApiPropertyOptional({ example: false, description: 'Phải đặt true nếu rules rỗng (cho phép đọc toàn bộ kho)' }) allowAll?: boolean;
}

export class RetrievalSettingDto {
  @ApiPropertyOptional({ example: 5, description: 'Mặc định 5, giới hạn 1-20' }) top_k?: number;
  @ApiPropertyOptional({ example: 0.3, description: 'Mặc định 0' }) score_threshold?: number;
}

export class RetrievalBodyDto {
  @ApiProperty({ example: 'Khi nào nên gieo mạ vụ xuân?' }) query!: string;
  @ApiPropertyOptional({ type: RetrievalSettingDto }) retrieval_setting?: RetrievalSettingDto;
}

export class LegacyRetrievalBodyDto extends RetrievalBodyDto {
  @ApiProperty({ example: 'chatbot-ky-thuat', description: 'Slug collection (API cũ dùng khóa chung)' }) knowledge_id!: string;
}

export class SearchPreviewDto {
  @ApiProperty({ example: 'Bón phân cho lúa', description: 'Tối đa 500 ký tự' }) query!: string;
  @ApiPropertyOptional({ example: 5, description: 'Mặc định 5, giới hạn 1-10' }) topK?: number;
}
