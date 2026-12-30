const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const BASE = 'http://127.0.0.1:5000/api';
const PASSWORD = process.env.TEST_PASSWORD || 'Test@1234';

const expectedQa = process.env.G13_094_QA;

if (
  !['g13_094_test', 'g13_095_test'].includes(expectedQa) ||
  process.env.DB_NAME !== expectedQa
) {
  throw new Error('This test must run in an approved claim QA environment.');
}

const sessions = {};
let officer2;
let caseItem;
let caseByCode;

async function request(method, path, token, body) {
  const headers = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();

  let data;

  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  return { status: response.status, body: data };
}

async function login(username, password = PASSWORD) {
  const res = await request('POST', '/auth/login', null, {
    username,
    password,
  });

  assert.equal(res.status, 200);
  assert.ok(res.body.access_token);

  return res.body;
}

async function createCase(label) {
  const res = await request(
    'POST',
    '/cases',
    sessions.intake.access_token,
    {
      title: `QA G13-094 ${label} ${Date.now()}`,
      location: 'Khu vuc kiem thu G13-094',
      summary: 'Du lieu kiem thu API claim',
    },
  );

  assert.equal(res.status, 201);
  assert.ok(res.body.id);
  assert.equal(res.body.assignee_id, null);

  return res.body;
}

function claim(id, token, body) {
  return request(
    'POST',
    `/cases/${encodeURIComponent(id)}/claim`,
    token,
    body,
  );
}

before(async () => {
  const health = await request('GET', '/health');

  assert.equal(health.status, 200);
  assert.equal(health.body.database, 'connected');

  sessions.intake = await login('tiepnhan01');
  sessions.officer = await login('xuly01');
  sessions.manager = await login('quanly01');
  sessions.admin = await login('admin');

  const roles = await request(
    'GET',
    '/roles',
    sessions.admin.access_token,
  );

  assert.equal(roles.status, 200);

  const officerRole = roles.body.find(
    role => role.code === 'CASE_OFFICER',
  );

  assert.ok(officerRole);

  const username = `qa094_${Date.now().toString(36)}`;
  const password = `Qa094@${randomUUID().slice(0, 12)}`;

  const created = await request(
    'POST',
    '/users',
    sessions.admin.access_token,
    {
      username,
      password,
      full_name: 'QA G13-094 Officer 2',
      role_id: officerRole.id,
    },
  );

  assert.equal(created.status, 201);

  officer2 = created.body;

  sessions.officer2 = await login(username, password);

  caseItem = await createCase('UUID');
  caseByCode = await createCase('CODE');
});

after(async () => {
  if (officer2 && sessions.admin) {
    const result = await request(
      'PATCH',
      `/users/${officer2.id}/status`,
      sessions.admin.access_token,
      { is_active: false },
    );

    assert.equal(result.status, 200);
  }
});

test('CL-01 Missing JWT returns 401', async () => {
  const res = await claim(caseItem.id);
  assert.equal(res.status, 401);
});

test('CL-02 Invalid JWT returns 401', async () => {
  const res = await claim(caseItem.id, 'invalid-token');
  assert.equal(res.status, 401);
});

test('CL-03 Intake Officer returns 403', async () => {
  const res = await claim(
    caseItem.id,
    sessions.intake.access_token,
  );

  assert.equal(res.status, 403);
});

test('CL-04 Case Manager returns 403', async () => {
  const res = await claim(
    caseItem.id,
    sessions.manager.access_token,
  );

  assert.equal(res.status, 403);
});

test('CL-05 System Admin returns 403', async () => {
  const res = await claim(
    caseItem.id,
    sessions.admin.access_token,
  );

  assert.equal(res.status, 403);
});

test('CL-06 Rejected claims do not mutate case', async () => {
  const res = await request(
    'GET',
    `/cases/${caseItem.id}`,
    sessions.officer.access_token,
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.assignee_id, null);
  assert.equal(res.body.status, 'RECEIVED');
});

test('CL-07 Case Officer claims case successfully', async () => {
  const res = await claim(
    caseItem.id,
    sessions.officer.access_token,
    { assignee_id: officer2.id },
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.id, caseItem.id);

  // The actor must come from JWT, not request body.
  assert.equal(res.body.assignee_id, sessions.officer.user.id);
  assert.notEqual(res.body.assignee_id, officer2.id);
  assert.equal(res.body.status, 'IN_PROGRESS');
});

test('CL-08 Claim is persisted correctly', async () => {
  const res = await request(
    'GET',
    `/cases/${caseItem.id}`,
    sessions.officer.access_token,
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.assignee_id, sessions.officer.user.id);
  assert.equal(res.body.status, 'IN_PROGRESS');
});

test('CL-09 Repeated claim returns 409', async () => {
  const res = await claim(
    caseItem.id,
    sessions.officer.access_token,
  );

  assert.equal(res.status, 409);
});

test('CL-10 Another officer cannot overwrite assignee', async () => {
  const res = await claim(
    caseItem.id,
    sessions.officer2.access_token,
  );

  assert.equal(res.status, 409);

  const detail = await request(
    'GET',
    `/cases/${caseItem.id}`,
    sessions.officer.access_token,
  );

  assert.equal(detail.status, 200);
  assert.equal(detail.body.assignee_id, sessions.officer.user.id);
});

test('CL-11 Nonexistent case returns 404', async () => {
  const res = await claim(
    randomUUID(),
    sessions.officer.access_token,
  );

  assert.equal(res.status, 404);
});

test('CL-12 Claim by case code succeeds', async () => {
  const res = await claim(
    caseByCode.code,
    sessions.officer2.access_token,
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.id, caseByCode.id);
  assert.equal(res.body.assignee_id, officer2.id);
  assert.equal(res.body.status, 'IN_PROGRESS');
});

async function assertUnassignedStatusCannotBeClaimed(status) {
  const item = await createCase(`HOTFIX ${status}`);
  const token = sessions.officer.access_token;
  const path = `/cases/${item.id}`;

  // Use the existing activity API to create a real, unassigned non-RECEIVED case.
  const transition = await request('POST', `${path}/activities`, token, {
    content: 'QA G13-094: change status before claim',
    new_status: status,
  });
  assert.equal(transition.status, 201, 'Fixture status transition must succeed');
  assert.equal(transition.body.new_status, status);

  const before = await request('GET', path, token);
  assert.equal(before.status, 200);
  assert.equal(before.body.status, status);
  assert.equal(before.body.assignee_id, null);
  assert.ok(before.body.updated_at);
  assert.ok(Array.isArray(before.body.activities));

  for (const key of [item.id, item.code]) {
    const res = await claim(key, token);
    assert.equal(res.status, 409, `Unassigned ${status} case must reject claim (${key})`);
  }

  const after = await request('GET', path, token);
  assert.equal(after.status, 200);
  assert.equal(after.body.status, status);
  assert.equal(after.body.assignee_id, null);
  assert.equal(after.body.updated_at, before.body.updated_at);
  assert.equal(after.body.created_by, before.body.created_by);
  assert.deepEqual(after.body.activities, before.body.activities);

  console.log(`HOTFIX_CASE=${item.code} STATUS=${status} HTTP_409_BY_UUID_AND_CODE=PASS DB_CHECK=PASS`);
}

test('CL-13 Unassigned IN_PROGRESS case returns 409 without mutation', async () => {
  await assertUnassignedStatusCannotBeClaimed('IN_PROGRESS');
});

test('CL-14 Unassigned COMPLETED case returns 409 without mutation', async () => {
  await assertUnassignedStatusCannotBeClaimed('COMPLETED');
});
