import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { compileNamedQuery, DatabaseService, NamedParams } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditLogInput } from '../audit-logs/audit-logs.types';
import { PERMISSIONS_KEY } from '../auth/auth.decorators';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';
import { SearchCasesQuery } from './dto/search-cases.query';

const ACTOR: CurrentUserContext = {
  id: '33333333-3333-3333-3333-333333333302',
  username: 'xuly01',
  full_name: 'Trần Thị Bình',
  role_id: '11111111-1111-1111-1111-111111111102',
  role_code: 'CASE_OFFICER',
  permissions: ['CASE_VIEW', 'CASE_UPDATE'],
};
const CASE_ID = '44444444-4444-4444-4444-444444444401';
const IP = '127.0.0.1';

/** Không lọc gì: mọi tham số lọc đều null. */
const NO_FILTER = {
  keyword: null,
  status: null,
  assignee_id: null,
  unassigned: null,
  from_ts: null,
  to_ts: null,
  to_date: null,
};

interface QueryCall {
  sql: string;
  params: NamedParams;
  /** Câu SQL sau khi đổi :ten thành $1, $2... (đúng như gửi cho PostgreSQL). */
  compiled: string;
  values: unknown[];
}

/** Database giả: ghi lại câu SQL + tham số (chạy compileNamedQuery thật), trả dữ liệu mẫu theo bảng. */
function createFakes(opts: { total?: number; caseExists?: boolean } = {}) {
  const calls: QueryCall[] = [];
  const auditCalls: AuditLogInput[] = [];

  const db = {
    async queryNamed(sql: string, params: NamedParams) {
      const { text, values } = compileNamedQuery(sql, params);
      calls.push({ sql, params, compiled: text, values });
      if (sql.includes('COUNT(*)')) return [{ total: opts.total ?? 0 }];
      if (sql.includes('FROM cases c') && sql.includes('LIMIT')) return [{ id: CASE_ID, code: 'HS-2026-0001' }];
      if (sql.includes('FROM cases c')) {
        return opts.caseExists === false ? [] : [{ id: CASE_ID, code: 'HS-2026-0001', assignee_name: ACTOR.full_name }];
      }
      if (sql.includes('FROM case_activities')) return [{ id: 'act-1' }];
      if (sql.includes('FROM attachments')) return [{ id: 'att-1' }];
      if (sql.includes('FROM subjects')) return [{ id: 'sub-1' }];
      if (sql.includes('FROM vehicles')) return [{ id: 'veh-1' }];
      throw new Error(`SQL không mong đợi: ${sql}`);
    },
  } as unknown as DatabaseService;

  const auditLogs = {
    async log(input: AuditLogInput) {
      auditCalls.push(input);
    },
  } as unknown as AuditLogsService;

  return { service: new CasesService(db, auditLogs), calls, auditCalls };
}

/** Tạo query giống ValidationPipe({ transform: true }): chuỗi từ URL được ép kiểu, có giá trị mặc định. */
const toQuery = (plain: Record<string, unknown> = {}) => plainToInstance(SearchCasesQuery, plain);

const countCall = (calls: QueryCall[]) => calls.find((c) => c.sql.includes('COUNT(*)'))!;
const listCall = (calls: QueryCall[]) => calls.find((c) => c.sql.includes('LIMIT'))!;

describe('CasesService.search – GET /cases (G13-061)', () => {
  it('không lọc: trả PageResponse mặc định page=1, limit=10, mới nhất trước', async () => {
    const { service, calls } = createFakes({ total: 25 });

    const result = await service.search(toQuery());

    assert.deepEqual(result, { items: [{ id: CASE_ID, code: 'HS-2026-0001' }], total: 25, page: 1, limit: 10 });
    assert.deepEqual(countCall(calls).params, NO_FILTER);
    assert.deepEqual(listCall(calls).params, { ...NO_FILTER, limit: 10, offset: 0 });
    assert.match(listCall(calls).sql, /ORDER BY c\.created_at DESC, c\.id DESC/);
    assert.match(listCall(calls).sql, /LEFT JOIN users u ON c\.assignee_id = u\.id/);
  });

  it('câu SQL cố định: đổi đúng sang $n, giữ ép kiểu, không còn :ten', async () => {
    const { service, calls } = createFakes();

    await service.search(toQuery({ status: 'RECEIVED' }));

    const { compiled, values } = listCall(calls);
    assert.match(compiled, /\$1::text IS NULL OR c\.code ILIKE \$1 ESCAPE '\\' OR c\.title ILIKE \$1 ESCAPE '\\'/);
    assert.match(compiled, /\$2::text IS NULL OR c\.status = \$2/);
    assert.match(compiled, /LIMIT \$8 OFFSET \$9/);
    assert.doesNotMatch(compiled, /(^|[^:]):[a-z_]+/);
    assert.deepEqual(values, [null, 'RECEIVED', null, null, null, null, null, 10, 0]);
  });

  it('phân trang: page=3, limit=5 thì OFFSET 10', async () => {
    const { service, calls } = createFakes();

    const result = await service.search(toQuery({ page: '3', limit: '5' }));

    assert.equal(result.page, 3);
    assert.equal(result.limit, 5);
    assert.equal(listCall(calls).params.limit, 5);
    assert.equal(listCall(calls).params.offset, 10);
  });

  it('keyword: tìm theo mã hoặc tiêu đề, được trim và thoát ký tự % _ \\', async () => {
    const { service, calls } = createFakes();

    await service.search(toQuery({ keyword: '  50%_a\\b  ' }));

    assert.equal(countCall(calls).params.keyword, '%50\\%\\_a\\\\b%');
  });

  it('keyword chỉ có khoảng trắng thì bỏ qua', async () => {
    const { service, calls } = createFakes();

    await service.search(toQuery({ keyword: '   ' }));

    assert.equal(countCall(calls).params.keyword, null);
  });

  it('kết hợp nhiều điều kiện: cùng tham số cho câu đếm và câu lấy dữ liệu', async () => {
    const { service, calls } = createFakes();

    await service.search(
      toQuery({
        keyword: 'HS-2026',
        status: 'IN_PROGRESS',
        assignee_id: ACTOR.id,
        unassigned: 'false',
        from: '2026-12-01T00:00:00+07:00',
        to: '2026-12-31T23:59:59+07:00',
      }),
    );

    const expected = {
      keyword: '%HS-2026%',
      status: 'IN_PROGRESS',
      assignee_id: ACTOR.id,
      unassigned: false,
      from_ts: '2026-12-01T00:00:00+07:00',
      to_ts: '2026-12-31T23:59:59+07:00',
      to_date: null,
    };
    assert.deepEqual(countCall(calls).params, expected);
    assert.deepEqual(listCall(calls).params, { ...expected, limit: 10, offset: 0 });
  });

  it('kết hợp assignee_id và unassigned=false vẫn giữ đúng giá trị', async () => {
    const { service, calls } = createFakes();

    await service.search(toQuery({ assignee_id: ACTOR.id, unassigned: 'false' }));

    assert.equal(countCall(calls).params.assignee_id, ACTOR.id);
    assert.equal(countCall(calls).params.unassigned, false);
  });

  it('unassigned=true: truyền unassigned=true, sinh điều kiện c.assignee_id IS NULL cho đếm và danh sách', async () => {
    const { service, calls } = createFakes({ total: 0 });

    const emptyRes = await service.search(toQuery({ unassigned: 'true' }));

    assert.equal(emptyRes.total, 0);
    assert.equal(countCall(calls).params.unassigned, true);
    assert.equal(listCall(calls).params.unassigned, true);
    assert.match(countCall(calls).sql, /c\.assignee_id IS NULL/);
    assert.match(listCall(calls).sql, /c\.assignee_id IS NULL/);
  });

  it('unassigned=true kết hợp assignee_id: 400, không truy vấn database', async () => {
    const { service, calls } = createFakes();

    await assert.rejects(
      service.search(toQuery({ unassigned: 'true', assignee_id: ACTOR.id })),
      BadRequestException,
    );
    assert.equal(calls.length, 0);
  });

  it('to chỉ có ngày: lấy trọn ngày đó (so với ngày kế tiếp)', async () => {
    const { service, calls } = createFakes();

    await service.search(toQuery({ to: '2026-12-31' }));

    assert.equal(countCall(calls).params.to_date, '2026-12-31');
    assert.equal(countCall(calls).params.to_ts, null);
    assert.match(countCall(calls).sql, /c\.created_at < :to_date::date \+ 1/);
  });

  it('from sau to: 400, không truy vấn database', async () => {
    const { service, calls } = createFakes();

    await assert.rejects(service.search(toQuery({ from: '2026-12-31', to: '2026-12-01' })), BadRequestException);
    assert.equal(calls.length, 0);
  });
});

describe('SearchCasesQuery – kiểm tra dữ liệu đầu vào', () => {
  const errorsOf = async (plain: Record<string, unknown>) =>
    (await validate(toQuery(plain))).map((e) => e.property);

  it('query hợp lệ không có lỗi', async () => {
    assert.deepEqual(
      await errorsOf({ page: '2', limit: '100', status: 'COMPLETED', unassigned: 'true', from: '2026-12-01' }),
      [],
    );
  });

  it('từ chối status lạ, assignee_id sai UUID, unassigned sai giá trị, ngày sai định dạng', async () => {
    assert.deepEqual(await errorsOf({ status: 'CLOSED' }), ['status']);
    assert.deepEqual(await errorsOf({ assignee_id: 'abc' }), ['assignee_id']);
    assert.deepEqual(await errorsOf({ unassigned: 'yes' }), ['unassigned']);
    assert.deepEqual(await errorsOf({ from: '31/12/2026' }), ['from']);
  });

  it('page < 1 hoặc limit > 100 trả lỗi thay vì tự đổi', async () => {
    assert.deepEqual(await errorsOf({ page: '0' }), ['page']);
    assert.deepEqual(await errorsOf({ limit: '101' }), ['limit']);
  });
});

describe('CasesService.findOne – GET /cases/:id (G13-061)', () => {
  it('trả chi tiết kèm diễn biến, tệp, đối tượng, phương tiện và ghi nhật ký VIEW SUCCESS', async () => {
    const { service, auditCalls } = createFakes();

    const detail = await service.findOne(CASE_ID, ACTOR, IP);

    assert.equal(detail.id, CASE_ID);
    assert.equal(detail.assignee_name, ACTOR.full_name);
    assert.deepEqual(detail.activities, [{ id: 'act-1' }]);
    assert.deepEqual(detail.attachments, [{ id: 'att-1' }]);
    assert.deepEqual(detail.subjects, [{ id: 'sub-1' }]);
    assert.deepEqual(detail.vehicles, [{ id: 'veh-1' }]);
    assert.deepEqual(auditCalls, [{
      user_id: ACTOR.id, username: ACTOR.username, case_id: CASE_ID, action: 'VIEW', result: 'SUCCESS', ip_address: IP,
    }]);
  });

  it('nhận UUID hoặc mã hồ sơ bằng cùng một câu SQL', async () => {
    const { service, calls } = createFakes();

    await service.findOne('HS-2026-0001', ACTOR, IP);

    assert.match(calls[0].sql, /c\.code = :key OR c\.id::text = :key/);
    assert.deepEqual(calls[0].values, ['HS-2026-0001']);
  });

  it('chỉ lấy tệp chưa gỡ; dữ liệu liên quan đều lọc theo id hồ sơ', async () => {
    const { service, calls } = createFakes();

    await service.findOne('HS-2026-0001', ACTOR, IP);

    const related = calls.slice(1);
    assert.equal(related.length, 4);
    for (const c of related) assert.deepEqual(c.params, { case_id: CASE_ID });
    assert.match(related.find((c) => c.sql.includes('FROM attachments'))!.sql, /is_removed = FALSE/);
  });

  it('không tìm thấy: 404 với thông báo cố định không chứa chuỗi nhập, không truy vấn dữ liệu liên quan, ghi nhật ký VIEW FAILED', async () => {
    const { service, calls, auditCalls } = createFakes({ caseExists: false });
    const maliciousInput = `' OR 1=1--`;

    await assert.rejects(
      service.findOne(maliciousInput, ACTOR, IP),
      (err: unknown) => {
        assert.ok(err instanceof NotFoundException);
        assert.equal(err.message, 'Không tìm thấy hồ sơ vụ việc');
        assert.equal(err.message.includes(maliciousInput), false);
        return true;
      },
    );

    assert.equal(calls.length, 1);
    assert.deepEqual(auditCalls.map((a) => [a.action, a.result, a.case_id]), [['VIEW', 'FAILED', null]]);
  });
});

describe('CasesController – quyền (G13-061)', () => {
  it('GET /cases và GET /cases/:id yêu cầu quyền CASE_VIEW', () => {
    assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, CasesController.prototype.search), ['CASE_VIEW']);
    assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, CasesController.prototype.findOne), ['CASE_VIEW']);
  });
});
