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
| `GROUP_CHAT_ID` | (tuỳ chọn) ID nhóm nội bộ để bot đăng ảnh vừa lưu; lấy ở sheet Log (dòng `tin_nhom`, `chat.id` dạng `zgr-…`) sau khi @bot trong nhóm |
| `SHEET_ID` | chỉ cần khi script không gắn với Sheet |
| `WEB_APP_URL`, `WORKER_URL` | link /exec và link Worker (xem bước 4) |

## 4. Triển khai

> Apps Script luôn trả mã 302 nên Zalo không gọi thẳng webhook vào được. Cần cầu nối Cloudflare Worker (file `worker.js`): Zalo → Worker (trả 200 ngay) → Apps Script. Thêm thuộc tính `WORKER_URL` rồi chạy `caiWebhook`.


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

## 6. Cách dùng cho sale (đã test thật 10/12/2026)

Zalo Bot **không nhận được ảnh gửi trong nhóm**. Trong nhóm, bot chỉ thấy tin chữ có @nhắc tên bot; ảnh, album và tin "Trả lời" ảnh đều không tới bot. Vì vậy ảnh phải gửi vào **chat riêng với bot**:

1. Khách gửi ảnh feedback. Sale **nhấn giữ ảnh → Chuyển tiếp → Bot Feedback KH**. Chọn được nhiều ảnh một lần.
2. Mở chat với bot, gõ **tên sản phẩm**, VD `hoa ly`. Nhắn riêng thì không cần `@bot`.
   - Cách nhanh hơn: gửi ảnh kèm chú thích là tên sản phẩm, bot lưu luôn.
3. Bot trả lời "✅ Đã lưu 2 ảnh – Hoa ly". Ảnh trùng sẽ được bỏ qua.
4. Gặp tên lạ, bot tự thêm vào tab SanPham với ghi chú "Chờ duyệt". Quản lý duyệt bằng cách xoá ghi chú và thêm tên gọi tắt vào cột B.

Nếu có `GROUP_CHAT_ID`, bot **đăng ảnh vừa lưu vào nhóm** kèm tên sản phẩm (người gửi chỉ ghi trong Sheet chỉ mục). Ảnh trùng thì không đăng lại.

Trong nhóm vẫn dùng được: `@Bot Feedback KH tra hoa ly` để xem kho có bao nhiêu ảnh.

## 7. Quyền sử dụng

- Tab **NhanVien**: cột A là Zalo ID, cột B là tên.
- **Để trống → ai cũng dùng được** (chế độ test).
- **Có ít nhất 1 mã → chỉ người trong danh sách dùng được.** Người lạ nhắn bot sẽ nhận mã Zalo ID của họ để gửi quản lý. Nhớ điền mã của chính bạn trước khi bật.

## Kiểm tra khi lỗi

- Sheet **Log** ghi lại mọi gói tin và lỗi.
  - Nếu bot không lấy được ảnh, xem dòng loại `anh_moi` để biết Zalo đặt link ảnh ở trường nào.
  - Sau đó sửa hàm `layAnh_`.
- Chạy `thuNghiem` để thử lưu một ảnh mẫu mà không cần Zalo. Kết quả xem ở sheet `ChiMuc`.
- Sửa code xong phải vào **Triển khai › Quản lý bản triển khai › ✏️ › Phiên bản mới**, nếu không web app vẫn chạy bản cũ.
