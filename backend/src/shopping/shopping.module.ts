import { Module } from '@nestjs/common';
import { AppsModule } from '../apps/apps.module';
import { AuthModule } from '../auth/auth.module';
import { BotModule } from '../bot/bot.module';
import { ShoppingController } from './shopping.controller';
import { ShoppingReminders } from './shopping.reminders';
import { ShoppingService } from './shopping.service';

@Module({
  imports: [AuthModule, AppsModule, BotModule],
  controllers: [ShoppingController],
  providers: [ShoppingService, ShoppingReminders],
})
export class ShoppingModule {}
