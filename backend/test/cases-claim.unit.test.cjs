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
  permissions: ['CASE_VIEW', 'CASE_UPDATE'],
};

const caseId = '44444444-4444-4444-4444-444444444402';

function createService(responses = []) {
  const calls = [];

  const db = {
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

  return {
    service: new CasesService(db, {}),
    calls,
  };
}

test('CU-01 Correct role can claim an available case', async () => {
  const record = {
    id: caseId,
    assignee_id: actor.id,
    status: 'IN_PROGRESS',
  };

  const { service, calls } = createService([[record]]);

  const result = await service.claim(caseId, actor);

  assert.deepEqual(result, record);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.actor_id, actor.id);
});

test('CU-02 Other roles are rejected before DB access', async () => {
  for (const role of [
    'INTAKE_OFFICER',
    'CASE_MANAGER',
    'SYSTEM_ADMIN',
  ]) {
    const { service, calls } = createService();

    await assert.rejects(
      () => service.claim(caseId, {
        ...actor,
        role_code: role,
      }),
      err => err.getStatus() === 403,
    );

    assert.equal(calls.length, 0);
  }
});

test('CU-03 Missing case returns 404', async () => {
  const { service } = createService([[], []]);

  await assert.rejects(
    () => service.claim(caseId, actor),
    err => err.getStatus() === 404,
  );
});

test('CU-04 Assigned case returns 409', async () => {
  const { service } = createService([
    [],
    [{ assignee_id: 'another-user', status: 'IN_PROGRESS' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor),
    err => err.getStatus() === 409,
  );
});

test('CU-05 Repeated claim returns 409', async () => {
  const { service } = createService([
    [],
    [{ assignee_id: actor.id, status: 'IN_PROGRESS' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor),
    err => err.getStatus() === 409,
  );
});

test('CU-06 Completed case is rejected', async () => {
  const { service } = createService([
    [],
    [{ assignee_id: null, status: 'COMPLETED' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor),
    err => err.getStatus() === 409,
  );
});

test('CU-07 Original database error is preserved', async () => {
  const dbError = new Error('Database failure');

  const { service } = createService([dbError]);

  await assert.rejects(
    () => service.claim(caseId, actor),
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
  const { service, calls } = createService([
    [],
    [{ assignee_id: null, status: 'IN_PROGRESS' }],
  ]);

  await assert.rejects(
    () => service.claim(caseId, actor),
    err => err.getStatus() === 409,
  );

  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /AND\s+assignee_id\s+IS\s+NULL/i);
  assert.match(calls[0].sql, /AND\s+status\s*=\s*'RECEIVED'/i);
});
