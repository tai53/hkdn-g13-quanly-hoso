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
  role_code: 'CASE_OFFICER',
  username: 'xuly01',
  full_name: 'QA officer',
  permissions: ['CASE_VIEW', 'CASE_UPDATE'],
};

const caseId = '44444444-4444-4444-4444-444444444402';

const available = { id: caseId, assignee_id: null, status: 'RECEIVED' };
const claimed = { id: caseId, assignee_id: actor.id, status: 'IN_PROGRESS' };
const ip = '127.0.0.1';

function createService(responses = [], auditError) {
  const calls = [];
  const events = [];
  const logs = [];
  const tx = {
    async queryNamed(sql, params) {
      calls.push({ sql, params });
      if (!responses.length) throw new Error('Unexpected database query');
      const result = responses.shift();
      if (result instanceof Error) throw result;
      return result;
    },
  };
  const db = {
    async transaction(work) {
      events.push('BEGIN');
      try {
        const result = await work(tx);
        events.push('COMMIT');
        return result;
      } catch (error) {
        events.push('ROLLBACK');
        throw error;
      }
    },
  };
  const audit = {
    async logInTransaction(actualTx, input) {
      assert.equal(actualTx, tx);
      events.push('AUDIT_IN_TX');
      if (auditError) throw auditError;
      logs.push(input);
    },
    async log(input) {
      events.push('FAILED_AUDIT');
      logs.push(input);
    },
  };
  return { service: new CasesService(db, audit), calls, events, logs };
}

test('CU-01 Correct role can claim and write activity + audit in transaction', async () => {
  const { service, calls, events, logs } = createService([[available], [claimed], []]);
  assert.deepEqual(await service.claim(caseId, actor, ip), claimed);
  assert.equal(calls.length, 3);
  assert.match(calls[0].sql, /FOR UPDATE/);
  assert.match(calls[1].sql, /assignee_id IS NULL/);
  assert.equal(calls[1].params.actor_id, actor.id);
  assert.match(calls[2].sql, /INSERT INTO case_activities/);
  assert.equal(calls[2].params.old_status, 'RECEIVED');
  assert.equal(calls[2].params.new_status, 'IN_PROGRESS');
  assert.deepEqual(events, ['BEGIN', 'AUDIT_IN_TX', 'COMMIT']);
  assert.deepEqual(logs, [{
    user_id: actor.id, username: actor.username, case_id: caseId,
    action: 'ASSIGN', result: 'SUCCESS', ip_address: ip,
  }]);
});

test('CU-02 Other roles are rejected before DB access', async () => {
  for (const role of ['INTAKE_OFFICER', 'CASE_MANAGER', 'SYSTEM_ADMIN']) {
    const { service, calls, events } = createService();
    await assert.rejects(() => service.claim(caseId, { ...actor, role_code: role }, ip),
      err => err.getStatus() === 403);
    assert.equal(calls.length, 0);
    assert.equal(events.length, 0);
  }
});

test('CU-03 Missing case returns 404', async () => {
  const { service, events, logs } = createService([[]]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err.getStatus() === 404);
  assert.deepEqual(events, ['BEGIN', 'ROLLBACK', 'FAILED_AUDIT']);
  assert.equal(logs[0].case_id, null);
  assert.equal(logs[0].result, 'FAILED');
});

test('CU-04 Assigned case returns 409', async () => {
  const { service, calls, logs } = createService([[{ ...available, assignee_id: 'another-user' }]]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err.getStatus() === 409);
  assert.equal(calls.length, 1);
  assert.equal(logs[0].case_id, caseId);
  assert.equal(logs[0].result, 'FAILED');
});

test('CU-05 Repeated claim returns 409', async () => {
  const { service } = createService([[claimed]]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err.getStatus() === 409);
});

test('CU-06 Completed case is rejected', async () => {
  const { service } = createService([[{ ...available, status: 'COMPLETED' }]]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err.getStatus() === 409);
});

test('CU-07 Original database error is preserved', async () => {
  const dbError = new Error('Database failure');
  const { service, events } = createService([dbError]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err === dbError);
  assert.deepEqual(events, ['BEGIN', 'ROLLBACK', 'FAILED_AUDIT']);
});

test('CU-08 Controller requires CASE_UPDATE permission', () => {
  const permissions = Reflect.getMetadata(
    PERMISSIONS_KEY,
    CasesController.prototype.claim,
  );

  assert.deepEqual(permissions, ['CASE_UPDATE']);
});

test('CU-09 Activity failure rolls back without SUCCESS audit', async () => {
  const failure = new Error('activity insert failed');
  const { service, events, logs } = createService([[available], [claimed], failure]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err === failure);
  assert.deepEqual(events, ['BEGIN', 'ROLLBACK', 'FAILED_AUDIT']);
  assert.deepEqual(logs.map(log => log.result), ['FAILED']);
});

test('CU-10 Strict audit failure rolls back', async () => {
  const failure = new Error('audit insert failed');
  const { service, events, logs } = createService([[available], [claimed], []], failure);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err === failure);
  assert.deepEqual(events, ['BEGIN', 'AUDIT_IN_TX', 'ROLLBACK', 'FAILED_AUDIT']);
  assert.deepEqual(logs.map(log => log.result), ['FAILED']);
});

test('CU-11 Already IN_PROGRESS but unassigned records no status transition', async () => {
  const { service, calls } = createService([[{ ...available, status: 'IN_PROGRESS' }], [claimed], []]);
  await service.claim(caseId, actor, ip);
  assert.equal(calls[2].params.old_status, null);
  assert.equal(calls[2].params.new_status, null);
});

test('CU-12 Zero affected rows remains a conflict with no successful log', async () => {
  const { service, calls, logs } = createService([[available], []]);
  await assert.rejects(() => service.claim(caseId, actor, ip), err => err.getStatus() === 409);
  assert.equal(calls.length, 2);
  assert.deepEqual(logs.map(log => log.result), ['FAILED']);
});
