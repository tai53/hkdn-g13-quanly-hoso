/**
 * G13-086 – Kiểm tra tổng thể sau tích hợp: ma trận phân quyền của mọi API, cấu hình CORS/Swagger,
 * vòng đời tài khoản và hồi quy các lỗi đã sửa. Bổ sung cho integration-flow.test.cjs (luồng hồ sơ và nhật ký).
 *
 * Chạy trên backend ĐANG CHẠY với database đã nạp database/init (schema + seed):
 *   API_BASE_URL=http://localhost:5000/api npm run test:integration:system
 *
 * - CORS_ORIGIN mặc định http://localhost:5173, TEST_PASSWORD mặc định Test@1234 (mật khẩu seed).
 * - Mỗi lần chạy tạo một tài khoản st_<mã> và để lại ở trạng thái vô hiệu hóa: chỉ chạy trên môi trường kiểm thử.
 */
const { test, before } = require('node:test');
const assert = require('node:assert/strict');

const BASE = (process.env.API_BASE_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';
const PASSWORD = process.env.TEST_PASSWORD || 'Test@1234';
const USERNAME = `st_${Date.now().toString(36)}`;
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const ROLES = ['tiepnhan01', 'xuly01', 'quanly01', 'admin'];

/**
 * Toàn bộ API của hệ thống. allowed: tài khoản seed được phép gọi; ok: mã trả về khi đủ quyền.
 * API ghi dữ liệu được gọi với body rỗng nên đủ quyền thì trả 400, không làm thay đổi dữ liệu.
 */
const ENDPOINTS = [
  { method: 'GET', path: '/health', isPublic: true, ok: 200 },
  { method: 'POST', path: '/auth/login', isPublic: true, ok: 400 },
  { method: 'GET', path: '/auth/me', allowed: ROLES, ok: 200 },
  { method: 'POST', path: '/auth/logout', allowed: ROLES, skipCall: true }, // integration-flow đã kiểm tra
  { method: 'GET', path: '/users', allowed: ['admin'], ok: 200 },
  { method: 'POST', path: '/users', allowed: ['admin'], ok: 400 },
  { method: 'GET', path: '/users/{id}', allowed: ['admin'], ok: 404 },
  { method: 'PATCH', path: '/users/{id}', allowed: ['admin'], ok: 404 },
  { method: 'PATCH', path: '/users/{id}/status', allowed: ['admin'], ok: 400 },
  { method: 'GET', path: '/roles', allowed: ['admin'], ok: 200 },
  { method: 'GET', path: '/cases', allowed: ['tiepnhan01', 'xuly01', 'quanly01'], ok: 200 },
  { method: 'POST', path: '/cases', allowed: ['tiepnhan01'], ok: 400 },
  { method: 'POST', path: '/cases/{id}/claim', allowed: ['xuly01'], ok: 404 },
  { method: 'POST', path: '/cases/{id}/activities', allowed: ['xuly01'], ok: 400 },
  { method: 'GET', path: '/cases/{id}', allowed: ['tiepnhan01', 'xuly01', 'quanly01'], ok: 404 },
  { method: 'GET', path: '/audit-logs', allowed: ['admin'], ok: 200 },
];

async function api(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(BASE + path.replace('{id}', MISSING_ID), {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // giữ nguyên chuỗi khi phản hồi không phải JSON
  }
  return { status: res.status, headers: res.headers, body: parsed };
}

const login = (username, password = PASSWORD) => api('POST', '/auth/login', { body: { username, password } });
const callEndpoint = ({ method, path }, token) => api(method, path, { token, body: method === 'GET' ? undefined : {} });

const tokens = {};
const ctx = {};

before(async () => {
  for (const username of ROLES) {
    const res = await login(username);
    assert.equal(res.status, 200, `Đăng nhập ${username} phải thành công: ${JSON.stringify(res.body)}`);
    tokens[username] = res.body.access_token;
  }
});

test('ST-01 Swagger liệt kê đúng danh sách API đang kiểm tra', async () => {
  const { status, body } = await api('GET', '/docs-json');
  assert.equal(status, 200);
  const actual = Object.entries(body.paths).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => `${method.toUpperCase()} ${path.replace(/^\/api/, '')}`),
  );
  const expected = ENDPOINTS.map(({ method, path }) => `${method} ${path}`);
  assert.deepEqual(actual.sort(), expected.sort(), 'Có API mới hoặc đã đổi: cập nhật ENDPOINTS');
});

test('ST-02 CORS chỉ cho phép origin của frontend', async () => {
  const headers = { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' };
  const res = await api('OPTIONS', '/cases', { headers });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
});

test('ST-03 Không có token: chỉ API công khai trả lời, còn lại 401', async () => {
  for (const endpoint of ENDPOINTS) {
    const { status } = await callEndpoint(endpoint);
    const expected = endpoint.isPublic ? endpoint.ok : 401;
    assert.equal(status, expected, `${endpoint.method} ${endpoint.path}: mong đợi ${expected}, nhận ${status}`);
  }
});

for (const username of ROLES) {
  test(`ST-04 Phân quyền ${username}: đủ quyền thì vào được, thiếu quyền trả 403`, async () => {
    for (const endpoint of ENDPOINTS.filter((item) => !item.isPublic && !item.skipCall)) {
      const { status } = await callEndpoint(endpoint, tokens[username]);
      const expected = endpoint.allowed.includes(username) ? endpoint.ok : 403;
      assert.equal(status, expected, `${endpoint.method} ${endpoint.path}: mong đợi ${expected}, nhận ${status}`);
    }
  });
}

test('ST-05 Tạo tài khoản, đăng nhập được với đúng vai trò; trùng username trả 409', async () => {
  const roles = await api('GET', '/roles', { token: tokens.admin });
  const role = roles.body.find((item) => item.code === 'INTAKE_OFFICER');
  assert.ok(role, 'Phải có vai trò INTAKE_OFFICER');
  const body = { username: USERNAME, password: 'KiemThu@086', full_name: 'Tài khoản kiểm thử G13-086', role_id: role.id };

  const created = await api('POST', '/users', { token: tokens.admin, body });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.password_hash, undefined);
  ctx.userId = created.body.id;

  assert.equal((await api('POST', '/users', { token: tokens.admin, body })).status, 409);

  const session = await login(USERNAME, body.password);
  assert.equal(session.status, 200);
  assert.deepEqual([...session.body.user.permissions].sort(), ['CASE_CREATE', 'CASE_VIEW']);
  ctx.userToken = session.body.access_token;
  assert.equal((await api('GET', '/cases', { token: ctx.userToken })).status, 200);
});

test('ST-06 Hồi quy BUG-SP06-001: PATCH /users/:id với null hoặc khoảng trắng trả 400, không trả 500', async () => {
  for (const body of [{ username: null }, { full_name: null }, { password: null }, { role_id: null }, { full_name: '  ' }]) {
    const res = await api('PATCH', `/users/${ctx.userId}`, { token: tokens.admin, body });
    assert.equal(res.status, 400, `${JSON.stringify(body)} phải trả 400, nhận ${res.status}`);
  }
  const user = await api('GET', `/users/${ctx.userId}`, { token: tokens.admin });
  assert.equal(user.body.username, USERNAME);
});

test('ST-07 Hồi quy G13-079: lỗi nhập liệu khi đăng nhập trả 400 bằng tiếng Việt', async () => {
  for (const body of [{ username: 'admin' }, { password: PASSWORD }, { username: '   ', password: PASSWORD }, {}]) {
    const res = await api('POST', '/auth/login', { body });
    assert.equal(res.status, 400);
    // Thông báo mặc định của class-validator luôn có "should" hoặc "must".
    assert.doesNotMatch(String(res.body.message), /\b(should|must)\b/);
  }
});

test('ST-08 Vô hiệu hóa tài khoản: token đang dùng bị chặn ngay và không đăng nhập lại được', async () => {
  const res = await api('PATCH', `/users/${ctx.userId}/status`, { token: tokens.admin, body: { is_active: false } });
  assert.equal(res.status, 200);
  assert.equal(res.body.is_active, false);
  assert.equal((await api('GET', '/cases', { token: ctx.userToken })).status, 401);
  assert.equal((await login(USERNAME, 'KiemThu@086')).status, 401);
});
