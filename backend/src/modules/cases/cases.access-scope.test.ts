import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { buildCaseAccessScope } from './cases.service';

const actor = (role_code: string): CurrentUserContext => ({
  id: '33333333-3333-3333-3333-333333333302',
  username: 'scope-user',
  full_name: 'Scope User',
  role_id: '11111111-1111-1111-1111-111111111102',
  role_code,
  permissions: ['CASE_VIEW'],
});

describe('buildCaseAccessScope', () => {
  it('INTAKE_OFFICER scope dùng created_by, không dùng assignee_id', () => {
    const scope = buildCaseAccessScope(actor('INTAKE_OFFICER'));

    assert.equal(scope.condition, 'c.created_by = :current_user_id::uuid');
    assert.deepEqual(scope.params, { current_user_id: actor('INTAKE_OFFICER').id });
    assert.doesNotMatch(scope.condition, /assignee_id/);
  });

  it('CASE_OFFICER scope cho phép hồ sơ giao cho mình hoặc chưa nhận', () => {
    const scope = buildCaseAccessScope(actor('CASE_OFFICER'));

    assert.equal(
      scope.condition,
      '(c.assignee_id = :current_user_id::uuid OR c.assignee_id IS NULL)',
    );
    assert.deepEqual(scope.params, { current_user_id: actor('CASE_OFFICER').id });
  });

  it('CASE_MANAGER scope chỉ cho phép hồ sơ đã giao cho CASE_OFFICER', () => {
    const scope = buildCaseAccessScope(actor('CASE_MANAGER'));

    assert.match(scope.condition, /c\.assignee_id IS NOT NULL/);
    assert.match(scope.condition, /assigned_role\.code = 'CASE_OFFICER'/);
    assert.deepEqual(scope.params, {});
  });

  it('SYSTEM_ADMIN và role chưa xác định giữ nguyên hành vi không tự mở scope', () => {
    assert.deepEqual(buildCaseAccessScope(actor('SYSTEM_ADMIN')), {
      condition: 'TRUE',
      params: {},
    });
    assert.deepEqual(buildCaseAccessScope(actor('UNKNOWN_ROLE')), {
      condition: 'TRUE',
      params: {},
    });
  });

  it('không thay đổi actor và không nhầm created_by với assignee_id', () => {
    const current = actor('INTAKE_OFFICER');
    const snapshot = { ...current };
    const scope = buildCaseAccessScope(current);

    assert.deepEqual(current, snapshot);
    assert.match(scope.condition, /created_by/);
    assert.doesNotMatch(scope.condition, /assignee_id/);
  });
});
