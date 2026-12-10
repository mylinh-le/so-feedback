# Sổ Feedback – gom ảnh khách gửi theo sản phẩm

Công cụ nội bộ cho đội sale của một nhà vườn: gom ảnh feedback khách gửi về một chỗ, gắn đúng sản phẩm và ngày, để ai cũng tìm lại và tải về trong vài giây (gửi cho khách mới, đăng bài, đối chiếu chất lượng).

**▶ Xem demo:** link ở mục *About* bên phải.

![Tra feedback](anh/tra-feedback.png)

## Quy trình

1. Khách gửi ảnh feedback qua **tin nhắn Facebook hoặc Zalo của cửa hàng** sau khi nhận hàng.
2. Sale lấy ảnh đó gửi vào **nhóm nội bộ** (nhóm Zalo chung) của cửa hàng.
3. Sale gõ `@bot` + tên sản phẩm. **Bot lưu** các ảnh người đó vừa gửi vào đúng sản phẩm và ngày.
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
- **Đang dựng:** bot Zalo.
  - Nhận tin nhóm qua webhook, chỉ xử lý khi được gọi tên.
  - Tên sản phẩm được so khớp với danh mục.
  - Bản demo mô phỏng đúng luồng này.

## Về dữ liệu

Ảnh trong demo là **hình minh họa do máy vẽ** (SVG), không phải ảnh khách thật. Tên thương hiệu đã được thay. Ảnh bạn tự thêm khi thử chỉ nằm trên trình duyệt của bạn, không gửi đi đâu.

## Kỹ thuật

- Bản gốc chạy bằng Google Apps Script (web app), dùng Google Drive và Google Sheets.
- Bản demo là một file `index.html` thuần (HTML/CSS/JS), dùng JSZip để nén ảnh.
- Code được viết cùng trợ lý AI (Claude). Tôi xác định quy trình và yêu cầu, thiết kế cách dùng cho sale, kiểm thử và triển khai.
