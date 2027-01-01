const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

// Intentionally injects constraint failures. Only run serially in dedicated local QA.
assert.equal(process.env.G13_096_FEEDBACK_QA, 'g13-096-feedback');
assert.equal(process.env.DB_NAME, 'g13_095_test');
assert.equal(process.env.DB_USER, 'g13_095_test_user');
assert.ok(['db', 'g13-096-feedback-db'].includes(process.env.DB_HOST));
assert.equal(Number(process.env.DB_PORT), 5432);

const BASE = 'http://127.0.0.1:5000/api';
const pool = new Pool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME, connectionTimeoutMillis: 5000, query_timeout: 10000,
});
const CONTENT = 'Nhận xử lý hồ sơ vụ việc';
const PASSWORD = process.env.TEST_PASSWORD || 'Test@1234';
let intake, officer, admin;

async function api(method, path, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, body: data };
}

async function login(username) {
  const res = await api('POST', '/auth/login', null, { username, password: PASSWORD });
  assert.equal(res.status, 200);
  assert.ok(res.body.access_token);
  return { token: res.body.access_token, id: res.body.user.id, username };
}

async function createCase(label) {
  const res = await api('POST', '/cases', intake.token, {
    title: 'QA G13-096 FEEDBACK ' + label + ' ' + randomUUID(),
    location: 'QA isolated',
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.assignee_id, null);
  assert.equal(res.body.status, 'RECEIVED');
  assert.equal(res.body.created_by, intake.id);
  return res.body;
}

const claim = key => api('POST', '/cases/' + encodeURIComponent(key) + '/claim', officer.token);

async function state(id) {
  const [record, activity, audit] = await Promise.all([
    pool.query('SELECT id, created_by, assignee_id, status, updated_at FROM cases WHERE id = $1', [id]),
    pool.query('SELECT id, actor_id, content, old_status, new_status, created_at FROM case_activities WHERE case_id = $1 ORDER BY id', [id]),
    pool.query('SELECT id, user_id, username, action, result, ip_address, created_at FROM audit_logs WHERE case_id = $1 ORDER BY id', [id]),
  ]);
  assert.equal(record.rows.length, 1, 'API and DB must use the same QA data');
  return { record: record.rows[0], activities: activity.rows, logs: audit.rows };
}

function assertInitial(s) {
  assert.equal(s.record.created_by, intake.id);
  assert.equal(s.record.assignee_id, null);
  assert.equal(s.record.status, 'RECEIVED');
  assert.equal(s.activities.length, 1);
  assert.equal(s.activities[0].new_status, 'RECEIVED');
  assert.equal(s.logs.length, 1);
  assert.equal(s.logs[0].action, 'CREATE');
  assert.equal(s.logs[0].result, 'SUCCESS');
}

function assertSuccess(s, before) {
  assert.equal(s.record.assignee_id, officer.id);
  assert.equal(s.record.status, 'IN_PROGRESS');
  assert.equal(s.record.created_by, before.record.created_by);
  assert.equal(s.activities.length, 2);
  assert.deepEqual(s.activities.filter(a => a.id === before.activities[0].id), before.activities);
  const activities = s.activities.filter(a => a.content === CONTENT);
  assert.equal(activities.length, 1);
  assert.equal(activities[0].actor_id, officer.id);
  assert.equal(activities[0].old_status, 'RECEIVED');
  assert.equal(activities[0].new_status, 'IN_PROGRESS');
  assert.ok(activities[0].created_at instanceof Date);

  // Exactly one additional audit, never a duplicated CREATE/UPDATE or failed ASSIGN.
  assert.equal(s.logs.length, 2);
  assert.deepEqual(s.logs.filter(a => a.id === before.logs[0].id), before.logs);
  const logs = s.logs.filter(a => a.action === 'ASSIGN');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].user_id, officer.id);
  assert.equal(logs[0].username, officer.username);
  assert.equal(logs[0].result, 'SUCCESS');
  assert.ok(logs[0].ip_address);
  assert.ok(logs[0].created_at instanceof Date);
  assert.equal(logs[0].created_at.getTime(), activities[0].created_at.getTime());
  assert.equal(logs[0].created_at.getTime(), s.record.updated_at.getTime());
}

before(async () => {
  const identity = await pool.query('SELECT current_database() AS db, current_user AS usr');
  assert.deepEqual(identity.rows[0], { db: 'g13_095_test', usr: 'g13_095_test_user' });
  intake = await login('tiepnhan01');
  officer = await login('xuly01');
  admin = await login('admin');
});
after(async () => pool.end());

test('CA-01 Claim by UUID writes one activity and one ASSIGN SUCCESS, queryable via API', async () => {
  const item = await createCase('UUID');
  const initial = await state(item.id);
  assertInitial(initial);
  assert.equal((await claim(item.id)).status, 200);
  assertSuccess(await state(item.id), initial);
  const audit = await api('GET', '/audit-logs?case_id=' + item.id + '&action=ASSIGN', admin.token);
  assert.equal(audit.status, 200);
  assert.equal(audit.body.total, 1);
  assert.equal(audit.body.items[0].user_id, officer.id);
  assert.equal(audit.body.items[0].case_id, item.id);
  assert.equal(audit.body.items[0].action, 'ASSIGN');
  assert.equal(audit.body.items[0].result, 'SUCCESS');
  console.log('CASE=' + item.code + ' ACTIVITY=1 ASSIGN_SUCCESS=1 AUDIT_FILTER=PASS');
});

test('CA-02 Claim by code then retry by UUID: no duplicate or mutation', async () => {
  const item = await createCase('CODE');
  const initial = await state(item.id);
  assertInitial(initial);
  assert.equal((await claim(item.code)).status, 200);
  const success = await state(item.id);
  assertSuccess(success, initial);
  assert.equal((await claim(item.id)).status, 409);
  assert.deepEqual(await state(item.id), success);
});

async function verifyInvalidStatus(status) {
  const item = await createCase(status);
  const transition = await api('POST', '/cases/' + item.id + '/activities', officer.token, {
    content: 'QA G13-096: transition before claim', new_status: status,
  });
  assert.equal(transition.status, 201);
  const initial = await state(item.id);
  assert.equal(initial.record.assignee_id, null);
  assert.equal(initial.record.status, status);
  assert.equal(initial.activities.filter(x => x.content === CONTENT).length, 0);
  assert.equal(initial.logs.filter(x => x.action === 'ASSIGN').length, 0);
  for (const key of [item.id, item.code]) {
    assert.equal((await claim(key)).status, 409);
  }
  assert.deepEqual(await state(item.id), initial);
  console.log('CASE=' + item.code + ' STATUS=' + status + ' HTTP_409=PASS NO_NEW_ACTIVITY_OR_AUDIT=PASS');
}

test('CA-03 Unassigned IN_PROGRESS is rejected without activity or audit', async () => {
  await verifyInvalidStatus('IN_PROGRESS');
});

test('CA-04 Unassigned COMPLETED is rejected without activity or audit', async () => {
  await verifyInvalidStatus('COMPLETED');
});

// CHECK only rejects the new row for this exact isolated QA case.
// Always remove in finally; unique constraint names allow reruns.
async function verifyRollback(table, label) {
  const item = await createCase(label);
  assert.match(item.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  assert.ok(['case_activities', 'audit_logs'].includes(table));
  const initial = await state(item.id);
  assertInitial(initial);
  const key = 'g13096_feedback_block_' + randomUUID().replace(/-/g, '');
  const condition = table === 'case_activities'
    ? "content IS DISTINCT FROM 'Nhận xử lý hồ sơ vụ việc'"
    : "action <> 'ASSIGN'";
  await pool.query(`ALTER TABLE ${table} ADD CONSTRAINT ${key}
    CHECK (case_id IS DISTINCT FROM '${item.id}'::uuid OR (${condition})) NOT VALID`);
  try {
    assert.equal((await claim(item.id)).status, 500);
    assert.deepEqual(await state(item.id), initial);
  } finally {
    await pool.query(`ALTER TABLE ${table} DROP CONSTRAINT ${key}`);
  }
  assert.equal((await claim(item.id)).status, 200);
  assertSuccess(await state(item.id), initial);
  console.log('CASE=' + item.code + ' ' + label + ': ROLLBACK AND RETRY PASS');
}

test('CA-05 PostgreSQL activity INSERT failure rolls back claim', async () => {
  await verifyRollback('case_activities', 'ACTIVITY');
});

test('CA-06 PostgreSQL audit INSERT failure rolls back case and activity', async () => {
  await verifyRollback('audit_logs', 'AUDIT');
});

test('CA-07 Missing JWT and forbidden role cause no mutation or logging', async () => {
  const item = await createCase('FORBIDDEN');
  const initial = await state(item.id);
  assertInitial(initial);
  const path = '/cases/' + item.id + '/claim';
  assert.equal((await api('POST', path)).status, 401);
  assert.equal((await api('POST', path, intake.token)).status, 403);
  assert.deepEqual(await state(item.id), initial);
});

test('CA-08 Missing case returns 404 without any ASSIGN audit for the actor', async () => {
  const count = () => pool.query("SELECT COUNT(*)::int AS count FROM audit_logs WHERE user_id = $1 AND action = 'ASSIGN'", [officer.id]);
  const initial = await count();
  assert.equal((await claim(randomUUID())).status, 404);
  assert.deepEqual((await count()).rows, initial.rows);
});
