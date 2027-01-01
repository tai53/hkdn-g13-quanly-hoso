# G13-101 – Rà soát tích hợp

**Ngày 01/01/2027.** Rà soát `main` tại `3268a4f` (sau PR #58) cộng nhánh G13-099. PR #61 (G13-100) chưa merge nên chưa nằm trong đợt này.

## 1. Đã sửa trong nhánh này

| Mã | Vấn đề | Cách sửa |
|---|---|---|
| R01 | `GET /api/cases/:id` chưa trả tên người tạo hồ sơ | Thêm `created_by_name`; `null` nếu hồ sơ chưa có `created_by` |
| R02 | Kiểu dữ liệu frontend thiếu `created_by`; "Cán bộ tiếp nhận" chỉ suy từ diễn biến | Bổ sung kiểu; ưu tiên `created_by_name`, không có mới lấy từ diễn biến tiếp nhận |
| R03 | "Ngày tiếp nhận xử lý" lấy `updated_at` khi thiếu diễn biến nhận | Sửa trong G13-099: lấy lần `RECEIVED → IN_PROGRESS` đầu tiên, không có thì hiện "—" |
| R04 | Nhận hồ sơ bị `409` rồi đóng cửa sổ, danh sách vẫn hiện hồ sơ đã có người nhận | Tải lại danh sách khi đóng cửa sổ |
| R05 | Dữ liệu mẫu `HS-2026-0002` không có diễn biến nào | Thêm diễn biến tiếp nhận vào `02_seed.sql` (chỉ áp dụng cho database tạo mới) |
| R06 | `SHARED_CONTRACTS.md` thiếu API nhận hồ sơ, ghi diễn biến, tham số `unassigned` và mã `403` | Cập nhật theo code |

## 2. Cần nhóm thống nhất, chưa sửa

| Mã | Vấn đề | Đề xuất |
|---|---|---|
| N01 | Cán bộ xử lý gọi `POST /cases/:id/activities` được trên hồ sơ **chưa ai nhận**, kể cả đổi sang `COMPLETED`. Sau đó hồ sơ không có người phụ trách và không ai nhận được nữa (`409`). Giao diện hiện không cho làm việc này, chỉ xảy ra khi gọi API | Yêu cầu nhận hồ sơ trước khi ghi diễn biến. Phải sửa kèm CL-13, CL-14 và các test CA-03, CA-04 vì đang dùng cách này để tạo dữ liệu |
| N02 | Đổi trạng thái không giới hạn chiều, ví dụ `COMPLETED → IN_PROGRESS` được chấp nhận | Chốt các bước chuyển hợp lệ |
| N03 | Xem hồ sơ ngoài phạm vi trả `403` nhưng không ghi nhật ký `VIEW FAILED` (trường hợp `404` có ghi) | Ghi nhật ký cả hai trường hợp |
| N04 | `CASE_MANAGER` có quyền xem hồ sơ nhưng chưa có giao diện | Tạo việc riêng |
| N05 | Khi không lọc "đã giao cho mình", danh sách của cán bộ xử lý có trên 10 hồ sơ thì tải tối đa 500 hồ sơ về rồi lọc ở trình duyệt | Chuyển điều kiện lọc về API sau khi chốt N01 |

Thêm, sửa, gỡ đối tượng, phương tiện và tệp chưa có API (G13-103 đến G13-113), giao diện đang báo TODO.

## 3. Dữ liệu cũ trong database

- **Hồ sơ thiếu `created_by`:** trên database thử, `06_backfill_cases_created_by.sql` bù đúng người tạo và chạy lại lần hai không đổi gì. Script chỉ bù khi diễn biến tiếp nhận có đúng nội dung mặc định, cùng thời điểm tạo và người thực hiện vẫn là cán bộ tiếp nhận; hồ sơ khác giữ `NULL`. Nên sao lưu trước khi chạy trên database đang dùng. Chưa kiểm tra trực tiếp 5 hồ sơ được báo vì database đó không nằm trên máy rà soát.
- **Hồ sơ `IN_PROGRESS` không có diễn biến nhận:** giữ nguyên, không tự tạo lại lịch sử. Giao diện hiện "—".

## 4. Kết quả kiểm tra

| Bộ kiểm thử | Đạt / Tổng |
|---|---|
| Test backend (`dist/**/*.test.js`, `audit-logs`, `cases-claim.unit`) | 139 / 139 |
| `test:integration:flow` (thêm kiểm tra `created_by_name`) | 30 / 30 |
| `test:integration:system` | 11 / 11 |
| `cases-claim.integration`, `cases-claim-concurrency`, `cases-claim-audit` | 14 / 14, 9 / 9, 8 / 8 |
| Build backend, frontend | Đạt |

Kiểm tra trên giao diện với tài khoản `xuly01`: nhận hồ sơ rồi vào thẳng trang 4 tab; ghi diễn biến thấy ngay trên danh sách; nhận hồ sơ đã có người nhận thì báo lỗi và danh sách được cập nhật. Tất cả chạy trên database thử riêng.
