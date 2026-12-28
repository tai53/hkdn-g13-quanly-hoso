import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { DatabaseService, NamedParams } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditLogInput } from '../audit-logs/audit-logs.types';
import { PERMISSIONS_KEY } from '../auth/auth.decorators';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';
import { UpdateCaseDto } from './dto/update-case.dto';

const CASE_ID = '44444444-4444-4444-4444-444444444401';
const ACTOR: CurrentUserContext = {
  id: '33333333-3333-3333-3333-333333333302',
  username: 'xuly01',
  full_name: 'Trần Minh Tâm',
  role_id: '11111111-1111-1111-1111-111111111102',
  role_code: 'CASE_OFFICER',
  permissions: ['CASE_UPDATE', 'CASE_ASSIGN'],
};

function makeService(options: { exists?: boolean; assigneeId?: string | null; updateRows?: boolean } = {}) {
  const calls: Array<{ sql: string; params: NamedParams }> = [];
  const audits: AuditLogInput[] = [];
  const db = {
    async queryNamed(sql: string, params: NamedParams) {
      calls.push({ sql, params });
      if (sql.startsWith('SELECT id, assignee_id')) {
        return options.exists === false ? [] : [{ id: CASE_ID, assignee_id: options.assigneeId ?? null }];
      }
      if (sql.startsWith('UPDATE cases')) {
        return options.updateRows === false ? [] : [{
          id: CASE_ID, code: 'HS-2026-0001', title: 'Tiêu đề', status: 'RECEIVED', created_by: ACTOR.id,
          assignee_id: params.actor_id ?? null, created_at: new Date(), updated_at: new Date(),
        }];
      }
      throw new Error('Unexpected SQL: ' + sql);
    },
  } as unknown as DatabaseService;
  const audit = {
    async log(input: AuditLogInput) { audits.push(input); },
  } as unknown as AuditLogsService;
  return { service: new CasesService(db, audit), calls, audits };
}

describe('CasesService audit actions (G13-091)', () => {
  it('logs a successful case update with actor, account, target and action', async () => {
    const { service, audits, calls } = makeService();
    const dto = Object.assign(new UpdateCaseDto(), { title: '  Tiêu đề mới  ' });

    await service.update('HS-2026-0001', dto, ACTOR, '127.0.0.1');

    assert.match(calls[1].sql, /UPDATE cases SET title = :title/);
    assert.equal(calls[1].params.title, 'Tiêu đề mới');
    assert.deepEqual(audits, [{
      user_id: ACTOR.id, username: ACTOR.username, case_id: CASE_ID,
      action: 'UPDATE', result: 'SUCCESS', ip_address: '127.0.0.1',
    }]);
  });

  it('logs failed update for a missing case', async () => {
    const { service, audits } = makeService({ exists: false });

    await assert.rejects(service.update('missing', Object.assign(new UpdateCaseDto(), { title: 'A' }), ACTOR, null), NotFoundException);

    assert.deepEqual(audits.map(({ action, result, case_id }) => [action, result, case_id]), [['UPDATE', 'FAILED', null]]);
  });

  it('self-claims an unassigned case and logs ASSIGN against that case', async () => {
    const { service, audits, calls } = makeService();

    await service.claim(CASE_ID, ACTOR, '127.0.0.1');

    assert.match(calls[1].sql, /assignee_id IS NULL/);
    assert.deepEqual(audits, [{
      user_id: ACTOR.id, username: ACTOR.username, case_id: CASE_ID,
      action: 'ASSIGN', result: 'SUCCESS', ip_address: '127.0.0.1',
    }]);
  });

  it('logs a failed self-claim when the case already has an assignee', async () => {
    const { service, audits } = makeService({ assigneeId: '33333333-3333-3333-3333-333333333301' });

    await assert.rejects(service.claim(CASE_ID, ACTOR, null), ConflictException);

    assert.deepEqual(audits.map(({ action, result, case_id }) => [action, result, case_id]), [['ASSIGN', 'FAILED', CASE_ID]]);
  });
});

describe('CasesController case mutation permissions', () => {
  it('requires CASE_UPDATE and CASE_ASSIGN for the matching operations', () => {
    assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, CasesController.prototype.update), ['CASE_UPDATE']);
    assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, CasesController.prototype.claim), ['CASE_ASSIGN']);
  });
});
