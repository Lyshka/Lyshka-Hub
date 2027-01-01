import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Markup } from 'telegraf';
import { AppsService } from '../apps/apps.service';
import { BotService } from '../bot/bot.service';
import { formatYmd, localNowParts } from '../common/calendar';
import { PrismaService } from '../prisma/prisma.service';
import {
  PRIORITY_META,
  SHOPPING_PRIORITIES,
  ShoppingPriority,
  nextRemindAt,
} from './shopping.priority';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Если сервер лежал и напоминание опоздало, ночью его не шлём. */
const DAY_START_HOUR = 9;
const DAY_END_HOUR = 22;
const MAX_LINES = 15;
const MAX_NOTE = 60;

type ReminderItem = {
  title: string;
  note: string;
  priority: string;
  dueDate: string | null;
};

function dueSuffix(dueDate: string | null, today: string) {
  if (!dueDate) {
    return '';
  }
  const days = Math.round((Date.parse(dueDate) - Date.parse(today)) / DAY_MS);
  if (days < 0) {
    return ` (просрочено на ${-days} дн.)`;
  }
  if (days === 0) {
    return ' (срок сегодня)';
  }
  return days === 1 ? ' (до завтра)' : ` (ещё ${days} дн.)`;
}

/** Одно сообщение на все покупки, о которых пора напомнить, — по важности. */
export function buildReminderText(items: ReminderItem[], today: string) {
  const sorted = SHOPPING_PRIORITIES.flatMap((priority) =>
    items.filter((item) => item.priority === priority),
  );
  const lines: string[] = ['🛒 Не забудь купить'];
  let group = '';
  for (const item of sorted.slice(0, MAX_LINES)) {
    if (item.priority !== group) {
      group = item.priority;
      const meta = PRIORITY_META[item.priority as ShoppingPriority];
      lines.push('', `${meta.emoji} ${meta.label}`);
    }
    const flat = item.note.replace(/\s+/g, ' ');
    const note = flat.length > MAX_NOTE ? `${flat.slice(0, MAX_NOTE)}…` : flat;
    lines.push(`• ${item.title}${note ? `, ${note}` : ''}${dueSuffix(item.dueDate, today)}`);
  }
  if (sorted.length > MAX_LINES) {
    lines.push('', `И ещё ${sorted.length - MAX_LINES} — в приложении.`);
  }
  return lines.join('\n');
}

/** Бот заблокирован или чат не найден: повторять через 15 минут нет смысла. */
function isPermanent(error: unknown) {
  const code = (error as { response?: { error_code?: number } })?.response?.error_code;
  return code === 400 || code === 403;
}

@Injectable()
export class ShoppingReminders {
  private readonly logger = new Logger(ShoppingReminders.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly botService: BotService,
    private readonly appsService: AppsService,
  ) {}

  @Cron('*/15 * * * *')
  async remind() {
    const subscribers = await this.appsService.listSubscriberIds('shopping');
    const due = await this.prisma.shoppingItem.findMany({
      where: {
        boughtAt: null,
        nextRemindAt: { lte: new Date() },
        userId: { in: subscribers.map((id) => BigInt(id)) },
      },
      include: { user: { include: { settings: true } } },
      orderBy: { createdAt: 'asc' },
    });

    const byUser = new Map<number, typeof due>();
    for (const item of due) {
      const userId = Number(item.userId);
      byUser.set(userId, [...(byUser.get(userId) ?? []), item]);
    }

    for (const [userId, items] of byUser) {
      const timeZone = items[0].user.settings?.timezone || 'Europe/Moscow';
      const { hour } = localNowParts(timeZone);
      if (hour < DAY_START_HOUR || hour >= DAY_END_HOUR) {
        continue;
      }
      const now = new Date();
      const url = this.botService.getWebAppUrl('shopping');
      try {
        await this.botService.sendMessage(
          userId,
          buildReminderText(items, formatYmd(now, timeZone)),
          url
            ? Markup.inlineKeyboard([Markup.button.webApp('Открыть Покупки', url)])
            : undefined,
        );
      } catch (error) {
        this.logger.warn(`Напоминание о покупках не ушло: ${String(error)}`);
        if (!isPermanent(error)) {
          continue;
        }
      }
      for (const item of items) {
        // Если покупку успели изменить во время отправки, новое время не трогаем.
        await this.prisma.shoppingItem.updateMany({
          where: { id: item.id, nextRemindAt: item.nextRemindAt },
          data: {
            nextRemindAt: nextRemindAt(
              item.priority as ShoppingPriority,
              item.dueDate,
              now,
              timeZone,
            ),
          },
        });
      }
    }
  }
}
