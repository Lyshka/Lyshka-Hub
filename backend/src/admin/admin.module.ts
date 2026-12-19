import { Module } from '@nestjs/common';
import { AppsModule } from '../apps/apps.module';
import { AuthModule } from '../auth/auth.module';
import { BotModule } from '../bot/bot.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [AuthModule, AppsModule, BotModule],
  controllers: [AdminController],
})
export class AdminModule {}
