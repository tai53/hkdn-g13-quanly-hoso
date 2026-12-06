import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { hashPassword, verifyPassword } from './password.util';

const SEED_TEST_PASSWORD = 'Test@1234';
const EXPECTED_SEED_ACCOUNTS = ['tiepnhan01', 'xuly01', 'quanly01', 'admin', 'xuly_cu'] as const;

describe('password.util', () => {
  it('hashPassword tạo chuỗi bcrypt hợp lệ và muối ngẫu nhiên mỗi lần', async () => {
    const hashA = await hashPassword(SEED_TEST_PASSWORD);
    const hashB = await hashPassword(SEED_TEST_PASSWORD);

    assert.match(hashA, /^\$2[aby]\$10\$.{53}$/);
    assert.match(hashB, /^\$2[aby]\$10\$.{53}$/);
    assert.notEqual(hashA, hashB);
  });

  it('hashPassword báo lỗi khi mật khẩu rỗng hoặc saltRounds không hợp lệ', async () => {
    await assert.rejects(() => hashPassword(''), /không được để trống/i);
    await assert.rejects(() => hashPassword(SEED_TEST_PASSWORD, 3), /Số vòng salt/i);
    await assert.rejects(() => hashPassword(SEED_TEST_PASSWORD, 32), /Số vòng salt/i);
  });

  it('verifyPassword trả true khi đúng mật khẩu và false khi sai hoặc rỗng', async () => {
    const hash = await hashPassword(SEED_TEST_PASSWORD);

    assert.equal(await verifyPassword(SEED_TEST_PASSWORD, hash), true);
    assert.equal(await verifyPassword('SaiMatKhau', hash), false);
    assert.equal(await verifyPassword('', hash), false);
    assert.equal(await verifyPassword(SEED_TEST_PASSWORD, ''), false);
  });

  it('5 tài khoản seed trong 02_seed.sql khớp với mật khẩu test', async () => {
    const seedPath = path.resolve(__dirname, '../../../../database/init/02_seed.sql');
    const sql = fs.readFileSync(seedPath, 'utf8');

    const rowRegex = /\('([0-9a-f-]+)',\s*'([^']+)',\s*'(\$2[aby]\$\d{2}\$[^']+)',\s*'[^']+',\s*'[^']+',\s*(TRUE|FALSE)\)/gi;
    const seedUsers = new Map<string, { hash: string; isActive: boolean }>();

    for (const match of sql.matchAll(rowRegex)) {
      seedUsers.set(match[2], {
        hash: match[3],
        isActive: match[4].toUpperCase() === 'TRUE',
      });
    }

    for (const username of EXPECTED_SEED_ACCOUNTS) {
      const entry = seedUsers.get(username);
      assert.ok(entry, `Thiếu tài khoản seed: ${username}`);
      assert.equal(
        await verifyPassword(SEED_TEST_PASSWORD, entry.hash),
        true,
        `Hash của tài khoản ${username} không khớp mật khẩu test`,
      );
      assert.equal(
        await verifyPassword('WrongPassword!1', entry.hash),
        false,
        `Hash của tài khoản ${username} không nên khớp mật khẩu sai`,
      );
    }
  });
});
