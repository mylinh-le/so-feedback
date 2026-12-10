# Cài bot Zalo lưu ảnh feedback

Cài mất khoảng 20 phút. Cần: tài khoản Zalo, tài khoản Google **của cửa hàng** (không dùng tài khoản cá nhân).

## 1. Tạo bot Zalo

1. Vào **bot.zaloplatforms.com**, đăng nhập Zalo và tạo bot mới.
2. Sao chép **Bot Token** (dạng `12345:abc-xyz`). Không gửi token cho ai.

## 2. Chuẩn bị Drive và Sheet

1. Trong Drive của cửa hàng (tốt nhất là Shared Drive), tạo 2 thư mục:
   - `Kho ảnh feedback`
   - `Sao lưu feedback`: nên nằm ở ổ/tài khoản khác.
2. Mở từng thư mục và lấy phần ID trên link: `drive.google.com/drive/folders/<ID>`.
3. Tạo một Google Sheet mới, vào **Tiện ích mở rộng › Apps Script**, rồi dán toàn bộ `FeedbackBot.gs` vào.

## 3. Điền Script Properties

Vào **Cài đặt dự án (⚙) › Thuộc tính tập lệnh** và thêm:

| Tên | Giá trị |
|---|---|
| `BOT_TOKEN` | token ở bước 1 |
| `WEBHOOK_KEY` | chuỗi ngẫu nhiên dài 20+ ký tự, chỉ chữ và số |
| `ROOT_FOLDER_ID` | ID thư mục Kho ảnh |
| `BACKUP_FOLDER_ID` | ID thư mục Sao lưu |
| `ADMIN_CHAT_ID` | (tuỳ chọn) để nhận báo cáo tuần; lấy ở sheet Log sau khi nhắn bot |

## 4. Triển khai

1. Bấm **Triển khai › Bản triển khai mới › Ứng dụng web**:
   - Thực thi với tư cách: **Tôi**.
   - Người có quyền truy cập: **Bất kỳ ai**. Cần như vậy để Zalo gọi vào được; khoá `WEBHOOK_KEY` chặn request lạ.
2. Sao chép URL `/exec` và thêm vào thuộc tính `WEB_APP_URL`.
3. Chọn hàm **`caiWebhook`** rồi bấm Chạy, cấp quyền khi được hỏi.
4. Chạy **`xemWebhook`** để kiểm tra kết nối.
5. Chạy **`caiTrigger`** để bật sao lưu Chủ nhật 23h và dọn hàng chờ mỗi đêm.

## 5. Danh mục sản phẩm

Sheet `SanPham`:

- Cột A: tên chuẩn, VD `Hoa ly`.
- Cột B: tên gọi khác, cách nhau dấu phẩy, VD `ly, lily, hoa li`.

## 6. Dùng

- Thêm bot vào nhóm nội bộ.
- Sale gửi ảnh vào nhóm, rồi gõ `@bot hoa ly`.
- Tra nhanh trong nhóm: `@bot tra hoa ly`.
- Nếu bot chưa vào được nhóm (một số tài khoản bị giới hạn): sale **nhắn riêng cho bot**, gửi ảnh rồi gõ tên sản phẩm, không cần `@bot`.

## Kiểm tra khi lỗi

- Sheet **Log** ghi lại mọi gói tin và lỗi.
  - Nếu bot không lấy được ảnh, xem dòng loại `anh_moi` để biết Zalo đặt link ảnh ở trường nào.
  - Sau đó sửa hàm `layAnh_`.
- Chạy `thuNghiem` để thử lưu một ảnh mẫu mà không cần Zalo. Kết quả xem ở sheet `ChiMuc`.
- Sửa code xong phải **Triển khai › Quản lý › Phiên bản mới**, nếu không web app vẫn chạy bản cũ.
