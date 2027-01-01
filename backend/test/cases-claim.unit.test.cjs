require('reflect-metadata');

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  CasesService,
} = require('../dist/modules/cases/cases.service.js');

const {
  CasesController,
} = require('../dist/modules/cases/cases.controller.js');

const {
  PERMISSIONS_KEY,
} = require('../dist/modules/auth/auth.decorators.js');

const actor = {
  id: '33333333-3333-3333-3333-333333333302',
  username: 'xuly01',
  role_code: 'CASE_OFFICER',
  permissions: ['CASE_VIEW', 'CASE_UPDATE'],
};

const caseId = '44444444-4444-4444-4444-444444444402';
const ip = '127.0.0.1';

function createService(responses = [], auditError) {
  const calls = [];
  const auditCalls = [];
  const transactions = [];

  const tx = {
    async queryNamed(sql, params) {
      calls.push({ sql, params });

      if (!responses.length) {
        throw new Error('Unexpected database query');
      }

      const result = responses.shift();

      if (result instanceof Error) {
        throw result;
      }

      return result;
    },
  };

  const db = {
    async transaction(work) {
      transactions.push('BEGIN');
      try {
        const result = await work(tx);
        transactions.push('COMMIT');
        return result;
      } catch (error) {
        transactions.push('ROLLBACK');
        throw error;
      }
    },
  };
  const audit = {
    async logInTransaction(writer, input) {
      assert.equal(writer, tx);
      auditCalls.push(input);
      if (auditError) throw auditError;
    },
  };

  return {
    service: new CasesService(db, audit),
    calls,
    auditCalls,
    transactions,
  };
}

test('CU-01 Correct role can claim an available case', async () => {
  const record = {
    id: caseId,
    assignee_id: actor.id,
    status: 'IN_PROGRESS',
  };

  const { service, calls, auditCalls, transactions } = createService([[record], []]);

  const result = await service.claim(caseId, actor, ip);

  assert.deepEqual(result, record);
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /^UPDATE cases/);
  assert.equal(calls[0].params.actor_id, actor.id);
  assert.match(calls[1].sql, /INSERT INTO case_activities/);
  assert.match(calls[1].sql, /'RECEIVED', 'IN_PROGRESS'/);
  assert.deepEqual(calls[1].params, {
    case_id: caseId,
    actor_id: actor.id,
    content: 'Nhận xử lý hồ sơ vụ việc',
  });
  assert.deepEqual(auditCalls, [{
    user_id: actor.id, username: actor.username, case_id: caseId,
    action: 'ASSIGN', result: 'SUCCESS', ip_address: ip,
  }]);
  assert.deepEqual(transactions, ['BEGIN', 'COMMIT']);
});

test('CU-02 Other roles are rejected before DB access', async () => {
  for (const role of [
    'INTAKE_OFFICER',
    'CASE_MANAGER',
    'SYSTEM_ADMIN',
  ]) {
    const { service, calls, auditCalls, transactions } = createService();

    await assert.rejects(
      () => service.claim(caseId, {
        ...actor,
        role_code: role,
      }, ip),
      err => err.getStatus() === 403,
    );

    assert.equal(calls.length, 0);
    assert.equal(auditCalls.length, 0);
    assert.equal(transactions.length, 0);
  }
});

test('CU-03 Missing case returns 404', async () => {
  const { service } = createService([[], []]);

  await assert.rejects(
    () => service.claim(caseId, actor, ip),
    err => err.getStatus() === 404,
  );
});

test('CU-04 Assigned case returns 409', async () => {
  const { service } = createService([
    [],
    [{ assignee_id: 'another-user', status: 'IN_PROGRESS' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor, ip),
    err => err.getStatus() === 409,
  );
});

test('CU-05 Repeated claim returns 409', async () => {
  const { service } = createService([
    [],
    [{ assignee_id: actor.id, status: 'IN_PROGRESS' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor, ip),
    err => err.getStatus() === 409,
  );
});

test('CU-06 Completed case is rejected', async () => {
  const { service } = createService([
    [],
    [{ assignee_id: null, status: 'COMPLETED' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor, ip),
    err => err.getStatus() === 409,
  );
});

test('CU-07 Original database error is preserved', async () => {
  const dbError = new Error('Database failure');

  const { service } = createService([dbError]);

  await assert.rejects(
    () => service.claim(caseId, actor, ip),
    err => err === dbError,
  );
});

test('CU-08 Controller requires CASE_UPDATE permission', () => {
  const permissions = Reflect.getMetadata(
    PERMISSIONS_KEY,
    CasesController.prototype.claim,
  );

  assert.deepEqual(permissions, ['CASE_UPDATE']);
});

test('CU-09 Unassigned IN_PROGRESS case returns 409 and claim SQL requires RECEIVED', async () => {
  const { service, calls, auditCalls, transactions } = createService([
    [],
    [{ assignee_id: null, status: 'IN_PROGRESS' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor, ip),
    err => err.getStatus() === 409,
  );

  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /AND\s+assignee_id\s+IS\s+NULL/i);
  assert.match(calls[0].sql, /AND\s+status\s*=\s*'RECEIVED'/i);
  assert.equal(auditCalls.length, 0);
  assert.deepEqual(transactions, ['BEGIN', 'ROLLBACK']);
});


test('CU-10 Activity write failure propagates and prevents audit write', async () => {
  const error = new Error('activity insert failed');
  const { service, auditCalls, transactions } = createService([
    [{ id: caseId, assignee_id: actor.id, status: 'IN_PROGRESS' }], error,
  ]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err === error);
  assert.equal(auditCalls.length, 0);
  assert.deepEqual(transactions, ['BEGIN', 'ROLLBACK']);
});

test('CU-11 Audit write failure propagates to rollback', async () => {
  const error = new Error('audit insert failed');
  const { service, calls, auditCalls, transactions } = createService([
    [{ id: caseId, assignee_id: actor.id, status: 'IN_PROGRESS' }], [],
  ], error);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err === error);
  assert.equal(calls.length, 2);
  assert.equal(auditCalls.length, 1);
  assert.deepEqual(transactions, ['BEGIN', 'ROLLBACK']);
});
