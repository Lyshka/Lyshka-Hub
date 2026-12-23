import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { formatYmd } from '../common/calendar';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEBT_CURRENCIES,
  DebtCurrency,
  DebtEntryDto,
  DebtKind,
  DebtPersonDto,
} from './debts.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

type EntryLike = { kind: string; amountCents: number; currency: string };

function clean(value: string | undefined | null) {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

/** Плюс — должны мне, минус — должен я. */
export function signedCents(entry: { kind: string; amountCents: number }) {
  return entry.kind === 'lent' || entry.kind === 'returned'
    ? entry.amountCents
    : -entry.amountCents;
}

/** Остаток по каждой валюте в копейках; нулевые валюты пропускаются. */
export function balancesOf(entries: EntryLike[]) {
  return DEBT_CURRENCIES.map((currency) => ({
    currency,
    cents: entries
      .filter((entry) => entry.currency === currency)
      .reduce((sum, entry) => sum + signedCents(entry), 0),
  })).filter((balance) => balance.cents !== 0);
}

/** Записи, которые обнуляют все остатки. */
export function settlingEntries(entries: EntryLike[]) {
  return balancesOf(entries).map(({ currency, cents }) => ({
    currency,
    amountCents: Math.abs(cents),
    kind: (cents > 0 ? 'repaid' : 'returned') as DebtKind,
  }));
}

export function isRealDate(ymd: string) {
  const date = new Date(`${ymd}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === ymd;
}

@Injectable()
export class DebtsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(userId: number) {
    const uid = BigInt(userId);
    const [settings, people] = await Promise.all([
      this.prisma.userSettings.findUnique({ where: { userId: uid } }),
      this.prisma.debtPerson.findMany({
        where: { userId: uid },
        include: { entries: { orderBy: { createdAt: 'desc' } } },
      }),
    ]);
    const today = Date.parse(
      formatYmd(new Date(), settings?.timezone || 'Europe/Moscow'),
    );

    return {
      totals: DEBT_CURRENCIES.map((currency) => {
        const cents = people.map(
          (person) =>
            balancesOf(person.entries).find((b) => b.currency === currency)?.cents ?? 0,
        );
        return {
          currency,
          owedToMe: cents.filter((c) => c > 0).reduce((a, b) => a + b, 0) / 100,
          iOwe: -cents.filter((c) => c < 0).reduce((a, b) => a + b, 0) / 100,
        };
      }),
      people: people
        .map((person) => ({
          id: person.id,
          name: person.name,
          note: person.note,
          dueDate: person.dueDate,
          daysUntilDue: person.dueDate
            ? Math.round((Date.parse(person.dueDate) - today) / DAY_MS)
            : null,
          balances: balancesOf(person.entries).map(({ currency, cents }) => ({
            currency,
            amount: cents / 100,
          })),
          lastActivityAt: (person.entries[0]?.createdAt ?? person.createdAt).toISOString(),
          entries: person.entries.map((entry) => ({
            id: entry.id,
            personId: person.id,
            kind: entry.kind as DebtKind,
            amount: entry.amountCents / 100,
            currency: entry.currency as DebtCurrency,
            note: entry.note,
            createdAt: entry.createdAt.toISOString(),
          })),
        }))
        .sort(
          (a, b) =>
            (a.daysUntilDue ?? Number.MAX_SAFE_INTEGER) -
              (b.daysUntilDue ?? Number.MAX_SAFE_INTEGER) ||
            b.lastActivityAt.localeCompare(a.lastActivityAt),
        ),
    };
  }

  private async ownPerson(userId: number, personId: string) {
    const person = await this.prisma.debtPerson.findFirst({
      where: { id: personId, userId: BigInt(userId) },
    });
    if (!person) {
      throw new NotFoundException('Человек не найден');
    }
    return person;
  }

  private assertDate(ymd: string | null | undefined) {
    if (ymd && !isRealDate(ymd)) {
      throw new BadRequestException('Такой даты не бывает');
    }
  }

  private async findByName(userId: number, name: string) {
    // Сравниваем в JS: регистр кириллицы в БД зависит от локали.
    const people = await this.prisma.debtPerson.findMany({
      where: { userId: BigInt(userId) },
    });
    const lower = name.toLowerCase();
    return people.find((person) => person.name.toLowerCase() === lower) ?? null;
  }

  async addEntry(userId: number, dto: DebtEntryDto) {
    this.assertDate(dto.dueDate);
    const entry = {
      kind: dto.kind,
      amountCents: Math.round(dto.amount * 100),
      currency: dto.currency,
      note: clean(dto.note),
    };
    const name = clean(dto.name);
    if (!dto.personId && !name) {
      throw new BadRequestException('Укажи имя');
    }
    const person = dto.personId
      ? await this.ownPerson(userId, dto.personId)
      : await this.findByName(userId, name);

    if (!person) {
      await this.prisma.debtPerson.create({
        data: {
          userId: BigInt(userId),
          name,
          dueDate: dto.dueDate || null,
          entries: { create: entry },
        },
      });
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.debtEntry.create({ data: { ...entry, personId: person.id } });
      if (dto.dueDate) {
        await tx.debtPerson.update({
          where: { id: person.id },
          data: { dueDate: dto.dueDate },
        });
      }
      await this.clearDueIfSettled(tx, person.id);
    });
  }

  /** Рассчитались — срок больше не нужен. */
  private async clearDueIfSettled(tx: Prisma.TransactionClient, personId: string) {
    const entries = await tx.debtEntry.findMany({ where: { personId } });
    if (balancesOf(entries).length === 0) {
      await tx.debtPerson.update({
        where: { id: personId },
        data: { dueDate: null },
      });
    }
  }

  async deleteEntry(userId: number, entryId: string) {
    const entry = await this.prisma.debtEntry.findFirst({
      where: { id: entryId, person: { userId: BigInt(userId) } },
    });
    if (!entry) {
      throw new NotFoundException('Запись не найдена');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.debtEntry.delete({ where: { id: entryId } });
      await this.clearDueIfSettled(tx, entry.personId);
    });
  }

  async savePerson(userId: number, personId: string, dto: DebtPersonDto) {
    const name = clean(dto.name);
    if (!name) {
      throw new BadRequestException('Укажи имя');
    }
    this.assertDate(dto.dueDate);
    await this.ownPerson(userId, personId);
    const sameName = await this.findByName(userId, name);
    if (sameName && sameName.id !== personId) {
      throw new BadRequestException('Человек с таким именем уже есть');
    }
    await this.prisma.debtPerson.update({
      where: { id: personId },
      data: {
        name,
        note: (dto.note ?? '').trim(),
        dueDate: dto.dueDate || null,
      },
    });
  }

  async settle(userId: number, personId: string) {
    await this.ownPerson(userId, personId);
    // Serializable: два одновременных нажатия не должны закрыть долг дважды.
    await this.prisma.$transaction(
      async (tx) => {
        const entries = await tx.debtEntry.findMany({ where: { personId } });
        await tx.debtEntry.createMany({
          data: settlingEntries(entries).map((entry) => ({
            ...entry,
            personId,
            note: 'Долг закрыт',
          })),
        });
        await tx.debtPerson.update({
          where: { id: personId },
          data: { dueDate: null },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async deletePerson(userId: number, personId: string) {
    await this.ownPerson(userId, personId);
    await this.prisma.debtPerson.delete({ where: { id: personId } });
  }
}
