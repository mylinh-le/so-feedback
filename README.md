# Sổ Feedback – gom ảnh khách gửi theo sản phẩm

Công cụ nội bộ cho đội sale của một nhà vườn: gom ảnh feedback khách gửi về một chỗ, gắn đúng sản phẩm và ngày, để ai cũng tìm lại và tải về trong vài giây (gửi cho khách mới, đăng bài, đối chiếu chất lượng).

**▶ [Mở bản demo](https://mylinh-le.github.io/so-feedback/)** · Không cần đăng nhập, dùng ảnh minh họa.

## Vai trò của tôi

- Phân tích nhu cầu tra cứu ảnh của đội sale, thiết kế và chuẩn hóa quy trình từ nhận ảnh đến lưu trữ và sử dụng lại.
- Xác định điểm nghẽn khi thử với Zalo thật và điều chỉnh luồng: sale gửi riêng cho bot, bot lưu kho rồi đăng vào nhóm nội bộ.
- Xác định yêu cầu, thiết kế cách dùng cho sale, kiểm thử và triển khai; phát triển mã nguồn với sự hỗ trợ của trợ lý AI (Claude).

## Thử trong 2 phút

1. Ở **Tra feedback**, tìm `hồng sấy` để xem ảnh theo sản phẩm và ngày; bấm một ảnh để xem lớn.
2. Mở **Gửi ảnh cho bot**, chọn nút thử nhanh gửi hai ảnh mẫu và tên sản phẩm. Xem xác nhận của bot và ảnh được đăng vào nhóm nội bộ.
3. Bấm **Xem trong sổ** để kiểm tra ảnh vừa lưu; có thể tải từng ảnh hoặc cả bộ `.zip`. Thao tác trong demo chỉ có hiệu lực trong phiên trình duyệt, không gửi tới Zalo hoặc Drive thật.

![Tra feedback](anh/tra-feedback.png)

## Quy trình

1. Khách gửi ảnh feedback qua **tin nhắn Facebook hoặc Zalo của cửa hàng** sau khi nhận hàng.
2. Sale **chuyển tiếp ảnh cho bot Zalo** của cửa hàng, gõ tên sản phẩm (hoặc gửi ảnh kèm chú thích là tên sản phẩm).
3. **Bot lưu ảnh** vào kho đúng sản phẩm và ngày, bỏ qua ảnh trùng, rồi **đăng lại ảnh vào nhóm nội bộ** kèm tên sản phẩm. Người gửi chỉ được ghi trong Sheet chỉ mục, không hiện trong nhóm.
4. Ảnh nằm trong kho chung. Chỉ mục ghi ngày, người gửi và sản phẩm.
5. Cả đội vào web **Tra feedback**: chọn sản phẩm, xem ảnh theo ngày, tải từng ảnh hoặc cả bộ `.zip`.

> Ảnh chụp giao diện tra cứu ở trên dùng dữ liệu minh họa. Luồng bot hiện tại có thể xem trực tiếp trong bản demo.

## Bản demo có gì

- **Tra feedback:**
  - Danh mục Hoa / Trái / Cây / Khác, có số ảnh của từng sản phẩm.
  - Tìm gần đúng, VD "hồng sấy" ra *Trái hồng sấy dẻo*.
  - Ảnh xếp theo ngày, có xem lớn, tải từng ảnh và tải cả bộ `.zip`.
- **Gửi ảnh cho bot (mô phỏng):**
  - Chọn vai sale, gửi riêng ảnh mẫu hoặc ảnh từ máy cho bot, rồi gõ tên sản phẩm; không cần `@bot`. Bot xác nhận và đăng ảnh kèm tên sản phẩm vào nhóm chung.
  - Bot nhận tên viết tắt ("ly" → Hoa ly).
  - Trong demo, nếu chưa nhận ra sản phẩm thì ảnh tạm nằm ở *Chưa rõ*, chờ nhập lại tên. Bản bot chạy thử xử lý tên lạ theo luồng chờ quản lý duyệt ở mục Trạng thái.
  - Ảnh vừa lưu hiện ngay trong sổ.
- **Cách hoạt động:** sơ đồ luồng, phần đã vận hành và phần bot đã chạy thử.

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

Bản Apps Script đang chạy ổn. Song song, tôi dựng thêm [**bản n8n**](n8n/) cùng ý tưởng (nhận tin Zalo → lưu ảnh lên Drive → ghi chỉ mục → đăng vào nhóm) để so sánh hai cách:

- Apps Script cần cầu nối Worker; n8n nhận webhook trực tiếp và thể hiện luồng xử lý bằng sơ đồ, dễ theo dõi khi sửa.
- So độ ổn định, công sức bảo trì và chi phí, rồi giữ cách phù hợp hơn cho cửa hàng.

Xem sơ đồ workflow n8n (bấm từng bước để xem code): [xem-workflow.html](https://mylinh-le.github.io/so-feedback/n8n/xem-workflow.html)

## Về dữ liệu

Ảnh trong demo là **hình minh họa do máy vẽ** (SVG), không phải ảnh khách thật. Tên thương hiệu đã được thay. Ảnh bạn tự thêm khi thử chỉ nằm trên trình duyệt của bạn, không gửi đi đâu.

## Kỹ thuật

- Bản gốc chạy bằng Google Apps Script (web app), dùng Google Drive và Google Sheets.
- Bản demo là một file `index.html` thuần (HTML/CSS/JS), dùng JSZip để nén ảnh.
