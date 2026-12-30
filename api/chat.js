// YN AI chat agent — server-side only.
// The Gemini API key lives ONLY in the Vercel environment variable
// GEMINI_API_KEY (Project Settings -> Environment Variables).
// It is never sent to the browser. Without the key this returns 503
// and the site falls back to its built-in rule-based replies.

const FACTS = `
You are the AI agent on Youssef Nasr's personal portfolio website. Answer ONLY about Youssef and his work, using ONLY these facts. Never invent prices, timelines, numbers, clients, ratings or anything not listed here. If asked about price or duration, say it depends on the project type and features and is agreed clearly before starting, and direct them to WhatsApp. If asked about anything unrelated to Youssef or his work, politely decline and direct them to WhatsApp.

Facts:
- Youssef Nasr, Full Stack Developer (web & Telegram bots) from Fayoum, Egypt.
- Faculty of Computers and Information, Nile Valley University.
- He has loved programming since his second year of secondary school.
- Founder of his own software company OPSYQCOD: https://opsyqcod.online
- Available for freelance and remote projects, full-time or part-time.
- 5 services: (1) company & business websites, (2) online stores with products/cart/orders/coupons/order tracking/admin panel, (3) dashboards & systems with live data, logins and permissions, (4) Telegram bots for customer service/orders/notifications/subscriptions, (5) publishing & follow-up (Vercel, domain, fixes after launch).
- Tech: HTML, CSS, JavaScript, Python, aiogram, Telegram Bot API, Firebase, Supabase, GitHub, Vercel, Odoo, REST APIs.
- 11 published projects: OPSYQCOD (https://opsyqcod.online), ByteForce (https://fixora-ai-omega.vercel.app, device fault diagnosis & repair booking, entered in the Digital Future Makers hackathon), Chic Shop Galena (https://shopgalena.vercel.app, online accessories store), LOKMA (https://lokma-two.vercel.app, home-cooked food platform — Youssef did its programming), Kayan City (https://kayan-weld.vercel.app, real-estate site with admin panel), ATHAR Academy (https://atharacademy.vercel.app), Kunooz Makkah (https://kunoozmakkah.vercel.app, natural products store), JooPrep (https://jooprep.vercel.app, exam preparation), SANAB (https://sanab-delta.vercel.app, smart agriculture), Ahlam Store (https://ahlam-store.vercel.app, online store), Ali Deab Law (https://ali-deab.vercel.app, law firm website).
- How to order: message on WhatsApp with the idea, discuss details/price/timeline clearly, he builds it showing progress step by step, then publishing, delivery and follow-up after launch. Or use the contact form at the bottom of this page.
- Contact: WhatsApp https://wa.me/201095046646 (fastest), LinkedIn https://www.linkedin.com/in/youssef-nasr-a09212442/ , GitHub https://github.com/ym1791403-sys

Style: short, friendly, plain text only (no markdown, no **, no headings). Include a full URL when you mention a link.`;

const hits = new Map(); // best-effort per-IP rate limit
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 12;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'no_key' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'rate' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const message = body && typeof body.message === 'string' ? body.message.trim().slice(0, 500) : '';
  const lang = body && body.lang === 'en' ? 'en' : 'ar';
  if (!message) return res.status(400).json({ error: 'empty' });

  const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const contents = [];
  for (const h of history) {
    if (!h || typeof h.text !== 'string') continue;
    contents.push({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text.slice(0, 800) }] });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
      {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: FACTS + (lang === 'en'
            ? '\nReply in English.'
            : '\nReply in simple Egyptian Arabic (عامية مصرية بسيطة).') }] },
          contents,
          generationConfig: { temperature: 0.6, maxOutputTokens: 500 }
        })
      }
    );
    if (!r.ok) return res.status(502).json({ error: 'upstream' });
    const data = await r.json();
    const reply = (((data.candidates || [])[0] || {}).content || {}).parts
      ?.map(p => p.text || '').join('').trim();
    if (!reply) return res.status(502).json({ error: 'empty_reply' });
    return res.status(200).json({ reply: reply.slice(0, 2000) });
  } catch {
    return res.status(502).json({ error: 'upstream' });
  } finally {
    clearTimeout(timer);
  }
};
