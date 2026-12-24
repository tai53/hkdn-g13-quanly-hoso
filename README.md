# HKDN - Nhóm Nguyễn Thị Hoài Linh - Đề tài G1.3 - Hệ thống quản lý vụ việc và hồ sơ nghiệp vụ

> **Ngôn ngữ lập trình đang sử dụng: TypeScript** (cả Frontend và Backend)

| Phần | Ngôn ngữ | Framework | Đuôi file |
|---|---|---|---|
| Frontend | TypeScript + TSX | React 18, Vite, Ant Design 5 | `.ts`, `.tsx` |
| Backend | TypeScript | NestJS 11 (Node.js 22) | `.ts` |
| Database | SQL (PostgreSQL 16) | | `.sql` |

Khi viết code mới chỉ dùng `.ts` / `.tsx`, không thêm file `.js` / `.jsx`. Chạy `npm run typecheck` trong `backend/` hoặc `frontend/` trước khi tạo Pull Request để chắc chắn không có lỗi kiểu.

## Thành viên
| Họ tên | GitHub | Vai trò |
|---|---|---|
| Nguyễn Thị Hoài Linh | @Nguyenthlinh | Nhóm trưởng |
| Nguyễn Thành Nam | @NgNam101 | Thành viên |
| Trần Tấn Tài | @tai53 | Thành viên |
| Nguyễn Công Trường | @TheBlueStars | Thành viên |
| Võ Thành Đạt | @datwebdev23 | Thành viên |

## Quy ước làm việc
- Nhánh chính: `main`, không commit trực tiếp.
- Mỗi việc làm trên một nhánh riêng: `feature/ten-chuc-nang`, `fix/ten-loi`.
- Mọi thay đổi vào `main` phải qua Pull Request.
- Người review: @TheBlueStars. Người merge: @TheBlueStars.
- Commit message ngắn gọn, nói rõ thay đổi gì.
- Commit rõ chi tiết những gì đã làm trên branch trước khi gửi merge request.

## Công nghệ sử dụng
| Thành phần | Công nghệ |
|---|---|
| Frontend | React 18 + TypeScript, Vite, Ant Design 5, Axios, Day.js |
| Backend | NestJS 11 + TypeScript (Node.js 22), `pg`, class-validator, Swagger, JWT, bcryptjs |
| Database | PostgreSQL 16 (chạy bằng Docker), pgAdmin (tùy chọn) |
| Hạ tầng | Docker, Docker Compose |

## Cấu trúc thư mục
```
hkdn-g13-quanly-hoso/
├── docker-compose.yml        # Chạy toàn bộ: db + backend + frontend (+ pgadmin)
├── .env.example              # File mẫu: liệt kê đủ biến môi trường (CÓ commit)
├── .env                      # Cấu hình thật trên máy bạn, tạo từ .env.example (KHÔNG commit)
├── .gitignore
├── README.md
│
├── frontend/                 # Giao diện người dùng (React + TypeScript + Vite + Ant Design)
│   ├── Dockerfile
│   ├── index.html
│   ├── vite.config.ts
│   ├── tsconfig*.json        # Cấu hình TypeScript
│   ├── package.json
│   └── src/
│       ├── main.tsx          # Điểm khởi chạy, cấu hình Ant Design (tiếng Việt, theme)
│       ├── App.tsx           # Layout chính
│       ├── index.css
│       ├── api/              # Gọi API (axios client, các hàm theo module)
│       ├── types/            # Kiểu dữ liệu API trả về (khớp với backend)
│       ├── components/       # Component dùng chung
│       ├── constants/        # Hằng số dùng chung (nhãn trạng thái hồ sơ)
│       ├── theme/            # Theme và màu sắc giao diện
│       └── pages/            # LoginPage, CasesPage
│
├── backend/                  # REST API (NestJS + TypeScript)
│   ├── Dockerfile
│   ├── nest-cli.json
│   ├── tsconfig.json
│   ├── package.json
│   └── src/
│       ├── main.ts           # Khởi động server: tiền tố /api, CORS, validate, Swagger, kiểm tra DB
│       ├── app.module.ts     # Module gốc, khai báo các module nghiệp vụ
│       ├── config/env.ts     # Đọc & kiểm tra biến môi trường (thiếu là dừng)
│       ├── database/         # DatabaseService: kết nối PostgreSQL (connection pool)
│       ├── common/filters/   # Xử lý lỗi chung, trả về dạng { message }
│       └── modules/          # Mỗi nghiệp vụ một thư mục
│           ├── health/       # GET /api/health
│           ├── auth/         # Đăng nhập, JWT, xác thực và phân quyền
│           ├── users/        # Quản lý tài khoản và vai trò
│           ├── cases/        # Tra cứu, tạo và xem chi tiết hồ sơ
│           └── audit-logs/   # Tra cứu nhật ký truy cập
│
├── database/                 # Kết nối & khởi tạo PostgreSQL
│   └── init/
│       ├── 01_schema.sql     # Khởi tạo cấu trúc database
│       ├── 02_seed.sql       # Dữ liệu mẫu
│       ├── 03_cases_indexes.sql # Index phục vụ tra cứu hồ sơ
│       └── 04_revoked_tokens.sql # Token đã thu hồi khi đăng xuất
│
└── docs/
    ├── HUONG_DAN_CAI_DAT.md  # Hướng dẫn cài đặt, chạy chi tiết
    ├── SHARED_CONTRACTS.md   # Hợp đồng dữ liệu dùng chung
    └── images/               # Ảnh mẫu kết quả kiểm tra (DB, backend, frontend)
```

> 📖 **Hướng dẫn chi tiết từng bước** (cài phần mềm, clone, cấu hình `.env`, chạy, pull code mới, xử lý lỗi): xem [docs/HUONG_DAN_CAI_DAT.md](docs/HUONG_DAN_CAI_DAT.md). Phần dưới đây là tóm tắt nhanh.

## Yêu cầu cài đặt
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (đã gồm Docker Compose)
- [Node.js 22](https://nodejs.org/) (chỉ cần nếu chạy FE/BE trực tiếp trên máy)
- Git

## Chuẩn bị mã nguồn và cấu hình

Clone repository nếu chưa có mã nguồn trên máy:

```bash
git clone https://github.com/tai53/hkdn-g13-quanly-hoso.git
cd hkdn-g13-quanly-hoso
```

Đứng tại thư mục gốc của repository (có `docker-compose.yml`), tạo `.env` từ `.env.example` nếu chưa có:

```bash
cp .env.example .env
```

Trên Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Mở `.env`, tự đặt `DB_PASSWORD`, `PGADMIN_PASSWORD` và `JWT_SECRET`. Khóa JWT phải là chuỗi ngẫu nhiên dài ít nhất 32 ký tự. Có thể tạo nhanh bằng Docker (hoặc chạy trực tiếp lệnh `node -e ...` nếu đã cài Node.js 22):

```bash
docker run --rm node:22-alpine node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Sao chép kết quả vào giá trị `JWT_SECRET` trong `.env`, không dùng nguyên giá trị minh họa trong `.env.example`. Nếu đã có `.env`, bổ sung các biến mới thay vì ghi đè cấu hình hiện tại.

## Cách 1 — Chạy toàn bộ bằng Docker (khuyến nghị)

Khởi động Docker Desktop, đứng tại thư mục gốc và chạy:

```bash
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Chờ service `db` báo `healthy` và hai service `backend`, `frontend` chạy.

| Dịch vụ | Địa chỉ |
|---|---|
| Frontend | http://localhost:5173 (cổng `FRONTEND_PORT`) |
| Backend API | http://localhost:5000/api (cổng `BACKEND_PORT`) |
| Kiểm tra API + DB | http://localhost:5000/api/health |
| Tài liệu API (Swagger) | http://localhost:5000/api/docs |
| PostgreSQL | `localhost:<DB_PORT>`, user `<DB_USER>`, mật khẩu `<DB_PASSWORD>`, database `<DB_NAME>` |

Địa chỉ trên dùng giá trị mẫu trong `.env.example`. Nếu đổi cổng host, thay địa chỉ tương ứng. `<DB_USER>` nghĩa là giá trị `DB_USER` trong file `.env` của bạn.

Mã nguồn được mount vào container để hỗ trợ tự reload (backend dùng `nest start --watch`, frontend dùng Vite). Các container có tên cố định trong Docker Compose; nếu chạy nhiều bản của cùng repository, tránh trùng tên container và cổng.

Bật thêm pgAdmin (giao diện quản lý DB) tại http://localhost:5050 (cổng `PGADMIN_PORT`), đăng nhập bằng `PGADMIN_EMAIL` / `PGADMIN_PASSWORD`:

```bash
docker compose --profile tools up -d
```

Trong pgAdmin, thêm server với Host = `db`, Port = `5432`, Username = `<DB_USER>`, Password = `<DB_PASSWORD>`.

## Cách 2 — Chỉ chạy database bằng Docker, FE/BE chạy trên máy

Dùng chung file `.env` đã chuẩn bị. Nếu đang chạy Cách 1 trong cùng project, dừng hai service backend/frontend bằng `docker compose stop backend frontend` để tránh trùng cổng.

Terminal 1 (thư mục gốc):

```bash
docker compose up -d db
docker compose ps
```

Khi database healthy, mở terminal 2 tại thư mục gốc:

```bash
cd backend
npm install
npm run dev
```

Mở terminal 3 tại thư mục gốc:

```bash
cd frontend
npm install
npm run dev
```

Backend dùng `DB_HOST=localhost`, `DB_PORT` và `PORT` trong `.env`. Frontend dùng `VITE_API_URL` (bao gồm hậu tố `/api`). Cổng mặc định của frontend là 5173. Nếu frontend hoặc backend chạy trên cổng khác, cập nhật `CORS_ORIGIN` hoặc `VITE_API_URL` tương ứng rồi khởi động lại.

## Biến môi trường

Toàn bộ cấu hình nằm trong **một file `.env` duy nhất ở thư mục gốc**. File được đọc bởi docker-compose, backend (`backend/src/config/env.ts`) và frontend (`frontend/vite.config.ts`) — không cần tạo `.env` riêng trong `backend/` hay `frontend/`.

| Biến | Nơi dùng | Ý nghĩa |
|---|---|---|
| `DB_HOST` | backend (Cách 2) | `localhost` khi chạy trên máy; Docker tự đặt `db` |
| `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | backend, docker-compose | Kết nối PostgreSQL; trong Docker backend dùng cổng nội bộ 5432 |
| `PORT`, `NODE_ENV` | backend | Cổng API khi chạy trên máy (Cách 2) và môi trường chạy |
| `CORS_ORIGIN` | backend (Cách 2) | Origin frontend được phép gọi API. Cách 1 tự đặt theo `FRONTEND_PORT` |
| `JWT_SECRET` | backend, docker-compose | Khóa ký JWT, ít nhất 32 ký tự; dùng chuỗi ngẫu nhiên riêng |
| `JWT_EXPIRES_IN` | backend, docker-compose | Thời hạn JWT; mẫu `8h`, hỗ trợ số giây hoặc đơn vị s/m/h/d |
| `VITE_API_URL` | frontend (Cách 2) | Địa chỉ backend API gồm `/api`, cổng trùng `PORT`. Cách 1 tự đặt theo `BACKEND_PORT` |
| `BACKEND_PORT`, `FRONTEND_PORT` | docker-compose (Cách 1) | Cổng mở ra máy host |
| `PGADMIN_*` | docker-compose | Tài khoản và cổng pgAdmin (profile `tools`) |

> Chỉ commit `.env.example`, không commit `.env`, mật khẩu thật hay JWT. Mỗi thành viên tự tạo cấu hình của mình. Đổi `JWT_SECRET` làm token cũ không còn hợp lệ. Các cấu hình và tài khoản seed ở README chỉ dành cho môi trường phát triển/kiểm thử, không dùng để triển khai công khai.

Nếu thiếu biến môi trường bắt buộc, Docker Compose hoặc ứng dụng có thể dừng khi khởi động. Kiểm tra lại `.env` theo `.env.example`.

## Kiểm tra hệ thống đã chạy đúng

| Kiểm tra | Kết quả mong đợi |
|---|---|
| `docker compose ps` (Cách 1) | DB healthy, backend và frontend đang chạy |
| http://localhost:5000/api/health | HTTP 200; `status: ok`, `database: connected`, có `dbTime` |
| http://localhost:5173 | Giao diện CaseManager |
| http://localhost:5000/api/docs | Swagger UI hiển thị các nhóm API |

`GET /api/health` không cần JWT. Nếu API trả HTTP 503 do DB không kết nối được, kiểm tra trạng thái database, các biến `DB_*` và log backend:

```bash
docker compose logs --tail 80 backend
```

Ảnh minh họa DB, backend, frontend và Swagger có trong [hướng dẫn cài đặt chi tiết](docs/HUONG_DAN_CAI_DAT.md).

## Cơ sở dữ liệu

- Các file trong `database/init/` **chỉ tự chạy khi volume dữ liệu còn trống**.
- Khi khởi tạo lần đầu, PostgreSQL chạy `01_schema.sql` để tạo bảng,
  `02_seed.sql` để nạp dữ liệu mẫu, `03_cases_indexes.sql` để tạo chỉ mục và
  `04_revoked_tokens.sql` để tạo bảng token đã thu hồi, theo thứ tự tên file.
- **Database đã tạo trước G13-078** chưa có bảng `revoked_tokens`, mọi API cần đăng nhập sẽ trả 500. Chạy bổ sung một lần (không xóa dữ liệu, chạy lại được):

  ```bash
  docker compose exec db sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -f /docker-entrypoint-initdb.d/04_revoked_tokens.sql'
  ```

- Sau khi khởi động, dùng `docker compose ps db` để xem trạng thái database.
  Khi database báo `healthy`, có thể kiểm tra kết nối qua `/api/health`.
- `docker compose down` giữ volume dữ liệu; lần chạy sau không tự nạp lại seed.
- Nếu DB đã có dữ liệu, không đổi tùy tiện mật khẩu DB hoặc xóa volume để nạp lại seed. Sao lưu dữ liệu và thống nhất cách cập nhật schema/dữ liệu trước (xem hướng dẫn sao lưu và xử lý DB cũ tại [docs/HUONG_DAN_CAI_DAT.md mục 9.3](docs/HUONG_DAN_CAI_DAT.md#93-xử-lý-database-cũ-và-tạo-lại-database-từ-đầu-xóa-toàn-bộ-dữ-liệu)).
- Chỉ khi cần khởi tạo lại **database kiểm thử có thể xóa**, đã sao lưu nếu cần và chắc chắn đang đứng đúng project, mới chạy:

  ```bash
  docker compose down -v
  docker compose up -d
  ```

  **Cảnh báo:** `down -v` xóa volume dữ liệu của project, bao gồm cả hồ sơ đã tạo.

- Truy cập psql trong container:

  ```bash
  docker compose exec db psql -U postgres -d quanly_hoso
  ```

  (thay `postgres` / `quanly_hoso` bằng `DB_USER` / `DB_NAME` trong `.env` nếu đã đổi).

## Tài khoản mẫu (Seed Data)
5 tài khoản seed trong [`database/init/02_seed.sql`](database/init/02_seed.sql) dùng chung một mật khẩu test (chỉ dùng cho môi trường phát triển/kiểm thử), đã được băm bằng `bcryptjs`:

- **Mật khẩu test chung:** `Test@1234`

| Username | Họ tên | Vai trò (`role_code`) | Trạng thái (`is_active`) | Ghi chú |
|---|---|---|---|---|
| `tiepnhan01` | Nguyễn Văn An | `INTAKE_OFFICER` (Cán bộ tiếp nhận) | `TRUE` (Hoạt động) | Tài khoản mẫu đăng nhập được |
| `xuly01` | Trần Minh Tâm | `CASE_OFFICER` (Cán bộ xử lý) | `TRUE` (Hoạt động) | Tài khoản mẫu đăng nhập được |
| `quanly01` | Lê Hoàng Phúc | `CASE_MANAGER` (Người quản lý nghiệp vụ) | `TRUE` (Hoạt động) | Tài khoản mẫu đăng nhập được |
| `admin` | Quản Trị Viên | `SYSTEM_ADMIN` (Quản trị hệ thống) | `TRUE` (Hoạt động) | Tài khoản mẫu đăng nhập được |
| `xuly_cu` | Phạm Quốc Bảo | `CASE_OFFICER` (Cán bộ xử lý) | `FALSE` (Ngừng hoạt động) | Dùng test trường hợp tài khoản bị khóa |

> Kiểm tra hàm băm/xác thực mật khẩu và đăng nhập tài khoản mẫu (Cách 2, trong `backend/`, khi DB đã chạy):
>
> ```bash
> npm run test:password
> npm run verify:seed-login
> ```
>
> Với Cách 1, chạy `docker compose exec backend npm run verify:seed-login` từ thư mục gốc. Riêng `test:password` đọc file seed trong `database/` nên chỉ chạy được trên máy, không chạy trong container.

## Hướng dẫn sử dụng Frontend

### 1. Đăng nhập

1. Mở http://localhost:5173 và chọn **Đăng nhập**.
2. Nhập mã người dùng `tiepnhan01` và mật khẩu mẫu ở mục Tài khoản mẫu.
3. Chọn **Đăng nhập**. Tài khoản cán bộ tiếp nhận có quyền `CASE_VIEW` sẽ vào trang danh sách hồ sơ.

Các vai trò khác hiện hiển thị trang thông tin tài khoản; không đồng nghĩa với việc các màn hình nghiệp vụ riêng của từng vai trò đã hoàn thành. Tài khoản đã ngừng hoạt động không được phép đăng nhập.

### 2. Tra cứu hồ sơ

- Ô tìm kiếm: nhập mã hoặc tiêu đề hồ sơ.
- Bộ lọc: thời gian **tiếp nhận**, trạng thái, người phụ trách.
- Chọn **Đặt lại** để bỏ các bộ lọc.
- Danh sách hỗ trợ phân trang. Chọn **Xem hồ sơ** để xem thông tin và diễn biến xử lý.
- Các thẻ thống kê hiển thị tổng số hồ sơ, số hồ sơ chờ xử lý và số hồ sơ hoàn tất.

### 3. Tạo hồ sơ vụ việc

Với tài khoản có quyền `CASE_CREATE` trên giao diện tiếp nhận:

1. Chọn **Tạo hồ sơ mới**.
2. Nhập **Tiêu đề hồ sơ** và **Địa điểm xảy ra** (bắt buộc), ví dụ `Hồ sơ thử nghiệm` và `Môi trường kiểm thử`.
3. Có thể bổ sung thời điểm xảy ra, người phụ trách và tóm tắt vụ việc; nếu chưa phân công, để mặc định.
4. Chọn **Lưu & Tạo hồ sơ**.
5. Kiểm tra thông báo thành công, mã hồ sơ tự sinh, trạng thái **Chờ tiếp nhận xử lý** và bản ghi mới trong danh sách.
6. Chọn **Xem hồ sơ** để kiểm tra chi tiết và diễn biến tiếp nhận ban đầu.

Chỉ sử dụng dữ liệu giả lập khi kiểm thử.

### 4. Đăng xuất

Chọn biểu tượng tài khoản ở góc trên bên phải, chọn **Đăng xuất**. Backend thu hồi token của phiên hiện tại, frontend xóa token lưu trên trình duyệt và quay về màn hình đăng nhập. Khi tải lại trang, frontend gọi API `/api/auth/me` để kiểm tra phiên nếu còn token.

## Xác thực và phân quyền API

Backend đăng ký `JwtAuthGuard` toàn cục bằng `APP_GUARD` trong `AuthModule`. Các REST API mặc định yêu cầu JWT, trừ những endpoint khai báo rõ `@Public()`.

- API công khai: `GET /api/health` và `POST /api/auth/login`.
- API cần xác thực: gửi access token trong header `Authorization`.
- API cần quyền nghiệp vụ: kiểm tra thêm quyền bằng `@RequirePermissions(...)` (cần đủ các quyền được khai báo).
- `401 Unauthorized`: thiếu token, token không hợp lệ/hết hạn/đã bị thu hồi khi đăng xuất hoặc tài khoản không còn được xác thực.
- `403 Forbidden`: đã xác thực nhưng không có quyền thực hiện chức năng.

Định dạng header khi gọi API bằng Postman hoặc HTTP client:

```http
Authorization: Bearer <access_token>
```

Frontend tự gửi token theo cơ chế trên; Swagger cần cho phép sử dụng token bằng nút **Authorize**.

## Danh sách API

Hiện có **14 REST API: 2 public, 12 yêu cầu JWT**. Các phương thức, endpoint và quyền tương ứng:

| Method | Endpoint | Xác thực / quyền | Mô tả |
|---|---|---|---|
| GET | `/api/health` | Public | Kiểm tra API và kết nối DB |
| POST | `/api/auth/login` | Public | Đăng nhập; trả `access_token` và `user` |
| POST | `/api/auth/logout` | JWT | Đăng xuất: thu hồi token đang dùng và ghi nhật ký |
| GET | `/api/auth/me` | JWT | Thông tin và quyền người dùng hiện tại |
| GET | `/api/users` | JWT + `USER_ROLE_MANAGE` | Danh sách tài khoản, phân trang |
| POST | `/api/users` | JWT + `USER_ROLE_MANAGE` | Tạo tài khoản |
| GET | `/api/users/:id` | JWT + `USER_ROLE_MANAGE` | Chi tiết tài khoản theo UUID |
| PATCH | `/api/users/:id` | JWT + `USER_ROLE_MANAGE` | Cập nhật thông tin tài khoản |
| PATCH | `/api/users/:id/status` | JWT + `USER_ROLE_MANAGE` | Cập nhật trạng thái `is_active` |
| GET | `/api/roles` | JWT + `USER_ROLE_MANAGE` | Danh sách vai trò |
| GET | `/api/cases` | JWT + `CASE_VIEW` | Tra cứu, lọc và phân trang hồ sơ |
| POST | `/api/cases` | JWT + `CASE_CREATE` | Tạo hồ sơ và diễn biến tiếp nhận ban đầu |
| GET | `/api/cases/:id` | JWT + `CASE_VIEW` | Chi tiết hồ sơ (UUID hoặc mã hồ sơ) |
| GET | `/api/audit-logs` | JWT + `AUDIT_LOG_VIEW` | Tra cứu nhật ký truy cập |

Các danh sách tài khoản, hồ sơ và nhật ký hỗ trợ phân trang `page`, `limit` (mặc định 1 và 10, tối đa 100 bản ghi/trang), trả về `items`, `total`, `page`, `limit`.

- `GET /api/cases`: hỗ trợ `keyword`, `status`, `assignee_id`, `from`, `to`.
- `GET /api/users`: hỗ trợ lọc `search` hoặc `q`, `role_id` hoặc `role_code`, `is_active`.
- `GET /api/audit-logs`: hỗ trợ `account`, `user_id`, `action`, `case_id`, `result`, `from`, `to`.
- `POST /api/cases`: nhận `title` (bắt buộc), `location`, `occurred_at`, `summary`, `assignee_id` (tùy chọn theo DTO API). Form frontend yêu cầu thêm `location`.

Các trường và kiểu dữ liệu cụ thể xem DTO trong backend và Swagger. Một số tham số bộ lọc có thể chưa được hiển thị đầy đủ trên Swagger.

## Hướng dẫn gọi API bằng Swagger

Mở http://localhost:5000/api/docs (Swagger tự sinh từ code).

### 1. Lấy JWT

Mở `POST /api/auth/login` → **Try it out**, nhập JSON (tài khoản kiểm thử):

```json
{
  "username": "tiepnhan01",
  "password": "Test@1234"
}
```

Chọn **Execute**. Kết quả mong đợi HTTP 200, response có `access_token` và `user` (gồm thông tin tài khoản, vai trò và quyền). Sao chép riêng giá trị chuỗi `access_token`.

### 2. Authorize

1. Chọn nút **Authorize** ở đầu Swagger UI hoặc biểu tượng khóa của API.
2. Dán **chỉ chuỗi access token**, không thêm tiền tố `Bearer` (Swagger tự thêm).
3. Chọn **Authorize**, sau đó **Close**.
4. Mở `GET /api/auth/me` → **Try it out** → **Execute**. HTTP 200 và thông tin đúng tài khoản xác nhận JWT được gửi thành công.

### 3. Kiểm tra API và quyền truy cập

| Tình huống | API | Kết quả mong đợi |
|---|---|---|
| Chưa Authorize | `GET /api/health` | 200 |
| Chưa Authorize | `GET /api/auth/me` | 401 |
| JWT của `tiepnhan01` | `GET /api/auth/me`, `GET /api/cases` | 200 |
| JWT của `tiepnhan01` | `GET /api/users`, `GET /api/audit-logs` | 403 |
| JWT có quyền `USER_ROLE_MANAGE` | `GET /api/users`, `GET /api/roles` | 200 |
| JWT có quyền `AUDIT_LOG_VIEW` | `GET /api/audit-logs` | 200 |

Để kiểm tra các API quản trị, đăng nhập bằng tài khoản seed `admin`, kiểm tra quyền được trả về rồi thay JWT mới trong **Authorize** (xóa authorization cũ trước). Với API nhật ký, đặt khoảng ngày phù hợp dữ liệu thực tế; có thể để trống các bộ lọc để tra cứu toàn bộ theo phân trang.

Nếu nhận 401, kiểm tra dòng header `Authorization` trong phần Curl của Swagger và lấy token mới nếu hết hạn. Nếu nhận 403, kiểm tra quyền tài khoản; không cần đổi cấu hình guard để gọi được API.

### 4. Kết thúc phiên kiểm thử

Gọi `POST /api/auth/logout` để thu hồi token đang dùng và ghi nhật ký đăng xuất, sau đó xóa token khỏi Swagger bằng **Authorize → Logout → Close**. Sau khi đăng xuất, gọi lại API bằng token đó sẽ nhận 401; token của các phiên đăng nhập khác vẫn dùng được. Token chưa đăng xuất còn hiệu lực đến khi hết hạn. Không đưa token vào ảnh minh chứng, log chia sẻ hoặc repository.

## Thêm một module nghiệp vụ mới (Backend)
Tham khảo cấu trúc `backend/src/modules/cases/`. Module mới mặc định được JWT guard toàn cục bảo vệ; khai báo quyền phù hợp bằng `@RequirePermissions(...)`, chỉ dùng `@Public()` khi API thực sự cần công khai:

| File | Vai trò |
|---|---|
| `xxx.module.ts` | Khai báo controller và service của module |
| `xxx.controller.ts` | Định nghĩa route, nhận dữ liệu, gọi service |
| `xxx.service.ts` | Nghiệp vụ và truy vấn database qua `DatabaseService` |
| `dto/*.dto.ts` | Dữ liệu client gửi lên, kiểm tra bằng decorator của `class-validator` |
| `xxx.types.ts` | Kiểu dữ liệu khớp với bảng trong database |

Có thể tạo nhanh khung module bằng Nest CLI (đứng trong `backend/`):
```bash
npx nest g module modules/ho-so
npx nest g controller modules/ho-so --no-spec
npx nest g service modules/ho-so --no-spec
```
Lệnh `nest g module` tự thêm module mới vào `app.module.ts`. Bên Frontend, thêm kiểu tương ứng vào `frontend/src/types/` và hàm gọi API vào `frontend/src/api/`.

## Lệnh Docker thường dùng
```bash
docker compose config --quiet      # Kiểm tra cấu hình
docker compose ps                  # Xem trạng thái
docker compose logs -f backend     # Xem log backend
docker compose restart backend     # Khởi động lại 1 service (không nạp lại thay đổi từ .env)
docker compose up -d backend       # Tạo lại container backend để áp dụng .env mới
docker compose down                # Dừng (giữ dữ liệu)
```