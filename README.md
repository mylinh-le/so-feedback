# Sổ Feedback – gom ảnh khách gửi theo sản phẩm

Công cụ nội bộ cho đội sale của một nhà vườn: gom ảnh feedback khách gửi về một chỗ, gắn đúng sản phẩm và ngày, để ai cũng tìm lại và tải về trong vài giây (gửi cho khách mới, đăng bài, đối chiếu chất lượng).

**▶ Xem demo:** link ở mục *About* bên phải.

![Tra feedback](anh/tra-feedback.png)

## Quy trình

1. Khách gửi ảnh feedback qua **tin nhắn Facebook hoặc Zalo của cửa hàng** sau khi nhận hàng.
2. Sale **chuyển tiếp ảnh cho bot Zalo** của cửa hàng, gõ tên sản phẩm (hoặc gửi ảnh kèm chú thích là tên sản phẩm).
3. **Bot lưu ảnh** vào kho đúng sản phẩm và ngày, bỏ qua ảnh trùng, rồi **đăng lại ảnh vào nhóm nội bộ** kèm tên sản phẩm. Người gửi chỉ được ghi trong Sheet chỉ mục, không hiện trong nhóm.
4. Ảnh nằm trong kho chung. Chỉ mục ghi ngày, người gửi và sản phẩm.
5. Cả đội vào web **Tra feedback**: chọn sản phẩm, xem ảnh theo ngày, tải từng ảnh hoặc cả bộ `.zip`.

![Nhóm nội bộ và bot (mô phỏng)](anh/bot-zalo.png)

## Bản demo có gì

- **Tra feedback:**
  - Danh mục Hoa / Trái / Cây / Khác, có số ảnh của từng sản phẩm.
  - Tìm gần đúng, VD "hồng sấy" ra *Trái hồng sấy dẻo*.
  - Ảnh xếp theo ngày, có xem lớn, tải từng ảnh và tải cả bộ `.zip`.
- **Nhóm nội bộ – gọi bot lưu ảnh (mô phỏng):**
  - Chọn vai sale, gửi ảnh mẫu hoặc ảnh từ máy, rồi gọi `@bot`.
  - Bot nhận tên viết tắt ("ly" → Hoa ly).
  - Không nhận ra sản phẩm thì bot tạm lưu vào *Chưa rõ* và nhắc gõ lại.
  - Ảnh vừa lưu hiện ngay trong sổ.
- **Cách hoạt động:** sơ đồ luồng, phần đã chạy và phần đang dựng.

## Trạng thái

- **Đã chạy thật:** web app tra cứu trên Google Apps Script, dùng nội bộ.
- **Bot Zalo – đã chạy thử thành công (12/2026):** [`bot/FeedbackBot.gs`](bot/FeedbackBot.gs), cầu nối [`bot/worker.js`](bot/worker.js), hướng dẫn cài [`bot/HUONG-DAN.md`](bot/HUONG-DAN.md).
  - Ảnh được tải về, **kiểm tra trùng bằng MD5**, lưu Drive theo **Năm › Tháng › Sản phẩm**.
  - Tên sản phẩm gõ tự do được so với danh mục (không dấu, gõ tắt được, ưu tiên tên khớp dài nhất). Tên lạ được **tự thêm vào danh mục, chờ quản lý duyệt**.
  - Mỗi ảnh ghi một dòng vào Sheet chỉ mục: fileId, sản phẩm, ngày, sale, nguồn, md5.
  - Web tra cứu hiện **ảnh thu nhỏ** (~400px) nên mở nhanh; bấm vào mới tải ảnh gốc.
  - **Sao lưu tự động mỗi tuần** sang ổ khác và báo dung lượng Drive khi sắp đầy.

## Quyền sử dụng bot

- Danh sách nhân viên nằm ở tab **NhanVien** (cột A là Zalo ID).
- **Danh sách trống → ai cũng dùng được.** Chế độ này chỉ dùng khi cài đặt và chạy thử.
- **Có ít nhất 1 mã → chỉ người trong danh sách dùng được.** Người lạ nhắn bot sẽ nhận lời nhắn kèm mã Zalo ID của họ để gửi quản lý xin quyền. Ảnh của họ không được lưu, không được đăng vào nhóm.
- Bật/tắt giới hạn chỉ bằng cách điền hoặc xoá mã trong Sheet, không cần sửa code.

## Điều chỉnh sau khi chạy thật

Thiết kế ban đầu là sale gửi ảnh vào nhóm rồi `@bot`. Khi test với Zalo thật thì gặp 2 giới hạn của nền tảng, nên phải đổi cách làm:

| Vấn đề gặp khi test | Cách xử lý |
|---|---|
| Trong nhóm, Zalo **chỉ gửi cho bot tin chữ có @nhắc tên bot**. Ảnh, album và tin "Trả lời" ảnh đều không tới bot (kiểm tra qua log gói tin). | Đảo chiều: sale gửi ảnh cho bot, bot lưu kho rồi **đăng ảnh vào nhóm**. Nhóm vẫn có đủ ảnh, kèm tên sản phẩm. |
| Zalo cần webhook trả mã 200 ngay. Apps Script web app luôn trả **302**, nên Zalo không gọi vào được. | Thêm cầu nối **Cloudflare Worker** (miễn phí): kiểm tra khoá bí mật, trả 200 cho Zalo, rồi chuyển tin sang Apps Script. Không dùng cách hỏi Zalo mỗi phút, vì feedback ít, chạy liên tục là lãng phí. |

## Lưu trữ an toàn

- Kho ảnh nằm trong Drive/Shared Drive **của cửa hàng**, không phải tài khoản cá nhân của sale – người nghỉ việc không mang ảnh đi.
- Không bật chia sẻ "ai có link cũng xem" – ảnh feedback có thể lộ tên, số điện thoại khách.
- Token bot và khoá webhook để trong Script Properties / biến bí mật của Worker, không nằm trong code.

## Hướng tiếp theo

Bản Apps Script đang chạy ổn. Song song, tôi dựng thêm **bản n8n** cùng ý tưởng (nhận tin Zalo → lưu ảnh lên Drive → ghi chỉ mục → đăng vào nhóm) để so sánh hai cách:

- Apps Script cần cầu nối Worker; n8n nhận webhook trực tiếp và thể hiện luồng xử lý bằng sơ đồ, dễ theo dõi khi sửa.
- So độ ổn định, công sức bảo trì và chi phí, rồi giữ cách phù hợp hơn cho cửa hàng.

## Về dữ liệu

Ảnh trong demo là **hình minh họa do máy vẽ** (SVG), không phải ảnh khách thật. Tên thương hiệu đã được thay. Ảnh bạn tự thêm khi thử chỉ nằm trên trình duyệt của bạn, không gửi đi đâu.

## Kỹ thuật

- Bản gốc chạy bằng Google Apps Script (web app), dùng Google Drive và Google Sheets.
- Bản demo là một file `index.html` thuần (HTML/CSS/JS), dùng JSZip để nén ảnh.
- Code được viết cùng trợ lý AI (Claude). Tôi xác định quy trình và yêu cầu, thiết kế cách dùng cho sale, kiểm thử và triển khai.
