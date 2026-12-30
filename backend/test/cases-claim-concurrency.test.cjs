const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const BASE = 'http://127.0.0.1:5000/api';
const PASSWORD = process.env.TEST_PASSWORD || 'Test@1234';
const RUN_ID = Date.now().toString(36);

if (!['g13_095_test', 'g13_096_test'].includes(process.env.DB_NAME)) {
  throw new Error('Wrong QA database configuration');
}

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 3,
  connectionTimeoutMillis: 5000,
  query_timeout: 10000,
});

const officers = [];
const createdUsers = [];

let intake;
let admin;

async function api(method, path, token, body) {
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
    body: body === undefined
      ? undefined
      : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });

  const text = await response.text();

  let data;

  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  return {
    status: response.status,
    body: data,
  };
}

async function login(username, password = PASSWORD) {
  const res = await api('POST', '/auth/login', null, {
    username,
    password,
  });

  assert.equal(res.status, 200);
  assert.ok(res.body.access_token);

  return {
    username,
    id: res.body.user.id,
    token: res.body.access_token,
  };
}

async function createCase(label) {
  const res = await api(
    'POST',
    '/cases',
    intake.token,
    {
      title: `QA G13-095 ${RUN_ID} ${label}`,
      location: 'Khu vuc kiem thu G13-095',
      summary: 'Concurrency integration test',
    },
  );

  assert.equal(res.status, 201);
  assert.equal(res.body.assignee_id, null);
  assert.equal(res.body.status, 'RECEIVED');

  return res.body;
}

async function claim(caseKey, actor) {
  const res = await api(
    'POST',
    `/cases/${encodeURIComponent(caseKey)}/claim`,
    actor.token,
  );

  return {
    actor,
    ...res,
  };
}

async function verifyDatabase(caseId, ownerId) {
  const result = await pool.query(
    `SELECT id, assignee_id, status
     FROM cases
     WHERE id = $1::uuid`,
    [caseId],
  );

  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].assignee_id, ownerId);
  assert.equal(result.rows[0].status, 'IN_PROGRESS');
  const activities = await pool.query(
    `SELECT actor_id, old_status, new_status FROM case_activities
     WHERE case_id = $1::uuid AND content = $2`,
    [caseId, 'Tự nhận hồ sơ vụ việc'],
  );
  assert.deepEqual(activities.rows, [
    { actor_id: ownerId, old_status: 'RECEIVED', new_status: 'IN_PROGRESS' },
  ]);
  const audit = await pool.query(
    `SELECT user_id FROM audit_logs
     WHERE case_id = $1::uuid AND action = 'ASSIGN' AND result = 'SUCCESS'`,
    [caseId],
  );
  assert.deepEqual(audit.rows, [{ user_id: ownerId }]);
}

async function assertSingleWinner(caseItem, results) {
  const winners = results.filter(
    result => result.status === 200,
  );

  const conflicts = results.filter(
    result => result.status === 409,
  );

  assert.equal(winners.length, 1);
  assert.equal(conflicts.length, results.length - 1);

  const winner = winners[0];

  assert.equal(winner.body.id, caseItem.id);
  assert.equal(winner.body.assignee_id, winner.actor.id);
  assert.equal(winner.body.status, 'IN_PROGRESS');

  await verifyDatabase(caseItem.id, winner.actor.id);
  const failed = await pool.query(
    `SELECT COUNT(*)::int AS n FROM audit_logs
     WHERE case_id = $1::uuid AND action = 'ASSIGN' AND result = 'FAILED'`,
    [caseItem.id],
  );
  assert.equal(failed.rows[0].n, conflicts.length);

  console.log(
    `CASE=${caseItem.code}` +
    ` REQUESTS=${results.length}` +
    ` HTTP_200=${winners.length}` +
    ` HTTP_409=${conflicts.length}` +
    ` WINNER=${winner.actor.username}` +
    ` DB_CHECK=PASS`,
  );

  return winner;
}

async function race(caseItem, actors) {
  const results = await Promise.all(
    actors.map(actor => claim(caseItem.id, actor)),
  );

  return assertSingleWinner(caseItem, results);
}

const sleep = ms => new Promise(
  resolve => setTimeout(resolve, ms),
);

before(async () => {
  const identity = await pool.query(
    'SELECT current_database() AS db, current_user AS usr',
  );

  assert.equal(identity.rows[0].db, process.env.DB_NAME);
  assert.equal(identity.rows[0].usr, process.env.DB_NAME + '_user');

  const isolation = await pool.query(
    'SHOW default_transaction_isolation',
  );

  console.log(
    'DATABASE:',
    identity.rows[0],
    'ISOLATION:',
    isolation.rows[0].default_transaction_isolation,
  );

  intake = await login('tiepnhan01');
  admin = await login('admin');

  officers.push(await login('xuly01'));

  const roles = await api(
    'GET',
    '/roles',
    admin.token,
  );

  assert.equal(roles.status, 200);

  const officerRole = roles.body.find(
    role => role.code === 'CASE_OFFICER',
  );

  assert.ok(officerRole);

  for (let i = 2; i <= 10; i++) {
    const username = `qa095_${RUN_ID}_${i}`;
    const password = `Qa095@${randomUUID()}`;

    const created = await api(
      'POST',
      '/users',
      admin.token,
      {
        username,
        password,
        full_name: `QA G13-095 Officer ${i}`,
        role_id: officerRole.id,
      },
    );

    assert.equal(created.status, 201);

    createdUsers.push(created.body.id);

    officers.push(await login(username, password));
  }

  assert.equal(new Set(
    officers.map(officer => officer.id),
  ).size, 10);

  console.log('10 distinct Case Officers ready');
});

after(async () => {
  try {
    const failures = [];

    for (const id of createdUsers) {
      try {
        const result = await api(
          'PATCH',
          `/users/${id}/status`,
          admin.token,
          { is_active: false },
        );

        assert.equal(result.status, 200);
      } catch (error) {
        failures.push(error);
      }
    }

    console.log(
      `Account cleanup: ${createdUsers.length - failures.length}` +
      `/${createdUsers.length}`,
    );

    assert.equal(failures.length, 0);
  } finally {
    await pool.end();
  }
});

test(
  'CC-01 Controlled PostgreSQL lock contention',
  { timeout: 45000 },
  async () => {
    const item = await createCase('CC-01');

    const locker = await pool.connect();

    let pending;
    let settled;
    let blockedCount = 0;
    let lockStarted = false;

    try {
      await locker.query('BEGIN');
      lockStarted = true;

      await locker.query(
        `SELECT id FROM cases
         WHERE id = $1::uuid
         FOR UPDATE`,
        [item.id],
      );

      const pidResult = await locker.query(
        'SELECT pg_backend_pid() AS pid',
      );

      const lockerPid = pidResult.rows[0].pid;

      pending = Promise.allSettled([
        claim(item.id, officers[0]),
        claim(item.id, officers[1]),
      ]);

      // Wait until both claim requests are blocked by
      // the controlled row lock or its blocking chain.
      const deadline = Date.now() + 8000;

      while (Date.now() < deadline) {
        const activity = await pool.query(
          `SELECT pid,
                  pg_blocking_pids(pid) AS blockers
           FROM pg_stat_activity
           WHERE datname = current_database()
             AND wait_event_type = 'Lock'
             AND (lower(ltrim(query)) LIKE 'update cases%'
                  OR (lower(ltrim(query)) LIKE 'select id, assignee_id, status%'
                      AND lower(query) LIKE '%for update%'))`,
        );

        const tied = new Set([lockerPid]);

        let changed = true;

        while (changed) {
          changed = false;

          for (const row of activity.rows) {
            if (
              !tied.has(row.pid) &&
              row.blockers.some(pid => tied.has(pid))
            ) {
              tied.add(row.pid);
              changed = true;
            }
          }
        }

        blockedCount = tied.size - 1;

        if (blockedCount >= 2) {
          break;
        }

        await sleep(50);
      }

      console.log(
        `CONTROLLED_LOCK_BLOCKED_CLAIM_REQUESTS=${blockedCount}`,
      );

    } finally {
      try {
        if (lockStarted) {
          await locker.query('ROLLBACK');
        }
      } finally {
        locker.release();

        if (pending) {
          settled = await pending;
        }
      }
    }

    assert.ok(
      blockedCount >= 2,
      'Could not prove two concurrent blocked claim requests',
    );

    for (const result of settled) {
      assert.equal(result.status, 'fulfilled');
    }

    await assertSingleWinner(
      item,
      settled.map(result => result.value),
    );
  },
);

test('CC-02 Five distinct officers', async () => {
  const item = await createCase('CC-02');

  await race(item, officers.slice(0, 5));
});

test('CC-03 Ten distinct officers', async () => {
  const item = await createCase('CC-03');

  await race(item, officers);
});

test('CC-04 Five requests from same officer', async () => {
  const item = await createCase('CC-04');

  await race(item, Array(5).fill(officers[0]));
});

test('CC-05 UUID and case code contention', async () => {
  const item = await createCase('CC-05');

  const results = await Promise.all([
    claim(item.id, officers[0]),
    claim(item.code, officers[1]),
  ]);

  await assertSingleWinner(item, results);
});

test('CC-06 Independent cases', async () => {
  const first = await createCase('CC-06A');
  const second = await createCase('CC-06B');

  const results = await Promise.all([
    claim(first.id, officers[0]),
    claim(second.id, officers[1]),
  ]);

  assert.equal(results[0].status, 200);
  assert.equal(results[1].status, 200);

  await verifyDatabase(first.id, officers[0].id);
  await verifyDatabase(second.id, officers[1].id);
});

test('CC-07 Already assigned case', async () => {
  const item = await createCase('CC-07');

  const first = await claim(item.id, officers[0]);

  assert.equal(first.status, 200);

  const rejected = await Promise.all(
    officers.slice(1, 6).map(
      actor => claim(item.id, actor),
    ),
  );

  for (const result of rejected) {
    assert.equal(result.status, 409);
  }

  await verifyDatabase(item.id, officers[0].id);
  const failed = await pool.query(
    "SELECT COUNT(*)::int AS n FROM audit_logs WHERE case_id = $1::uuid AND action = 'ASSIGN' AND result = 'FAILED'",
    [item.id],
  );
  assert.equal(failed.rows[0].n, rejected.length);
});

test('CC-08 Authorized and unauthorized requests', async () => {
  const item = await createCase('CC-08');

  const results = await Promise.all([
    claim(item.id, officers[0]),
    claim(item.id, intake),
  ]);

  assert.equal(results[0].status, 200);
  assert.equal(results[1].status, 403);

  await verifyDatabase(item.id, officers[0].id);
});

test(
  'CC-09 Ten repeated contention rounds',
  { timeout: 120000 },
  async () => {
    for (let round = 1; round <= 10; round++) {
      const item = await createCase(`CC-09-R${round}`);

      await race(item, officers.slice(0, 5));
    }

    console.log('REPEATED_ROUNDS=10/10 PASS');
  },
);
