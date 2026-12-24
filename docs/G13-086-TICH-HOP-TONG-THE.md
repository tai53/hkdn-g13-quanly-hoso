# G13-086 – Tích hợp và kiểm tra tổng thể

**Đợt 1 – ngày 21/12/2026.** Kiểm tra các chức năng đã hoàn thành đến thời điểm này. Cần chạy lại (đợt 2) khi các việc SP08 còn lại được merge, xem [mục 7](#7-việc-còn-lại-để-hoàn-thành-g13-086).

## 1. Phiên bản được kiểm tra

- `main` tại `f402bb2` (sau PR #41) cộng PR #42 (G13-078, commit `ef064e6`). PR #42 đã chứa toàn bộ `main` nên không có xung đột.
- Bản clone mới từ Git, `.env` tạo từ `.env.example`, chạy theo README Cách 1 (`docker compose up -d --build`), volume database mới. Chỉ đổi tên container và cổng để không đụng môi trường đang có.

## 2. Tình trạng nhánh và Pull Request

| Hạng mục | Kết quả |
|---|---|
| Nhánh của SP07 trở về trước | Đã nằm trong `main` |
| G13-076, 079, 081 (PR #37, #41, #40) | Đã merge |
| G13-078 (PR #42) | Đang mở, chờ review. Là nhánh duy nhất trên GitHub còn commit chưa vào `main` |
| G13-080, 082, 083, 084, 085 | Chưa có nhánh/PR |

## 3. Kết nối Frontend – Backend – Database

| Kiểm tra | Kết quả |
|---|---|
| Build image và khởi động 3 container | Đạt, khoảng 40 giây |
| PostgreSQL nạp `01` → `04` trong `database/init` | Đạt, đủ 13 bảng |
| `GET /api/health` | 200, `database: connected` |
| Frontend gọi Backend qua CORS | Đạt |
| `docker compose down` rồi `up -d` | Dữ liệu còn nguyên, token đã đăng xuất vẫn bị từ chối |
| Chạy bổ sung `04_revoked_tokens.sql` trên database đã có (Git Bash và PowerShell) | Đạt, chạy lại nhiều lần không lỗi |

## 4. Kết quả kiểm thử

| Bộ kiểm thử | Đạt / Tổng | Ghi chú |
|---|---|---|
| Luồng nghiệp vụ `test:integration:flow` | 24 / 24 | Bản trong PR #42, có IT-23, IT-24 về thu hồi token |
| Tổng thể `test:integration:system` (mới) | 11 / 11 | Xem mục 4.1 |
| Test backend, chạy trên máy | 97 / 98 | Còn `audit-logs.integration` (L06) |
| Test backend, chạy trong container | 96 / 98 | Thêm 1 test không đọc được file seed (T02) |
| `audit-logs.integration`, chạy riêng với đúng tên database mà test yêu cầu | 1 / 1 | Chức năng đúng, lỗi L06 chỉ ở cấu hình test |
| Typecheck và build Backend, Frontend | Đạt | Có cảnh báo kích thước gói JS trên 500 kB |

### 4.1. Bộ kiểm tra tổng thể (`backend/test/system-regression.test.cjs`)

| Mã | Nội dung |
|---|---|
| ST-01 | Swagger liệt kê đúng 14 API đang kiểm tra (thêm API mới mà quên cập nhật thì test báo lỗi) |
| ST-02 | CORS trả đúng origin của Frontend |
| ST-03 | Không có token: 2 API công khai trả lời, 12 API còn lại trả 401 |
| ST-04 | Ma trận phân quyền của 4 vai trò: đủ quyền thì vào được, thiếu quyền trả 403 |
| ST-05 | Tạo tài khoản, đăng nhập đúng vai trò; trùng tên trả 409 |
| ST-06 | Hồi quy BUG-SP06-001: `PATCH /users/:id` với `null` trả 400 |
| ST-07 | Hồi quy G13-079: lỗi nhập liệu khi đăng nhập bằng tiếng Việt |
| ST-08 | Vô hiệu hóa tài khoản thì token đang dùng bị chặn ngay |

### 4.2. Luồng chính trên giao diện

| Thao tác | Kết quả |
|---|---|
| Đăng nhập `tiepnhan01` | Vào trang danh sách hồ sơ |
| Đăng nhập `xuly01`, `quanly01`, `admin` | Vào trang thông tin tài khoản (chưa có màn hình nghiệp vụ riêng) |
| Đăng nhập `xuly_cu` (đã khóa) | Bị từ chối |
| Tạo hồ sơ thiếu trường bắt buộc | Báo lỗi ở tiêu đề và địa điểm |
| Tạo hồ sơ hợp lệ | Tạo được `HS-2026-0005`, danh sách và thẻ tổng số cập nhật |
| Tìm theo tiêu đề, xem chi tiết | Đúng 1 kết quả; thông tin và diễn biến tiếp nhận khớp |
| Tải lại trang | Vẫn giữ phiên đăng nhập |
| Đăng xuất rồi dùng lại token cũ | 401 |
| Console trình duyệt | Chỉ có 3 cảnh báo Ant Design (L07) |

### 4.3. Cách chạy lại

Chạy trong `backend/` khi hệ thống đang chạy, chỉ dùng trên môi trường kiểm thử vì có tạo thêm dữ liệu:

```bash
npm run test:integration:flow
npm run test:integration:system
```

Nếu đổi cổng, đặt thêm biến `API_BASE_URL` và `CORS_ORIGIN`.

## 5. Lỗi và vấn đề

### 5.1. Phát hiện trong đợt này

| Mã | Mức độ | Mô tả | Đề xuất | Phối hợp |
|---|---|---|---|---|
| T01 | Thấp | Đăng nhập thiếu `username` (hoặc `username` không phải chuỗi) báo "username tối đa 50 ký tự"; để rỗng thì báo "không được chỉ chứa khoảng trắng". Vẫn trả 400 đúng. | Trong `LoginDto`, đưa `@IsNotEmpty`, `@IsString` xuống gần thuộc tính nhất vì chúng được kiểm tra trước, như `CreateUserDto` | Hoài Linh (G13-079) |
| T02 | Thấp | `docker compose exec backend npm run test:password` lỗi vì container không có thư mục `database/`. Chạy trên máy thì đạt. | Đã sửa README: lệnh này chỉ chạy trên máy | Đã xử lý |
| T03 | Thấp | Thẻ "Hồ sơ chờ xử lý" cộng cả hồ sơ "Đang xử lý", dễ hiểu nhầm với trạng thái "Chờ tiếp nhận xử lý". | Đổi nhãn (ví dụ "Hồ sơ chưa hoàn tất") hoặc chỉ đếm `RECEIVED` | Thành Nam |

### 5.2. Các vấn đề từ G13-075

| Mã | Tình trạng |
|---|---|
| L01 – Token dùng được sau khi đăng xuất | Đã sửa ở G13-078, chờ merge PR #42 |
| L02 – Thông báo đăng nhập bằng tiếng Anh | Đã sửa ở G13-079; còn T01 |
| L03 – Thông báo 404 lặp lại chuỗi nhập | Còn, G13-080 |
| L04 – Database cũ, thiếu biến JWT | Đã có hướng dẫn, G13-081 |
| L05 – IP sau reverse proxy | Ghi chú, xử lý khi triển khai |
| L06 – Test audit log cố định tên database | Còn, G13-082 |
| L07 – Thuộc tính Ant Design cũ | Còn, G13-083 |

## 6. Kiểm tra README và tài liệu

- Lệnh `npm run`, đường dẫn file và liên kết nội bộ trong README và `docs/` đều tồn tại. Danh sách 14 API khớp với Swagger.
- Đã sửa: hướng dẫn `test:password` trong container (T02), bổ sung thư mục `constants/` vào cây thư mục, và trạng thái G13-075 trong `SHARED_CONTRACTS.md` (trước đó ghi "Chưa hoàn tất").

## 7. Việc còn lại để hoàn thành G13-086

1. Merge PR #42. Mọi người chạy bổ sung `04_revoked_tokens.sql` và đăng nhập lại một lần.
2. Khi G13-080, 082, 083 được merge, chạy lại mục 4 và cập nhật bảng 5.2. G13-085 có hạn sau G13-086 nên cần thống nhất thứ tự.
3. Thống nhất người xử lý T01 và T03.

## 8. Kết luận đợt 1

Hệ thống dựng mới từ mã nguồn chạy được, ba phần kết nối đúng, các luồng đã hoàn thành (đăng nhập, phân quyền, tạo, tra cứu và xem hồ sơ, quản lý tài khoản qua API, nhật ký, đăng xuất) hoạt động đúng. Không có lỗi nghiêm trọng; các vấn đề còn lại đều ở mức thấp.
