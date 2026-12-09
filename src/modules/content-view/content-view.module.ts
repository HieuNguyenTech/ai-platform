import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollectionsModule } from '../collections/collections.module';
import { SearchModule } from '../search/search.module';
import { CollectionViewController, SourceViewController } from './content-view.controller';
import { ContentViewService } from './content-view.service';

@Module({
  imports: [AuthModule, CollectionsModule, SearchModule],
  controllers: [SourceViewController, CollectionViewController],
  providers: [ContentViewService],
})
export class ContentViewModule {}
