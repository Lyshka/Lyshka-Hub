import { Module } from '@nestjs/common';
import { AppsModule } from '../apps/apps.module';
import { AuthModule } from '../auth/auth.module';
import { GiftsController } from './gifts.controller';
import { GiftsService } from './gifts.service';

@Module({
  imports: [AuthModule, AppsModule],
  controllers: [GiftsController],
  providers: [GiftsService],
})
export class GiftsModule {}
