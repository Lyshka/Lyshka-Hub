import { UnauthorizedException } from '@nestjs/common';
import { BotService } from '../bot/bot.service';
import { PrismaService } from '../prisma/prisma.service';
import { Cs2AgentService } from './games.cs2agent.service';

const steamId = '76561198000000000';
const key = 'k'.repeat(43);

function setup(agent: { userId: bigint } | null, lostAt: Date | null = null) {
  const update = jest.fn().mockResolvedValue({ count: 1 });
  const sendMessage = jest.fn().mockResolvedValue(undefined);
  const prisma = {
    cs2Agent: {
      findUnique: jest.fn().mockResolvedValue(agent),
      updateMany: jest.fn(),
    },
    steamProfile: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'p', steamId, personaName: 'Main', cs2LinkLostAt: lostAt },
      ]),
      updateMany: update,
    },
  } as unknown as PrismaService;
  const bot = {
    getWebAppUrl: () => null,
    sendMessage,
  } as unknown as BotService;
  const service = new Cs2AgentService(prisma, bot);
  const saved = () =>
    (update.mock.calls as [{ data: Record<string, unknown> }][])[0][0].data;
  return { service, update, sendMessage, saved };
}

describe('Cs2AgentService', () => {
  it('rejects an unknown key', async () => {
    const { service, update } = setup(null);
    await expect(
      service.submit({ key, results: [], linked: [], lost: [] }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(update).not.toHaveBeenCalled();
  });

  it('stores own stats, including a missing rating', async () => {
    const { service, saved } = setup({ userId: 1n });
    await service.submit({
      key,
      results: [{ steamId, own: true, level: 18, xp: 0 }],
      linked: [steamId],
      lost: [],
    });
    expect(saved()).toMatchObject({
      cs2AutoLinked: true,
      cs2PremierRating: null,
      cs2ProfileRank: 18,
      cs2ProfileXp: 0,
    });
  });

  it('keeps the old rating when a foreign profile hides it', async () => {
    const { service, saved } = setup({ userId: 1n });
    await service.submit({
      key,
      results: [{ steamId, own: false, level: 18 }],
      linked: [],
      lost: [],
    });
    expect(saved()).not.toHaveProperty('cs2PremierRating');
  });

  it('notifies about a lost login only once', async () => {
    const input = { key, results: [], linked: [], lost: [steamId] };
    const first = setup({ userId: 1n });
    await first.service.submit(input);
    expect(first.sendMessage).toHaveBeenCalledTimes(1);
    const again = setup({ userId: 1n }, new Date());
    await again.service.submit(input);
    expect(again.sendMessage).not.toHaveBeenCalled();
  });
});
