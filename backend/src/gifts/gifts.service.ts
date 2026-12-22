import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AppsService } from '../apps/apps.service';
import { addDaysToYmd, formatYmd, getLocalParts } from '../common/calendar';
import { PrismaService } from '../prisma/prisma.service';
import { GiftIdeaDto, GiftPersonDto } from './gifts.dto';

type IdeaStatus = 'idea' | 'bought' | 'given';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Сколько дней после повода подаренное ещё считается «этим годом». */
export const GIFT_GRACE_DAYS = 14;

function displayName(user: {
  id: bigint;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
}) {
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || (user.username ? `@${user.username}` : `ID ${user.id}`);
}

function clean(value: string | undefined | null) {
  return (value ?? '').trim();
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function occurrenceYmd(year: number, month: number, day: number) {
  const d = Math.min(day, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Граница архива: подарки, подаренные в этот день или раньше, относятся
 * к прошлым поводам и уходят в историю. Через GIFT_GRACE_DAYS дней после
 * повода человек снова считается «без подарка». Без даты архива нет.
 */
export function archiveBoundary(
  month: number | null,
  day: number | null,
  todayYmd: string,
): string | null {
  if (!month || !day) {
    return null;
  }
  const year = Number(todayYmd.slice(0, 4));
  let prev = occurrenceYmd(year, month, day);
  if (prev >= todayYmd) {
    prev = occurrenceYmd(year - 1, month, day);
  }
  const graceEnd = addDaysToYmd(prev, GIFT_GRACE_DAYS);
  if (todayYmd > graceEnd) {
    return graceEnd;
  }
  const prevPrev = occurrenceYmd(Number(prev.slice(0, 4)) - 1, month, day);
  return addDaysToYmd(prevPrev, GIFT_GRACE_DAYS);
}

/** Ближайшая дата события (сегодня или позже) и сколько до неё дней. */
export function nextOccurrence(
  month: number | null,
  day: number | null,
  today: { year: number; month: number; day: number },
) {
  if (!month || !day) {
    return null;
  }
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  let year = today.year;
  let candidate = Date.UTC(year, month - 1, Math.min(day, daysInMonth(year, month)));
  if (candidate < todayUtc) {
    year += 1;
    candidate = Date.UTC(year, month - 1, Math.min(day, daysInMonth(year, month)));
  }
  const date = new Date(candidate);
  return {
    date: date.toISOString().slice(0, 10),
    daysUntil: Math.round((candidate - todayUtc) / DAY_MS),
  };
}

@Injectable()
export class GiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appsService: AppsService,
  ) {}

  async overview(viewerId: number, ownerId?: number) {
    const isAdmin = this.appsService.isAdmin(viewerId);
    const targetId = isAdmin && ownerId ? ownerId : viewerId;
    const uid = BigInt(targetId);

    const [owner, settings, people] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: uid } }),
      this.prisma.userSettings.findUnique({ where: { userId: uid } }),
      this.prisma.giftPerson.findMany({
        where: { userId: uid },
        include: { ideas: { orderBy: { createdAt: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    if (!owner) {
      throw new NotFoundException('Пользователь не найден');
    }

    const timeZone = settings?.timezone || 'Europe/Moscow';
    const local = getLocalParts(new Date(), timeZone);
    const today = { year: local.year, month: local.month, day: local.day };
    const todayYmd = formatYmd(new Date(), timeZone);

    const serialized = people
      .map((person) => {
        const next = nextOccurrence(person.dateMonth, person.dateDay, today);
        const boundary = archiveBoundary(person.dateMonth, person.dateDay, todayYmd);
        const all = person.ideas.map((idea) => ({
          id: idea.id,
          personId: idea.personId,
          title: idea.title,
          url: idea.url,
          price: idea.price,
          note: idea.note,
          status: idea.status as IdeaStatus,
          givenAt: idea.givenAt?.toISOString() ?? null,
          createdAt: idea.createdAt.toISOString(),
          archived:
            idea.status === 'given' &&
            boundary !== null &&
            idea.givenAt !== null &&
            formatYmd(idea.givenAt, timeZone) <= boundary,
        }));
        const ideas = all.filter((idea) => !idea.archived);
        const history = all
          .filter((idea) => idea.archived)
          .sort((a, b) => (b.givenAt ?? '').localeCompare(a.givenAt ?? ''));
        const spent = ideas
          .filter((idea) => idea.status !== 'idea')
          .reduce((sum, idea) => sum + (idea.price ?? 0), 0);
        return {
          id: person.id,
          name: person.name,
          relation: person.relation,
          emoji: person.emoji,
          occasion: person.occasion,
          dateMonth: person.dateMonth,
          dateDay: person.dateDay,
          budget: person.budget,
          note: person.note,
          nextDate: next?.date ?? null,
          daysUntil: next?.daysUntil ?? null,
          spent,
          ready: ideas.some((idea) => idea.status !== 'idea'),
          gifted: ideas.some((idea) => idea.status === 'given'),
          ideas,
          history,
        };
      })
      .sort((a, b) => {
        const da = a.daysUntil ?? Number.MAX_SAFE_INTEGER;
        const db = b.daysUntil ?? Number.MAX_SAFE_INTEGER;
        return da - db || a.name.localeCompare(b.name, 'ru');
      });

    return {
      ownerUserId: targetId,
      ownerName: displayName(owner),
      readOnly: targetId !== viewerId,
      people: serialized,
      owners: isAdmin ? await this.listOwners(viewerId) : null,
    };
  }

  private async listOwners(viewerId: number) {
    const groups = await this.prisma.giftPerson.groupBy({
      by: ['userId'],
      _count: { _all: true },
    });
    const counts = new Map(groups.map((g) => [String(g.userId), g._count._all]));
    const ids = new Set(groups.map((g) => g.userId));
    ids.add(BigInt(viewerId));
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...ids] } },
    });
    return users
      .map((user) => ({
        id: Number(user.id),
        name: displayName(user),
        username: user.username,
        peopleCount: counts.get(String(user.id)) ?? 0,
        isSelf: Number(user.id) === viewerId,
      }))
      .sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || b.peopleCount - a.peopleCount);
  }

  private async ownPerson(userId: number, personId: string) {
    const person = await this.prisma.giftPerson.findFirst({
      where: { id: personId, userId: BigInt(userId) },
    });
    if (!person) {
      throw new NotFoundException('Человек не найден');
    }
    return person;
  }

  private async ownIdea(userId: number, ideaId: string) {
    const idea = await this.prisma.giftIdea.findFirst({
      where: { id: ideaId, person: { userId: BigInt(userId) } },
    });
    if (!idea) {
      throw new NotFoundException('Подарок не найден');
    }
    return idea;
  }

  async savePerson(userId: number, dto: GiftPersonDto) {
    const name = clean(dto.name);
    if (!name) {
      throw new BadRequestException('Укажи имя');
    }
    const hasDate = Boolean(dto.dateMonth && dto.dateDay);
    if (hasDate && dto.dateDay! > daysInMonth(2024, dto.dateMonth!)) {
      throw new BadRequestException('Такой даты не бывает');
    }
    const data = {
      name,
      relation: clean(dto.relation),
      emoji: clean(dto.emoji) || '🎁',
      occasion: clean(dto.occasion),
      dateMonth: hasDate ? dto.dateMonth! : null,
      dateDay: hasDate ? dto.dateDay! : null,
      budget: dto.budget ?? null,
      note: clean(dto.note),
    };

    if (dto.id) {
      await this.ownPerson(userId, dto.id);
      return this.prisma.giftPerson.update({ where: { id: dto.id }, data });
    }
    return this.prisma.giftPerson.create({
      data: { ...data, userId: BigInt(userId) },
    });
  }

  async deletePerson(userId: number, personId: string) {
    await this.ownPerson(userId, personId);
    await this.prisma.giftPerson.delete({ where: { id: personId } });
  }

  async saveIdea(userId: number, dto: GiftIdeaDto) {
    const title = clean(dto.title);
    if (!title) {
      throw new BadRequestException('Напиши, что подарить');
    }
    await this.ownPerson(userId, dto.personId);
    const data = {
      title,
      url: clean(dto.url),
      price: dto.price ?? null,
      note: clean(dto.note),
    };
    if (dto.id) {
      await this.ownIdea(userId, dto.id);
      return this.prisma.giftIdea.update({ where: { id: dto.id }, data });
    }
    return this.prisma.giftIdea.create({
      data: { ...data, personId: dto.personId },
    });
  }

  async setIdeaStatus(userId: number, ideaId: string, status: IdeaStatus) {
    await this.ownIdea(userId, ideaId);
    await this.prisma.giftIdea.update({
      where: { id: ideaId },
      data: { status, givenAt: status === 'given' ? new Date() : null },
    });
  }

  /** «Подарил»: купленное становится подаренным, а если купленного нет — создаётся запись. */
  async markGifted(userId: number, personId: string) {
    await this.ownPerson(userId, personId);
    const now = new Date();
    const bought = await this.prisma.giftIdea.updateMany({
      where: { personId, status: 'bought' },
      data: { status: 'given', givenAt: now },
    });
    if (bought.count === 0) {
      await this.prisma.giftIdea.create({
        data: { personId, title: 'Подарок', status: 'given', givenAt: now },
      });
    }
    return bought.count;
  }

  async deleteIdea(userId: number, ideaId: string) {
    await this.ownIdea(userId, ideaId);
    await this.prisma.giftIdea.delete({ where: { id: ideaId } });
  }
}
