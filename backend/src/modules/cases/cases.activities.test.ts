import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { DatabaseService, DatabaseTransaction, NamedParams } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditLogInput } from '../audit-logs/audit-logs.types';
import { PERMISSIONS_KEY } from '../auth/auth.decorators';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';
import { CaseStatus } from './cases.types';
import { CreateCaseActivityDto } from './dto/create-case-activity.dto';

const OFFICER_ACTOR: CurrentUserContext = {
  id: '33333333-3333-3333-3333-333333333302',
  username: 'xuly01',
  full_name: 'Trần Minh Tâm',
  role_id: '11111111-1111-1111-1111-111111111102',
  role_code: 'CASE_OFFICER',
  permissions: ['CASE_VIEW', 'CASE_UPDATE', 'ACTIVITY_CREATE'],
};
const CASE_ID = '44444444-4444-4444-4444-444444444401';
const IP = '127.0.0.1';

interface FakeOptions {
  caseStatus?: CaseStatus | null;
  failOnUpdate?: boolean;
  failOnInsert?: boolean;
}

function createFakes(opts: FakeOptions = {}) {
  const txQueries: Array<{ sql: string; params: NamedParams }> = [];
  const txOutcome: string[] = [];
  const auditCalls: AuditLogInput[] = [];
  const createdAt = new Date('2026-12-28T14:00:00.000Z');

  const tx = {
    async queryNamed(sql: string, params: NamedParams) {
      txQueries.push({ sql, params });
      if (sql.includes('FROM cases')) {
        if (opts.caseStatus === null) return [];
        return [{ id: CASE_ID, status: opts.caseStatus ?? 'RECEIVED' }];
      }
      if (sql.includes('UPDATE cases')) {
        if (opts.failOnUpdate) throw new Error('update case failed');
        return [];
      }
      if (sql.includes('INSERT INTO case_activities')) {
        if (opts.failOnInsert) throw new Error('insert activity failed');
        return [
          {
            id: '55555555-5555-5555-5555-555555555588',
            case_id: params.case_id,
            actor_id: params.actor_id,
            content: params.content,
            old_status: params.old_status,
            new_status: params.new_status,
            created_at: createdAt,
          },
        ];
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

  return { service: new CasesService(db, auditLogs), txQueries, txOutcome, auditCalls, createdAt };
}

const validateDto = async (payload: Record<string, unknown>): Promise<string[]> => {
  const dto = plainToInstance(CreateCaseActivityDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidUnknownValues: true });
  return errors.map((e) => e.property);
};

describe('CreateCaseActivityDto (validation - G13-090)', () => {
  it('chấp nhận chỉ content, chỉ new_status hoặc cả hai', async () => {
    assert.deepEqual(await validateDto({ content: '  Đã lấy lời khai  ' }), []);
    assert.deepEqual(await validateDto({ new_status: 'IN_PROGRESS' }), []);
    assert.deepEqual(
      await validateDto({ content: 'Hoàn tất xác minh', new_status: 'COMPLETED' }),
      [],
    );
  });

  it('từ chối content null/rỗng/khoảng trắng và new_status null hoặc ngoài danh sách', async () => {
    assert.deepEqual(await validateDto({ content: null }), ['content']);
    assert.deepEqual(await validateDto({ content: '' }), ['content']);
    assert.deepEqual(await validateDto({ content: '   ' }), ['content']);
    assert.deepEqual(await validateDto({ content: 123 }), ['content']);
    assert.deepEqual(await validateDto({ new_status: null }), ['new_status']);
    assert.deepEqual(await validateDto({ new_status: 'CLOSED' }), ['new_status']);
  });
});

describe('CasesService.createActivity – POST /cases/:id/activities (G13-090)', () => {
  it('ghi nhận diễn biến không đổi trạng thái: lưu actor_id, content (trimmed), thời điểm, giữ nguyên cases.status', async () => {
    const { service, txQueries, txOutcome, auditCalls, createdAt } = createFakes({ caseStatus: 'IN_PROGRESS' });

    const activity = await service.createActivity(
      'HS-2026-0001',
      { content: '  Đã trích xuất camera cổng B  ' },
      OFFICER_ACTOR,
      IP,
    );

    assert.deepEqual(txOutcome, ['COMMIT']);
    assert.equal(txQueries.some((q) => q.sql.includes('UPDATE cases')), false);
    assert.equal(activity.case_id, CASE_ID);
    assert.equal(activity.actor_id, OFFICER_ACTOR.id);
    assert.equal(activity.actor_name, OFFICER_ACTOR.full_name);
    assert.equal(activity.content, 'Đã trích xuất camera cổng B');
    assert.equal(activity.old_status, null);
    assert.equal(activity.new_status, null);
    assert.equal(activity.created_at, createdAt);
    assert.deepEqual(auditCalls, [
      {
        user_id: OFFICER_ACTOR.id,
        username: OFFICER_ACTOR.username,
        case_id: CASE_ID,
        action: 'CREATE',
        result: 'SUCCESS',
        ip_address: IP,
      },
    ]);
  });

  it('ghi audit UPDATE kèm actor và case_id khi diễn biến đổi trạng thái hồ sơ', async () => {
    const { service, txQueries, txOutcome, auditCalls } = createFakes({ caseStatus: 'RECEIVED' });

    const activity = await service.createActivity(
      CASE_ID,
      { content: 'Tiếp nhận xử lý hồ sơ', new_status: 'IN_PROGRESS' },
      OFFICER_ACTOR,
      IP,
    );

    assert.deepEqual(txOutcome, ['COMMIT']);
    const updateCall = txQueries.find((q) => q.sql.includes('UPDATE cases'));
    assert.ok(updateCall);
    assert.deepEqual(updateCall.params, { case_id: CASE_ID, new_status: 'IN_PROGRESS' });
    assert.equal(activity.old_status, 'RECEIVED');
    assert.equal(activity.new_status, 'IN_PROGRESS');
    assert.deepEqual(auditCalls, [{
      user_id: OFFICER_ACTOR.id,
      username: OFFICER_ACTOR.username,
      case_id: CASE_ID,
      action: 'UPDATE',
      result: 'SUCCESS',
      ip_address: IP,
    }]);
  });

  it('cho phép chỉ gửi new_status khi đổi trạng thái (content = null)', async () => {
    const { service } = createFakes({ caseStatus: 'IN_PROGRESS' });

    const activity = await service.createActivity(
      CASE_ID,
      { new_status: 'COMPLETED' },
      OFFICER_ACTOR,
      null,
    );

    assert.equal(activity.content, null);
    assert.equal(activity.old_status, 'IN_PROGRESS');
    assert.equal(activity.new_status, 'COMPLETED');
  });

  it('trạng thái mới trùng trạng thái hiện tại và có content: chỉ ghi nội dung, không UPDATE cases', async () => {
    const { service, txQueries } = createFakes({ caseStatus: 'IN_PROGRESS' });

    const activity = await service.createActivity(
      CASE_ID,
      { content: 'Bổ sung biên bản', new_status: 'IN_PROGRESS' },
      OFFICER_ACTOR,
      IP,
    );

    assert.equal(txQueries.some((q) => q.sql.includes('UPDATE cases')), false);
    assert.equal(activity.old_status, null);
    assert.equal(activity.new_status, null);
  });

  it('trạng thái mới trùng trạng thái hiện tại và không có content: trả 400, rollback', async () => {
    const { service, txOutcome, auditCalls } = createFakes({ caseStatus: 'IN_PROGRESS' });

    await assert.rejects(
      service.createActivity(CASE_ID, { new_status: 'IN_PROGRESS' }, OFFICER_ACTOR, IP),
      BadRequestException,
    );

    assert.deepEqual(txOutcome, ['ROLLBACK']);
    assert.deepEqual(auditCalls.map((a) => [a.action, a.result, a.case_id]), [['CREATE', 'FAILED', CASE_ID]]);
  });

  it('thiếu cả content lẫn new_status hoặc null khi gọi trực tiếp: trả 400, không mở transaction', async () => {
    const { service, txOutcome, auditCalls } = createFakes();

    await assert.rejects(service.createActivity(CASE_ID, {}, OFFICER_ACTOR, IP), BadRequestException);
    await assert.rejects(
      service.createActivity(CASE_ID, { content: null as unknown as string }, OFFICER_ACTOR, IP),
      BadRequestException,
    );

    assert.deepEqual(txOutcome, []);
    assert.deepEqual(auditCalls.map((a) => a.result), ['FAILED', 'FAILED']);
  });

  it('hồ sơ không tồn tại: trả 404 cố định không chứa chuỗi nhập, rollback và ghi nhật ký FAILED', async () => {
    const { service, txOutcome, auditCalls } = createFakes({ caseStatus: null });
    const missing = `' OR 1=1--`;

    await assert.rejects(
      service.createActivity(missing, { content: 'Ghi chú' }, OFFICER_ACTOR, IP),
      (err: unknown) => {
        assert.ok(err instanceof NotFoundException);
        assert.equal(err.message, 'Không tìm thấy hồ sơ vụ việc');
        assert.equal(err.message.includes(missing), false);
        return true;
      },
    );

    assert.deepEqual(txOutcome, ['ROLLBACK']);
    assert.deepEqual(auditCalls.map((a) => [a.action, a.result, a.case_id]), [['CREATE', 'FAILED', null]]);
  });

  it('không cho ghi diễn biến vào hồ sơ ngoài scope của CASE_OFFICER', async () => {
    const { service, txQueries, txOutcome, auditCalls } = createFakes({ caseStatus: null });

    await assert.rejects(
      service.createActivity(CASE_ID, { content: 'Ghi chú ngoài phạm vi' }, OFFICER_ACTOR, IP),
      NotFoundException,
    );

    assert.deepEqual(txOutcome, ['ROLLBACK']);
    assert.match(txQueries[0].sql, /c\.assignee_id = :current_user_id::uuid OR c\.assignee_id IS NULL/);
    assert.deepEqual(txQueries[0].params, { key: CASE_ID, current_user_id: OFFICER_ACTOR.id });
    assert.equal(txQueries.some((query) => query.sql.includes('INSERT INTO case_activities')), false);
    assert.deepEqual(auditCalls.map((audit) => [audit.action, audit.result, audit.case_id]), [
      ['CREATE', 'FAILED', null],
    ]);
  });

  it('lỗi khi insert diễn biến: rollback cả UPDATE cases và không ghi SUCCESS', async () => {
    const { service, txOutcome, auditCalls } = createFakes({
      caseStatus: 'RECEIVED',
      failOnInsert: true,
    });

    await assert.rejects(
      service.createActivity(CASE_ID, { content: 'Xử lý', new_status: 'IN_PROGRESS' }, OFFICER_ACTOR, IP),
      /insert activity failed/,
    );

    assert.deepEqual(txOutcome, ['ROLLBACK']);
    assert.deepEqual(auditCalls, [{
      user_id: OFFICER_ACTOR.id,
      username: OFFICER_ACTOR.username,
      case_id: CASE_ID,
      action: 'UPDATE',
      result: 'FAILED',
      ip_address: IP,
    }]);
  });
});

describe('CasesController – quyền tạo diễn biến (G13-090)', () => {
  it('POST /cases/:id/activities yêu cầu quyền ACTIVITY_CREATE', () => {
    assert.deepEqual(
      Reflect.getMetadata(PERMISSIONS_KEY, CasesController.prototype.createActivity),
      ['ACTIVITY_CREATE'],
    );
  });
});
