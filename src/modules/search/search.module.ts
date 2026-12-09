import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module';
import { SearchService } from './search.service';

@Module({ imports: [IngestionModule], providers: [SearchService], exports: [SearchService] })
export class SearchModule {}
