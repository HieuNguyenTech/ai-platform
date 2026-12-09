import { Module } from '@nestjs/common';
import { ArticlesModule } from '../articles/articles.module';
import { AuthModule } from '../auth/auth.module';
import { SearchModule } from '../search/search.module';
import { McpController } from './mcp.controller';

@Module({ imports: [AuthModule, ArticlesModule, SearchModule], controllers: [McpController] })
export class McpModule {}
