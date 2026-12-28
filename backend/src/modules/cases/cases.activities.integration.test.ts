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

describe('POST /api/cases/:id/activities (PostgreSQL + HTTP integration - G13-090)', () => {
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

  it('kiểm tra phân quyền, tạo diễn biến theo UUID/mã hồ sơ, cập nhật trạng thái và lưu đúng PostgreSQL', async () => {
    const startedAt = new Date();
    const officerId = '33333333-3333-3333-3333-333333333302';
    const intakeId = '33333333-3333-3333-3333-333333333301';
    const managerId = '33333333-3333-3333-3333-333333333303';
    const adminId = '33333333-3333-3333-3333-333333333304';

    const signToken = (sub: string, username: string) =>
      jwtService.signAsync({ sub, username, jti: randomUUID() });

    const [officerToken, intakeToken, managerToken, adminToken] = await Promise.all([
      signToken(officerId, 'xuly01'),
      signToken(intakeId, 'tiepnhan01'),
      signToken(managerId, 'quanly01'),
      signToken(adminId, 'admin'),
    ]);

    const [tempCase] = await db.query<{ id: string; code: string; status: string }>(
      `INSERT INTO cases (title, location, summary, assignee_id)
       VALUES ($1, $2, $3, $4::uuid)
       RETURNING id, code, status`,
      ['[G13-090] Hồ sơ test diễn biến', 'Quận 1, TP.HCM', 'Test tạo diễn biến', officerId],
    );

    try {
      // 1. Thiếu token -> 401
      const unauthRes = await fetch(`${baseUrl}/cases/${tempCase.id}/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Chưa đăng nhập' }),
      });
      assert.equal(unauthRes.status, 401);

      // 2. Tài khoản không có quyền ACTIVITY_CREATE -> 403
      for (const token of [intakeToken, managerToken, adminToken]) {
        const forbiddenRes = await fetch(`${baseUrl}/cases/${tempCase.id}/activities`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ content: 'Không có quyền' }),
        });
        assert.equal(forbiddenRes.status, 403);
      }

      // 3. Dữ liệu không hợp lệ (rỗng, null, new_status sai) -> 400
      for (const badBody of [{}, { content: null }, { content: '   ' }, { new_status: null }, { new_status: 'CLOSED' }]) {
        const badRes = await fetch(`${baseUrl}/cases/${tempCase.id}/activities`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${officerToken}`,
          },
          body: JSON.stringify(badBody),
        });
        assert.equal(badRes.status, 400);
      }

      // 4. Hồ sơ không tồn tại -> 404 cố định
      const missingRes = await fetch(`${baseUrl}/cases/HS-1900-9999/activities`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${officerToken}`,
        },
        body: JSON.stringify({ content: 'Hồ sơ không tồn tại' }),
      });
      assert.equal(missingRes.status, 404);
      const missingBody = (await missingRes.json()) as { message: string };
      assert.equal(missingBody.message, 'Không tìm thấy hồ sơ vụ việc');

      // 5. Ghi nhận diễn biến kèm cập nhật trạng thái (RECEIVED -> IN_PROGRESS) bằng UUID
      const act1Res = await fetch(`${baseUrl}/cases/${tempCase.id}/activities`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${officerToken}`,
        },
        body: JSON.stringify({
          content: '  Tiến hành xác minh hiện trường  ',
          new_status: 'IN_PROGRESS',
          actor_id: intakeId, // trường lạ phải bị whitelist bỏ qua, luôn lấy actor từ token
        }),
      });
      assert.equal(act1Res.status, 201);
      const act1 = (await act1Res.json()) as Record<string, unknown>;
      assert.equal(act1.case_id, tempCase.id);
      assert.equal(act1.actor_id, officerId);
      assert.equal(act1.actor_name, 'Trần Minh Tâm');
      assert.equal(act1.content, 'Tiến hành xác minh hiện trường');
      assert.equal(act1.old_status, 'RECEIVED');
      assert.equal(act1.new_status, 'IN_PROGRESS');
      assert.ok(typeof act1.created_at === 'string' && !Number.isNaN(Date.parse(act1.created_at)));

      // 6. Ghi nhận diễn biến tiếp theo theo mã hồ sơ (code) và không đổi trạng thái
      const act2Res = await fetch(`${baseUrl}/cases/${tempCase.code}/activities`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${officerToken}`,
        },
        body: JSON.stringify({ content: 'Đã lấy lời khai người liên quan' }),
      });
      assert.equal(act2Res.status, 201);
      const act2 = (await act2Res.json()) as Record<string, unknown>;
      assert.equal(act2.case_id, tempCase.id);
      assert.equal(act2.actor_id, officerId);
      assert.equal(act2.old_status, null);
      assert.equal(act2.new_status, null);

      // 7. Kiểm tra GET /api/cases/:id trả đúng trạng thái mới của hồ sơ và đủ diễn biến
      const detailRes = await fetch(`${baseUrl}/cases/${tempCase.id}`, {
        headers: { Authorization: `Bearer ${officerToken}` },
      });
      assert.equal(detailRes.status, 200);
      const detail = (await detailRes.json()) as {
        status: string;
        activities: Array<{ id: string; content: string; actor_id: string }>;
      };
      assert.equal(detail.status, 'IN_PROGRESS');
      assert.equal(detail.activities.length, 2);
      assert.ok(detail.activities.some((a) => a.id === act1.id && a.actor_id === officerId));
      assert.ok(detail.activities.some((a) => a.id === act2.id && a.actor_id === officerId));
    } finally {
      await db.query(
        `DELETE FROM audit_logs WHERE (case_id = $1::uuid OR user_id = $2::uuid) AND created_at >= $3`,
        [tempCase.id, officerId, startedAt],
      );
      await db.query(`DELETE FROM case_activities WHERE case_id = $1::uuid`, [tempCase.id]);
      await db.query(`DELETE FROM cases WHERE id = $1::uuid`, [tempCase.id]);
      await db.query(
        `SELECT setval('seq_case_code', (SELECT COALESCE(MAX(SUBSTRING(code FROM '\\d+$')::int), 2) FROM cases), true)`,
      );
    }
  });
});
