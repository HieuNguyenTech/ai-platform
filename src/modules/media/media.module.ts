import { Module } from '@nestjs/common';
import { MediaAdminController, MediaFileController } from './media.controller';
import { MediaService } from './media.service';

/** Tải lên và phục vụ file (ảnh, PDF). Module khác import để dùng MediaService. */
@Module({
  controllers: [MediaAdminController, MediaFileController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
