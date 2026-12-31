# G13-095 - Xử lý đồng thời khi tự nhận hồ sơ

## 1. Thông tin công việc

- Người thực hiện: Võ Thành Đạt
- Sprint: SP09
- Branch: feat/g13-095
- Baseline: 890079861873f9ad42c48051789bec1320e53c78
- Phụ thuộc: G13-094

## 2. Mục tiêu

Đảm bảo khi nhiều Case Officer cùng nhận một hồ sơ,
chỉ một yêu cầu thành công và không xảy ra ghi đè
người phụ trách.

## 3. Giải pháp kỹ thuật

Tái sử dụng cơ chế cập nhật nguyên tử đã triển khai
trong G13-094.

Câu lệnh UPDATE chỉ cập nhật hồ sơ khi assignee_id IS NULL.

PostgreSQL kiểm soát tranh chấp trên cùng bản ghi.
Ở isolation level READ COMMITTED, yêu cầu chờ cập nhật
kiểm tra lại điều kiện sau khi giao dịch trước hoàn tất.

Yêu cầu thắng trả HTTP 200. Các yêu cầu cạnh tranh
không còn thỏa điều kiện nhận hồ sơ trả HTTP 409.

Không cần bổ sung thay đổi production code vì cơ chế
hiện tại đã vượt qua các kiểm thử đồng thời.

## 4. Kết quả kiểm thử đồng thời

| Kịch bản | Kết quả |
|---|---|
| Hai yêu cầu tranh chấp khóa PostgreSQL | PASS |
| Năm Case Officer cùng nhận | PASS |
| Mười Case Officer cùng nhận | PASS |
| Một tài khoản gửi nhiều yêu cầu | PASS |
| Tranh chấp bằng UUID và mã hồ sơ | PASS |
| Nhận đồng thời các hồ sơ khác nhau | PASS |
| Hồ sơ đã có người phụ trách | PASS |
| Yêu cầu hợp lệ và không đủ quyền | PASS |
| Mười vòng kiểm thử lặp | PASS |

Controlled lock contention xác nhận hai API UPDATE
đồng thời chờ khóa PostgreSQL.

Kết quả xác minh lượt kiểm thử ban đầu:

- 19/19 hồ sơ có người phụ trách đúng và IN_PROGRESS.
- 9/9 tài khoản bổ sung được vô hiệu hóa.
- Không phát hiện ghi đè người phụ trách.

## 5. Kết quả kiểm thử hồi quy

| Bộ kiểm thử | Kết quả |
|---|---:|
| Concurrency Test | 9/9 |
| Cases Unit Regression | 25/25 |
| Claim Unit Test | 8/8 |
| Claim Integration Test | 12/12 |
| System Regression | 11/11 |
| Integration Flow | 24/24 |
| Tổng cộng | 89/89 |

Backend Typecheck và Build thành công.

## 6. File kiểm thử

- backend/test/cases-claim-concurrency.test.cjs
- backend/test/cases-claim.integration.test.cjs

Bổ sung bộ kiểm thử đồng thời và mở rộng điều kiện
an toàn để tái sử dụng Integration Test trên môi
trường QA G13-095.

Chạy Concurrency Test trong backend container đã
cấu hình Database g13_095_test:

    node --test test/cases-claim-concurrency.test.cjs

## 7. Minh chứng

Lưu riêng trong thư mục G13-095/Evidence:

- MC01_Baseline_Environment.txt
- MC02_Concurrency_Tests_*.txt
- MC03_Database_Verification.txt
- MC04_Final_Regression.txt
- MC05_Final_Test_Counts.txt

## 8. Lưu ý tích hợp

G13-095 phụ thuộc vào G13-094.

Cần kiểm thử lại sau khi các nhánh SP09 liên quan
được tích hợp.

Phạm vi kiểm thử này chưa bao gồm transaction kết hợp
ghi diễn biến và Audit Logs thuộc G13-096.

## 9. Kết luận

Cơ chế cập nhật nguyên tử đáp ứng tiêu chí nghiệm thu
G13-095 trên baseline đã kiểm thử.

Chuyển sang giai đoạn review.
