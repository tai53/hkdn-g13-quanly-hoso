# G13-075 – Kiểm thử tích hợp các module

## 1. Mục đích và phạm vi

Kiểm tra các module Backend phối hợp đúng qua API thật (HTTP + PostgreSQL), theo luồng:

1. Đăng nhập (`POST /auth/login`), lấy thông tin người dùng (`GET /auth/me`), đăng xuất (`POST /auth/logout`).
2. Bảo vệ API: thiếu/sai token trả `401`, thiếu quyền trả `403`.
3. Cases: tạo hồ sơ (`POST /cases`), tra cứu (`GET /cases`), xem chi tiết (`GET /cases/:id`).
4. Audit Logs: các thao tác trên được ghi nhật ký và tra cứu được (`GET /audit-logs`).

Ngoài phạm vi: tệp đính kèm, đối tượng, phương tiện, phân công, cập nhật trạng thái hồ sơ (chưa có API).

## 2. Môi trường kiểm thử

| Thành phần | Giá trị |
|---|---|
| Mã nguồn | `main` tại commit `6a9328b` (sau PR #36, G13-077) |
| Node.js | v22.14.0 |
| Database | PostgreSQL 16 (`postgres:16-alpine`), container **mới** nạp `database/init` (schema + seed), không dùng dữ liệu cũ |
| Backend | `node dist/main.js`, `JWT_EXPIRES_IN=8h`, Guard JWT toàn cục (G13-074) |
| Tài khoản | 5 tài khoản seed, mật khẩu test chung theo README |
| Ngày chạy | 20/12/2026 |

## 3. Cách chạy lại

```bash
# 1. Database có schema + seed mới nhất (volume mới), backend đang chạy
# 2. Trong thư mục backend/
API_BASE_URL=http://localhost:5000/api npm run test:integration:flow
```

- `API_BASE_URL` mặc định `http://localhost:5000/api`; `TEST_PASSWORD` mặc định là mật khẩu seed.
- Kịch bản **tạo thêm hồ sơ và nhật ký** trong database: chỉ chạy trên môi trường phát triển/kiểm thử.
- Mỗi lần chạy dùng mã riêng (`[IT-<mã>]` trong tiêu đề hồ sơ) nên chạy lại nhiều lần không bị trùng.

Nếu database Docker của máy đang dùng schema cũ (bảng `vu_viec`, `ho_so`, `nguoi_dung`) thì script `database/init` sẽ không chạy lại, vì volume đã có dữ liệu. Khi đó hãy dùng một container/volume riêng để kiểm thử (xem lỗi L04).

## 4. Kết quả kịch bản tự động (`backend/test/integration-flow.test.cjs`)

**Tổng: 22/22 đạt.**

| Mã | Nội dung kiểm tra | Module | Kết quả |
|---|---|---|---|
| IT-01 | `GET /health` công khai, kết nối database | Health | Đạt |
| IT-02 | Đăng nhập sai mật khẩu → 401, không trả token | Auth | Đạt |
| IT-03 | Đăng nhập tài khoản đã vô hiệu hóa (`xuly_cu`) → 401 | Auth, Users | Đạt |
| IT-04 | Đăng nhập `tiepnhan01` → 200, có token, đúng vai trò, không lộ `password_hash` | Auth, Users | Đạt |
| IT-05 | `GET /auth/me` đúng người dùng; thiếu/sai token → 401 | Auth | Đạt |
| IT-06 | API Cases thiếu token → 401 | Auth, Cases | Đạt |
| IT-07 | Cán bộ tiếp nhận gọi `/audit-logs`, `/users` → 403 | Auth, Audit Logs, Users | Đạt |
| IT-08 | Tạo hồ sơ: mã `HS-YYYY-NNNN`, trạng thái `RECEIVED`, 1 diễn biến `RECEIVED` của người tạo, tiêu đề được trim | Cases | Đạt |
| IT-09 | Tạo hồ sơ dữ liệu sai (thiếu/rỗng title, UUID sai, ngày sai) → 400 | Cases | Đạt |
| IT-10 | `assignee_id` không tồn tại → 400, không phát sinh hồ sơ | Cases | Đạt |
| IT-11 | Cán bộ xử lý (không có `CASE_CREATE`) tạo hồ sơ → 403 | Auth, Cases | Đạt |
| IT-12 | Tra cứu mặc định `page=1, limit=10`, mới nhất trước, có `assignee_name` | Cases | Đạt |
| IT-13 | Lọc theo mã, từ khóa tiêu đề (không phân biệt hoa thường), trạng thái, khoảng ngày | Cases | Đạt |
| IT-14 | Query sai (status lạ, `limit>100`, `page<1`, `from` sau `to`) → 400 | Cases | Đạt |
| IT-15 | Chi tiết theo UUID và theo mã: đủ thông tin, diễn biến, mảng tệp/đối tượng/phương tiện | Cases | Đạt |
| IT-16 | Hồ sơ không tồn tại → 404 | Cases | Đạt |
| IT-17 | Cán bộ xử lý xem được hồ sơ do Cán bộ tiếp nhận tạo | Auth, Cases | Đạt |
| IT-18 | Admin tra nhật ký theo hồ sơ: đúng 1 `CREATE SUCCESS`, ≥3 `VIEW SUCCESS`, mới nhất trước | Cases, Audit Logs | Đạt |
| IT-19 | Nhật ký có `LOGIN FAILED` và `LOGIN SUCCESS` của `tiepnhan01` | Auth, Audit Logs | Đạt |
| IT-20 | Xem hồ sơ không tồn tại ghi `VIEW FAILED` (`case_id = null`) | Cases, Audit Logs | Đạt |
| IT-21 | Query nhật ký sai (action/result lạ, UUID sai, `limit>100`) → 400 | Audit Logs | Đạt |
| IT-22 | Đăng xuất → 200 và ghi `LOGOUT` | Auth, Audit Logs | Đạt |

## 5. Kiểm thử bổ sung

### 5.1. Thử thủ công qua API

| Mã | Thao tác | Kết quả thực tế | Đánh giá |
|---|---|---|---|
| P1, P2 | Dùng lại token sau khi đăng xuất gọi `/auth/me`, `/cases` | 200, vẫn dùng được | **Lỗi L01** |
| P3 | Xem `ip_address` trong nhật ký khi chạy local | `::1` | Ghi chú L05 |
| P4 | Đăng nhập `TIEPNHAN01` (viết hoa) | 401 | Tên đăng nhập phân biệt hoa thường (theo thiết kế) |
| P5 | Đăng nhập thiếu `password` | 400 `password should not be empty` | **Lỗi L02** |
| P6 | Admin tạo hồ sơ | 403 | Đúng phân quyền |
| P7 | Tạo hồ sơ `title` 300 ký tự | 400 `title tối đa 255 ký tự` | Đạt |
| P8 | Gửi thêm `status: COMPLETED` khi tạo | 201, trạng thái vẫn `RECEIVED` (trường lạ bị bỏ) | Đạt, an toàn |
| P9 | Tra cứu `keyword=%` | 0 kết quả (ký tự `%` được thoát) | Đạt |
| P10 | `GET /cases/' OR 1=1--` | 404, không lỗi SQL | Đạt; xem L03 |
| P11 | Người quản lý nghiệp vụ tra cứu hồ sơ | 200 | Đạt |
| P12 | Admin tra cứu hồ sơ | 403 | Đúng nguyên tắc quyền tối thiểu |
| P13 | Token sai chữ ký | 401 `Token không hợp lệ` | Đạt |
| P14 | Tra cứu danh sách (`GET /cases`) có ghi nhật ký không | Không; chỉ xem chi tiết mới ghi `VIEW` | Theo thiết kế |

### 5.2. Thử trên giao diện (frontend chạy với backend kiểm thử)

| Thao tác | Kết quả |
|---|---|
| Đăng nhập `tiepnhan01` trên màn đăng nhập | Vào được trang danh sách hồ sơ |
| Danh sách, thẻ thống kê | Hiện đủ 4 hồ sơ, số liệu khớp API |
| Xem chi tiết `HS-2026-0001`, `HS-2026-0003` | Thông tin cơ bản và diễn biến khớp `GET /cases/:id` |

Phần xem chi tiết được thử trên nhánh G13-073.

### 5.3. Bộ test có sẵn của Backend

| Bộ test | Đạt / Lỗi |
|---|---|
| `dist/**/*.test.js` (12 file: auth, cases, users, database) | 82 / 0 |
| `test/audit-logs.unit.test.cjs` | 9 / 0 |
| `test/audit-logs.integration.test.cjs` | 0 / 1 (**L06**) |

## 6. Lỗi và vấn đề phát hiện

| Mã | Mức độ | Mô tả | Đề xuất xử lý |
|---|---|---|---|
| L01 | Trung bình | Token JWT vẫn dùng được sau khi đăng xuất, đến khi hết hạn (8 giờ). `POST /auth/logout` chỉ ghi nhật ký, không thu hồi token. Giao diện có xóa token nên người dùng bình thường không bị ảnh hưởng, nhưng token bị lộ vẫn dùng được. | Thu hồi token khi đăng xuất (danh sách `jti` đã thu hồi hoặc `token_version` theo tài khoản), hoặc rút ngắn thời hạn token. |
| L02 | Thấp | Thông báo kiểm tra dữ liệu của đăng nhập bằng tiếng Anh (`password should not be empty`), trong khi các API khác trả tiếng Việt. | Thêm `message` tiếng Việt cho các decorator trong `LoginDto`. |
| L03 | Thấp | Thông báo 404 lặp lại nguyên văn chuỗi người dùng nhập (`Không tìm thấy hồ sơ vụ việc: ' OR 1=1--`). Không gây SQL injection (truy vấn có tham số), nhưng không nên phản hồi lại dữ liệu nhập. | Đổi thành thông báo cố định "Không tìm thấy hồ sơ vụ việc". |
| L04 | Thấp (môi trường) | Máy đã có volume Docker từ trước thì `database/init` không chạy lại, nên vẫn còn schema cũ (`vu_viec`, `ho_so`, `nguoi_dung`), chưa có các bảng hiện tại (truy vấn bảng `users` báo `relation "users" does not exist`). File `.env` cũ cũng thiếu `JWT_SECRET`/`JWT_EXPIRES_IN` nên `docker compose up` báo lỗi. | Ghi rõ trong README các bước cập nhật: thêm biến JWT vào `.env`, sao lưu rồi tạo lại volume (hoặc dùng migration). |
| L05 | Ghi chú | `ip_address` trong nhật ký là IP kết nối trực tiếp (`::1` khi chạy local). Nếu chạy sau reverse proxy sẽ ghi IP của proxy. | Khi triển khai sau proxy, bật `trust proxy` cho Express. |
| L06 | Thấp | `test/audit-logs.integration.test.cjs` cố định `DB_HOST = 'g13-054-db'` và `DB_NAME = 'g13_054_test'`, nên không chạy được ở môi trường chuẩn của dự án. | Bỏ hai assert cố định hoặc đọc từ biến môi trường riêng cho test. |
| L07 | Thấp (frontend) | Console có cảnh báo Ant Design dùng thuộc tính cũ: `Spin tip` (`App.tsx`), `Card bordered` (`LoginPage.tsx`, `CasesPage.tsx`), `Modal destroyOnClose` (`CreateCaseModal.tsx`). | Đổi theo khuyến nghị: Spin bọc nội dung, `variant`, `destroyOnHidden`. |

**Ghi chú thiết kế (không phải lỗi):** tên đăng nhập phân biệt hoa thường; Quản trị hệ thống không xem được hồ sơ; Cán bộ tiếp nhận xem được toàn bộ hồ sơ (chưa giới hạn theo phạm vi phụ trách); tra cứu danh sách không ghi nhật ký, chỉ xem chi tiết mới ghi `VIEW`.

## 7. Kết luận

- Các module Auth, Users, Cases và Audit Logs phối hợp đúng. Dữ liệu tạo ra (mã hồ sơ, diễn biến `RECEIVED`) và nhật ký (`LOGIN`, `LOGOUT`, `CREATE`, `VIEW`, đúng `SUCCESS`/`FAILED`) đều được ghi nhận và tra cứu đúng.
- Phân quyền theo vai trò và Guard JWT toàn cục hoạt động đúng: 401 khi thiếu/sai token, 403 khi thiếu quyền, `/health` và `/auth/login` vẫn công khai.
- Có 7 vấn đề cần theo dõi (L01–L07). Ưu tiên xử lý L01 (thu hồi token khi đăng xuất); các vấn đề còn lại mức thấp.
