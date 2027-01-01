/**
 * G13-075 – Kiểm thử tích hợp các module qua HTTP (Auth, Users, Cases, Audit Logs).
 *
 * Chạy trên backend ĐANG CHẠY với database đã nạp database/init (schema + seed):
 *   API_BASE_URL=http://localhost:5000/api npm run test:integration:flow
 *
 * - Mặc định API_BASE_URL = http://localhost:5000/api, mật khẩu seed TEST_PASSWORD = Test@1234.
 * - Kịch bản tạo thêm hồ sơ và nhật ký trong database: chỉ chạy trên môi trường phát triển/kiểm thử.
 * - Các bước chạy tuần tự, bước sau dùng kết quả (token, hồ sơ vừa tạo) của bước trước.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

const BASE = (process.env.API_BASE_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const PASSWORD = process.env.TEST_PASSWORD || 'Test@1234';
const CASE_CODE_REGEX = /^HS-\d{4}-\d{4,}$/;
const RUN_ID = Date.now().toString(36);
const CASE_ONE_ID = '44444444-4444-4444-4444-444444444401';
const CASE_TWO_ID = '44444444-4444-4444-4444-444444444402';
const INTAKE_ROLE_ID = '11111111-1111-1111-1111-111111111101';
const INACTIVE_OFFICER_ID = '33333333-3333-3333-3333-333333333305';

/** Gọi API, trả { status, body }; body là JSON nếu có. */
async function api(method, path, { token, body, query } = {}) {
  const url = new URL(BASE + path);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed };
}

async function login(username, password = PASSWORD) {
  return api('POST', '/auth/login', { body: { username, password } });
}

async function loginOk(username) {
  const res = await login(username);
  assert.equal(res.status, 200, `Đăng nhập ${username} phải thành công: ${JSON.stringify(res.body)}`);
  return res.body.access_token;
}

/** Trạng thái dùng chung giữa các bước. */
const ctx = {};

// ---------------------------------------------------------------- 1. Hệ thống & xác thực
test('IT-01 GET /health công khai, kết nối database', async () => {
  const res = await api('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.database, 'connected');
});

test('IT-02 Đăng nhập sai mật khẩu: 401, không trả token', async () => {
  const res = await login('tiepnhan01', `${PASSWORD}-sai-${RUN_ID}`);
  assert.equal(res.status, 401);
  assert.equal(res.body.access_token, undefined);
  assert.equal(typeof res.body.message, 'string');
});

test('IT-02a Đăng nhập bằng username chưa tồn tại vẫn ghi audit với username đã nhập', async () => {
  ctx.unknownUsername = `missing-${RUN_ID}`;
  const res = await login(ctx.unknownUsername);
  assert.equal(res.status, 401);
});

test('IT-03 Đăng nhập tài khoản đã vô hiệu hóa (xuly_cu): 401', async () => {
  const res = await login('xuly_cu');
  assert.equal(res.status, 401);
});

test('IT-04 Đăng nhập Cán bộ tiếp nhận: 200, có token và quyền đúng vai trò', async () => {
  const res = await login('tiepnhan01');
  assert.equal(res.status, 200);
  assert.equal(typeof res.body.access_token, 'string');
  assert.equal(res.body.user.username, 'tiepnhan01');
  assert.equal(res.body.user.role_code, 'INTAKE_OFFICER');
  assert.equal(res.body.user.password_hash, undefined, 'Không được trả password_hash');
  ctx.intakeToken = res.body.access_token;
  ctx.intakeUser = res.body.user;
});

test('IT-05 GET /auth/me: có token trả đúng người dùng; thiếu/sai token trả 401', async () => {
  const me = await api('GET', '/auth/me', { token: ctx.intakeToken });
  assert.equal(me.status, 200);
  assert.equal(me.body.id, ctx.intakeUser.id);
  assert.equal(me.body.username, 'tiepnhan01');
  assert.equal(me.body.password_hash, undefined);

  assert.equal((await api('GET', '/auth/me')).status, 401);
  assert.equal((await api('GET', '/auth/me', { token: `${ctx.intakeToken}x` })).status, 401);
});

// ---------------------------------------------------------------- 2. Bảo vệ API & phân quyền
test('IT-06 API Cases yêu cầu đăng nhập: thiếu token trả 401', async () => {
  assert.equal((await api('GET', '/cases')).status, 401);
  assert.equal((await api('POST', '/cases', { body: { title: 'x' } })).status, 401);
});

test('IT-07 Phân quyền: Cán bộ tiếp nhận không xem được nhật ký và danh sách tài khoản (403)', async () => {
  assert.equal((await api('GET', '/audit-logs', { token: ctx.intakeToken })).status, 403);
  assert.equal((await api('GET', '/users', { token: ctx.intakeToken })).status, 403);
});

// ---------------------------------------------------------------- 3. Tạo hồ sơ
test('IT-08 POST /cases: tạo hồ sơ có mã tự sinh và diễn biến RECEIVED của người tạo', async () => {
  const title = `[IT-${RUN_ID}] Kiểm thử tích hợp tạo hồ sơ`;
  const res = await api('POST', '/cases', {
    token: ctx.intakeToken,
    body: {
      title: `  ${title}  `,
      occurred_at: '2026-12-18T08:30:00+07:00',
      location: 'Phường Bến Nghé, Quận 1, TP.HCM',
      summary: 'Hồ sơ tạo bởi kịch bản kiểm thử tích hợp G13-075',
      created_by: '33333333-3333-3333-3333-333333333399',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.match(res.body.code, CASE_CODE_REGEX);
  assert.equal(res.body.title, title, 'title phải được trim');
  assert.equal(res.body.status, 'RECEIVED');
  assert.equal(res.body.assignee_id, null);
  assert.equal(res.body.created_by, ctx.intakeUser.id);
  assert.equal(res.body.activities.length, 1);
  assert.equal(res.body.activities[0].actor_id, ctx.intakeUser.id);
  assert.equal(res.body.activities[0].old_status, null);
  assert.equal(res.body.activities[0].new_status, 'RECEIVED');
  ctx.createdCase = res.body;
});

test('IT-09 POST /cases dữ liệu không hợp lệ: 400 (thiếu title, title rỗng, assignee_id sai)', async () => {
  const cases = [
    {},
    { title: '   ' },
    { title: 'Hợp lệ', assignee_id: 'khong-phai-uuid' },
    { title: 'Hợp lệ', occurred_at: '31/12/2026' },
  ];
  for (const body of cases) {
    const res = await api('POST', '/cases', { token: ctx.intakeToken, body });
    assert.equal(res.status, 400, `Body ${JSON.stringify(body)} phải trả 400, nhận ${res.status}`);
  }
});

test('IT-10 POST /cases với assignee_id không tồn tại: 400, không tạo hồ sơ', async () => {
  const before = await api('GET', '/cases', { token: ctx.intakeToken, query: { limit: 1 } });
  const res = await api('POST', '/cases', {
    token: ctx.intakeToken,
    body: { title: `[IT-${RUN_ID}] assignee không tồn tại`, assignee_id: '00000000-0000-4000-8000-000000000000' },
  });
  assert.equal(res.status, 400);
  const after = await api('GET', '/cases', { token: ctx.intakeToken, query: { limit: 1 } });
  assert.equal(after.body.total, before.body.total, 'Không được phát sinh hồ sơ khi lỗi');
});

test('IT-11 POST /cases bằng Cán bộ xử lý (không có CASE_CREATE): 403', async () => {
  const officer = await login('xuly01');
  assert.equal(officer.status, 200);
  ctx.officerToken = officer.body.access_token;
  ctx.officerUserId = officer.body.user.id;
  const res = await api('POST', '/cases', { token: ctx.officerToken, body: { title: `[IT-${RUN_ID}] không đủ quyền` } });
  assert.equal(res.status, 403);
});

// ---------------------------------------------------------------- 4. Tra cứu & chi tiết hồ sơ
test('IT-12 GET /cases: phân trang mặc định, mới nhất trước, hồ sơ vừa tạo đứng đầu', async () => {
  const res = await api('GET', '/cases', { token: ctx.intakeToken });
  assert.equal(res.status, 200);
  assert.equal(res.body.page, 1);
  assert.equal(res.body.limit, 10);
  assert.ok(res.body.total >= 1);
  assert.ok(res.body.items.length <= 10);
  assert.equal(res.body.items[0].id, ctx.createdCase.id);
  assert.ok('assignee_name' in res.body.items[0]);
});

test('IT-13 GET /cases lọc theo mã, từ khóa tiêu đề, trạng thái và khoảng ngày tiếp nhận', async () => {
  const byCode = await api('GET', '/cases', { token: ctx.intakeToken, query: { keyword: ctx.createdCase.code } });
  assert.equal(byCode.status, 200);
  assert.deepEqual(byCode.body.items.map((c) => c.id), [ctx.createdCase.id]);

  const byTitle = await api('GET', '/cases', { token: ctx.intakeToken, query: { keyword: `it-${RUN_ID}` } });
  assert.ok(byTitle.body.items.some((c) => c.id === ctx.createdCase.id), 'Tìm tiêu đề không phân biệt hoa thường');

  const today = new Date(ctx.createdCase.created_at).toISOString().slice(0, 10);
  const filtered = await api('GET', '/cases', {
    token: ctx.intakeToken,
    query: { keyword: ctx.createdCase.code, status: 'RECEIVED', from: today, to: today },
  });
  assert.equal(filtered.body.total, 1);

  const otherStatus = await api('GET', '/cases', {
    token: ctx.intakeToken,
    query: { keyword: ctx.createdCase.code, status: 'COMPLETED' },
  });
  assert.equal(otherStatus.body.total, 0);
});

test('IT-14 GET /cases query sai: 400 (status lạ, limit > 100, page < 1, from sau to)', async () => {
  const bad = [{ status: 'CLOSED' }, { limit: 101 }, { page: 0 }, { from: '2026-12-31', to: '2026-12-01' }];
  for (const query of bad) {
    const res = await api('GET', '/cases', { token: ctx.intakeToken, query });
    assert.equal(res.status, 400, `Query ${JSON.stringify(query)} phải trả 400, nhận ${res.status}`);
  }
});

test('IT-15 GET /cases/:id theo UUID và theo mã: đủ thông tin cơ bản và diễn biến', async () => {
  for (const key of [ctx.createdCase.id, ctx.createdCase.code]) {
    const res = await api('GET', `/cases/${encodeURIComponent(key)}`, { token: ctx.intakeToken });
    assert.equal(res.status, 200, `Xem chi tiết theo ${key}`);
    assert.equal(res.body.id, ctx.createdCase.id);
    assert.equal(res.body.code, ctx.createdCase.code);
    assert.equal(res.body.title, ctx.createdCase.title);
    assert.equal(res.body.location, 'Phường Bến Nghé, Quận 1, TP.HCM');
    assert.equal(res.body.activities.length, 1);
    assert.equal(res.body.activities[0].new_status, 'RECEIVED');
    assert.equal(res.body.activities[0].actor_name, ctx.intakeUser.full_name);
    assert.equal(res.body.created_by, ctx.intakeUser.id);
    assert.equal(res.body.created_by_name, ctx.intakeUser.full_name);
    assert.ok(Array.isArray(res.body.attachments));
    assert.ok(Array.isArray(res.body.subjects));
    assert.ok(Array.isArray(res.body.vehicles));
  }
});

test('IT-16 GET /cases/:id không tồn tại: 404 với thông báo cố định', async () => {
  const missingCode = 'HS-1900-9999';
  const res = await api('GET', `/cases/${missingCode}`, { token: ctx.intakeToken });
  assert.equal(res.status, 404);
  assert.equal(res.body.message, 'Không tìm thấy hồ sơ vụ việc');
  assert.equal(res.body.message.includes(missingCode), false);
});

test('IT-17 Cán bộ xử lý (có CASE_VIEW) xem được hồ sơ do Cán bộ tiếp nhận tạo', async () => {
  const res = await api('GET', `/cases/${ctx.createdCase.id}`, { token: ctx.officerToken });
  assert.equal(res.status, 200);
});

test('IT-17a INTAKE_OFFICER xem hồ sơ do mình tạo kể cả khi đã được CASE_OFFICER nhận', async () => {
  const res = await api('GET', `/cases/${CASE_ONE_ID}`, { token: ctx.intakeToken });
  assert.equal(res.status, 200);
  assert.equal(res.body.created_by, ctx.intakeUser.id);
  assert.equal(res.body.assignee_id, ctx.officerUserId);
});

test('IT-17b CASE_OFFICER xem đúng scope: hồ sơ của mình/unassigned được phép, hồ sơ officer khác bị 403', async () => {
  assert.equal((await api('GET', `/cases/${CASE_ONE_ID}`, { token: ctx.officerToken })).status, 200);
  assert.equal((await api('GET', `/cases/${CASE_TWO_ID}`, { token: ctx.officerToken })).status, 200);

  const otherOfficerCase = await api('POST', '/cases', {
    token: ctx.intakeToken,
    body: {
      title: `[IT-${RUN_ID}] hồ sơ giao cho officer khác`,
      assignee_id: INACTIVE_OFFICER_ID,
    },
  });
  assert.equal(otherOfficerCase.status, 201, JSON.stringify(otherOfficerCase.body));
  ctx.otherOfficerCase = otherOfficerCase.body;

  assert.equal(
    (await api('GET', `/cases/${ctx.otherOfficerCase.id}`, { token: ctx.officerToken })).status,
    403,
  );

  const outOfScopeActivity = await api('POST', `/cases/${ctx.otherOfficerCase.id}/activities`, {
    token: ctx.officerToken,
    body: { content: 'Không được ghi diễn biến ngoài phạm vi' },
  });
  assert.equal(outOfScopeActivity.status, 404);

  const list = await api('GET', '/cases', {
    token: ctx.officerToken,
    query: { status: 'RECEIVED', limit: 100 },
  });
  assert.equal(list.status, 200);
  assert.equal(list.body.total, list.body.items.length);
  assert.ok(list.body.items.every((c) =>
    c.assignee_id === null || c.assignee_id === ctx.officerUserId,
  ));

  const paged = await api('GET', '/cases', {
    token: ctx.officerToken,
    query: { status: 'RECEIVED', page: 1, limit: 1 },
  });
  assert.equal(paged.status, 200);
  assert.equal(paged.body.page, 1);
  assert.equal(paged.body.limit, 1);
  assert.equal(paged.body.items.length, 1);
  assert.ok(paged.body.total >= 1);
});

test('IT-17c CASE_MANAGER xem hồ sơ giao cho CASE_OFFICER, không xem hồ sơ chưa nhận', async () => {
  const manager = await login('quanly01');
  assert.equal(manager.status, 200);
  ctx.managerToken = manager.body.access_token;

  assert.equal((await api('GET', `/cases/${CASE_ONE_ID}`, { token: ctx.managerToken })).status, 200);
  assert.equal((await api('GET', `/cases/${CASE_TWO_ID}`, { token: ctx.managerToken })).status, 403);

  const list = await api('GET', '/cases', {
    token: ctx.managerToken,
    query: { limit: 100 },
  });
  assert.equal(list.status, 200);
  assert.equal(list.body.total, list.body.items.length);
  assert.ok(list.body.items.every((c) => c.assignee_id !== null));
  assert.ok(list.body.items.some((c) => c.id === CASE_ONE_ID));
  assert.ok(!list.body.items.some((c) => c.id === CASE_TWO_ID));
});

test('IT-17d SYSTEM_ADMIN giữ nguyên hành vi: seed hiện không có CASE_VIEW nên 403', async () => {
  const admin = await login('admin');
  assert.equal(admin.status, 200);
  assert.equal((await api('GET', '/cases', { token: admin.body.access_token })).status, 403);
});

// ---------------------------------------------------------------- 5. Nhật ký truy cập
test('IT-18 Quản trị hệ thống tra cứu nhật ký theo hồ sơ: có CREATE và VIEW, mới nhất trước', async () => {
  ctx.adminToken = await loginOk('admin');
  const res = await api('GET', '/audit-logs', {
    token: ctx.adminToken,
    query: { case_id: ctx.createdCase.id, limit: 100 },
  });
  assert.equal(res.status, 200);
  const items = res.body.items;
  const create = items.filter((l) => l.action === 'CREATE' && l.result === 'SUCCESS');
  assert.equal(create.length, 1, 'Đúng một bản ghi CREATE SUCCESS cho hồ sơ vừa tạo');
  assert.equal(create[0].user_id, ctx.intakeUser.id);
  assert.equal(create[0].case_code, ctx.createdCase.code);

  const views = items.filter((l) => l.action === 'VIEW' && l.result === 'SUCCESS');
  assert.ok(views.length >= 3, `Có ít nhất 3 lần VIEW (2 của IT-15, 1 của IT-17), nhận ${views.length}`);
  assert.ok(views.some((l) => l.username === 'xuly01'));

  const times = items.map((l) => new Date(l.created_at).getTime());
  assert.deepEqual(times, [...times].sort((a, b) => b - a), 'Nhật ký mới nhất phải đứng trước');
});

test('IT-18a INTAKE_OFFICER không xem hồ sơ do INTAKE_OFFICER khác tạo', async () => {
  const username = `tiepnhan_khac_${RUN_ID}`;
  const createdUser = await api('POST', '/users', {
    token: ctx.adminToken,
    body: {
      username,
      password: 'Test@1234',
      full_name: 'Cán bộ tiếp nhận khác',
      role_id: INTAKE_ROLE_ID,
      is_active: true,
    },
  });
  assert.equal(createdUser.status, 201, JSON.stringify(createdUser.body));

  const otherIntake = await login(username);
  assert.equal(otherIntake.status, 200);

  const createdCase = await api('POST', '/cases', {
    token: otherIntake.body.access_token,
    body: {
      title: `[IT-${RUN_ID}] hồ sơ của intake khác`,
      location: 'Hồ sơ kiểm thử scope',
    },
  });
  assert.equal(createdCase.status, 201, JSON.stringify(createdCase.body));
  assert.equal(createdCase.body.created_by, createdUser.body.id);

  assert.equal(
    (await api('GET', `/cases/${createdCase.body.id}`, { token: ctx.intakeToken })).status,
    403,
  );

  const list = await api('GET', '/cases', {
    token: ctx.intakeToken,
    query: { limit: 100 },
  });
  assert.equal(list.status, 200);
  assert.ok(!list.body.items.some((c) => c.id === createdCase.body.id));
  assert.equal(list.body.total, list.body.items.length);
});

test('IT-19 Nhật ký ghi nhận đăng nhập thất bại và thành công của tiepnhan01', async () => {
  const failed = await api('GET', '/audit-logs', {
    token: ctx.adminToken,
    query: { account: 'tiepnhan01', action: 'LOGIN', result: 'FAILED', limit: 5 },
  });
  assert.equal(failed.status, 200);
  assert.ok(failed.body.total >= 1);
  assert.ok(failed.body.items.every((l) => l.action === 'LOGIN' && l.result === 'FAILED'));

  const success = await api('GET', '/audit-logs', {
    token: ctx.adminToken,
    query: { user_id: ctx.intakeUser.id, action: 'LOGIN', result: 'SUCCESS', limit: 5 },
  });
  assert.ok(success.body.total >= 1);

  const unknown = await api('GET', '/audit-logs', {
    token: ctx.adminToken,
    query: { account: ctx.unknownUsername, action: 'LOGIN', result: 'FAILED', limit: 5 },
  });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.items[0].user_id, null);
  assert.equal(unknown.body.items[0].username, ctx.unknownUsername);
  assert.equal(unknown.body.items[0].case_id, null);
  assert.equal(typeof unknown.body.items[0].created_at, 'string');
});

test('IT-20 Nhật ký ghi VIEW FAILED khi xem hồ sơ không tồn tại', async () => {
  const res = await api('GET', '/audit-logs', {
    token: ctx.adminToken,
    query: { user_id: ctx.intakeUser.id, action: 'VIEW', result: 'FAILED', limit: 5 },
  });
  assert.equal(res.status, 200);
  assert.ok(res.body.total >= 1);
  assert.equal(res.body.items[0].case_id, null);
});

test('IT-21 GET /audit-logs query sai: 400', async () => {
  for (const query of [{ action: 'DELETE' }, { result: 'OK' }, { case_id: 'abc' }, { limit: 101 }]) {
    const res = await api('GET', '/audit-logs', { token: ctx.adminToken, query });
    assert.equal(res.status, 400, `Query ${JSON.stringify(query)} phải trả 400, nhận ${res.status}`);
  }
});

// ---------------------------------------------------------------- 6. Đăng xuất
test('IT-22 POST /auth/logout: 200 và ghi nhật ký LOGOUT', async () => {
  const res = await api('POST', '/auth/logout', { token: ctx.intakeToken });
  assert.equal(res.status, 200);

  const logs = await api('GET', '/audit-logs', {
    token: ctx.adminToken,
    query: { user_id: ctx.intakeUser.id, action: 'LOGOUT', limit: 1 },
  });
  assert.equal(logs.body.items[0]?.action, 'LOGOUT');
  assert.equal(logs.body.items[0]?.username, ctx.intakeUser.username);
  assert.equal(logs.body.items[0]?.case_id, null);
  assert.equal(logs.body.items[0]?.result, 'SUCCESS');
});

test('IT-23 Token đã đăng xuất bị thu hồi: gọi API nào cũng trả 401 (G13-078)', async () => {
  for (const [method, path] of [
    ['GET', '/auth/me'],
    ['GET', '/cases'],
    ['POST', '/auth/logout'],
  ]) {
    const res = await api(method, path, { token: ctx.intakeToken });
    assert.equal(res.status, 401, `${method} ${path} phải trả 401, nhận ${res.status}`);
    assert.equal(res.body.message, 'Phiên đăng nhập đã kết thúc, vui lòng đăng nhập lại');
  }
});

test('IT-24 Đăng xuất một phiên không ảnh hưởng phiên khác của cùng tài khoản (G13-078)', async () => {
  // Hai lần đăng nhập liên tiếp, có thể trong cùng một giây: token vẫn phải khác nhau.
  const [first, second] = [await loginOk('tiepnhan01'), await loginOk('tiepnhan01')];
  assert.notEqual(first, second);

  assert.equal((await api('POST', '/auth/logout', { token: first })).status, 200);
  assert.equal((await api('GET', '/auth/me', { token: first })).status, 401);
  assert.equal((await api('GET', '/auth/me', { token: second })).status, 200);
});
