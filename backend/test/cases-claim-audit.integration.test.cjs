const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

// This suite intentionally injects constraint failures. Never use on shared data.
assert.equal(process.env.DB_NAME, 'g13_096_test');
assert.equal(process.env.DB_USER, 'g13_096_test_user');
const BASE = 'http://127.0.0.1:5000/api';
const pool = new Pool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME, connectionTimeoutMillis: 5000, query_timeout: 10000,
});
const CONTENT = 'Tự nhận hồ sơ vụ việc';
const PASSWORD = process.env.TEST_PASSWORD || 'Test@1234';
let intake, officer;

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
  return { token: res.body.access_token, id: res.body.user.id, username };
}
async function createCase(label) {
  const res = await api('POST', '/cases', intake.token, {
    title: 'QA G13-096 ' + label + ' ' + randomUUID(),
    location: 'QA isolated',
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.assignee_id, null);
  return res.body;
}
const claim = key => api('POST', '/cases/' + encodeURIComponent(key) + '/claim', officer.token);

async function state(id) {
  const [record, activity, audit] = await Promise.all([
    pool.query('SELECT assignee_id, status FROM cases WHERE id = $1', [id]),
    pool.query('SELECT actor_id, old_status, new_status, created_at FROM case_activities WHERE case_id = $1 AND content = $2', [id, CONTENT]),
    pool.query("SELECT user_id, username, action, result, ip_address, created_at FROM audit_logs WHERE case_id = $1 AND action = 'ASSIGN'", [id]),
  ]);
  return { record: record.rows[0], act: activity.rows, logs: audit.rows };
}
function assertSuccess(s, transition = true, failures = 0) {
  assert.deepEqual(s.record, { assignee_id: officer.id, status: 'IN_PROGRESS' });
  assert.equal(s.act.length, 1);
  assert.equal(s.act[0].actor_id, officer.id);
  assert.equal(s.act[0].old_status, transition ? 'RECEIVED' : null);
  assert.equal(s.act[0].new_status, transition ? 'IN_PROGRESS' : null);
  assert.ok(s.act[0].created_at instanceof Date);
  const success = s.logs.filter(x => x.result === 'SUCCESS');
  assert.equal(success.length, 1);
  assert.equal(success[0].user_id, officer.id);
  assert.equal(success[0].username, officer.username);
  assert.equal(success[0].action, 'ASSIGN');
  assert.ok(success[0].ip_address);
  assert.ok(success[0].created_at instanceof Date);
  assert.equal(s.logs.filter(x => x.result === 'FAILED').length, failures);
}
before(async () => {
  const identity = await pool.query('SELECT current_database() AS db, current_user AS usr');
  assert.deepEqual(identity.rows[0], { db: 'g13_096_test', usr: 'g13_096_test_user' });
  intake = await login('tiepnhan01');
  officer = await login('xuly01');
});
after(async () => pool.end());

test('CA-01 Claim by UUID writes one activity and one ASSIGN SUCCESS', async () => {
  const item = await createCase('UUID');
  assert.equal((await claim(item.id)).status, 200);
  assertSuccess(await state(item.id));
});

test('CA-02 Claim by code then retry: no duplicate success', async () => {
  const item = await createCase('CODE');
  assert.equal((await claim(item.code)).status, 200);
  assert.equal((await claim(item.id)).status, 409);
  assertSuccess(await state(item.id), true, 1);
});

test('CA-03 Already IN_PROGRESS but unassigned: no fake status transition', async () => {
  const item = await createCase('IN_PROGRESS');
  await pool.query("UPDATE cases SET status = 'IN_PROGRESS' WHERE id = $1", [item.id]);
  assert.equal((await claim(item.id)).status, 200);
  assertSuccess(await state(item.id), false);
});

// The temporary CHECK constraint only rejects the new row for this exact QA case.
// DDL is removed in finally; database remains isolated even if the process is killed.
async function verifyRollback(table, label) {
  const item = await createCase(label);
  assert.match(item.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  assert.ok(['case_activities', 'audit_logs'].includes(table));
  const before = await pool.query('SELECT updated_at FROM cases WHERE id = $1', [item.id]);
  const key = 'g13096_block_' + randomUUID().replace(/-/g, '');
  const condition = table === 'case_activities'
    ? "content IS DISTINCT FROM 'Tự nhận hồ sơ vụ việc'"
    : "action <> 'ASSIGN' OR result <> 'SUCCESS'";
  await pool.query(`ALTER TABLE ${table} ADD CONSTRAINT ${key}
    CHECK (case_id IS DISTINCT FROM '${item.id}'::uuid OR (${condition})) NOT VALID`);
  try {
    assert.equal((await claim(item.id)).status, 500);
    const rolledBack = await state(item.id);
    assert.deepEqual(rolledBack.record, { assignee_id: null, status: 'RECEIVED' });
    assert.equal(rolledBack.act.length, 0);
    const after = await pool.query('SELECT updated_at FROM cases WHERE id = $1', [item.id]);
    assert.deepEqual(after.rows, before.rows);
    assert.equal(rolledBack.logs.filter(x => x.result === 'SUCCESS').length, 0);
    assert.equal(rolledBack.logs.filter(x => x.result === 'FAILED').length, 1);
  } finally {
    await pool.query(`ALTER TABLE ${table} DROP CONSTRAINT ${key}`);
  }
  assert.equal((await claim(item.id)).status, 200);
  assertSuccess(await state(item.id), true, 1);
  console.log(label + ': ROLLBACK AND RETRY PASS');
}
test('CA-04 Real PostgreSQL activity INSERT failure rolls back claim', async () => {
  await verifyRollback('case_activities', 'ACTIVITY');
});
test('CA-05 Real PostgreSQL audit SUCCESS INSERT failure rolls back both writes', async () => {
  await verifyRollback('audit_logs', 'AUDIT');
});

test('CA-06 Completed unassigned case is rejected without successful log', async () => {
  const item = await createCase('COMPLETED');
  await pool.query("UPDATE cases SET status = 'COMPLETED' WHERE id = $1", [item.id]);
  assert.equal((await claim(item.id)).status, 409);
  const s = await state(item.id);
  assert.deepEqual(s.record, { assignee_id: null, status: 'COMPLETED' });
  assert.equal(s.act.length, 0);
  assert.deepEqual(s.logs.map(log => log.result), ['FAILED']);
});

test('CA-07 Missing JWT and forbidden role do not mutate or write success', async () => {
  const item = await createCase('FORBIDDEN');
  const path = '/cases/' + item.id + '/claim';
  assert.equal((await api('POST', path)).status, 401);
  assert.equal((await api('POST', path, intake.token)).status, 403);
  const s = await state(item.id);
  assert.deepEqual(s.record, { assignee_id: null, status: 'RECEIVED' });
  assert.equal(s.act.length, 0);
  assert.equal(s.logs.filter(log => log.result === 'SUCCESS').length, 0);
});
