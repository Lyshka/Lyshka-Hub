import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeadTokenResult, parseGcProfile, tokenExpiresAt } from './gc.js';

test('читает премьер, уровень и опыт', () => {
  assert.deepEqual(
    parseGcProfile({
      player_level: 18,
      player_cur_xp: 327680000 + 2418,
      ranking: { rank_type_id: 6, rank_id: 12 },
      rankings: [
        { rank_type_id: 11, rank_id: 14250 },
        { rank_type_id: 7, rank_id: 8 },
      ],
    }),
    { premier: 14250, wingman: 8, level: 18, xp: 2418 },
  );
});

test('нулевой ранг считается отсутствием рейтинга', () => {
  assert.equal(
    parseGcProfile({ rankings: [{ rank_type_id: 11, rank_id: 0 }] }).premier,
    null,
  );
});

test('токен сбрасывается только при окончательном отказе', () => {
  assert.equal(isDeadTokenResult(27), true);
  assert.equal(isDeadTokenResult(84), false);
});

test('срок действия токена', () => {
  const body = Buffer.from(JSON.stringify({ exp: 100 })).toString('base64url');
  assert.equal(tokenExpiresAt(`a.${body}.c`), 100000);
  assert.equal(tokenExpiresAt('broken'), null);
});
