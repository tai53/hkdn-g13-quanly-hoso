# G13-085 – Kiểm thử chức năng và kiểm thử hồi quy (SP08)

- Dự án: G1.3 – Hệ thống quản lý vụ việc và hồ sơ nghiệp vụ (CaseManager).
- Người thực hiện: Võ Thành Đạt.
- Thời gian thực hiện: 22–24/12/2026; hạn: 26/12/2026.
- Trạng thái đề xuất: Chờ review.

## 1. Phiên bản và phạm vi kiểm thử

- Baseline đợt 1: `b10eb91ac8e512bd2a96b1ada9729fbaad28f723` (23/12/2026).
- Baseline hồi quy: `fa5d7a5902136c16a014ec00f7181d6faf305b9b` (24/12/2026), gồm PR #46 (G13-082), #45 (G13-083), #43 (G13-086).
- Môi trường QA local độc lập bằng Docker; PostgreSQL 16, NestJS, React/TypeScript, Ant Design. Dữ liệu QA được giữ khi chuyển baseline.
- Phạm vi: Auth/JWT, RBAC, Users/Roles qua API, Cases, Audit Logs, giao diện tiếp nhận, retest lỗi SP07; không sửa mã nguồn nghiệp vụ trong task này.

## 2. Kết quả

| Bộ kiểm thử | Đạt/Tổng | Fail | Exit code |
|---|---:|---:|---:|
| Audit Logs Integration (L06) | 1/1 | 0 | 0 |
| Audit Logs Unit | 9/9 | 0 | 0 |
| Integration Flow | 24/24 | 0 | 0 |
| System Regression | 11/11 | 0 | 0 |
| Cases Unit | 25/25 | 0 | 0 |
| **Hồi quy trên baseline 24/12** | **70/70** | **0** | **0** |

- Hồi quy giao diện cuối: 3/3 kịch bản đạt (tạo hồ sơ, tìm/xem chi tiết, đăng xuất).
- Backend typecheck/build, frontend build và health check: PASS.
- Đợt 23/12: 81/81 lượt từ năm bộ kiểm tra đại diện (MC03, MC05, MC07B, MC09, MC10). Không cộng hai đợt thành số test case độc lập vì có kịch bản lặp lại.

## 3. Kịch bản đại diện

| Mã | Đầu vào và thao tác | Kết quả mong đợi | Kết quả |
|---|---|---|---|
| IT-02–07 | Đăng nhập sai/đúng; tài khoản khóa; thiếu token hoặc thiếu quyền | HTTP 401/200/403 tương ứng | PASS |
| IT-22–24 | Đăng xuất và sử dụng lại token; duy trì phiên khác | Token đã thu hồi nhận 401; phiên khác còn hợp lệ | PASS |
| US-01–16, ST-04–06, ST-08 | Xem/tạo/sửa/tìm tài khoản, trùng username, cập nhật dữ liệu sai, khóa/mở, ma trận bốn vai trò | HTTP đúng, dữ liệu và quyền phù hợp | PASS trong các đợt tương ứng |
| IT-08–17 | Tạo, tìm, lọc, phân trang, xem hồ sơ, dữ liệu không hợp lệ | Tạo mã tự sinh; truy vấn đúng; 400/403/404 tương ứng | PASS |
| IT-18–21, AL-01–10 | Tra cứu nhật ký và lọc dữ liệu, kiểm tra quyền | Nhật ký đúng sự kiện, kết quả theo quyền và điều kiện | PASS trong các đợt tương ứng |
| UI-F01 | Tạo hồ sơ QA hợp lệ qua giao diện | Thông báo thành công; hiển thị mã mới và cập nhật danh sách | PASS (MC33) |
| UI-F02 | Tìm hồ sơ vừa tạo; mở chi tiết | Kết quả tìm đúng, dữ liệu và diễn biến tiếp nhận phù hợp | PASS (MC34) |
| UI-F03 | Đăng xuất | Thông báo thành công, quay về trang chưa đăng nhập | PASS (MC35) |

## 4. Retest lỗi SP07

Nguồn: `docs/G13-075-KIEM-THU-TICH-HOP.md` tại nhánh `feat/g13-075-integration-test` (a17e758).

| Lỗi | Task sửa | Kết quả | Minh chứng |
|---|---|---|---|
| L01 – Token dùng lại được sau logout | G13-078 | PASS | MC06, MC31B |
| L02 – Validation login tiếng Anh | G13-079 | PASS tiêu chí Việt hóa; còn T01 | MC05, MC31B |
| L03 – 404 lặp dữ liệu nhập | G13-080 | PASS | MC07, MC07B, MC31B |
| L04 – JWT và DB cũ | G13-081 | PASS trong phạm vi tài liệu/cấu hình QA; chưa chạy migration DB cũ | MC08, MC30 |
| L05 – IP sau reverse proxy | Ghi chú | N/A trên QA local | MC04 |
| L06 – Test audit cố định DB_HOST/DB_NAME | G13-082 | PASS, 1/1 test (8 kiểm tra con) | MC31, MC31B |
| L07 – Cảnh báo Ant Design | G13-083 | PASS trong luồng thử; không còn 3 cảnh báo mục tiêu | MC24, MC32 |

## 5. Các vấn đề còn theo dõi

- T01: thông báo username sai kiểu/thiếu có thể chưa sát trường hợp; HTTP 400 và thông báo tiếng Việt vẫn đúng tiêu chí.
- T02: test mật khẩu cần thư mục seed, README đã được điều chỉnh theo G13-086; không nằm trong 70 lượt hồi quy này.
- T03: nhãn “Hồ sơ chờ xử lý” cộng cả hồ sơ đang xử lý, cần thống nhất cách hiển thị.
- Còn cảnh báo kích thước chunk JS, cảnh báo hiệu năng DevTools và cảnh báo dependency từ build/install. Chưa phân tích chi tiết 3 lỗ hổng npm mức Moderate.
- Chưa kiểm thử tải lớn, production/reverse proxy hoặc migration database cũ. Kết quả PASS không đồng nghĩa hệ thống hoàn toàn không có lỗi.

## 6. Minh chứng và bàn giao

Báo cáo Word và gói Evidence (40 tệp, gồm 20 ảnh và 20 log) được bàn giao riêng trong thư mục tài liệu nhóm. MC31 là tóm tắt exit code; MC31B là bản console hồi quy chi tiết đã cung cấp, không phải một lần chạy khác. Báo cáo Word trình bày đầu vào, đầu ra mong đợi, kết quả thực tế và ảnh minh chứng.

Không đưa file cấu hình QA chứa thiết lập riêng, mật khẩu/JWT, dữ liệu database, log máy cá nhân hoặc toàn bộ ZIP lên kho mã nguồn. Kết quả chỉ áp dụng cho baseline đã nêu; nếu main thay đổi cần đánh giá phạm vi ảnh hưởng trước khi dùng kết quả cho phiên bản mới.

Đề nghị chuyển G13-085 sang **Chờ review**. Quyết định Done sau khi nhóm nghiệm thu.
