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
 *   SHEET_ID        – (chỉ cần khi script không gắn với Sheet) ID Google Sheet chỉ mục
 */

var CFG = {
  API: 'https://bot-api.zaloplatforms.com/bot',
  CHO_PHUT: 30,                  // ảnh gửi trong 30 phút trước lệnh @bot mới được tính
  TU_KHOA_BOT: ['@bot', '/luu'], // cách gọi bot
  SHEET_CHI_MUC: 'ChiMuc',
  SHEET_CHO: 'HangCho',
  SHEET_SAN_PHAM: 'SanPham',     // cột A: tên chuẩn, cột B: tên gọi khác (cách nhau dấu phẩy)
  SHEET_LOG: 'Log',
  SHEET_NHAN_VIEN: 'NhanVien',     // cột A: Zalo ID nhân viên được dùng bot
  CANH_BAO_DUNG_LUONG: 0.8,      // báo khi Drive dùng quá 80%
  GIO_BAT_DAU: 7,                // chế độ tự hỏi: chỉ chạy 7h–22h
  GIO_KET_THUC: 22
};

function prop_(k) { return String(PropertiesService.getScriptProperties().getProperty(k) || '').trim(); }
function ss_() { return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(prop_('SHEET_ID')); }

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
    xuLyUpdate_(body.result || body);        // hỗ trợ cả 2 dạng gói tin
  } catch (err) {
    log_('loi', String(err && err.stack || err));
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return ok_();
}

/** Xử lý 1 sự kiện Zalo – dùng chung cho webhook (doPost) và chế độ tự hỏi (kiemTinMoi) */
function xuLyUpdate_(upd) {
  upd = upd || {};
  var msg = upd.message || {};
  var ev = upd.event_name || '';
  if (!msg.message_id && !msg.text && !layAnh_(msg).length) return;
  if (daXuLy_(msg.message_id)) return;
  if (msg.chat && msg.chat.chat_type !== 'PRIVATE') log_('tin_nhom', upd);  // tạm ghi tin nhóm để xem cấu trúc
  if (!duocPhep_(msg)) return;

  if (ev === 'message.image.received' || layAnh_(msg).length) {
    ghiHangCho_(msg);
  } else if (ev === 'message.text.received' || msg.text) {
    xuLyLenh_(msg);
  } else {
    log_('bo_qua', upd);                     // sự kiện khác: ghi lại để xem cấu trúc
  }
}

/* ===================== CHẾ ĐỘ TỰ HỎI (không cần webhook) =====================
 * Apps Script trả mã 302 cho webhook nên Zalo có thể không gửi tin tới doPost.
 * Cách này: trigger chạy mỗi phút, gọi getUpdates lấy tin mới trong ~50 giây.
 * Cài: chạy hàm batCheDoHoi() một lần.
 */
function batCheDoHoi() {
  Logger.log('Xoá webhook: ' + JSON.stringify(api_('deleteWebhook')));
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'kiemTinMoi') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('kiemTinMoi').timeBased().everyMinutes(1).create();
  Logger.log('Đã bật: kiemTinMoi chạy mỗi phút');
}

function kiemTinMoi() {
  // Gói Google miễn phí giới hạn ~90 phút chạy trigger/ngày → chỉ hỏi trong giờ làm, mỗi lần vài giây
  var gio = Number(Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'H'));
  if (gio < CFG.GIO_BAT_DAU || gio >= CFG.GIO_KET_THUC) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;           // lần chạy trước chưa xong
  var batDau = Date.now();
  try {
    while (Date.now() - batDau < 40000) {    // còn tin thì lấy tiếp, hết tin thì dừng ngay
      var r = api_('getUpdates', { timeout: 1 }, true);
      if (!r || r.ok === false || !r.result) break;
      var ds = Array.isArray(r.result) ? r.result : [r.result];
      if (!ds.length) break;
      ds.forEach(function (u) {
        try { xuLyUpdate_(u); } catch (err) { log_('loi', String(err && err.stack || err)); }
      });
    }
  } finally {
    lock.releaseLock();
  }
}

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
  // Dò mọi trường trong tin (kể cả tin được "Trả lời"/trích dẫn) tìm link ảnh; bỏ qua nội dung chữ
  var out = [], BO_QUA = { text: 1, caption: 1, from: 1, chat: 1 };
  function quet(v, khoa, sau) {
    if (!v || sau > 6) return;
    if (typeof v === 'string') {
      if (/^https?:\/\//.test(v) && /photo|image|img|url|thumb|href|src|attach|media|file/i.test(khoa || '')) out.push(v);
    } else if (Array.isArray(v)) {
      v.forEach(function (x) { quet(x, khoa, sau + 1); });
    } else if (typeof v === 'object') {
      Object.keys(v).forEach(function (k) { if (!BO_QUA[k]) quet(v[k], k, sau + 1); });
    }
  }
  quet(msg, '', 0);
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

  // Ảnh có chú thích "@bot ...", hoặc tin "Trả lời" ảnh kèm lệnh → lưu luôn
  var lenh = msg.caption || msg.text;
  if (lenh && laLenhBot_(lenh, chat)) xuLyLenh_({ text: lenh, from: from, chat: chat });
}

/** Tên hiển thị của bot (lấy qua getMe, nhớ 6 tiếng) – để nhận lệnh khi sale @nhắc tên bot trong nhóm */
function tenBot_() {
  var c = CacheService.getScriptCache(), t = c.get('ten_bot');
  if (t === null) {
    var r = api_('getMe', {}, true) || {}, kq = r.result || {};
    t = String(kq.display_name || kq.account_name || kq.name || '').trim();
    c.put('ten_bot', t, 21600);
  }
  return t;
}

/** Bỏ phần gọi bot ở đầu câu: "@bot", "/luu" hoặc "@Bot Feedback KH" → trả phần còn lại; không phải lệnh → null */
function boGoiBot_(text) {
  var t = String(text || '').trim(), ten = tenBot_();
  if (ten && khongDau_(t).indexOf('@' + khongDau_(ten)) === 0) return t.slice(ten.length + 1).trim();
  var m = t.match(/^(@bot|\/luu)\b\s*/i);
  return m ? t.slice(m[0].length).trim() : null;
}

function laLenhBot_(text, chat) {
  if (boGoiBot_(text) !== null) return true;
  return chat && chat.chat_type === 'PRIVATE';   // nhắn riêng: không cần gọi tên bot
}

/* ============================ QUYỀN ============================
 * Sheet "NhanVien" trống → ai cũng dùng được (chế độ test).
 * Có ít nhất 1 Zalo ID ở cột A → chỉ những người trong danh sách mới dùng được bot.
 * Người lạ nhắn riêng → bot báo mã Zalo ID của họ (mỗi người 1 lần/ngày) để quản lý thêm vào nếu đúng là nhân viên.
 */
function duocPhep_(msg) {
  var from = msg.from || {}, chat = msg.chat || {}, id = String(from.id || '');
  if (!id || from.is_bot) return false;
  var sh = sheet_(CFG.SHEET_NHAN_VIEN, ['Zalo ID', 'Tên', 'Ghi chú']);
  var ds = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
  ds = ds.filter(function (r) { return String(r[0]).trim(); });
  if (!ds.length) return true;               // danh sách trống = chế độ mở: ai cũng dùng được (đang test)
  for (var i = 0; i < ds.length; i++) if (String(ds[i][0]).trim() === id) return true;

  log_('nguoi_la', { id: id, ten: from.display_name, chat: chat.id });
  var c = CacheService.getScriptCache(), k = 'la_' + id;
  if (chat.chat_type === 'PRIVATE' && !c.get(k)) {
    c.put(k, '1', 21600);
    guiTin_(chat.id, 'Bot này chỉ dành cho nhân viên cửa hàng.\nNếu bạn là nhân viên, gửi mã sau cho quản lý để được cấp quyền:\n' + id);
  }
  return false;
}

/* ============================ LỆNH ============================ */

function xuLyLenh_(msg) {
  var text = String(msg.text || '').trim(), chat = msg.chat || {}, from = msg.from || {};
  if (!laLenhBot_(text, chat)) return;
  var ten = boGoiBot_(text);
  if (ten === null) ten = text;

  if (!ten || /^(help|hd|huong dan|hướng dẫn)$/i.test(ten)) {
    return guiTin_(chat.id, 'Gửi ảnh feedback rồi gõ: @bot <tên sản phẩm>\nVí dụ: @bot hoa hồng đỏ\nTra: @bot tra hoa hồng');
  }
  if (/^tra\s+/i.test(ten)) {
    var q = ten.replace(/^tra\s+/i, ''), sp = chuanHoaSanPham_(q).ten, n = demAnh_(sp);
    return guiTin_(chat.id, 'Kho có ' + n + ' ảnh feedback "' + sp + '".');
  }

  var spKq = chuanHoaSanPham_(ten), sanPham = spKq.ten;
  var kq = luuAnhCho_(chat.id, from.id, sanPham, from.display_name || '');
  if (!kq.tong) {
    return guiTin_(chat.id, 'Chưa thấy ảnh nào của ' + (from.display_name || 'bạn') + ' trong ' + CFG.CHO_PHUT + ' phút qua. Gửi ảnh trước rồi gọi bot nhé.');
  }
  var t = '✅ Đã lưu ' + kq.moi + ' ảnh – ' + sanPham;
  if (spKq.moi && kq.moi) themSanPham_(sanPham, from.display_name || '');
  if (spKq.moi && kq.moi) t += '\n🆕 Sản phẩm mới, đã thêm vào danh sách (chờ duyệt)';
  if (kq.trung) t += '\n↺ Bỏ qua ' + kq.trung + ' ảnh trùng (đã có trong kho)';
  if (kq.loi) t += '\n⚠️ ' + kq.loi + ' ảnh tải lỗi, gửi lại giúp mình';
  var nhom = prop_('GROUP_CHAT_ID');
  if (nhom && kq.urls.length && String(chat.id) !== nhom) {
    var dang = dangLenNhom_(nhom, kq.urls, sanPham, from.display_name || '');
    t += dang ? '\n📢 Đã đăng ' + dang + ' ảnh vào nhóm' : '\n⚠️ Chưa đăng được ảnh vào nhóm (xem Log)';
  }
  guiTin_(chat.id, t);
}

/**
 * Đổi tên gõ tự do → tên sản phẩm chuẩn theo sheet SanPham (không dấu, khớp gần đúng, ưu tiên tên dài nhất).
 * Tên chưa có trong danh sách → trả moi=true; xuLyLenh_ thêm vào danh sách sau khi lưu được ảnh.
 */
function chuanHoaSanPham_(ten) {
  var sh = sheet_(CFG.SHEET_SAN_PHAM, ['Tên chuẩn', 'Tên gọi khác', 'Ghi chú']);
  var data = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : [];
  var q = khongDau_(ten), tot = null, dai = 0;
  for (var i = 0; i < data.length; i++) {   // chọn tên khớp DÀI NHẤT: "hoa hồng quế hương" thắng "hoa hồng"
    var ds = [data[i][0]].concat(String(data[i][1] || '').split(','));
    for (var j = 0; j < ds.length; j++) {
      var a = khongDau_(ds[j]);
      if (a && (a === q || q.indexOf(a) >= 0) && a.length > dai) { tot = String(data[i][0]); dai = a.length; }
    }
  }
  if (tot) return { ten: tot, moi: false };
  ten = String(ten || '').replace(/\s+/g, ' ').trim();
  if (!ten) return { ten: 'Chưa rõ', moi: false };
  ten = ten.charAt(0).toUpperCase() + ten.slice(1).toLowerCase();
  return { ten: ten, moi: true };
}

/** Thêm sản phẩm mới vào danh sách, chờ người quản lý duyệt */
function themSanPham_(ten, tenSale) {
  sheet_(CFG.SHEET_SAN_PHAM).appendRow([ten, '', 'Chờ duyệt – ' + (tenSale || '') + ' thêm ' +
    Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy HH:mm')]);
}

function khongDau_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}

/* ============================ LƯU ẢNH ============================ */

function luuAnhCho_(chatId, fromId, sanPham, tenSale) {
  var sh = sheet_(CFG.SHEET_CHO);
  var kq = { tong: 0, moi: 0, trung: 0, loi: 0, urls: [] };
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
        md5s[md5] = true; kq.moi++; kq.urls.push(r[4]); trangThai = 'da_luu';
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

function api_(method, payload, imLang) {
  var res = UrlFetchApp.fetch(CFG.API + prop_('BOT_TOKEN') + '/' + method, {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify(payload || {}), muteHttpExceptions: true
  });
  var out = res.getContentText();
  if (res.getResponseCode() !== 200 && !imLang) log_('api_loi', method + ' ' + out);
  try { return JSON.parse(out); } catch (e) { return out; }
}

function guiTin_(chatId, text) {
  if (!chatId) return;
  return api_('sendMessage', { chat_id: String(chatId), text: String(text).slice(0, 2000) });
}

/**
 * Đăng ảnh vừa lưu vào nhóm nội bộ (GROUP_CHAT_ID) – Zalo không cho bot đọc ảnh trong nhóm,
 * nên sale gửi ảnh cho bot (chat riêng), bot lưu kho rồi đăng lại vào nhóm (chỉ ảnh + tên sản phẩm).
 */
function dangLenNhom_(nhom, urls, sanPham, tenSale) {
  var n = 0;
  urls.forEach(function (u, i) {
    // Chỉ đăng ảnh + tên sản phẩm; người gửi chỉ ghi trong Sheet chỉ mục, không hiện trong nhóm
    var r = api_('sendPhoto', { chat_id: nhom, photo: u, caption: sanPham });
    if (r && r.ok) n++; else log_('dang_nhom_loi', r);
  });
  return n;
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
  // Nếu có cầu nối Cloudflare Worker (WORKER_URL) thì Zalo gọi vào Worker, Worker chuyển tiếp sang script
  var url = prop_('WORKER_URL') || (prop_('WEB_APP_URL') + '?k=' + encodeURIComponent(prop_('WEBHOOK_KEY')));
  var r = api_('setWebhook', { url: url, secret_token: prop_('WEBHOOK_KEY') });
  Logger.log(JSON.stringify(r));
  tatCheDoHoi();
}

/** Tắt chế độ tự hỏi mỗi phút (khi đã dùng webhook) */
function tatCheDoHoi() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'kiemTinMoi') ScriptApp.deleteTrigger(t);
  });
  Logger.log('Đã tắt chế độ tự hỏi');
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
