# G13-084 – Phân công và luồng nghiệp vụ hồ sơ

## 1. Tổng quan

Tài liệu mô tả phạm vi, kết quả bàn giao và tiêu chí nghiệm thu của bốn phần
trong G13-084, theo file `Phancong_cbxl.docx` nhóm trưởng cung cấp.

| Phần | Phạm vi | Kết quả mong đợi | Ước lượng | Giai đoạn |
| --- | --- | --- | --- | --- |
| M1 – Cases | Xem hồ sơ theo vai trò, ghi diễn biến và xem chi tiết | Mỗi vai trò có màn hình và thông tin phù hợp với phạm vi nghiệp vụ | 5,5 ngày | Tuần 1–2 |
| M2 – Phân công | Chọn người xử lý, tự nhận, phân công và gỡ phân công | Một hồ sơ chưa phân công chỉ được một người nhận thành công | 4 ngày | Tuần 1–2 |
| M3 – Subjects/Vehicles | Danh mục người liên quan, phương tiện và liên kết với hồ sơ | Tạo, tra cứu, cập nhật, liên kết và gỡ liên kết được | 6 ngày | Tuần 1–2 |
| M4 – Attachments | Lưu trữ và quản lý tệp qua MinIO | Tải lên, xem, tải xuống, cập nhật và gỡ tệp khỏi hồ sơ được | 5,5 ngày | Tuần 1–2 |
| Cả nhóm | Kiểm thử chung, ghi nhận lỗi, tài liệu và demo | Có kết quả nghiệm thu cho từng luồng | 5 ngày | Tuần 3 |

Tổng ước lượng M1–M4 là 21 ngày công. Các phần có thể làm song song. Tên người
phụ trách từng phần và ngày thực tế do nhóm xác nhận.

## 2. Quy tắc nghiệp vụ chung

| Vai trò | Phạm vi xem | Thao tác nghiệp vụ |
| --- | --- | --- |
| Cán bộ tiếp nhận | Chỉ hồ sơ mình tạo, kể cả sau khi có người nhận. Không xem diễn biến xử lý. | Tạo hồ sơ, tùy chọn cán bộ xử lý khi tạo. |
| Cán bộ xử lý | Hồ sơ chưa phân công trong danh sách chung và hồ sơ được giao hoặc đã nhận. | Tự nhận hồ sơ, bổ sung thông tin, diễn biến, người liên quan, phương tiện và tệp trên hồ sơ mình phụ trách. |
| Người quản lý nghiệp vụ | Danh sách và chi tiết hồ sơ do các cán bộ xử lý phụ trách. | Theo dõi và xem hồ sơ trong phạm vi quản lý. |
| Quản trị hệ thống | Không mặc định xem hồ sơ nghiệp vụ. | Theo phạm vi quản trị của dự án. |

Các phần dùng chung cần thống nhất kết quả bàn giao trước khi ghép luồng. Khi
chưa có phần phụ thuộc, nhóm ghi rõ nội dung tạm và người chịu trách nhiệm hoàn
thiện. Dữ liệu danh mục và tệp vật lý được giữ lại khi chỉ gỡ liên kết khỏi hồ sơ.

## 3. M1 – Cases, phạm vi hồ sơ và diễn biến

**Đầu vào** là thông tin hồ sơ, người tạo, người xử lý và yêu cầu theo từng vai trò.

**Đầu ra** là danh sách, chi tiết và diễn biến hồ sơ phù hợp với vai trò. Cán bộ
tiếp nhận xem được thông tin chung của hồ sơ mình tạo và không xem diễn biến xử lý.

| Công việc | Kết quả mong đợi |
| --- | --- |
| Mô tả phạm vi danh sách và chi tiết theo vai trò | Từng vai trò có phạm vi xem như bảng ở mục 2. |
| Ghi nhận diễn biến xử lý | Cán bộ xử lý ghi được diễn biến cho hồ sơ mình phụ trách. |
| Ghi sự kiện nghiệp vụ | Việc nhận hồ sơ, liên kết hoặc gỡ dữ liệu, tải hoặc gỡ tệp có diễn biến tương ứng. |
| Mô tả màn hình chi tiết | Thông tin chung, người liên quan và phương tiện, tệp, diễn biến được trình bày phù hợp với từng vai trò. |

## 4. M2 – Tự nhận và phân công hồ sơ

**Đầu vào** là hồ sơ mới hoặc hồ sơ chưa phân công và cán bộ xử lý được chọn.

**Đầu ra** là hồ sơ có người phụ trách phù hợp, với kết quả nhận hồ sơ nhất quán.

| Công việc | Kết quả mong đợi |
| --- | --- |
| Chọn người xử lý khi tạo hồ sơ | Người được chọn có vai trò Cán bộ xử lý. Khi không chọn, hồ sơ chưa có người phụ trách và xuất hiện trong danh sách chờ nhận. |
| Tự nhận hồ sơ | Chỉ một người nhận thành công nếu nhiều cán bộ cùng nhận một hồ sơ. Hồ sơ chuyển sang đang xử lý. |
| Phân công và gỡ phân công | Kết quả phân công được phản ánh trong danh sách và chi tiết theo quy trình nhóm thống nhất. |
| Theo dõi hồ sơ | Cán bộ tiếp nhận vẫn xem được thông tin hồ sơ mình tạo sau khi hồ sơ được nhận. |

## 5. M3 – Subjects và Vehicles

**Đầu vào** là thông tin người liên quan, phương tiện và hồ sơ cần liên kết.

**Đầu ra** là danh mục dùng chung và danh sách liên kết chính xác trong từng hồ sơ.

| Công việc | Kết quả mong đợi |
| --- | --- |
| Quản lý danh mục người liên quan và phương tiện | Tìm, tạo và cập nhật được thông tin danh mục. |
| Liên kết bản ghi có sẵn hoặc tạo mới | Người liên quan hoặc phương tiện xuất hiện trong chi tiết hồ sơ cùng thông tin liên kết. |
| Cập nhật và gỡ liên kết | Liên kết được cập nhật hoặc gỡ đúng hồ sơ. Bản ghi gốc và liên kết ở hồ sơ khác vẫn còn. |
| Mô tả trang danh mục và phần liên quan trong hồ sơ | Có thể tra cứu danh mục và xem hồ sơ liên quan trong phạm vi công việc. |

## 6. M4 – Attachments và MinIO

**Đầu vào** là hồ sơ, tệp và thông tin mô tả tệp.

**Đầu ra** là tệp lưu trong MinIO và thông tin tệp gắn với hồ sơ để mở, tải xuống,
cập nhật và gỡ liên kết.

| Công việc | Kết quả mong đợi |
| --- | --- |
| Lưu và liên kết tệp | Tệp được tải lên kho và hiển thị trong hồ sơ cùng thông tin tệp. |
| Xem và tải xuống | Nội dung mở hoặc tải xuống khớp với tệp đã tải lên. |
| Cập nhật thông tin tệp | Tên và mô tả được cập nhật theo quy trình, nội dung tệp gốc được giữ nguyên. |
| Gỡ tệp khỏi hồ sơ | Tệp không còn hiển thị trong hồ sơ, đối tượng vật lý vẫn còn trong MinIO. |

## 7. Kịch bản nghiệm thu

| Hạng mục | Tình huống | Kết quả mong đợi | Kết quả và minh chứng |
| --- | --- | --- | --- |
| M1 | Cán bộ tiếp nhận mở hồ sơ mình tạo sau khi có người nhận | Xem được thông tin chung, không xem diễn biến xử lý | Chưa xác nhận |
| M1 | Các vai trò mở danh sách và chi tiết | Mỗi vai trò xem đúng phạm vi tại mục 2 | Chưa xác nhận |
| M2 | Tạo hồ sơ có và không chọn người xử lý | Hồ sơ được phân công hoặc xuất hiện ở danh sách chờ nhận tương ứng | Chưa xác nhận |
| M2 | Hai cán bộ cùng nhận một hồ sơ | Chỉ một người nhận thành công, hồ sơ có một người phụ trách | Chưa xác nhận |
| M3 | Gắn một người hoặc phương tiện vào hai hồ sơ rồi gỡ ở một hồ sơ | Bản ghi gốc và liên kết ở hồ sơ còn lại vẫn còn | Chưa xác nhận |
| M4 | Tải lên, mở, tải xuống, cập nhật và gỡ tệp | Nội dung tải xuống đúng, thông tin cập nhật đúng, tệp đã gỡ vẫn còn trong kho | Chưa xác nhận |
| Chung | Thực hiện các luồng từ giao diện và mở lại hồ sơ | Frontend, Backend và Database thống nhất dữ liệu, trạng thái và phạm vi theo vai trò | Chưa xác nhận |

Người kiểm tra ghi ngày, kết quả và liên kết minh chứng cho từng dòng khi chạy
thực tế. Ghi riêng các lỗi còn tồn tại trước khi chốt nghiệm thu.
