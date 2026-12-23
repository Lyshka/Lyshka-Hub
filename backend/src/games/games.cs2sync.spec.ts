import { isDeadTokenResult, parseGcProfile, tokenExpiresAt } from './games.cs2gc';
import { decryptToken, encryptToken } from './games.cs2token';

describe('CS2 auto sync', () => {
  it('reads Premier, level and XP from a GC profile', () => {
    expect(
      parseGcProfile({
        player_level: 18,
        player_cur_xp: 327680000 + 2418,
        ranking: { rank_type_id: 6, rank_id: 12 },
        rankings: [
          { rank_type_id: 11, rank_id: 14250 },
          { rank_type_id: 7, rank_id: 8 },
        ],
      }),
    ).toEqual({ premier: 14250, wingman: 8, level: 18, xp: 2418 });
  });

  it('treats missing and zero ranks as no rating', () => {
    expect(
      parseGcProfile({ rankings: [{ rank_type_id: 11, rank_id: 0 }] }),
    ).toEqual({ premier: null, wingman: null, level: null, xp: null });
  });

  it('drops the token only on fatal login results', () => {
    expect(isDeadTokenResult(27)).toBe(true);
    expect(isDeadTokenResult(84)).toBe(false);
    expect(isDeadTokenResult(undefined)).toBe(false);
  });

  it('reads token expiry', () => {
    const body = Buffer.from(JSON.stringify({ exp: 100 })).toString('base64url');
    expect(tokenExpiresAt(`a.${body}.c`)).toBe(100000);
    expect(tokenExpiresAt('broken')).toBeNull();
  });

  it('encrypts tokens and rejects a wrong secret', () => {
    const stored = encryptToken('steam-token', 'secret');
    expect(stored).not.toContain('steam-token');
    expect(decryptToken(stored, 'secret')).toBe('steam-token');
    expect(decryptToken(stored, 'other')).toBeNull();
  });
});
