# Hợp đồng dùng chung giữa các module

## 1. Quy tắc API và dữ liệu chung

### Danh sách phân trang

Khi endpoint trả về danh sách phân trang, response có dạng:

```ts
interface PageResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

interface PageQuery {
  page?: number;
  limit?: number;
}
```

- `items`: các bản ghi của trang hiện tại.
- `total`: tổng số bản ghi thỏa điều kiện lọc, trước khi phân trang.
- `page`, `limit`: số trang và số bản ghi mỗi trang; đều là số nguyên JSON.
- Tên trường dùng đúng `items`, `total`, `page`, `limit` ở tất cả module.
- Nếu không truyền query params: mặc định `page = 1`, `limit = 10`.
- `page` phải là số nguyên từ `1` trở lên; `limit` phải là số nguyên từ `1`
  đến `100`. Giá trị ngoài phạm vi trả `400` thay vì âm thầm đổi query.

Đây là quy ước cho endpoint phân trang mới. `GET /cases` (`CasesService.search()`)
đã theo response này từ G13-061.

### Lỗi HTTP

Response lỗi chuẩn chỉ có dạng:

```json
{ "message": "Mô tả lỗi" }
```

| HTTP status | Dùng khi |
|---|---|
| `400` | Dữ liệu đầu vào không hợp lệ hoặc yêu cầu sai |
| `401` | Chưa xác thực hoặc thông tin xác thực không hợp lệ |
| `403` | Đã xác thực nhưng thiếu quyền |
| `404` | Không tìm thấy tài nguyên |
| `409` | Xung đột dữ liệu, ví dụ giá trị duy nhất đã tồn tại |

Không trả thêm `detail`, stack trace hay dữ liệu nội bộ trong response lỗi.
Lỗi ngoài các trường hợp trên tiếp tục được xử lý theo filter chung của ứng
dụng. Đây là hợp đồng mục tiêu; trong code hiện tại, `AllExceptionsFilter`
vẫn trả thêm `detail` cho lỗi PostgreSQL `23505`, cần được chỉnh riêng để
khớp hoàn toàn quy ước này.

## 2. Hợp đồng giữa các module

Kiểu TypeScript dưới đây dùng tên cột theo schema hiện tại. PostgreSQL `UUID`
được biểu diễn bằng `string`; `TIMESTAMPTZ` là `Date` trong bản ghi backend
và được JSON serialize thành chuỗi ISO 8601. Các kiểu kết quả dưới đây là hợp
đồng giữa các module; phần nào đã có implementation được ghi cụ thể bên dưới.

### 2.1 `users` cung cấp cho `auth`

```ts
type PermissionCode =
  | 'CASE_CREATE'
  | 'CASE_VIEW'
  | 'CASE_UPDATE'
  | 'CASE_ASSIGN'
  | 'ACTIVITY_CREATE'
  | 'ATTACHMENT_MANAGE'
  | 'SUBJECT_MANAGE'
  | 'VEHICLE_MANAGE'
  | 'USER_ROLE_MANAGE'
  | 'AUDIT_LOG_VIEW';

interface AuthUserRecord {
  id: string;
  username: string;
  password_hash: string;
  full_name: string;
  role_id: string;
  role_code: string;
  permissions: PermissionCode[];
  is_active: boolean;
}

interface UserRecord {
  id: string;
  username: string;
  full_name: string;
  role_id: string;
  role_code: string;
  permissions: PermissionCode[];
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}
```

| Hàm | Tham số | Kết quả |
|---|---|---|
| `UsersService.findByUsername(username)` | `username: string` | `Promise<AuthUserRecord \| null>` |
| `UsersService.findById(id)` | `id: string` (UUID) | `Promise<UserRecord \| null>` |

`findByUsername` trả `password_hash` nội bộ để `auth` kiểm tra mật khẩu; không
được đưa trường này vào response API, payload người dùng hiện tại hay log.
`findById` không trả `password_hash`. Hai hàm trả `null` nếu không tìm thấy;
`auth` chịu trách nhiệm quyết định phản hồi `401`.

Cả hai hàm lấy `role_code` từ `roles.code` và danh sách `permissions` bằng
JOIN `roles` → `role_permissions` → `permissions`; module `auth` dùng trực
tiếp dữ liệu này, không tự viết lại truy vấn JOIN. Khi vai trò chưa được gán
quyền, `permissions` trả về mảng rỗng (`[]`), không phải `null`.

### API đọc tài khoản và vai trò

Các endpoint dưới đây được bảo vệ bằng `JwtAuthGuard` và quyền
`USER_ROLE_MANAGE`:

| Endpoint | Kết quả |
|---|---|
| `GET /api/users` | `PageResponse<UserRecord>`; hỗ trợ `page`, `limit`, `search` hoặc `q`, `role_id` hoặc `role_code`, và `is_active=true|false` |
| `GET /api/users/:id` | `UserRecord`; UUID sai định dạng trả `400`, không tìm thấy trả `404` |
| `GET /api/roles` | Danh sách vai trò (`id`, `code`, `name`, `description`, `permissions`) |

Danh sách tài khoản dùng mặc định `page = 1`, `limit = 10`; `limit` tối đa
100. `UserRecord` không chứa `password_hash`. `permissions` luôn là mảng,
kể cả khi vai trò chưa được gán quyền.

### 2.2 `audit-logs` cung cấp cho `users`, `auth`, `cases`

```ts
type AuditAction =
  | 'LOGIN'
  | 'LOGOUT'
  | 'CREATE'
  | 'UPDATE'
  | 'ASSIGN'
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

| Hàm | Tham số | Kết quả |
|---|---|---|
| `AuditLogsService.log(input)` | `input: AuditLogInput` | `Promise<void>` |
| `AuditLogsService.logInTransaction(tx, input)` | `tx: DatabaseTransaction, input: AuditLogInput` | `Promise<void>` |

`log` ghi vào `audit_logs`; `user_id`, `username`, `case_id` và `ip_address`
theo nullability của schema. Với hoạt động không gắn hồ sơ, `case_id` là
`null`. `action` chỉ dùng các mã trong union trên; cột SQL hiện là
`VARCHAR(50)` và chưa có CHECK constraint cho tập giá trị này.

Trước khi INSERT, `log` tự cắt `username` tối đa 50 ký tự và `ip_address` tối
đa 45 ký tự để khớp `VARCHAR(50)` và `VARCHAR(45)` trong schema. Giá trị
`null` được giữ nguyên.

Quy ước hành động: `LOGIN`/`LOGOUT` cho xác thực; `CREATE`/`UPDATE` cho tạo mới/cập nhật dữ liệu;
`DEACTIVATE` cho vô hiệu hóa tài khoản hoặc bản ghi; `VIEW` cho truy cập dữ
liệu cần kiểm toán. `result` ghi `SUCCESS` hoặc `FAILED`, bao gồm cả lần
đăng nhập thất bại và lần thử bằng username chưa tồn tại. Với username chưa có
tài khoản, `user_id` là `null`, còn `username` lưu username đã nhập.
`created_at` do database tự ghi thời điểm xảy ra thao tác.

`ASSIGN` ghi nhận hành động tự nhận hồ sơ thành công (G13-096); không ghi
thêm `CREATE` hoặc `UPDATE` cho cùng thao tác claim.

`log` tự bắt lỗi khi ghi audit, ghi lỗi bằng logger phía server và không
throw/reject lỗi audit ra caller. Lỗi audit không được làm hỏng luồng nghiệp
vụ chính. Không ghi mật khẩu, `password_hash`, token hay nội dung nhạy cảm vào
log.

Riêng G13-096, `logInTransaction` ghi bằng connection của transaction hiện tại
và truyền lỗi ra caller để rollback cả cập nhật hồ sơ, diễn biến và audit.
Claim thất bại không tạo diễn biến tự nhận hoặc audit `ASSIGN`.

API đọc nhật ký `GET /api/audit-logs` yêu cầu đăng nhập và quyền
`AUDIT_LOG_VIEW`. Query hỗ trợ `account` (tìm username/họ tên), `user_id`,
`action`, `case_id`, `result`, `from`, `to`, `page` và `limit`. Response dùng
`PageResponse<AuditLogRecord>`; bản ghi mới nhất được trả trước. `from` và
`to` nhận ISO 8601; nếu `to` chỉ có ngày `YYYY-MM-DD`, endpoint tính trọn ngày.

### 2.3 `auth` cung cấp cho toàn ứng dụng

```ts
interface CurrentUserContext {
  id: string;
  username: string;
  full_name: string;
  role_id: string;
  role_code: string;
  permissions: PermissionCode[];
}

declare function CurrentUser(): ParameterDecorator;
declare function RequirePermissions(...codes: PermissionCode[]): CustomDecorator<string>;
declare function Public(): CustomDecorator<string>;
```

| API | Đầu vào | Kết quả / tác dụng |
|---|---|---|
| `@CurrentUser()` | Không có tham số | `ParameterDecorator`; cung cấp `CurrentUserContext` đã xác thực cho handler |
| `@RequirePermissions(...codes)` | `...codes: PermissionCode[]` | `CustomDecorator<string>`; chỉ cho qua khi người dùng có đủ tất cả mã quyền yêu cầu |
| `@Public()` | Không có tham số | `CustomDecorator<string>`; đánh dấu route không cần xác thực |

`CurrentUserContext` là dữ liệu đã xác thực, không bao gồm `password_hash`.
`permissions` chứa mã quyền từ `permissions.code`; guard phải trả `401` khi
chưa xác thực và `403` khi không đủ quyền. `@Public()` bỏ qua yêu cầu xác thực
cho route được đánh dấu; không tự cấp quyền cho route khác.

**Guard (`JwtAuthGuard`, `modules/auth/jwt-auth.guard.ts`)** — đọc header
`Authorization: Bearer <token>`, xác minh token bằng `JWT_SECRET` (HS256), tải
lại tài khoản bằng `UsersService.findById(payload.sub)` rồi kiểm tra:

| Trường hợp | Kết quả |
|---|---|
| Thiếu token / sai định dạng / token sai chữ ký / token hết hạn | `401` |
| Token không có `jti` (cấp trước G13-078) hoặc đã bị thu hồi khi đăng xuất | `401` |
| Tài khoản không còn tồn tại hoặc `is_active = false` | `401` |
| Thiếu ít nhất một mã quyền trong `@RequirePermissions(...)` | `403` |
| Hợp lệ | Gắn `CurrentUserContext` vào `request.user`, nội dung token vào `request.token` |

Payload token: `{ sub: <users.id>, username, jti }` (`jti` là UUID riêng của từng
lần đăng nhập, `iat`/`exp` do JWT tự thêm); quyền luôn lấy mới từ DB, không lưu
trong token. Guard đã được đăng ký toàn cục bằng `APP_GUARD` trong
`auth.module.ts`; các route công khai (như `login`) dùng `@Public()` tại
`auth.controller.ts`.
`@CurrentUser()` chỉ trả `request.user` do guard gắn; nếu không có user đã xác
thực thì trả `401`, không dùng dữ liệu STUB.

### API xác thực

| Endpoint | Xác thực | Kết quả |
|---|---|---|
| `POST /api/auth/login` | Công khai | `200` và `{ access_token, user }`; `user` là `UserRecord`, không có `password_hash` |
| `POST /api/auth/logout` | Bearer JWT | `200` và `{ "message": "Đăng xuất thành công" }`; token vừa dùng bị thu hồi |
| `GET /api/auth/me` | Bearer JWT | `200` và `UserRecord` mới nhất từ DB; tài khoản không tồn tại/bị khóa trả `401` |

Request đăng nhập:

```json
{
  "username": "admin",
  "password": "your-password"
}
```

Response thành công (các giá trị chỉ là ví dụ):

```json
{
  "access_token": "<JWT>",
  "user": {
    "id": "33333333-3333-3333-3333-333333333304",
    "username": "admin",
    "full_name": "Quản Trị Viên",
    "role_id": "11111111-1111-1111-1111-111111111104",
    "role_code": "SYSTEM_ADMIN",
    "permissions": ["AUDIT_LOG_VIEW", "USER_ROLE_MANAGE"],
    "is_active": true,
    "created_at": "2026-12-01T00:00:00.000Z",
    "updated_at": "2026-12-02T00:00:00.000Z"
  }
}
```

Thiếu/sai kiểu/chuỗi rỗng trong request trả `400`. User không tồn tại, mật
khẩu sai hoặc tài khoản bị vô hiệu hóa đều trả cùng lỗi `401`:
`{ "message": "Tên đăng nhập hoặc mật khẩu không đúng" }`; phản hồi không làm
lộ username có tồn tại hay không.

Thu hồi token (G13-078): logout lưu `jti` của token đang dùng vào bảng
`revoked_tokens` qua `TokenRevocationService`; `JwtAuthGuard` kiểm tra bảng này ở
mỗi request cần xác thực. Chỉ phiên vừa đăng xuất mất hiệu lực, các phiên khác
của cùng tài khoản vẫn dùng được. Dòng của token đã hết hạn được dọn ở lần đăng
xuất sau. Không lưu token vào database.

Login và logout ghi `LOGIN`/`LOGOUT` vào `audit_logs` với kết quả, user,
username và IP theo `AuditLogInput`. Schema hiện không có cột chi tiết nguyên
nhân thất bại; lý do tổng quát được ghi ở server logger, không thêm trường
không có trong schema. Không ghi password, hash hoặc token.

`AuthModule` đăng ký `AuthController`/`AuthService`, `JwtModule`,
`UsersCoreModule`, `AuditLogsModule` và `JwtAuthGuard` toàn cục (`APP_GUARD`).
Login dùng `@Public()`; logout và `/me` được bảo vệ bởi `JwtAuthGuard` toàn cục
nhưng không yêu cầu permission nghiệp vụ.

### 2.4 Dữ liệu hồ sơ vụ việc

Các kiểu phía frontend nằm trong `frontend/src/types/cases.ts`. Backend dùng
`backend/src/modules/cases/cases.types.ts`. Ngày giờ trong phản hồi JSON là
chuỗi ISO 8601, còn kiểu `Date` được dùng trong bản ghi backend.

| Endpoint | HTTP | Dữ liệu trả về |
|---|---|---|
| `GET /api/cases` | `200` | `PageResponse<CaseSummary>` gồm `items`, `total`, `page`, `limit` |
| `GET /api/cases/:id` | `200`; `403` nếu ngoài phạm vi của vai trò; `404` nếu không tìm thấy | `CaseDetail` gồm thông tin hồ sơ, `assignee_name`, `created_by_name`, `activities`, `attachments`, `subjects`, `vehicles` |
| `POST /api/cases` | `201` | `CreatedCase` gồm hồ sơ vừa tạo và `activities` ban đầu |
| `POST /api/cases/:id/claim` | `200`; `403` nếu không phải `CASE_OFFICER`; `404`; `409` nếu đã có người nhận hoặc không còn `RECEIVED` | `CaseRecord` sau khi nhận (`IN_PROGRESS`) |
| `POST /api/cases/:id/activities` | `201`; `400` nếu thiếu cả `content` và `new_status`; `404` nếu không tìm thấy hoặc ngoài phạm vi | `CaseActivity` vừa tạo |

`created_by_name` là họ tên người tạo hồ sơ, bằng `null` với dữ liệu cũ chưa có
`created_by`. `activities` trả mới nhất trước.

`GET /api/cases` nhận `keyword` (mã hoặc tiêu đề), `status`, `assignee_id`,
`unassigned` (`true`/`false`, không dùng `true` cùng `assignee_id`), `from`, `to`,
`page`, `limit`. Khoảng thời gian so với `created_at`. Nếu `to` chỉ có
ngày, kết quả bao gồm cả ngày đó. Danh sách sắp theo thời điểm tiếp nhận mới
nhất trước. `status` nhận `RECEIVED`, `IN_PROGRESS` hoặc `COMPLETED`. Nếu `from`
sau `to`, API trả `400`. `:id` ở API chi tiết nhận UUID hoặc mã hồ sơ.

`POST /api/cases` nhận `title` và các trường tùy chọn `occurred_at`, `location`,
`summary`, `assignee_id`. Khi tạo thành công, hồ sơ có trạng thái `RECEIVED`
và diễn biến tiếp nhận đầu tiên. Frontend gọi các API này qua `getCases`,
`getCaseById`, `createCase`, `claimCase` và `createCaseActivity` trong `frontend/src/api/cases.api.ts`.

### Trạng thái tích hợp SP07

| Công việc | Trạng thái |
|---|---|
| G13-073 – Xem chi tiết hồ sơ cho cán bộ tiếp nhận | Đã có modal xem chi tiết trong `CasesPage.tsx`, gọi `getCaseById` |
| G13-075 – Kiểm thử tích hợp các module | Đã hoàn tất, kết quả tại [G13-075-KIEM-THU-TICH-HOP.md](G13-075-KIEM-THU-TICH-HOP.md) |

## 3. Mã quyền chuẩn (Permission Codes)

Các mã dưới đây lấy nguyên văn từ seed của bảng `permissions`; giữ nguyên
chính tả và chữ hoa khi dùng trong guard, decorator và dữ liệu vai trò.

| Permission code | Module trong seed | Chức năng |
|---|---|---|
| `CASE_CREATE` | `CASES` | Tạo hồ sơ vụ việc |
| `CASE_VIEW` | `CASES` | Xem và tra cứu hồ sơ vụ việc |
| `CASE_UPDATE` | `CASES` | Cập nhật thông tin hồ sơ |
| `CASE_ASSIGN` | `CASES` | Phân công cán bộ xử lý |
| `ACTIVITY_CREATE` | `CASE_ACTIVITIES` | Ghi nhận diễn biến xử lý |
| `ATTACHMENT_MANAGE` | `ATTACHMENTS` | Tải lên và gỡ tệp đính kèm |
| `SUBJECT_MANAGE` | `SUBJECTS` | Quản lý đối tượng liên quan |
| `VEHICLE_MANAGE` | `VEHICLES` | Quản lý phương tiện liên quan |
| `USER_ROLE_MANAGE` | `USERS` | Quản lý tài khoản và phân quyền |
| `AUDIT_LOG_VIEW` | `AUDIT_LOGS` | Xem nhật ký truy cập hệ thống |

Đây là toàn bộ mã quyền được seed hiện tại. Schema không có mã quyền `LOGIN`
hay `LOGOUT`; đó là `audit_logs.action`, không phải permission. Không tự đổi
tên hoặc suy diễn thêm permission code nếu chưa cập nhật seed/schema và hợp
đồng tương ứng.

## 4. Quy tắc gọi chéo và tránh circular dependency

### Hướng phụ thuộc mục tiêu

```text
AppModule
├── UsersModule ───────────────> AuthModule
│       ├─────────────────────> UsersCoreModule
│       └─────────────────────> AuditLogsModule
├── AuthModule ──> UsersCoreModule
│       └─────────────────────> AuditLogsModule
└── CasesModule ─> UsersModule
        └─────────────────────> AuditLogsModule

UsersCoreModule, UsersModule, AuthModule, CasesModule, AuditLogsModule
        └─────────────────────> DatabaseModule
```

Mũi tên `A -> B` nghĩa là `A` được phép import `B` trong NestJS.

- `UsersCoreModule` cung cấp `UsersService` cho `UsersModule` và `AuthModule`.
  Tách module lõi này để `UsersModule` có thể dùng `JwtAuthGuard` từ
  `AuthModule` mà không tạo circular dependency.
- `AuthModule` import `UsersCoreModule` để guard tra cứu người dùng; import
  `AuditLogsModule` để ghi `LOGIN`/`LOGOUT`.
- `UsersModule` và `CasesModule` có thể import `AuditLogsModule` để ghi hoạt
  động của mình. `CasesModule` có thể import `UsersModule` nếu cần tra cứu
  người được phân công; quan hệ khóa ngoại trong database tự nó không bắt
  buộc phải import module.
- `AuditLogsModule` chỉ phụ thuộc `DatabaseModule`; không import `UsersModule`,
  `AuthModule` hay `CasesModule`. Nó nhận ID/username qua `AuditLogInput`.
- `AuthModule` không import ngược `UsersModule`; `AuditLogsModule` không import
  các module gọi nó. Các module nghiệp vụ cùng được khai báo ở `AppModule`;
  tránh kết nối vòng và không dùng `forwardRef()` để che vòng phụ thuộc có thể
  loại bỏ.

`UsersModule`, `AuthModule`, `AuditLogsModule` và `UsersCoreModule` đã được
đăng ký trong module graph khởi tạo từ `AppModule`; `CasesModule` cũng đã được
đăng ký tại đây. Các module mới cần cập nhật imports/exports theo hướng phụ
thuộc trên.
