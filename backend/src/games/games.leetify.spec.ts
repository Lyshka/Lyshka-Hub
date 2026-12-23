import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { LeetifyService } from './games.leetify.service';

function setup(
  status: number,
  body: unknown,
  profile: { cs2AutoSyncedAt?: Date } = {},
  key = 'key',
) {
  const update = jest.fn().mockResolvedValue({ count: 1 });
  const prisma = {
    steamProfile: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'p',
          steamId: '76561198000000000',
          cs2AutoSyncedAt: null,
          ...profile,
        },
      ]),
      updateMany: update,
    },
  } as unknown as PrismaService;
  const fetchMock = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));
  const config = { get: () => key } as unknown as ConfigService;
  const service = new LeetifyService(prisma, config);
  const saved = () =>
    (update.mock.calls as [{ data: Record<string, unknown> }][])[0][0].data;
  return { service, update, fetchMock, saved };
}

describe('LeetifyService', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it('stores the rating and sends the key', async () => {
    const { service, saved, fetchMock } = setup(200, {
      ranks: { premier: 14250, wingman: null },
    });
    await service.sync();
    expect(saved()).toMatchObject({
      cs2LeetifyState: 'ok',
      cs2PremierRating: 14250,
    });
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      _leetify_key: 'key',
    });
  });

  it('clears an outdated rating when Leetify has none', async () => {
    const { service, saved } = setup(200, { ranks: { premier: null } });
    await service.sync();
    expect(saved()).toMatchObject({
      cs2LeetifyState: 'pending',
      cs2PremierRating: null,
    });
    expect(saved()).not.toHaveProperty('cs2StatsSyncedAt');
  });

  it('clears the rating of an unregistered account', async () => {
    const { service, saved } = setup(404, {});
    await service.sync();
    expect(saved()).toMatchObject({
      cs2LeetifyState: 'missing',
      cs2PremierRating: null,
    });
  });

  it.each([401, 429, 500])('changes nothing on %i', async (status) => {
    const { service, update } = setup(status, {});
    await service.sync();
    expect(update).not.toHaveBeenCalled();
  });

  it('skips accounts with fresh PC data and works without a key', async () => {
    const fresh = setup(200, {}, { cs2AutoSyncedAt: new Date() });
    await fresh.service.sync();
    expect(fresh.fetchMock).not.toHaveBeenCalled();
    const noKey = setup(200, {}, {}, '');
    await noKey.service.sync();
    expect(noKey.fetchMock).not.toHaveBeenCalled();
  });
});
