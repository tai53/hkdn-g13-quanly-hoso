
require('reflect-metadata');

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  AuditLogsService,
} = require('../dist/modules/audit-logs/audit-logs.service');

const validInput = {
  user_id: '11111111-1111-4111-8111-111111111111',
  username: 'g13-054-test',
  case_id: '22222222-2222-4222-8222-222222222222',
  action: 'CREATE',
  result: 'SUCCESS',
  ip_address: '127.0.0.1',
};

function setup(queryImplementation = async () => []) {
  const calls = [];
  const errors = [];

  const db = {
    query(sql, params) {
      calls.push({ sql, params });
      return queryImplementation(sql, params);
    },
  };

  const service = new AuditLogsService(db);

  service.logger.error = (message) => {
    errors.push(message);
  };

  return { service, calls, errors };
}

test('UT054-01: All seven valid actions and SQL parameters', async () => {
  const { service, calls, errors } = setup();

  const actions = [
    'LOGIN',
    'LOGOUT',
    'CREATE',
    'UPDATE',
    'ASSIGN',
    'DEACTIVATE',
    'VIEW',
  ];

  for (const action of actions) {
    const input = { ...validInput, action };

    await service.log(input);

    const call = calls.at(-1);

    assert.match(call.sql, /INSERT INTO audit_logs/i);

    assert.match(
      call.sql,
      /VALUES\s*\(\$1,\s*\$2,\s*\$3,\s*\$4,\s*\$5,\s*\$6\)/i,
    );

    assert.deepEqual(call.params, [
      input.user_id,
      input.username,
      input.case_id,
      input.action,
      input.result,
      input.ip_address,
    ]);
  }

  assert.equal(calls.length, 7);
  assert.equal(errors.length, 0);
});

test('UT054-02: Nullable fields and FAILED result', async () => {
  const { service, calls, errors } = setup();

  await service.log({
    user_id: null,
    username: null,
    case_id: null,
    action: 'LOGIN',
    result: 'FAILED',
    ip_address: null,
  });

  assert.equal(calls.length, 1);

  assert.deepEqual(calls[0].params, [
    null,
    null,
    null,
    'LOGIN',
    'FAILED',
    null,
  ]);

  assert.equal(errors.length, 0);
});

test('UT054-03: Exact length and oversized text', async () => {
  const { service, calls, errors } = setup();

  await service.log({
    ...validInput,
    username: 'A'.repeat(50),
    ip_address: '1'.repeat(45),
  });

  assert.equal(calls[0].params[1].length, 50);
  assert.equal(calls[0].params[5].length, 45);

  await service.log({
    ...validInput,
    username: 'B'.repeat(100),
    ip_address: '2'.repeat(90),
  });

  assert.equal(calls[1].params[1], 'B'.repeat(50));
  assert.equal(calls[1].params[5], '2'.repeat(45));

  assert.equal(errors.length, 0);
});

test('UT054-04: Unicode truncation preserves code points', async () => {
  const { service, calls, errors } = setup();

  const input = {
    ...validInput,
    username: '😀'.repeat(60),
  };

  await service.log(input);

  const username = calls[0].params[1];

  assert.equal(Array.from(username).length, 50);
  assert.equal(username, '😀'.repeat(50));

  assert.equal(Array.from(input.username).length, 60);
  assert.equal(errors.length, 0);
});

test('UT054-05: Invalid action and result are rejected safely', async () => {
  const { service, calls, errors } = setup();

  await assert.doesNotReject(() =>
    service.log({
      ...validInput,
      action: 'INVALID_ACTION',
    }),
  );

  await assert.doesNotReject(() =>
    service.log({
      ...validInput,
      result: 'INVALID_RESULT',
    }),
  );

  assert.equal(calls.length, 0);
  assert.equal(errors.length, 2);
});

test('UT054-06: Database rejection does not escape to caller', async () => {
  const dbError = Object.assign(
    new Error('Sensitive test value must not appear in logger'),
    { code: '23503' },
  );

  const { service, calls, errors } = setup(async () => {
    throw dbError;
  });

  await assert.doesNotReject(() => service.log(validInput));

  assert.equal(calls.length, 1);
  assert.equal(errors.length, 1);

  assert.match(errors[0], /23503/);
  assert.doesNotMatch(errors[0], /Sensitive test value/);
});

test('UT054-07: Unexpected errors remain internal', async () => {
  const { service, errors } = setup(async () => {
    throw new Error('Private internal test error');
  });

  await assert.doesNotReject(() => service.log(validInput));

  assert.equal(errors.length, 1);
  assert.doesNotMatch(errors[0], /Private internal test error/);
});

test('UT054-08: SQL-like text remains a parameter', async () => {
  const { service, calls, errors } = setup();

  const username = "test' OR '1'='1";

  await service.log({
    ...validInput,
    username,
  });

  assert.equal(calls[0].params[1], username);
  assert.ok(!calls[0].sql.includes(username));
  assert.equal(errors.length, 0);
});

test('UT054-09: Invalid text input does not escape', async () => {
  const { service, calls, errors } = setup();

  await assert.doesNotReject(() =>
    service.log({
      ...validInput,
      username: 12345,
    }),
  );

  assert.equal(calls.length, 0);
  assert.equal(errors.length, 1);
});


test('UT096-01: Transactional ASSIGN writes through the supplied connection only', async () => {
  const { service, calls, errors } = setup();
  const txCalls = [];
  const tx = { async query(sql, params) { txCalls.push({ sql, params }); return []; } };
  const input = { ...validInput, action: 'ASSIGN', username: 'A'.repeat(60) };
  await service.logInTransaction(tx, input);
  assert.equal(calls.length, 0);
  assert.equal(errors.length, 0);
  assert.equal(txCalls.length, 1);
  assert.match(txCalls[0].sql, /INSERT INTO audit_logs/);
  assert.deepEqual(txCalls[0].params, [
    input.user_id, 'A'.repeat(50), input.case_id, 'ASSIGN', 'SUCCESS', input.ip_address,
  ]);
});

test('UT096-02: Transactional database errors are propagated', async () => {
  const { service, calls } = setup();
  const error = new Error('test insert failed');
  const tx = { async query() { throw error; } };
  await assert.rejects(() => service.logInTransaction(tx, { ...validInput, action: 'ASSIGN' }), err => err === error);
  assert.equal(calls.length, 0);
});

test('UT096-03: Invalid transactional action or result rejects without SQL', async () => {
  const { service, calls } = setup();
  const tx = { async query() { assert.fail('Unexpected SQL'); } };
  await assert.rejects(() => service.logInTransaction(tx, { ...validInput, action: 'INVALID' }), TypeError);
  await assert.rejects(() => service.logInTransaction(tx, { ...validInput, result: 'INVALID' }), TypeError);
  assert.equal(calls.length, 0);
});
