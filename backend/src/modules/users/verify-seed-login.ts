import { Pool, QueryResultRow } from 'pg';
import { env } from '../../config/env';
import { verifyPassword } from './password.util';

interface SeedUserRow extends QueryResultRow {
  id: string;
  username: string;
  password_hash: string;
  full_name: string;
  is_active: boolean;
  role_code: string;
}

interface LoginCheckAccount {
  username: string;
  expectActive: boolean;
}

const DEFAULT_TEST_PASSWORD = 'Test@1234';
const SEED_ACCOUNTS: LoginCheckAccount[] = [
  { username: 'tiepnhan01', expectActive: true },
  { username: 'xuly01', expectActive: true },
  { username: 'quanly01', expectActive: true },
  { username: 'admin', expectActive: true },
  { username: 'xuly_cu', expectActive: false },
];

async function simulateLogin(
  pool: Pool,
  username: string,
  plainPassword: string,
): Promise<{ ok: boolean; reason: string; roleCode?: string; isActive?: boolean }> {
  const { rows } = await pool.query<SeedUserRow>(
    `SELECT u.id, u.username, u.password_hash, u.full_name, u.is_active, r.code AS role_code
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.username = $1`,
    [username],
  );

  const user = rows[0];
  if (!user) {
    return { ok: false, reason: 'Không tìm thấy tài khoản trong DB' };
  }

  const passwordMatched = await verifyPassword(plainPassword, user.password_hash);
  if (!passwordMatched) {
    return { ok: false, reason: 'Sai mật khẩu', roleCode: user.role_code, isActive: user.is_active };
  }

  if (!user.is_active) {
    return {
      ok: false,
      reason: 'Mật khẩu khớp nhưng tài khoản đang bị khóa (is_active = false)',
      roleCode: user.role_code,
      isActive: user.is_active,
    };
  }

  return {
    ok: true,
    reason: 'Đăng nhập hợp lệ',
    roleCode: user.role_code,
    isActive: user.is_active,
  };
}

async function main(): Promise<void> {
  const [, , argUsername, argPassword] = process.argv;
  const pool = new Pool({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.name,
  });

  try {
    if (argUsername) {
      const password = argPassword ?? DEFAULT_TEST_PASSWORD;
      const result = await simulateLogin(pool, argUsername, password);
      console.log(`[LOGIN-CHECK] ${argUsername}: ${result.ok ? 'PASS' : 'FAIL'} — ${result.reason}`);
      if (!result.ok) {
        process.exitCode = 1;
      }
      return;
    }

    let hasError = false;
    for (const account of SEED_ACCOUNTS) {
      const result = await simulateLogin(pool, account.username, DEFAULT_TEST_PASSWORD);
      const passedExpectation = account.expectActive ? result.ok : result.isActive === false && result.reason.startsWith('Mật khẩu khớp');
      console.log(
        `[SEED-CHECK] ${account.username} (${result.roleCode ?? 'N/A'}): ${passedExpectation ? 'OK' : 'FAIL'} — ${result.reason}`,
      );
      if (!passedExpectation) {
        hasError = true;
      }
    }

    if (hasError) {
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

void main();
