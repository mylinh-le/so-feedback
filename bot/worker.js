/**
 * Cầu nối Zalo → Google Apps Script (Cloudflare Worker, miễn phí)
 * Zalo cần webhook trả mã 200 ngay; Apps Script luôn trả 302 nên Zalo từ chối.
 * Worker nhận tin, kiểm tra khoá bí mật, trả 200 cho Zalo rồi chuyển tin sang Apps Script.
 *
 * Biến môi trường (Settings › Variables, chọn kiểu Secret):
 *   GAS_URL – link /exec của Apps Script + ?k=<WEBHOOK_KEY>
 *   SECRET  – đúng bằng WEBHOOK_KEY
 */
export default {
  async fetch(req, env, ctx) {
    if (req.method !== 'POST') return new Response('ok');
    if (req.headers.get('X-Bot-Api-Secret-Token') !== env.SECRET) {
      return new Response('forbidden', { status: 403 });
    }
    const body = await req.text();
    ctx.waitUntil(fetch(env.GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      redirect: 'follow'
    }));
    return new Response('ok');
  }
};
