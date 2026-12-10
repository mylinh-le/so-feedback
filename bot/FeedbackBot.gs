/**
 * SỔ FEEDBACK – BOT ZALO LƯU ẢNH
 * Chạy trên Google Apps Script, nhận webhook từ Zalo Bot Platform.
 *
 * Luồng: sale gửi ảnh vào nhóm (hoặc nhắn riêng cho bot) → gõ "@bot <tên sản phẩm>"
 *   → bot lấy các ảnh sale đó vừa gửi (trong CHO_PHUT phút) → kiểm tra trùng (MD5)
 *   → lưu Drive: Năm/Tháng/Sản phẩm → ghi Sheet "ChiMuc" → trả lời trong nhóm.
 *
 * Cài đặt: xem HUONG-DAN.md. Các khoá bí mật để trong Script Properties, KHÔNG viết vào code.
 *   BOT_TOKEN       – token lấy ở bot.zaloplatforms.com
 *   WEBHOOK_KEY     – chuỗi ngẫu nhiên, gắn vào URL webhook (?k=...) để chặn request lạ
 *   ROOT_FOLDER_ID  – thư mục gốc kho ảnh (nên nằm trong Shared Drive / tài khoản của cửa hàng)
 *   BACKUP_FOLDER_ID– thư mục sao lưu (nên ở tài khoản/ổ khác)
 *   ADMIN_CHAT_ID   – (tuỳ chọn) chat nhận báo cáo tuần
 */

var CFG = {
  API: 'https://bot-api.zaloplatforms.com/bot',
  CHO_PHUT: 30,                  // ảnh gửi trong 30 phút trước lệnh @bot mới được tính
  TU_KHOA_BOT: ['@bot', '/luu'], // cách gọi bot
  SHEET_CHI_MUC: 'ChiMuc',
  SHEET_CHO: 'HangCho',
  SHEET_SAN_PHAM: 'SanPham',     // cột A: tên chuẩn, cột B: tên gọi khác (cách nhau dấu phẩy)
  SHEET_LOG: 'Log',
  CANH_BAO_DUNG_LUONG: 0.8       // báo khi Drive dùng quá 80%
};

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function sheet_(name, header) {
  var sh = ss_().getSheetByName(name);
  if (!sh) {
    sh = ss_().insertSheet(name);
    if (header) { sh.appendRow(header); sh.setFrozenRows(1); }
  }
  return sh;
}

function log_(type, data) {
  try {
    var sh = sheet_(CFG.SHEET_LOG, ['Thời gian', 'Loại', 'Dữ liệu']);
    sh.appendRow([new Date(), type, String(typeof data === 'string' ? data : JSON.stringify(data)).slice(0, 5000)]);
    if (sh.getLastRow() > 2000) sh.deleteRows(2, 500); // giữ log gọn
  } catch (e) {}
}

/* ============================ WEBHOOK ============================ */

function doPost(e) {
  // Apps Script không đọc được header X-Bot-Api-Secret-Token → dùng khoá trên URL thay thế
  if (!e || !e.parameter || e.parameter.k !== prop_('WEBHOOK_KEY')) {
    return ContentService.createTextOutput('forbidden');
  }
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var body = JSON.parse(e.postData.contents || '{}');
    var upd = body.result || body;           // hỗ trợ cả 2 dạng gói tin
    var msg = upd.message || {};
    var ev = upd.event_name || '';

    if (daXuLy_(msg.message_id)) return ok_();

    if (ev === 'message.image.received' || layAnh_(msg).length) {
      ghiHangCho_(msg);
    } else if (ev === 'message.text.received' || msg.text) {
      xuLyLenh_(msg);
    } else {
      log_('bo_qua', body);                  // sự kiện khác: ghi lại để xem cấu trúc
    }
  } catch (err) {
    log_('loi', String(err && err.stack || err));
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return ok_();
}

function ok_() { return ContentService.createTextOutput('ok'); }

/** Chống xử lý lặp khi Zalo gửi lại cùng 1 sự kiện */
function daXuLy_(id) {
  if (!id) return false;
  var c = CacheService.getScriptCache(), k = 'm_' + id;
  if (c.get(k)) return true;
  c.put(k, '1', 21600);
  return false;
}

/**
 * Lấy URL ảnh từ tin nhắn. Tài liệu Zalo chưa công bố mẫu gói tin ảnh,
 * nên dò nhiều tên trường; gói tin thật được ghi vào sheet Log (loại "anh_moi")
 * để chỉnh lại nếu cần.
 */
function layAnh_(msg) {
  var out = [];
  function add(v) {
    if (!v) return;
    if (typeof v === 'string' && /^https?:\/\//.test(v)) out.push(v);
    else if (Array.isArray(v)) v.forEach(add);
    else if (typeof v === 'object') add(v.url || v.photo_url || v.href || v.thumb || v.payload && v.payload.url);
  }
  add(msg.photo_url); add(msg.photo); add(msg.photos); add(msg.image); add(msg.url);
  add(msg.attachments);
  return out.filter(function (u, i, a) { return a.indexOf(u) === i; });
}

function ghiHangCho_(msg) {
  var urls = layAnh_(msg);
  log_('anh_moi', msg);
  if (!urls.length) return;
  var sh = sheet_(CFG.SHEET_CHO, ['Thời gian', 'chat_id', 'from_id', 'Tên sale', 'URL ảnh', 'Chú thích', 'Trạng thái']);
  var from = msg.from || {}, chat = msg.chat || {};
  var rows = urls.map(function (u) {
    return [new Date(), chat.id, from.id, from.display_name || '', u, msg.caption || '', 'cho'];
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);

  // Chú thích ảnh đã có lệnh "@bot ..." → lưu luôn
  if (msg.caption && laLenhBot_(msg.caption, chat)) xuLyLenh_({ text: msg.caption, from: from, chat: chat });
}

function laLenhBot_(text, chat) {
  var t = String(text || '').trim().toLowerCase();
  if (CFG.TU_KHOA_BOT.some(function (k) { return t.indexOf(k) === 0; })) return true;
  return chat && chat.chat_type === 'PRIVATE';   // nhắn riêng: không cần gọi tên bot
}

/* ============================ LỆNH ============================ */

function xuLyLenh_(msg) {
  var text = String(msg.text || '').trim(), chat = msg.chat || {}, from = msg.from || {};
  if (!laLenhBot_(text, chat)) return;
  var ten = text.replace(/^(@bot|\/luu)\s*/i, '').trim();

  if (!ten || /^(help|hd|huong dan|hướng dẫn)$/i.test(ten)) {
    return guiTin_(chat.id, 'Gửi ảnh feedback rồi gõ: @bot <tên sản phẩm>\nVí dụ: @bot hoa hồng đỏ\nTra: @bot tra hoa hồng');
  }
  if (/^tra\s+/i.test(ten)) {
    var q = ten.replace(/^tra\s+/i, ''), sp = chuanHoaSanPham_(q), n = demAnh_(sp);
    return guiTin_(chat.id, 'Kho có ' + n + ' ảnh feedback "' + sp + '".');
  }

  var sanPham = chuanHoaSanPham_(ten);
  var kq = luuAnhCho_(chat.id, from.id, sanPham, from.display_name || '');
  if (!kq.tong) {
    return guiTin_(chat.id, 'Chưa thấy ảnh nào của ' + (from.display_name || 'bạn') + ' trong ' + CFG.CHO_PHUT + ' phút qua. Gửi ảnh trước rồi gọi bot nhé.');
  }
  var t = '✅ Đã lưu ' + kq.moi + ' ảnh – ' + sanPham;
  if (kq.trung) t += '\n↺ Bỏ qua ' + kq.trung + ' ảnh trùng (đã có trong kho)';
  if (kq.loi) t += '\n⚠️ ' + kq.loi + ' ảnh tải lỗi, gửi lại giúp mình';
  guiTin_(chat.id, t);
}

/** Đổi tên gõ tự do → tên sản phẩm chuẩn theo sheet SanPham (không dấu, khớp gần đúng) */
function chuanHoaSanPham_(ten) {
  var sh = sheet_(CFG.SHEET_SAN_PHAM, ['Tên chuẩn', 'Tên gọi khác']);
  var data = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : [];
  var q = khongDau_(ten);
  for (var i = 0; i < data.length; i++) {
    var ds = [data[i][0]].concat(String(data[i][1] || '').split(','));
    for (var j = 0; j < ds.length; j++) {
      var a = khongDau_(ds[j]);
      if (a && (a === q || q.indexOf(a) >= 0)) return String(data[i][0]);
    }
  }
  return ten ? 'Chưa rõ – ' + ten : 'Chưa rõ';
}

function khongDau_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}

/* ============================ LƯU ẢNH ============================ */

function luuAnhCho_(chatId, fromId, sanPham, tenSale) {
  var sh = sheet_(CFG.SHEET_CHO);
  var kq = { tong: 0, moi: 0, trung: 0, loi: 0 };
  if (sh.getLastRow() < 2) return kq;
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  var han = Date.now() - CFG.CHO_PHUT * 60000;
  var md5s = tapMd5_();
  var thuMuc = thuMucSanPham_(sanPham, new Date());
  var chiMuc = sheet_(CFG.SHEET_CHI_MUC, ['fileId', 'Sản phẩm', 'Ngày', 'Sale', 'Nguồn', 'md5', 'Tên file', 'Thumbnail']);

  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    if (r[6] !== 'cho' || String(r[1]) !== String(chatId) || String(r[2]) !== String(fromId)) continue;
    if (new Date(r[0]).getTime() < han) continue;
    kq.tong++;
    var trangThai;
    try {
      var res = UrlFetchApp.fetch(r[4], { muteHttpExceptions: true, followRedirects: true });
      if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
      var blob = res.getBlob();
      var md5 = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, blob.getBytes()));
      if (md5s[md5]) { kq.trung++; trangThai = 'trung'; }
      else {
        var d = new Date(), ext = (blob.getContentType() || 'image/jpeg').split('/')[1].replace('jpeg', 'jpg');
        var ten = Utilities.formatDate(d, 'Asia/Ho_Chi_Minh', 'yyyyMMdd-HHmmss') + '-' + md5.slice(0, 6) + '.' + ext;
        var f = thuMuc.createFile(blob.setName(ten));
        f.setDescription(sanPham + ' | ' + tenSale + ' | ' + (r[5] || ''));
        chiMuc.appendRow([f.getId(), sanPham, d, tenSale, 'Zalo', md5, ten,
          'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w400']);
        md5s[md5] = true; kq.moi++; trangThai = 'da_luu';
      }
    } catch (err) {
      kq.loi++; trangThai = 'loi'; log_('tai_anh_loi', r[4] + ' ' + err);
    }
    sh.getRange(i + 2, 7).setValue(trangThai);
  }
  return kq;
}

function tapMd5_() {
  var sh = sheet_(CFG.SHEET_CHI_MUC, ['fileId', 'Sản phẩm', 'Ngày', 'Sale', 'Nguồn', 'md5', 'Tên file', 'Thumbnail']);
  var set = {};
  if (sh.getLastRow() > 1) sh.getRange(2, 6, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { set[r[0]] = true; });
  return set;
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

/** Thư mục Năm/Tháng/Sản phẩm, tạo nếu chưa có */
function thuMucSanPham_(sanPham, d) {
  var root = DriveApp.getFolderById(prop_('ROOT_FOLDER_ID'));
  var nam = con_(root, Utilities.formatDate(d, 'Asia/Ho_Chi_Minh', 'yyyy'));
  var thang = con_(nam, Utilities.formatDate(d, 'Asia/Ho_Chi_Minh', 'MM'));
  return con_(thang, sanPham.replace(/[\/\\]/g, '-'));
}

function con_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function demAnh_(sanPham) {
  var sh = sheet_(CFG.SHEET_CHI_MUC);
  if (sh.getLastRow() < 2) return 0;
  return sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues()
    .filter(function (r) { return r[0] === sanPham; }).length;
}

/* ============================ GỬI TIN ============================ */

function api_(method, payload) {
  var res = UrlFetchApp.fetch(CFG.API + prop_('BOT_TOKEN') + '/' + method, {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify(payload || {}), muteHttpExceptions: true
  });
  var out = res.getContentText();
  if (res.getResponseCode() !== 200) log_('api_loi', method + ' ' + out);
  try { return JSON.parse(out); } catch (e) { return out; }
}

function guiTin_(chatId, text) {
  if (!chatId) return;
  return api_('sendMessage', { chat_id: String(chatId), text: String(text).slice(0, 2000) });
}

/* ============================ APP TRA CỨU ============================ */

/** Gọi từ giao diện tra cứu: google.script.run.getFeedback('Hoa hồng đỏ') */
function getFeedback(sanPham, gioiHan) {
  var sh = sheet_(CFG.SHEET_CHI_MUC);
  if (sh.getLastRow() < 2) return [];
  var q = khongDau_(sanPham);
  return sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues()
    .filter(function (r) { return !q || khongDau_(r[1]).indexOf(q) >= 0; })
    .sort(function (a, b) { return new Date(b[2]) - new Date(a[2]); })
    .slice(0, gioiHan || 120)
    .map(function (r) {
      return { id: r[0], sanPham: r[1], ngay: Utilities.formatDate(new Date(r[2]), 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy'),
               sale: r[3], thumb: r[7], xem: 'https://drive.google.com/file/d/' + r[0] + '/view' };
    });
}

/** Dự phòng khi người xem không mở được link thumbnail: trả ảnh nhỏ dạng base64 */
function getThumbData(fileId) {
  var b = DriveApp.getFileById(fileId).getThumbnail();
  return b ? 'data:image/png;base64,' + Utilities.base64Encode(b.getBytes()) : '';
}

/* ============================ VẬN HÀNH ============================ */

/** Chạy 1 lần sau khi Deploy web app. Dán URL /exec vào Script Property WEB_APP_URL trước. */
function caiWebhook() {
  var url = prop_('WEB_APP_URL') + '?k=' + encodeURIComponent(prop_('WEBHOOK_KEY'));
  var r = api_('setWebhook', { url: url, secret_token: prop_('WEBHOOK_KEY') });
  Logger.log(JSON.stringify(r));
}

function xemWebhook() { Logger.log(JSON.stringify(api_('getWebhookInfo'))); }
function xemBot() { Logger.log(JSON.stringify(api_('getMe'))); }

/** Tạo trigger: sao lưu Chủ nhật 23h, dọn hàng chờ mỗi ngày */
function caiTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['saoLuuTuan', 'donHangCho'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('saoLuuTuan').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(23).create();
  ScriptApp.newTrigger('donHangCho').timeBased().everyDays(1).atHour(2).create();
}

/** Sao lưu tuần: chép ảnh mới trong 7 ngày + bản sao Sheet chỉ mục sang thư mục backup, báo dung lượng */
function saoLuuTuan() {
  var bk = DriveApp.getFolderById(prop_('BACKUP_FOLDER_ID'));
  var tuan = con_(bk, Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', "yyyy-'W'ww"));
  var sh = sheet_(CFG.SHEET_CHI_MUC), n = 0, batDau = Date.now(), tu = Date.now() - 7 * 86400000;
  if (sh.getLastRow() > 1) {
    var data = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
    for (var i = 0; i < data.length; i++) {
      if (new Date(data[i][2]).getTime() < tu) continue;
      if (Date.now() - batDau > 5 * 60000) break;   // tránh quá giới hạn 6 phút
      try { DriveApp.getFileById(data[i][0]).makeCopy(data[i][1] + ' - ' + data[i][6], tuan); n++; } catch (e) {}
    }
  }
  DriveApp.getFileById(ss_().getId()).makeCopy('ChiMuc-' + tuan.getName(), tuan);
  var bc = 'Sao lưu tuần ' + tuan.getName() + ': ' + n + ' ảnh.\n' + baoDungLuong_();
  log_('sao_luu', bc);
  if (prop_('ADMIN_CHAT_ID')) guiTin_(prop_('ADMIN_CHAT_ID'), bc);
}

function baoDungLuong_() {
  var dung = DriveApp.getStorageUsed(), max = DriveApp.getStorageLimit();
  var gb = function (b) { return (b / 1073741824).toFixed(1) + ' GB'; };
  var t = 'Drive: ' + gb(dung) + ' / ' + gb(max);
  if (max && dung / max > CFG.CANH_BAO_DUNG_LUONG) t += ' ⚠️ sắp đầy, cần dọn hoặc nâng gói';
  return t;
}

/** Xoá dòng hàng chờ cũ hơn 3 ngày */
function donHangCho() {
  var sh = sheet_(CFG.SHEET_CHO);
  if (sh.getLastRow() < 2) return;
  var han = Date.now() - 3 * 86400000, data = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = data.length - 1; i >= 0; i--) if (new Date(data[i][0]).getTime() < han) sh.deleteRow(i + 2);
}

/** Thử nhanh không cần Zalo: giả lập 1 ảnh + 1 lệnh (xem kết quả ở sheet ChiMuc, Log) */
function thuNghiem() {
  var chat = { id: 'TEST', chat_type: 'GROUP' }, from = { id: 'sale1', display_name: 'Sale Test' };
  ghiHangCho_({ message_id: 't' + Date.now(), chat: chat, from: from,
    photo_url: 'https://upload.wikimedia.org/wikipedia/commons/4/47/PNG_transparency_demonstration_1.png' });
  xuLyLenh_({ text: '@bot hoa hồng đỏ', chat: chat, from: from });
}
