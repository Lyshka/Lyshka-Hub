import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  addDaysToYmd,
  formatYmd,
  nextDueFromTake,
  startOfNextLocalDay,
  zonedDateTimeToUtc,
} from '../common/calendar';
import { PrismaService } from '../prisma/prisma.service';
import { serializeIntake, serializeMedication } from './meds.serializer';

const LEGACY_SEEDED_MEDS = [
  {
    name: 'Ламотриджин',
    tabletsCount: 5,
    mgPerTablet: 250,
    intervalDays: 2,
  },
  {
    name: 'Энкорат хроно',
    tabletsCount: 4,
    mgPerTablet: 300,
    intervalDays: 2,
  },
  {
    name: 'Рисперидон',
    tabletsCount: 1,
    mgPerTablet: 4,
    intervalDays: 2,
  },
] as const;

@Injectable()
export class MedsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit() {
    await this.purgeLegacySeededMedsEverywhere();
  }

  private getAdminIds(): number[] {
    const raw = this.configService.get<string>('ADMIN_IDS') ?? '';
    return raw
      .split(',')
      .map((id) => Number(id.trim()))
      .filter((id) => Number.isFinite(id) && id > 0);
  }

  async purgeLegacySeededMedsEverywhere() {
    const adminIds = this.getAdminIds().map((id) => BigInt(id));
    const seeded = await this.prisma.medication.findMany({
      where: {
        OR: LEGACY_SEEDED_MEDS.map((item) => ({
          name: item.name,
          tabletsCount: item.tabletsCount,
          mgPerTablet: item.mgPerTablet,
          intervalDays: item.intervalDays,
        })),
        ...(adminIds.length > 0
          ? { userId: { notIn: adminIds } }
          : {}),
      },
      select: { id: true },
    });
    if (seeded.length === 0) {
      return;
    }
    const ids = seeded.map((item) => item.id);
    await this.prisma.medicationIntake.deleteMany({
      where: { medicationId: { in: ids } },
    });
    await this.prisma.medication.deleteMany({
      where: { id: { in: ids } },
    });
  }

  private async timezone(userId: number) {
    const settings = await this.prisma.userSettings.findUnique({
      where: { userId: BigInt(userId) },
    });
    return settings?.timezone || 'Europe/Moscow';
  }

  async list(userId: number) {
    const timeZone = await this.timezone(userId);
    const meds = await this.prisma.medication.findMany({
      where: { userId: BigInt(userId) },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const normalized = await Promise.all(
      meds.map((med) => this.normalizeMedicationSchedule(med, timeZone)),
    );
    return normalized.map((med) => serializeMedication(med, timeZone));
  }

  async overview(userId: number) {
    const [meds, settings, recentIntakes] = await Promise.all([
      this.list(userId),
      this.prisma.userSettings.findUnique({
        where: { userId: BigInt(userId) },
      }),
      this.prisma.medicationIntake.findMany({
        where: { userId: BigInt(userId), deletedAt: null },
        include: { medication: true },
        orderBy: { takenAt: 'desc' },
        take: 20,
      }),
    ]);

    const mutedUntil = settings?.notificationsMutedUntil ?? null;
    const mutedToday = Boolean(mutedUntil && mutedUntil.getTime() > Date.now());

    return {
      ownerUserId: userId,
      medications: meds,
      dueCount: meds.filter((m) => m.isDue).length,
      settings: settings
        ? {
            reminderHour: Math.max(settings.reminderHour, 12),
            reminderMinute: settings.reminderMinute,
            timezone: settings.timezone,
            defaultInterval: settings.defaultInterval,
            notificationsMutedUntil: mutedUntil?.toISOString() ?? null,
            mutedToday,
          }
        : {
            reminderHour: 12,
            reminderMinute: 0,
            timezone: 'Europe/Moscow',
            defaultInterval: 1,
            notificationsMutedUntil: null,
            mutedToday: false,
          },
      recentIntakes: recentIntakes.map(serializeIntake),
    };
  }

  async create(
    userId: number,
    data: {
      name: string;
      tabletsCount: number;
      mgPerTablet: number;
      intervalDays?: number;
      instructions?: string;
    },
  ) {
    const settings = await this.prisma.userSettings.findUnique({
      where: { userId: BigInt(userId) },
    });

    const med = await this.prisma.medication.create({
      data: {
        userId: BigInt(userId),
        name: data.name,
        tabletsCount: data.tabletsCount,
        mgPerTablet: data.mgPerTablet,
        intervalDays: data.intervalDays ?? settings?.defaultInterval ?? 1,
        instructions: data.instructions?.trim() ?? '',
        nextDueAt: new Date(),
        sortOrder: 100,
      },
    });

    return serializeMedication(med, settings?.timezone || 'Europe/Moscow');
  }

  async remove(userId: number, medicationId: string) {
    const med = await this.getOwned(userId, medicationId);
    await this.prisma.$transaction([
      this.prisma.medicationIntake.updateMany({
        where: { medicationId: med.id },
        data: { medicationName: med.name },
      }),
      this.prisma.medication.delete({ where: { id: med.id } }),
    ]);
    return { ok: true, id: med.id };
  }

  async update(
    userId: number,
    medicationId: string,
    data: {
      name?: string;
      tabletsCount?: number;
      mgPerTablet?: number;
      intervalDays?: number;
      instructions?: string;
      active?: boolean;
    },
  ) {
    const med = await this.getOwned(userId, medicationId);

    const updated = await this.prisma.medication.update({
      where: { id: med.id },
      data: {
        name: data.name,
        tabletsCount: data.tabletsCount,
        mgPerTablet: data.mgPerTablet,
        intervalDays: data.intervalDays,
        instructions:
          data.instructions === undefined
            ? undefined
            : data.instructions.trim(),
        active: data.active,
      },
    });

    const timeZone = await this.timezone(userId);
    const normalized = await this.normalizeMedicationSchedule(updated, timeZone);
    return serializeMedication(normalized, timeZone);
  }

  async take(
    userId: number,
    medicationId: string,
    options?: { tabletsCount?: number; note?: string },
  ) {
    const med = await this.getOwned(userId, medicationId);
    const timeZone = await this.timezone(userId);
    const tablets = options?.tabletsCount ?? med.tabletsCount;
    const takenAt = new Date();
    const nextDueAt = nextDueFromTake(takenAt, med.intervalDays, timeZone);

    const [, intake] = await this.prisma.$transaction([
      this.prisma.medication.update({
        where: { id: med.id },
        data: {
          lastTakenAt: takenAt,
          nextDueAt,
        },
      }),
      this.prisma.medicationIntake.create({
        data: {
          userId: BigInt(userId),
          medicationId: med.id,
          takenAt,
          tabletsCount: tablets,
          mgPerTablet: med.mgPerTablet,
          totalMg: tablets * med.mgPerTablet,
          medicationName: med.name,
          note: options?.note,
        },
        include: { medication: true },
      }),
    ]);

    const medications = await this.list(userId);
    return {
      intake: serializeIntake(intake),
      medications,
    };
  }

  async muteToday(userId: number) {
    const timeZone = await this.timezone(userId);
    const until = startOfNextLocalDay(new Date(), timeZone);

    const settings = await this.prisma.userSettings.upsert({
      where: { userId: BigInt(userId) },
      create: {
        userId: BigInt(userId),
        reminderHour: 12,
        reminderMinute: 0,
        defaultInterval: 1,
        timezone: timeZone,
        notificationsMutedUntil: until,
      },
      update: {
        notificationsMutedUntil: until,
      },
    });

    return {
      notificationsMutedUntil: settings.notificationsMutedUntil?.toISOString() ?? null,
      mutedToday: true,
    };
  }

  async unmute(userId: number) {
    const settings = await this.prisma.userSettings.upsert({
      where: { userId: BigInt(userId) },
      create: {
        userId: BigInt(userId),
        reminderHour: 12,
        reminderMinute: 0,
        defaultInterval: 1,
        notificationsMutedUntil: null,
      },
      update: {
        notificationsMutedUntil: null,
      },
    });

    return {
      notificationsMutedUntil: settings.notificationsMutedUntil?.toISOString() ?? null,
      mutedToday: false,
    };
  }

  async history(
    userId: number,
    options?: {
      from?: string;
      to?: string;
      medicationId?: string;
      limit?: number;
      includeDeleted?: boolean;
      onlyDeleted?: boolean;
    },
  ) {
    const timeZone = await this.timezone(userId);
    const takenAt: { gte?: Date; lt?: Date } = {};
    if (options?.from) {
      takenAt.gte = this.startOfDay(options.from, timeZone);
    }
    if (options?.to) {
      takenAt.lt = this.endOfDay(options.to, timeZone);
    }

    let deletedFilter: { deletedAt: null } | { deletedAt: { not: null } } | object =
      { deletedAt: null };
    if (options?.onlyDeleted) {
      deletedFilter = { deletedAt: { not: null } };
    } else if (options?.includeDeleted) {
      deletedFilter = {};
    }

    const intakes = await this.prisma.medicationIntake.findMany({
      where: {
        userId: BigInt(userId),
        ...deletedFilter,
        ...(options?.medicationId ? { medicationId: options.medicationId } : {}),
        ...(Object.keys(takenAt).length > 0 ? { takenAt } : {}),
      },
      include: { medication: true },
      orderBy: { takenAt: 'desc' },
      take: options?.limit ?? 100,
    });
    return intakes.map(serializeIntake);
  }

  async deleteIntake(userId: number, intakeId: string) {
    const intake = await this.getOwnedIntake(userId, intakeId);
    if (intake.deletedAt) {
      return serializeIntake(intake);
    }

    const updated = await this.prisma.medicationIntake.update({
      where: { id: intake.id },
      data: { deletedAt: new Date() },
      include: { medication: true },
    });
    await this.recomputeSchedules(userId, intake.medicationId);
    return serializeIntake(updated);
  }

  async restoreIntake(userId: number, intakeId: string) {
    const intake = await this.getOwnedIntake(userId, intakeId);
    if (!intake.deletedAt) {
      return serializeIntake(intake);
    }

    const updated = await this.prisma.medicationIntake.update({
      where: { id: intake.id },
      data: { deletedAt: null },
      include: { medication: true },
    });
    await this.recomputeSchedules(userId, intake.medicationId);
    return serializeIntake(updated);
  }

  async clearHistory(
    userId: number,
    options: { from?: string; to?: string },
  ) {
    if (!options.from && !options.to) {
      throw new BadRequestException('Укажите период удаления');
    }

    const timeZone = await this.timezone(userId);
    const takenAt: { gte?: Date; lt?: Date } = {};
    if (options.from) {
      takenAt.gte = this.startOfDay(options.from, timeZone);
    }
    if (options.to) {
      takenAt.lt = this.endOfDay(options.to, timeZone);
    }

    const result = await this.prisma.medicationIntake.updateMany({
      where: {
        userId: BigInt(userId),
        deletedAt: null,
        takenAt,
      },
      data: { deletedAt: new Date() },
    });

    await this.recomputeSchedules(userId);
    return { ok: true, deleted: result.count };
  }

  async purgeDeleted(userId: number) {
    const result = await this.prisma.medicationIntake.deleteMany({
      where: {
        userId: BigInt(userId),
        deletedAt: { not: null },
      },
    });

    return { ok: true, deleted: result.count };
  }

  /**
   * Re-derives lastTakenAt / nextDueAt from the remaining (not deleted) intakes,
   * so hiding or restoring a history record also fixes the schedule.
   */
  private async recomputeSchedules(userId: number, medicationId?: string | null) {
    if (medicationId === null) {
      return;
    }
    const timeZone = await this.timezone(userId);
    const meds = await this.prisma.medication.findMany({
      where: {
        userId: BigInt(userId),
        ...(medicationId ? { id: medicationId } : {}),
      },
    });

    for (const med of meds) {
      const latest = await this.prisma.medicationIntake.findFirst({
        where: { medicationId: med.id, deletedAt: null },
        orderBy: { takenAt: 'desc' },
        select: { takenAt: true },
      });
      const lastTakenAt = latest?.takenAt ?? null;
      if ((lastTakenAt?.getTime() ?? null) === (med.lastTakenAt?.getTime() ?? null)) {
        continue;
      }
      const nextDueAt = lastTakenAt
        ? nextDueFromTake(lastTakenAt, med.intervalDays, timeZone)
        : new Date();
      await this.prisma.medication.update({
        where: { id: med.id },
        data: { lastTakenAt, nextDueAt },
      });
    }
  }

  private parseYmd(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException('Дата должна быть в формате ГГГГ-ММ-ДД');
    }
    return value;
  }

  private startOfDay(value: string, timeZone: string) {
    return zonedDateTimeToUtc(this.parseYmd(value), timeZone, 0, 0, 0);
  }

  /** Start of the following local day: use with `lt`. */
  private endOfDay(value: string, timeZone: string) {
    return zonedDateTimeToUtc(addDaysToYmd(this.parseYmd(value), 1), timeZone, 0, 0, 0);
  }

  private async getOwnedIntake(userId: number, intakeId: string) {
    const intake = await this.prisma.medicationIntake.findFirst({
      where: { id: intakeId, userId: BigInt(userId) },
      include: { medication: true },
    });
    if (!intake) {
      throw new NotFoundException('Запись не найдена');
    }
    return intake;
  }

  async updateSettings(
    userId: number,
    data: {
      reminderHour?: number;
      reminderMinute?: number;
      defaultInterval?: number;
    },
  ) {
    const reminderHour =
      data.reminderHour === undefined
        ? undefined
        : Math.max(12, Math.min(23, data.reminderHour));

    const settings = await this.prisma.userSettings.upsert({
      where: { userId: BigInt(userId) },
      create: {
        userId: BigInt(userId),
        reminderHour: reminderHour ?? 12,
        reminderMinute: data.reminderMinute ?? 0,
        defaultInterval: data.defaultInterval ?? 1,
      },
      update: {
        reminderHour,
        reminderMinute: data.reminderMinute,
        defaultInterval: data.defaultInterval,
      },
    });

    return {
      reminderHour: Math.max(settings.reminderHour, 12),
      reminderMinute: settings.reminderMinute,
      timezone: settings.timezone,
      defaultInterval: settings.defaultInterval,
      notificationsMutedUntil:
        settings.notificationsMutedUntil?.toISOString() ?? null,
      mutedToday: Boolean(
        settings.notificationsMutedUntil &&
          settings.notificationsMutedUntil.getTime() > Date.now(),
      ),
    };
  }

  async findDueMedications() {
    const meds = await this.prisma.medication.findMany({
      where: { active: true },
      include: {
        user: { include: { settings: true } },
      },
      orderBy: { nextDueAt: 'asc' },
    });

    const due: typeof meds = [];

    for (const med of meds) {
      const timeZone = med.user.settings?.timezone || 'Europe/Moscow';
      const normalized = await this.normalizeMedicationSchedule(med, timeZone);
      const serialized = serializeMedication(normalized, timeZone);
      if (serialized.isDue) {
        due.push(normalized);
      }
    }

    return due;
  }

  private async normalizeMedicationSchedule<
    T extends {
      id: string;
      lastTakenAt: Date | null;
      intervalDays: number;
      nextDueAt: Date;
    },
  >(med: T, timeZone: string): Promise<T> {
    if (!med.lastTakenAt) {
      return med;
    }

    const expected = nextDueFromTake(
      med.lastTakenAt,
      med.intervalDays,
      timeZone,
    );
    const expectedYmd = formatYmd(expected, timeZone);
    const actualYmd = formatYmd(med.nextDueAt, timeZone);

    if (expectedYmd !== actualYmd || med.nextDueAt.getTime() !== expected.getTime()) {
      const updated = await this.prisma.medication.update({
        where: { id: med.id },
        data: { nextDueAt: expected },
      });
      return { ...med, nextDueAt: updated.nextDueAt };
    }

    return med;
  }

  private async getOwned(userId: number, medicationId: string) {
    const med = await this.prisma.medication.findFirst({
      where: { id: medicationId, userId: BigInt(userId) },
    });
    if (!med) {
      throw new NotFoundException('Препарат не найден');
    }
    return med;
  }
}
