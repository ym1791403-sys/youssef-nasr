// Lead delivery — server-side only, after visitor confirms in Milo.
// Suggested setup (free, no card): create a Telegram bot via @BotFather,
// then set Vercel env vars LEAD_WEBHOOK_URL to a small relay you control, OR
// set TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID here and Milo sends the lead to
// Youssef on Telegram. Tokens stay in Vercel env, never in frontend code.
// Alternative: LEAD_WEBHOOK_URL = Formspree/Make/Zapier webhook URL.
// Without config returns 503 and the site falls back to opening WhatsApp
// with the message prefilled (visitor sends it himself, as before).
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 600000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 5;
}
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'rate' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const name = String((body && body.name) || '').trim().slice(0, 80);
  const contact = String((body && body.contact) || '').trim().slice(0, 120);
  const request = String((body && body.request) || '').trim().slice(0, 1000);
  if (!name || !contact || !request) return res.status(400).json({ error: 'empty' });
  const text = `طلب مشروع جديد من ميلو في موقع يوسف\nالاسم: ${name}\nالتواصل: ${contact}\nالطلب: ${request}`;

  const tgToken = process.env.TELEGRAM_BOT_TOKEN, tgChat = process.env.TELEGRAM_CHAT_ID;
  const webhook = process.env.LEAD_WEBHOOK_URL;
  try {
    if (tgToken && tgChat) {
      const r = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: tgChat, text })
      });
      if (!r.ok) return res.status(502).json({ error: 'upstream' });
      return res.status(200).json({ ok: true, via: 'telegram' });
    }
    if (webhook) {
      const r = await fetch(webhook, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, contact, request, source: 'milo-portfolio' })
      });
      if (!r.ok) return res.status(502).json({ error: 'upstream' });
      return res.status(200).json({ ok: true, via: 'webhook' });
    }
  } catch { return res.status(502).json({ error: 'upstream' }); }
  return res.status(503).json({ error: 'not_configured' });
};
