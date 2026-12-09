import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollectionsModule } from '../collections/collections.module';
import { AdminController } from './admin.controller';

@Module({ imports: [AuthModule, CollectionsModule], controllers: [AdminController] })
export class AdminModule {}
