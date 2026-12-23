# G13-084 – Luồng nghiệp vụ hồ sơ vụ việc

## Phạm vi

Tài liệu mô tả luồng tiếp nhận, phân công, xử lý và theo dõi hồ sơ. Nội dung bao
gồm người liên quan, phương tiện và tệp đính kèm. Đây là tài liệu đối chiếu cho
Frontend, Backend và Database. Trạng thái triển khai và kết quả kiểm thử cần được
nhóm phụ trách xác nhận khi nghiệm thu.

## Đầu vào và đầu ra

**Đầu vào** gồm yêu cầu nghiệp vụ của nhóm trưởng, luồng hồ sơ hiện có và tiêu
chí hoàn thành cho từng vai trò, danh mục và tệp đính kèm.

**Đầu ra** là tài liệu thống nhất mô tả các luồng, kết quả mong đợi và các điểm
cần đối chiếu khi nghiệm thu. Nhóm có thể dùng tài liệu để phân công và kiểm tra
các phần triển khai liên quan.

## Công việc cần thực hiện

| # | Công việc tài liệu | Kết quả khi xong |
| --- | --- | --- |
| 1 | Mô tả luồng tiếp nhận, phân công và tự nhận hồ sơ | Có các bước và kết quả mong đợi khi có hoặc chưa chọn cán bộ xử lý, kể cả khi nhiều người nhận cùng lúc. |
| 2 | Mô tả luồng xử lý và theo dõi theo vai trò | Có phạm vi xem hồ sơ và các thao tác nghiệp vụ của từng vai trò. |
| 3 | Mô tả người liên quan và phương tiện | Có quy tắc tạo, cập nhật, liên kết và gỡ liên kết, giữ dữ liệu dùng chung. |
| 4 | Mô tả vòng đời tệp đính kèm | Có các bước tải lên MinIO, mở, tải xuống và gỡ khỏi hồ sơ, giữ tệp vật lý. |
| 5 | Lập bảng đối chiếu nghiệm thu | Có kết quả mong đợi cho các luồng và ghi nhận minh chứng khi nhóm kiểm tra. |

Phạm vi G13-084 trong tài liệu này là mô tả và đối chiếu nghiệp vụ. Tiến độ triển
khai chức năng cần được nhóm phụ trách cập nhật khi có kết quả thực tế.

## Vai trò và phạm vi nghiệp vụ

| Vai trò | Phạm vi |
| --- | --- |
| Cán bộ tiếp nhận | Tạo hồ sơ, có thể chọn cán bộ xử lý, tra cứu và xem thông tin hồ sơ do mình tạo. Vẫn xem được thông tin hồ sơ sau khi cán bộ xử lý nhận hồ sơ. Không xem diễn biến xử lý. |
| Cán bộ xử lý | Xem hồ sơ chưa phân công trong danh sách chung và hồ sơ được giao hoặc đã nhận. Bổ sung diễn biến, người liên quan, phương tiện và tệp theo phạm vi công việc. |
| Người quản lý nghiệp vụ | Xem danh sách và chi tiết hồ sơ do tất cả cán bộ xử lý phụ trách. |
| Quản trị hệ thống | Không mặc định có quyền xem hồ sơ nghiệp vụ. |

## Luồng tiếp nhận và phân công

1. Cán bộ tiếp nhận nhập thông tin vụ việc và tạo hồ sơ.
2. Nếu chọn người xử lý, người được chọn phải có vai trò `CASE_OFFICER`.
3. Nếu không chọn, `assignee_id` để trống và hồ sơ xuất hiện trong danh sách
   chờ nhận.
4. Hệ thống sinh mã hồ sơ và ghi diễn biến tiếp nhận ban đầu.
5. Cán bộ tiếp nhận có thể tra cứu, mở lại hồ sơ do mình tạo kể cả khi hồ sơ đã
   được nhận xử lý. Màn hình dành cho cán bộ tiếp nhận không hiển thị diễn biến xử lý.

## Luồng xử lý và theo dõi

1. Cán bộ xử lý xem danh sách chờ nhận và danh sách hồ sơ mình phụ trách.
2. Cán bộ xử lý chọn một hồ sơ chưa phân công để nhận. Nếu hai người nhận đồng
   thời, chỉ một người nhận thành công. Người còn lại xem lại trạng thái hồ sơ.
3. Cán bộ xử lý mở hồ sơ được giao để bổ sung thông tin nghiệp vụ và diễn biến.
4. Người quản lý nghiệp vụ tra cứu danh sách và mở chi tiết hồ sơ do các cán bộ
   xử lý phụ trách.

## Người liên quan và phương tiện

- Người liên quan và phương tiện được quản lý trong danh mục dùng chung.
- Khi liên kết với hồ sơ, lưu thông tin liên quan đến liên kết, chẳng hạn vai trò
  của người trong hồ sơ hoặc ghi chú.
- Khi mở chi tiết hồ sơ, hiển thị các bản ghi đang liên kết.
- Khi gỡ liên kết, giữ bản ghi danh mục để các hồ sơ khác tiếp tục sử dụng.

## Tệp đính kèm

1. Tải tệp lên MinIO và lưu thông tin tệp gắn với hồ sơ.
2. Từ chi tiết hồ sơ, mở hoặc tải xuống tệp đã liên kết.
3. Khi gỡ tệp khỏi hồ sơ, giữ tệp vật lý trong kho lưu trữ.

## Đối chiếu khi nghiệm thu

| Hạng mục | Tình huống kiểm tra | Kết quả mong đợi |
| --- | --- | --- |
| Cán bộ tiếp nhận | Tạo một hồ sơ có chọn cán bộ xử lý và một hồ sơ không chọn. Mở lại hồ sơ sau khi hồ sơ chưa phân công được nhận. | Cả hai có mã và diễn biến tiếp nhận. Hồ sơ chưa chọn người xuất hiện ở danh sách chờ nhận. Cán bộ tiếp nhận chỉ xem thông tin hồ sơ mình tạo và không xem diễn biến xử lý. Người được chọn phải có vai trò cán bộ xử lý. |
| Cán bộ xử lý | Xem danh sách chờ nhận và hồ sơ mình phụ trách. Hai cán bộ cùng nhận một hồ sơ chưa phân công. | Chỉ một người nhận thành công. Cán bộ xử lý xem được hồ sơ chưa phân công và hồ sơ mình phụ trách, bổ sung thông tin và diễn biến trên hồ sơ mình phụ trách. |
| Người quản lý nghiệp vụ | Mở danh sách và chi tiết hồ sơ do các cán bộ xử lý phụ trách. | Xem được hồ sơ thuộc phạm vi quản lý. Quản trị hệ thống không mặc định có quyền xem hồ sơ nghiệp vụ. |
| Người liên quan, phương tiện | Tạo và cập nhật bản ghi, liên kết một bản ghi với hai hồ sơ rồi gỡ khỏi một hồ sơ. | Hồ sơ đã gỡ không còn liên kết. Bản ghi dùng chung và liên kết ở hồ sơ còn lại vẫn giữ nguyên. |
| Tệp đính kèm | Tải tệp lên MinIO, mở và tải xuống từ chi tiết hồ sơ, sau đó gỡ khỏi hồ sơ. | Tệp mở và tải xuống được. Tệp đã gỡ không còn hiển thị trong hồ sơ và vẫn tồn tại trong kho. |
| Đồng bộ | Thực hiện các luồng trên qua giao diện, mở lại hồ sơ và đối chiếu dữ liệu. | Frontend, Backend và Database thống nhất dữ liệu, trạng thái và phạm vi thao tác theo vai trò. |

Nhóm phụ trách ghi kết quả kiểm tra và minh chứng cho từng luồng trước khi chốt
hoàn thành G13-084. Các chức năng chưa được xác nhận cần được ghi nhận riêng.
Khi nghiệm thu, ghi ngày kiểm tra, người kiểm tra, kết quả và liên kết minh chứng
cho từng hạng mục. Các dòng trên là kết quả mong đợi, chưa phải kết quả đã chạy.

Theo phản ánh của nhóm, phiên bản hiện tại cho Cán bộ tiếp nhận xem diễn biến xử
lý. Cần sửa theo tiêu chí trên và xác nhận lại khi nghiệm thu. Tài liệu này chưa
xác minh kết quả sau sửa.
