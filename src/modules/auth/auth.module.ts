import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TenantContextInterceptor } from '../../common/tenant.interceptor';
import { AuditInterceptor, AuthController, MeController, UsersController } from './accounts.controller';
import { UsersService } from './users.service';
import { HmacGuard } from './hmac.guard';
import { CollectionsModule } from '../collections/collections.module';
import { AdminKeyGuard, CollectionKeyGuard, DifyKeyGuard, McpKeyGuard } from './key.guards';
import { SourcesService } from './sources.service';

@Module({
  imports: [CollectionsModule],
  controllers: [AuthController, MeController, UsersController],
  providers: [UsersService, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }, { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor }, SourcesService, HmacGuard, AdminKeyGuard, McpKeyGuard, DifyKeyGuard, CollectionKeyGuard],
  exports: [UsersService, SourcesService, HmacGuard, AdminKeyGuard, McpKeyGuard, DifyKeyGuard, CollectionKeyGuard],
})
export class AuthModule {}
