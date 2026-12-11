import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compileNamedQuery } from './database.service';

describe('compileNamedQuery', () => {
  it('đổi :ten thành $1, $2... theo thứ tự xuất hiện', () => {
    const compiled = compileNamedQuery(
      'INSERT INTO cases (title, location) VALUES (:title, :location)',
      { title: 'Vụ việc A', location: 'Quận 1' },
    );

    assert.equal(compiled.text, 'INSERT INTO cases (title, location) VALUES ($1, $2)');
    assert.deepEqual(compiled.values, ['Vụ việc A', 'Quận 1']);
  });

  it('giữ nguyên ép kiểu ::uuid, ::timestamptz', () => {
    const compiled = compileNamedQuery(
      'VALUES (:occurred_at::timestamptz, :assignee_id::uuid)',
      { occurred_at: null, assignee_id: null },
    );

    assert.equal(compiled.text, 'VALUES ($1::timestamptz, $2::uuid)');
    assert.deepEqual(compiled.values, [null, null]);
  });

  it('một tên dùng nhiều lần chỉ truyền một giá trị', () => {
    const compiled = compileNamedQuery('WHERE c.code = :key OR c.id::text = :key', { key: 'HS-2026-0001' });

    assert.equal(compiled.text, 'WHERE c.code = $1 OR c.id::text = $1');
    assert.deepEqual(compiled.values, ['HS-2026-0001']);
  });

  it('thiếu giá trị cho một tên: ném lỗi thay vì gửi SQL sai', () => {
    assert.throws(() => compileNamedQuery('WHERE id = :id', {}), /Thiếu giá trị cho tham số :id/);
  });

  it('giá trị undefined vẫn được coi là có truyền (pg hiểu là NULL)', () => {
    const compiled = compileNamedQuery('WHERE id = :id', { id: undefined });

    assert.equal(compiled.text, 'WHERE id = $1');
    assert.deepEqual(compiled.values, [undefined]);
  });
});
