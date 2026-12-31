import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { DatabaseService, DatabaseTransaction, NamedParams } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditLogInput } from '../audit-logs/audit-logs.types';
import { PERMISSIONS_KEY } from '../auth/auth.decorators';
import { CasesController } from './cases.controller';
import { CasesService, RECEIVED_ACTIVITY_CONTENT } from './cases.service';
import { CreateCaseDto } from './dto/create-case.dto';

const ACTOR: CurrentUserContext = {
  id: '33333333-3333-3333-3333-333333333301',
  username: 'tiepnhan01',
  full_name: 'Nguyễn Văn An',
  role_id: '11111111-1111-1111-1111-111111111101',
  role_code: 'INTAKE_OFFICER',
  permissions: ['CASE_CREATE', 'CASE_VIEW'],
};
const CASE_ID = '44444444-4444-4444-4444-444444444499';
const ASSIGNEE_ID = '33333333-3333-3333-3333-333333333302';
const IP = '127.0.0.1';

interface FakeOptions {
  assigneeExists?: boolean;
  failOn?: 'case' | 'activity';
}

/**
 * Database giả: ghi lại câu SQL chạy trong transaction và trạng thái COMMIT/ROLLBACK,
 * giống DatabaseService.transaction thật (lỗi trong work → rollback và ném lại lỗi).
 */
function createFakes(opts: FakeOptions = {}) {
  const txQueries: Array<{ sql: string; params: NamedParams }> = [];
  const txOutcome: string[] = [];
  const auditCalls: AuditLogInput[] = [];

  const tx = {
    async queryNamed(sql: string, params: NamedParams) {
      txQueries.push({ sql, params });
      if (sql.includes('FROM users')) {
        return opts.assigneeExists === false ? [] : [{ id: params.assignee_id }];
      }
      if (sql.includes('INSERT INTO cases')) {
        if (opts.failOn === 'case') throw Object.assign(new Error('insert case failed'), { code: '23503' });
        return [{
          id: CASE_ID, code: 'HS-2026-0003', title: params.title, occurred_at: params.occurred_at,
          location: params.location, summary: params.summary, status: 'RECEIVED', assignee_id: params.assignee_id,
          created_by: params.created_by,
          created_at: new Date('2026-12-09T08:00:00Z'), updated_at: new Date('2026-12-09T08:00:00Z'),
        }];
      }
      if (sql.includes('INSERT INTO case_activities')) {
        if (opts.failOn === 'activity') throw new Error('insert activity failed');
        return [{
          id: '55555555-5555-5555-5555-555555555599', case_id: params.case_id, actor_id: params.actor_id,
          content: params.content, old_status: null, new_status: params.new_status,
          created_at: new Date('2026-12-09T08:00:00Z'),
        }];
      }
      throw new Error(`SQL không mong đợi: ${sql}`);
    },
  } as unknown as DatabaseTransaction;

  const db = {
    async transaction<T>(work: (t: DatabaseTransaction) => Promise<T>): Promise<T> {
      try {
        const result = await work(tx);
        txOutcome.push('COMMIT');
        return result;
      } catch (err) {
        txOutcome.push('ROLLBACK');
        throw err;
      }
    },
  } as unknown as DatabaseService;

  const auditLogs = {
    async log(input: AuditLogInput) {
      auditCalls.push(input);
    },
  } as unknown as AuditLogsService;

  return { service: new CasesService(db, auditLogs), txQueries, txOutcome, auditCalls };
}

const dto = (overrides: Partial<CreateCaseDto> = {}): CreateCaseDto =>
  Object.assign(new CreateCaseDto(), {
    title: '  Mất trộm xe mô tô tại bãi giữ xe Khu B  ',
    occurred_at: '2026-12-08T09:00:00+07:00',
    location: 'Quận 1, TP.HCM',
    summary: 'Tóm tắt ban đầu',
    ...overrides,
  });

describe('CasesService.create (G13-060)', () => {
  it('lưu hồ sơ rồi diễn biến RECEIVED của người tạo trong cùng một transaction', async () => {
    const { service, txQueries, txOutcome } = createFakes();

    const created = await service.create(dto(), ACTOR, IP);

    assert.deepEqual(txOutcome, ['COMMIT']);
    assert.equal(txQueries.length, 2);
    assert.match(txQueries[0].sql, /INSERT INTO cases/);
    assert.match(txQueries[0].sql, /created_by/);
    assert.match(txQueries[1].sql, /INSERT INTO case_activities/);
    assert.equal(txQueries.every((q) => !q.sql.includes('$')), true, 'SQL dùng tham số đặt tên :ten');
    assert.deepEqual(txQueries[1].params, {
      case_id: CASE_ID, actor_id: ACTOR.id, content: RECEIVED_ACTIVITY_CONTENT, new_status: 'RECEIVED',
    });
    assert.equal(txQueries[0].params.created_by, ACTOR.id);

    assert.equal(created.code, 'HS-2026-0003');
    assert.equal(created.status, 'RECEIVED');
    assert.equal(created.created_by, ACTOR.id);
    assert.equal(created.title, 'Mất trộm xe mô tô tại bãi giữ xe Khu B', 'title được trim');
    assert.equal(created.activities.length, 1);
    assert.equal(created.activities[0].actor_id, ACTOR.id);
    assert.equal(created.activities[0].actor_name, ACTOR.full_name);
    assert.equal(created.activities[0].old_status, null);
    assert.equal(created.activities[0].new_status, 'RECEIVED');
  });

  it('ghi nhật ký CREATE SUCCESS kèm case_id, người tạo và IP', async () => {
    const { service, auditCalls } = createFakes();

    await service.create(dto(), ACTOR, IP);

    assert.deepEqual(auditCalls, [{
      user_id: ACTOR.id, username: ACTOR.username, case_id: CASE_ID, action: 'CREATE', result: 'SUCCESS', ip_address: IP,
    }]);
  });

  it('có assignee_id hợp lệ: kiểm tra tài khoản trước khi lưu', async () => {
    const { service, txQueries } = createFakes();

    await service.create(dto({ assignee_id: ASSIGNEE_ID }), ACTOR, IP);

    assert.equal(txQueries.length, 3);
    assert.match(txQueries[0].sql, /FROM users/);
    assert.deepEqual(txQueries[0].params, { assignee_id: ASSIGNEE_ID });
    assert.equal(txQueries[1].params.assignee_id, ASSIGNEE_ID);
  });

  it('client không thể ghi đè created_by: service luôn dùng actor từ JWT', async () => {
    const { service, txQueries } = createFakes();
    const forged = Object.assign(dto(), {
      created_by: '33333333-3333-3333-3333-333333333399',
    });

    await service.create(forged, ACTOR, IP);

    assert.equal(txQueries[0].params.created_by, ACTOR.id);
    assert.notEqual(txQueries[0].params.created_by, forged.created_by);
  });

  it('assignee_id không tồn tại: 400, rollback, không lưu hồ sơ, ghi nhật ký FAILED', async () => {
    const { service, txQueries, txOutcome, auditCalls } = createFakes({ assigneeExists: false });

    await assert.rejects(service.create(dto({ assignee_id: ASSIGNEE_ID }), ACTOR, IP), BadRequestException);

    assert.deepEqual(txOutcome, ['ROLLBACK']);
    assert.equal(txQueries.some((q) => /INSERT/.test(q.sql)), false);
    assert.deepEqual(auditCalls.map((a) => [a.action, a.result, a.case_id]), [['CREATE', 'FAILED', null]]);
  });

  it('lỗi khi lưu diễn biến: rollback cả hồ sơ, ném lại lỗi, không ghi SUCCESS', async () => {
    const { service, txOutcome, auditCalls } = createFakes({ failOn: 'activity' });

    await assert.rejects(service.create(dto(), ACTOR, IP), /insert activity failed/);

    assert.deepEqual(txOutcome, ['ROLLBACK']);
    assert.deepEqual(auditCalls.map((a) => a.result), ['FAILED']);
  });

  it('lỗi khi lưu hồ sơ (vd. khóa ngoại): giữ nguyên lỗi gốc để filter trả mã HTTP phù hợp', async () => {
    const { service, auditCalls } = createFakes({ failOn: 'case' });

    await assert.rejects(service.create(dto(), ACTOR, IP), (err: { code?: string }) => err.code === '23503');
    assert.deepEqual(auditCalls.map((a) => a.result), ['FAILED']);
  });

  it('title chỉ có khoảng trắng: 400, không mở transaction, ghi nhật ký FAILED', async () => {
    const { service, txOutcome, auditCalls } = createFakes();

    await assert.rejects(service.create(dto({ title: '   ' }), ACTOR, IP), BadRequestException);

    assert.deepEqual(txOutcome, []);
    assert.deepEqual(auditCalls.map((a) => a.result), ['FAILED']);
  });

  it('không có IP: vẫn tạo được, nhật ký ghi ip_address = null', async () => {
    const { service, auditCalls } = createFakes();

    await service.create(dto(), ACTOR, null);

    assert.equal(auditCalls[0].ip_address, null);
  });
});

describe('CasesController (G13-060)', () => {
  it('POST /cases yêu cầu quyền CASE_CREATE', () => {
    const permissions = Reflect.getMetadata(PERMISSIONS_KEY, CasesController.prototype.create);
    assert.deepEqual(permissions, ['CASE_CREATE']);
  });
});
