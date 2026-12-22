import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, describe, it } from 'node:test';
import { DatabaseService } from '../../database/database.service';
import { TokenRevocationService } from './token-revocation.service';

const USER_ID = '33333333-3333-3333-3333-333333333301';

describe('TokenRevocationService (PostgreSQL integration)', () => {
  const db = new DatabaseService();
  const service = new TokenRevocationService(db);
  const jtis: string[] = [];

  /** Token giả lập hết hạn sau (âm: trước) số giây cho trước. */
  function makeToken(expiresInSeconds: number) {
    const jti = randomUUID();
    jtis.push(jti);
    return { sub: USER_ID, username: 'tiepnhan01', jti, exp: Math.floor(Date.now() / 1000) + expiresInSeconds };
  }

  after(async () => {
    await db.query('DELETE FROM revoked_tokens WHERE jti = ANY($1::uuid[])', [jtis]);
    await db.onModuleDestroy();
  });

  it('chỉ thu hồi đúng token được yêu cầu, lưu đúng tài khoản và hạn token', async () => {
    const token = makeToken(3600);
    const other = makeToken(3600);
    assert.equal(await service.isRevoked(token.jti), false);

    await service.revoke(token);

    assert.equal(await service.isRevoked(token.jti), true);
    assert.equal(await service.isRevoked(other.jti), false);
    const [row] = await db.query<{ user_id: string; expires_at: Date }>(
      'SELECT user_id, expires_at FROM revoked_tokens WHERE jti = $1',
      [token.jti],
    );
    assert.equal(row.user_id, USER_ID);
    assert.equal(row.expires_at.getTime(), token.exp * 1000);
  });

  it('thu hồi cùng một token hai lần không báo lỗi', async () => {
    const token = makeToken(3600);
    await service.revoke(token);
    await service.revoke(token);
    assert.equal(await service.isRevoked(token.jti), true);
  });

  it('mỗi lần thu hồi dọn các dòng đã quá hạn hơn 1 ngày, giữ lại dòng còn hạn', async () => {
    const old = makeToken(-2 * 24 * 3600);
    const active = makeToken(3600);
    await service.revoke(old);
    await service.revoke(active);

    await service.revoke(makeToken(3600));

    assert.equal(await service.isRevoked(old.jti), false);
    assert.equal(await service.isRevoked(active.jti), true);
  });
});
