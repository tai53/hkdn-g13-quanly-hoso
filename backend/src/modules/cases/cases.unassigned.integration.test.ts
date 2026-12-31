import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AddressInfo } from 'node:net';
import { AppModule } from '../../app.module';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { DatabaseService } from '../../database/database.service';

interface CaseListItem {
  id: string;
  code: string;
  title: string;
  assignee_id: string | null;
  assignee_name: string | null;
}

interface CasePageResponse {
  items: CaseListItem[];
  total: number;
  page: number;
  limit: number;
}

describe('GET /api/cases?unassigned=true (PostgreSQL + HTTP integration - G13-093)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let db: DatabaseService;

  before(async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, stopAtFirstError: true }));
    app.useGlobalFilters(new AllExceptionsFilter());

    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api`;

    jwtService = app.get(JwtService);
    db = app.get(DatabaseService);
  });

  after(async () => {
    if (app) {
      await app.close();
    }
  });

  it('Case Officer tra cứu được nhiều hồ sơ chưa nhận, không lẫn hồ sơ đã giao cho người khác, và xử lý khi không có hồ sơ phù hợp', async () => {
    const officerId = '33333333-3333-3333-3333-333333333302';
    const otherUserId = '33333333-3333-3333-3333-333333333303';
    const runTag = `G13-093-${Date.now().toString(36)}`;
    const officerToken = await jwtService.signAsync({
      sub: officerId,
      username: 'xuly01',
      jti: randomUUID(),
    });

    const insertedIds: string[] = [];
    const insertCase = async (title: string, assigneeId: string | null) => {
      const [row] = await db.query<{ id: string; code: string }>(
        `INSERT INTO cases (title, assignee_id)
         VALUES ($1, $2::uuid)
         RETURNING id, code`,
        [title, assigneeId],
      );
      insertedIds.push(row.id);
      return row;
    };

    try {
      // 1. Tạo hỗn hợp: 3 hồ sơ chưa nhận + 1 giao cho chính xuly01 + 1 giao cho người khác
      const unassigned1 = await insertCase(`[${runTag}] Chưa nhận 1`, null);
      const assignedToSelf = await insertCase(`[${runTag}] Đã giao xuly01`, officerId);
      const unassigned2 = await insertCase(`[${runTag}] Chưa nhận 2`, null);
      const assignedToOther = await insertCase(`[${runTag}] Đã giao người khác`, otherUserId);
      const unassigned3 = await insertCase(`[${runTag}] Chưa nhận 3`, null);

      // 2. Case Officer lọc toàn bộ hồ sơ chưa được nhận (lọc thêm keyword=runTag để cô lập với dữ liệu ngoài)
      const resAll = await fetch(
        `${baseUrl}/cases?unassigned=true&keyword=${encodeURIComponent(runTag)}&limit=10`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(resAll.status, 200);
      const bodyAll = (await resAll.json()) as CasePageResponse;
      assert.equal(bodyAll.total, 3);
      assert.equal(bodyAll.items.length, 3);
      assert.ok(bodyAll.items.every((c) => c.assignee_id === null && c.assignee_name === null));

      const returnedIds = new Set(bodyAll.items.map((c) => c.id));
      assert.ok(returnedIds.has(unassigned1.id));
      assert.ok(returnedIds.has(unassigned2.id));
      assert.ok(returnedIds.has(unassigned3.id));
      assert.equal(returnedIds.has(assignedToSelf.id), false);
      assert.equal(returnedIds.has(assignedToOther.id), false);

      // 3. Kiểm tra phân trang trên nhóm hồ sơ chưa nhận (mới nhất trước, không rò rỉ hồ sơ đã giao)
      const page1Res = await fetch(
        `${baseUrl}/cases?unassigned=true&keyword=${encodeURIComponent(runTag)}&page=1&limit=2`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(page1Res.status, 200);
      const page1 = (await page1Res.json()) as CasePageResponse;
      assert.equal(page1.total, 3);
      assert.equal(page1.items.length, 2);
      assert.ok(page1.items.every((c) => c.assignee_id === null));

      const page2Res = await fetch(
        `${baseUrl}/cases?unassigned=true&keyword=${encodeURIComponent(runTag)}&page=2&limit=2`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(page2Res.status, 200);
      const page2 = (await page2Res.json()) as CasePageResponse;
      assert.equal(page2.total, 3);
      assert.equal(page2.items.length, 1);
      assert.equal(page2.items[0].assignee_id, null);

      // 4. Khi không có hồ sơ chưa nhận nào phù hợp (từ khóa khớp hồ sơ đã giao cho người khác hoặc không tồn tại) -> rỗng, total=0
      const onlyAssignedMatch = await fetch(
        `${baseUrl}/cases?unassigned=true&keyword=${encodeURIComponent('Đã giao người khác')}`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(onlyAssignedMatch.status, 200);
      const emptyAssigned = (await onlyAssignedMatch.json()) as CasePageResponse;
      assert.equal(emptyAssigned.total, 0);
      assert.deepEqual(emptyAssigned.items, []);

      const noMatchRes = await fetch(
        `${baseUrl}/cases?unassigned=true&keyword=${encodeURIComponent(`${runTag}-KHONG-TON-TAI`)}`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(noMatchRes.status, 200);
      const noMatch = (await noMatchRes.json()) as CasePageResponse;
      assert.equal(noMatch.total, 0);
      assert.deepEqual(noMatch.items, []);

      // 5. Khi bỏ lọc unassigned: Case Officer chỉ thấy hồ sơ chưa nhận + hồ sơ giao cho mình, KHÔNG thấy hồ sơ giao cho người khác
      const scopeRes = await fetch(
        `${baseUrl}/cases?keyword=${encodeURIComponent(runTag)}&limit=10`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(scopeRes.status, 200);
      const scopeBody = (await scopeRes.json()) as CasePageResponse;
      assert.equal(scopeBody.total, 4);
      const scopedIds = new Set(scopeBody.items.map((c) => c.id));
      assert.ok(scopedIds.has(unassigned1.id));
      assert.ok(scopedIds.has(unassigned2.id));
      assert.ok(scopedIds.has(unassigned3.id));
      assert.ok(scopedIds.has(assignedToSelf.id));
      assert.equal(scopedIds.has(assignedToOther.id), false);

      // 6. Khi truyền assignee_id của người khác -> bị giới hạn bởi role scope, trả rỗng (không rò rỉ dữ liệu)
      const otherAssigneeRes = await fetch(
        `${baseUrl}/cases?assignee_id=${otherUserId}&keyword=${encodeURIComponent(runTag)}`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(otherAssigneeRes.status, 200);
      const otherAssigneeBody = (await otherAssigneeRes.json()) as CasePageResponse;
      assert.equal(otherAssigneeBody.total, 0);
      assert.deepEqual(otherAssigneeBody.items, []);

      // 7. unassigned=false chỉ trả hồ sơ đã giao cho chính mình (không trả hồ sơ giao cho người khác)
      const assignedOnlyRes = await fetch(
        `${baseUrl}/cases?unassigned=false&keyword=${encodeURIComponent(runTag)}`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(assignedOnlyRes.status, 200);
      const assignedOnly = (await assignedOnlyRes.json()) as CasePageResponse;
      assert.equal(assignedOnly.total, 1);
      assert.equal(assignedOnly.items.length, 1);
      assert.equal(assignedOnly.items[0].id, assignedToSelf.id);
      assert.equal(assignedOnly.items[0].assignee_id, officerId);

      // 8. Query không hợp lệ -> 400
      const invalidValRes = await fetch(`${baseUrl}/cases?unassigned=abc`, {
        headers: { Authorization: `Bearer ${officerToken}` },
      });
      assert.equal(invalidValRes.status, 400);

      const conflictFilterRes = await fetch(
        `${baseUrl}/cases?unassigned=true&assignee_id=${otherUserId}`,
        { headers: { Authorization: `Bearer ${officerToken}` } },
      );
      assert.equal(conflictFilterRes.status, 400);
    } finally {
      if (insertedIds.length > 0) {
        await db.query(`DELETE FROM cases WHERE id = ANY($1::uuid[])`, [insertedIds]);
        await db.query(
          `SELECT setval('seq_case_code', (SELECT COALESCE(MAX(SUBSTRING(code FROM '\\d+$')::int), 2) FROM cases), true)`,
        );
      }
    }
  });
});
