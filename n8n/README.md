# Sổ Feedback – bản n8n

Bot Zalo lưu ảnh feedback theo sản phẩm, viết lại bằng **n8n**. Cách hoạt động giống bản Google Apps Script trong thư mục [`bot/`](../bot):

- Sale chuyển tiếp ảnh feedback cho bot, rồi gõ tên sản phẩm.
- Bot tải ảnh, bỏ ảnh trùng (MD5), lưu vào Google Drive, ghi chỉ mục vào Google Sheet, đăng lại ảnh vào nhóm nội bộ và trả lời sale.

Bản n8n **không cần cầu nối Cloudflare Worker**. Node Webhook của n8n trả mã 200 ngay cho Zalo và đọc được header `X-Bot-Api-Secret-Token`. Đây là hai việc Apps Script không làm được.

**▶ Xem sơ đồ workflow:** [mylinh-le.github.io/so-feedback/n8n/xem-workflow.html](https://mylinh-le.github.io/so-feedback/n8n/xem-workflow.html). Bấm vào từng bước để xem nó làm gì, không cần cài n8n.

**Trạng thái:** đang chạy thử với bot, Google Sheet và thư mục Drive riêng cho việc test. Bản Apps Script vẫn là bản đang dùng thật.

## Luồng xử lý

```mermaid
flowchart LR
  Z[Zalo gọi webhook] --> C[Kiểm tra khoá bí mật<br/>đọc tin, tìm link ảnh]
  C -->|ảnh| H[Ghi tab HangCho]
  C -->|lệnh: tên sản phẩm| R[Đọc SanPham, HangCho, ChiMuc]
  C -->|trợ giúp / không có quyền| Q[Trả lời nhanh]
  R --> P[Chuẩn hoá tên sản phẩm<br/>lọc ảnh chờ 30 phút]
  P -->|không có ảnh| N[Báo chưa có ảnh]
  P --> T[Tải ảnh] --> M[Tính MD5] --> D{Ảnh mới?}
  D -->|mới| G[Lưu Drive] --> I[Ghi ChiMuc] --> GR[Đăng vào nhóm]
  M --> S[Tổng kết] --> RS[Trả lời sale]
  S --> SP[Thêm sản phẩm mới<br/>chờ duyệt]
```

## Cài đặt

### 1. Google Sheet

Tạo một Google Sheet mới với 3 tab. Dòng 1 của mỗi tab là tiêu đề, gõ đúng như sau:

| Tab | Tiêu đề (dòng 1) |
|---|---|
| `SanPham` | `Tên chuẩn` · `Tên gọi khác` · `Ghi chú` |
| `HangCho` | `ts` · `Thời gian` · `chat_id` · `from_id` · `Tên sale` · `URL ảnh` · `Chú thích` |
| `ChiMuc` | `fileId` · `Sản phẩm` · `Ngày` · `Sale` · `Nguồn` · `md5` · `Tên file` · `Thumbnail` · `URL gốc` |

8 cột đầu của `ChiMuc` giống bản Apps Script, nên web app tra cứu cũ đọc được luôn.

### 2. Import workflow

1. Trong n8n, chọn **Workflows › Import from File** rồi chọn file `so-feedback-n8n.json`.
2. Mở node **Cấu hình & đọc tin** và điền:
   - `BOT_TOKEN`: token bot ở bot.zaloplatforms.com
   - `WEBHOOK_SECRET`: chuỗi ngẫu nhiên, 20 ký tự trở lên, chỉ chữ và số
   - `SHEET_ID`: ID của Google Sheet ở bước 1
   - `ROOT_FOLDER_ID`: ID thư mục Drive chứa kho ảnh
   - `GROUP_CHAT_ID`: (tuỳ chọn) ID nhóm nội bộ để đăng lại ảnh
   - `NHAN_VIEN`: (tuỳ chọn) danh sách Zalo ID được dùng bot
   - `TEN_BOT`: tên hiển thị của bot
3. Ở các node Google Sheets và Google Drive, chọn tài khoản Google **của cửa hàng**.
4. Bấm **Active** để bật workflow.

> Không đưa file workflow đã điền token lên GitHub. Trước khi xuất file để chia sẻ, đổi các giá trị về `DIEN_...`.

### 3. Nối Zalo vào n8n

Lấy **Production URL** của node **Zalo gọi vào**, dạng `https://<n8n-của-bạn>/webhook/zalo-feedback`, rồi gọi `setWebhook` một lần:

```bash
curl -X POST "https://bot-api.zaloplatforms.com/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<n8n-của-bạn>/webhook/zalo-feedback","secret_token":"<WEBHOOK_SECRET>"}'
```

Kiểm tra lại bằng `.../getWebhookInfo`.

## Cách dùng cho sale

1. Nhấn giữ ảnh khách gửi, chọn **Chuyển tiếp › Bot Feedback KH**.
2. Trong chat với bot, gõ tên sản phẩm, ví dụ `hoa ly`. Cách khác: gửi ảnh kèm chú thích là tên sản phẩm.
3. Bot trả lời `✅ Đã lưu 2 ảnh – Hoa ly`. Ảnh trùng sẽ được bỏ qua.

## Khác với bản Apps Script

| | Apps Script | n8n |
|---|---|---|
| Nhận webhook Zalo | Cần Cloudflare Worker trả 200 thay | Node Webhook trả 200 ngay |
| Kiểm tra khoá bí mật | Khoá gắn trên URL (`?k=`) | Đọc thẳng header `X-Bot-Api-Secret-Token` |
| Thư mục Drive | Năm › Tháng › Sản phẩm | Một thư mục, tên file có sẵn sản phẩm và ngày |
| Sao lưu tuần, báo dung lượng | Có trigger riêng | Chưa có, làm thêm bằng workflow Schedule |
| Theo dõi lỗi | Tab `Log` | Màn hình **Executions** của n8n |

## Lưu ý

- Zalo chưa công bố mẫu gói tin ảnh, nên node đầu tiên dò mọi trường có link ảnh. Nếu bot không lấy được ảnh, mở **Executions**, xem gói tin thật rồi sửa hàm `layAnh`.
- Chống xử lý trùng bằng `message_id` chỉ có tác dụng khi workflow đang Active, không có tác dụng khi bấm chạy thử.
