# G13-094 – API Case Officer tự nhận hồ sơ

## 1. Thông tin công việc

- Người thực hiện: Võ Thành Đạt
- Sprint: SP09
- Branch: feat/g13-094
- Baseline: ee5d87af250ef6ef548d82668e6f5ea0ef223455

## 2. Mục tiêu

Xây dựng API cho phép Case Officer tự nhận hồ sơ chưa có người phụ trách.
Không cho phép nhận hồ sơ đã được người khác nhận.

## 3. API triển khai

POST /api/cases/:id/claim

- Xác thực: Bearer JWT.
- Vai trò: CASE_OFFICER.
- Quyền: CASE_UPDATE.
- ID: UUID hoặc mã hồ sơ.
- Không yêu cầu request body.
- Người nhận được xác định từ tài khoản đang đăng nhập.

## 4. Xử lý nghiệp vụ

- Kiểm tra xác thực và phân quyền.
- Cập nhật assignee_id từ CurrentUser.
- Chuyển trạng thái sang IN_PROGRESS.
- Cập nhật updated_at.
- Chỉ cập nhật khi assignee_id IS NULL.
- Không yêu cầu thay đổi schema Database.

## 5. HTTP Status

| Status | Ý nghĩa |
|---|---|
| 200 | Nhận hồ sơ thành công |
| 401 | Thiếu JWT hoặc JWT không hợp lệ |
| 403 | Không có quyền tự nhận hồ sơ |
| 404 | Không tìm thấy hồ sơ |
| 409 | Hồ sơ đã có người nhận hoặc không thể nhận |

## 6. Kết quả kiểm thử

| Bộ kiểm thử | Kết quả |
|---|---:|
| Backend Typecheck | PASS |
| Backend Build | PASS |
| Cases Unit Regression | 25/25 |
| Claim Unit Test | 8/8 |
| Claim Integration Test | 12/12 |
| System Regression | 11/11 |
| Integration Flow | 24/24 |
| Tổng số lượt test | 80/80 |

Các kiểm thử được thực hiện trên môi trường Docker QA độc lập.

Minh chứng:
MC03_G13-094_Final_Verification.txt (bàn giao riêng).

## 7. Phạm vi và lưu ý tích hợp

- G13-095: Kiểm thử và hoàn thiện xử lý đồng thời chưa thuộc phạm vi nghiệm thu task này.
- G13-096: Ghi diễn biến và Audit Logs khi nhận hồ sơ cần được tích hợp theo phân công riêng.
- Quy tắc từ chối nhận hồ sơ COMPLETED cần xác nhận nghiệp vụ với Leader.
- Cần kiểm thử lại sau khi tích hợp các thay đổi G13-088, G13-089, G13-090, G13-091 và G13-093.

## 8. Kết luận

Các tiêu chí chức năng chính của G13-094 đã được kiểm thử đạt trên baseline đã nêu.
Kết quả được chuyển sang giai đoạn review.
