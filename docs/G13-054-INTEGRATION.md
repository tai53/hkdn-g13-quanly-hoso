
# G13-054 - Audit Logs

## 1. Mục đích

Triển khai AuditLogsService.log() để các module Backend
ghi nhật ký thực tế vào bảng audit_logs trong PostgreSQL.

Tuân thủ hợp đồng G13-047 và khung module G13-048.

## 2. Phạm vi triển khai

- Ghi nhật ký bằng DatabaseService dùng chung.
- Sử dụng câu lệnh SQL có tham số.
- Giới hạn username tối đa 50 ký tự.
- Giới hạn ip_address tối đa 45 ký tự.
- Giữ nguyên giá trị null.
- Kiểm tra action và result hợp lệ.
- Tự bắt lỗi ghi nhật ký và ghi lỗi bằng server logger.
- Không phát tán lỗi audit ra module gọi hàm.

Không thay đổi Database Schema, Shared Contracts
hoặc dependencies của dự án.

## 3. Hợp đồng sử dụng

```ts
type AuditAction =
  | 'LOGIN'
  | 'LOGOUT'
  | 'CREATE'
  | 'UPDATE'
  | 'DEACTIVATE'
  | 'VIEW';

type AuditResult = 'SUCCESS' | 'FAILED';

interface AuditLogInput {
  user_id: string | null;
  username: string | null;
  case_id: string | null;
  action: AuditAction;
  result: AuditResult;
  ip_address: string | null;
}
```

Chữ ký hàm:

```ts
async log(input: AuditLogInput): Promise<void>
```

## 4. Hướng dẫn tích hợp

### 4.1. Import module

Thêm AuditLogsModule vào imports của module sử dụng.

```ts
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
```

### 4.2. Inject Service

```ts
import { AuditLogsService } from '../audit-logs/audit-logs.service';

constructor(
  private readonly auditLogs: AuditLogsService,
) {}
```

### 4.3. Ví dụ đăng nhập thành công

```ts
await this.auditLogs.log({
  user_id: user.id,
  username: user.username,
  case_id: null,
  action: 'LOGIN',
  result: 'SUCCESS',
  ip_address: ipAddress,
});
```

### 4.4. Ví dụ đăng nhập thất bại

```ts
await this.auditLogs.log({
  user_id: null,
  username: username,
  case_id: null,
  action: 'LOGIN',
  result: 'FAILED',
  ip_address: ipAddress,
});
```

### 4.5. Ví dụ tạo hồ sơ thành công

```ts
await this.auditLogs.log({
  user_id: currentUser.id,
  username: currentUser.username,
  case_id: createdCase.id,
  action: 'CREATE',
  result: 'SUCCESS',
  ip_address: ipAddress,
});
```

Các biến trong ví dụ được cung cấp bởi module gọi.
Chỉ ghi SUCCESS sau khi nghiệp vụ tương ứng thành công.

## 5. Quy tắc xử lý lỗi

AuditLogsService tự xử lý lỗi chuẩn hóa dữ liệu
và lỗi truy vấn PostgreSQL.

Lỗi audit được ghi nhận bằng server logger,
không throw/reject lỗi audit thông thường ra caller.

Promise<void> hoàn tất không đồng nghĩa
với việc bản ghi chắc chắn đã được lưu.

Không truyền mật khẩu, password_hash, JWT,
token hoặc thông tin nhạy cảm vào audit log.

## 6. Kiểm thử

### Unit Test

File: backend/test/audit-logs.unit.test.cjs

- Sáu loại action hợp lệ.
- SQL parameters.
- Giá trị NULL.
- Giới hạn độ dài.
- Unicode.
- Action/result không hợp lệ.
- Lỗi truy vấn Database.
- Dữ liệu có dạng SQL.
- Dữ liệu sai kiểu.

### Integration Test

File: backend/test/audit-logs.integration.test.cjs

- Ghi PostgreSQL thật.
- Giá trị NULL và FAILED.
- Giới hạn VARCHAR.
- Quan hệ case_id.
- Xử lý UUID không hợp lệ.
- Xử lý lỗi khóa ngoại.
- Dependency Injection giữa các module.
- Không làm hỏng chức năng đọc hồ sơ khi audit thất bại.

### Cách chạy

Sau khi chuẩn bị dependencies và các biến môi trường
trong môi trường kiểm thử độc lập:

```sh
npm run typecheck
npm run build
node --test test/audit-logs.unit.test.cjs
node --test test/audit-logs.integration.test.cjs
```

Integration Test yêu cầu Database kiểm thử riêng:

- DB_HOST=g13-054-db
- DB_NAME=g13_054_test

Database cần được khởi tạo bằng schema và seed của nhóm.
Không chạy Integration Test trên Database chính.

## 7. Kết quả kiểm thử ngày 04/12/2026

- Typecheck: PASS.
- Build: PASS.
- Unit Test: PASS.
- Integration Test: PASS, 8 kịch bản.
- Ghi thành công 5 bản ghi Audit Logs.
- Xử lý thành công 3 lỗi PostgreSQL.

| Bảng | Trước test | Sau test |
|---|---:|---:|
| users | 5 | 5 |
| cases | 2 | 2 |
| audit_logs | 3 | 8 |

## 8. Giới hạn và lưu ý

Kiểm thử tích hợp sử dụng module kiểm thử riêng,
không thay thế module nghiệp vụ chính thức.

Auth, Users và Cases hiện đều đã gọi `AuditLogsService`.

Chưa kiểm thử sự cố Database mất kết nối kéo dài,
truy vấn bị treo hoặc cơ chế retry.

Hiện đã có API truy xuất nhật ký `GET /api/audit-logs`
tại `audit-logs.controller.ts` (yêu cầu quyền `AUDIT_LOG_VIEW`).
Không triển khai giao diện Audit Logs hoặc thay đổi schema
trong phạm vi G13-054.

## 9. Thông tin triển khai

- Task: G13-054
- Sprint: SP05
- Branch: feat/g13-054
- Base commit: bd40ff9
- Người thực hiện: Võ Thành Đạt
