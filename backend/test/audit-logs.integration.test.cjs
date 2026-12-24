
require('reflect-metadata');

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');

const {
  DatabaseModule,
} = require('../dist/database/database.module');

const {
  DatabaseService,
} = require('../dist/database/database.service');

const {
  AuditLogsModule,
} = require('../dist/modules/audit-logs/audit-logs.module');

const {
  AuditLogsService,
} = require('../dist/modules/audit-logs/audit-logs.service');

// Test caller demonstrating cross-module dependency injection.
class CaseReader {
  constructor(db, audit) {
    this.db = db;
    this.audit = audit;
  }

  async readCase(id, auditInput) {
    const rows = await this.db.query(
      'SELECT id, title FROM cases WHERE id = $1',
      [id],
    );

    await this.audit.log(auditInput);

    return rows[0];
  }
}

class TestModule {}

Module({
  imports: [DatabaseModule, AuditLogsModule],
  providers: [
    {
      provide: CaseReader,
      useFactory: (db, audit) => new CaseReader(db, audit),
      inject: [DatabaseService, AuditLogsService],
    },
  ],
})(TestModule);

async function countAuditLogs(db) {
  const rows = await db.query(
    'SELECT COUNT(*)::int AS total FROM audit_logs',
  );

  return rows[0].total;
}

async function countMatching(db, input) {
  const rows = await db.query(
    `SELECT COUNT(*)::int AS total
     FROM audit_logs
     WHERE user_id IS NOT DISTINCT FROM $1
       AND username IS NOT DISTINCT FROM $2
       AND case_id IS NOT DISTINCT FROM $3
       AND action IS NOT DISTINCT FROM $4
       AND result IS NOT DISTINCT FROM $5
       AND ip_address IS NOT DISTINCT FROM $6`,
    [
      input.user_id,
      input.username,
      input.case_id,
      input.action,
      input.result,
      input.ip_address,
    ],
  );

  return rows[0].total;
}

async function verifyInsert(db, audit, input, expected = input) {
  const before = await countAuditLogs(db);
  const matchingBefore = await countMatching(db, expected);

  await audit.log(input);

  assert.equal(
    await countAuditLogs(db),
    before + 1,
  );

  assert.equal(
    await countMatching(db, expected),
    matchingBefore + 1,
  );
}

test('G13-054 PostgreSQL integration and fail-open', async () => {
  const { DB_HOST, DB_NAME } = process.env;
  assert.ok(DB_HOST?.trim(), 'DB_HOST must be configured');
  assert.ok(DB_NAME?.trim(), 'DB_NAME must be configured');

  const app = await NestFactory.createApplicationContext(
    TestModule,
    { logger: false },
  );

  try {
    const db = app.get(DatabaseService);
    const audit = app.get(AuditLogsService);
    const caller = app.get(CaseReader);

    const errors = [];

    audit.logger.error = (message) => {
      errors.push(message);
      console.log('Expected audit error:', message);
    };

    const identity = await db.query(
      'SELECT current_database() AS name',
    );

    assert.equal(identity[0].name, DB_NAME);

    const users = await db.query(
      'SELECT id, username FROM users ORDER BY id LIMIT 1',
    );

    const cases = await db.query(
      'SELECT id, title FROM cases ORDER BY id LIMIT 1',
    );

    assert.equal(users.length, 1);
    assert.equal(cases.length, 1);

    const user = users[0];
    const caseRecord = cases[0];

    const baseline = await countAuditLogs(db);

    console.log('Audit logs before:', baseline);

    const validInput = {
      user_id: user.id,
      username: user.username,
      case_id: null,
      action: 'LOGIN',
      result: 'SUCCESS',
      ip_address: '127.0.0.1',
    };

    // IT054-01: Real INSERT with valid user.
    await verifyInsert(db, audit, validInput);
    console.log('IT054-01 PASS: Real PostgreSQL INSERT');

    // IT054-02: Nullable fields and FAILED result.
    await verifyInsert(db, audit, {
      user_id: null,
      username: null,
      case_id: null,
      action: 'LOGIN',
      result: 'FAILED',
      ip_address: null,
    });

    console.log('IT054-02 PASS: NULL fields and FAILED result');

    // IT054-03: Oversized Unicode and IP text.
    const longInput = {
      ...validInput,
      username: '😀'.repeat(60),
      ip_address: '1'.repeat(90),
    };

    await verifyInsert(db, audit, longInput, {
      ...longInput,
      username: '😀'.repeat(50),
      ip_address: '1'.repeat(45),
    });

    console.log('IT054-03 PASS: Database text limits');

    // IT054-04: Valid case relationship.
    await verifyInsert(db, audit, {
      ...validInput,
      case_id: caseRecord.id,
      action: 'CREATE',
    });

    console.log('IT054-04 PASS: Valid case_id relationship');

    // IT054-05: Invalid UUID causes a real database error.
    const beforeInvalid = await countAuditLogs(db);

    await assert.doesNotReject(() =>
      audit.log({
        ...validInput,
        user_id: 'invalid-uuid',
      }),
    );

    assert.equal(
      await countAuditLogs(db),
      beforeInvalid,
    );

    assert.match(errors.at(-1), /22P02/);

    console.log('IT054-05 PASS: Invalid UUID handled');

    // IT054-06: Missing foreign key causes a real database error.
    const missingUserId = randomUUID();

    const missingUsers = await db.query(
      'SELECT id FROM users WHERE id = $1',
      [missingUserId],
    );

    assert.equal(missingUsers.length, 0);

    await assert.doesNotReject(() =>
      audit.log({
        ...validInput,
        user_id: missingUserId,
      }),
    );

    assert.equal(
      await countAuditLogs(db),
      beforeInvalid,
    );

    assert.match(errors.at(-1), /23503/);

    console.log('IT054-06 PASS: Foreign key error handled');

    // IT054-07: Another module calls the exported service.
    const callerInput = {
      ...validInput,
      case_id: caseRecord.id,
      action: 'VIEW',
    };

    const beforeCaller = await countAuditLogs(db);
    const matchingBefore = await countMatching(db, callerInput);

    const normalResult = await caller.readCase(
      caseRecord.id,
      callerInput,
    );

    assert.deepEqual(normalResult, caseRecord);

    assert.equal(
      await countAuditLogs(db),
      beforeCaller + 1,
    );

    assert.equal(
      await countMatching(db, callerInput),
      matchingBefore + 1,
    );

    console.log('IT054-07 PASS: Cross-module service call');

    // IT054-08: Main operation survives a real audit failure.
    const beforeFailure = await countAuditLogs(db);

    const resultAfterAuditFailure = await caller.readCase(
      caseRecord.id,
      {
        ...callerInput,
        user_id: missingUserId,
      },
    );

    assert.deepEqual(resultAfterAuditFailure, normalResult);

    assert.equal(
      await countAuditLogs(db),
      beforeFailure,
    );

    assert.match(errors.at(-1), /23503/);

    console.log('IT054-08 PASS: Main operation survives audit failure');

    assert.equal(errors.length, 3);

    const finalCount = await countAuditLogs(db);

    assert.equal(finalCount, baseline + 5);

    console.log('Audit logs after:', finalCount);
    console.log('Inserted audit logs:', finalCount - baseline);
    console.log('Handled database errors:', errors.length);
    console.log('G13-054 INTEGRATION ALL PASSED');
  } finally {
    await app.close();
  }
});
