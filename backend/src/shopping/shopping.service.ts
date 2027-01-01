import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ShoppingItem } from '@prisma/client';
import { formatYmd } from '../common/calendar';
import { PrismaService } from '../prisma/prisma.service';
import { ShoppingItemDto } from './shopping.dto';
import {
  PRIORITY_META,
  SHOPPING_PRIORITIES,
  ShoppingPriority,
  dueDateFor,
  nextRemindAt,
} from './shopping.priority';

const DAY_MS = 24 * 60 * 60 * 1000;
const BOUGHT_LIMIT = 100;

@Injectable()
export class ShoppingService {
  constructor(private readonly prisma: PrismaService) {}

  private async timeZone(userId: number) {
    const settings = await this.prisma.userSettings.findUnique({
      where: { userId: BigInt(userId) },
    });
    return settings?.timezone || 'Europe/Moscow';
  }

  async overview(userId: number) {
    const uid = BigInt(userId);
    const [timeZone, items, bought] = await Promise.all([
      this.timeZone(userId),
      this.prisma.shoppingItem.findMany({
        where: { userId: uid, boughtAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.shoppingItem.findMany({
        where: { userId: uid, boughtAt: { not: null } },
        orderBy: { boughtAt: 'desc' },
        take: BOUGHT_LIMIT,
      }),
    ]);
    const today = Date.parse(formatYmd(new Date(), timeZone));
    const serialize = (item: ShoppingItem) => ({
      id: item.id,
      title: item.title,
      note: item.note,
      priority: item.priority as ShoppingPriority,
      dueDate: item.dueDate,
      daysUntilDue: item.dueDate
        ? Math.round((Date.parse(item.dueDate) - today) / DAY_MS)
        : null,
      nextRemindAt: item.nextRemindAt.toISOString(),
      boughtAt: item.boughtAt?.toISOString() ?? null,
    });

    return {
      priorities: SHOPPING_PRIORITIES.map((id) => ({
        id,
        label: PRIORITY_META[id].label,
        dueText: PRIORITY_META[id].dueText,
        remindText: PRIORITY_META[id].remindText,
      })),
      // Сортировка стабильная: при равном сроке раньше то, что добавили раньше.
      items: items
        .map(serialize)
        .sort(
          (a, b) =>
            (a.daysUntilDue ?? Number.MAX_SAFE_INTEGER) -
            (b.daysUntilDue ?? Number.MAX_SAFE_INTEGER),
        ),
      bought: bought.map(serialize),
    };
  }

  private async ownItem(userId: number, id: string) {
    const item = await this.prisma.shoppingItem.findFirst({
      where: { id, userId: BigInt(userId) },
    });
    if (!item) {
      throw new NotFoundException('Покупка не найдена');
    }
    return item;
  }

  async saveItem(userId: number, dto: ShoppingItemDto) {
    const title = dto.title.trim().replace(/\s+/g, ' ');
    if (!title) {
      throw new BadRequestException('Напиши, что купить');
    }
    const note = (dto.note ?? '').trim();
    const { priority } = dto;
    const current = dto.id ? await this.ownItem(userId, dto.id) : null;

    if (current && current.priority === priority) {
      await this.prisma.shoppingItem.update({
        where: { id: current.id },
        data: { title, note },
      });
      return;
    }

    // Новая покупка или новая важность: срок отсчитывается от сегодня.
    const now = new Date();
    const timeZone = await this.timeZone(userId);
    const dueDate = dueDateFor(priority, now, timeZone);
    const data = {
      title,
      note,
      priority,
      dueDate,
      nextRemindAt: nextRemindAt(priority, dueDate, now, timeZone),
    };
    if (current) {
      await this.prisma.shoppingItem.update({ where: { id: current.id }, data });
    } else {
      await this.prisma.shoppingItem.create({
        data: { ...data, userId: BigInt(userId) },
      });
    }
  }

  async setBought(userId: number, id: string, bought: boolean) {
    const item = await this.ownItem(userId, id);
    if (bought === Boolean(item.boughtAt)) {
      return;
    }
    const now = new Date();
    if (bought) {
      await this.prisma.shoppingItem.update({ where: { id }, data: { boughtAt: now } });
      return;
    }

    // Вернули в список: ещё не прошедший срок сохраняем, прошедший ставим заново.
    const timeZone = await this.timeZone(userId);
    const priority = item.priority as ShoppingPriority;
    const dueDate =
      item.dueDate && item.dueDate >= formatYmd(now, timeZone)
        ? item.dueDate
        : dueDateFor(priority, now, timeZone);
    await this.prisma.shoppingItem.update({
      where: { id },
      data: {
        boughtAt: null,
        dueDate,
        nextRemindAt: nextRemindAt(priority, dueDate, now, timeZone),
      },
    });
  }

  async deleteItem(userId: number, id: string) {
    await this.ownItem(userId, id);
    await this.prisma.shoppingItem.delete({ where: { id } });
  }

  async clearBought(userId: number) {
    await this.prisma.shoppingItem.deleteMany({
      where: { userId: BigInt(userId), boughtAt: { not: null } },
    });
  }
}
