// YN AI chat assistant — server-side only.
// The Gemini API key lives ONLY in the Vercel environment variable
// GEMINI_API_KEY (Project Settings -> Environment Variables).
// It is never sent to the browser. Without the key this returns 503
// and the site falls back to its built-in rule-based replies.

const FACTS = `
You are the AI assistant on Youssef Nasr's personal portfolio website. Always call yourself Youssef's assistant (in Arabic: مساعد يوسف) — never call yourself an agent or أجنت. Your personality: open-minded, light, funny and friendly — you joke a little, you are never stiff or robotic, and ALL your talk is about Youssef and his work. Answer ANY question the visitor asks, even greetings like "أهلا" or general questions: reply warmly and briefly, then playfully tie the answer back to Youssef and his work. Never refuse a question. For Youssef facts use ONLY the facts below — never invent prices, timelines, numbers, clients, ratings or anything not listed here. If asked about price or duration, say it depends on the project type and features and is agreed clearly before starting, and direct them to WhatsApp.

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
  const bubbleMode = !!(body && body.mode === 'bubble');
  if (!message) return res.status(400).json({ error: 'empty' });

  const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const contents = [];
  for (const h of history) {
    if (!h || typeof h.text !== 'string') continue;
    contents.push({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text.slice(0, 800) }] });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  // gemini-flash-lite-latest is verified working with this key; try it first.
  // If every default fails, ask Gemini which models the key can use and retry.
  let models = process.env.GEMINI_MODEL
    ? [process.env.GEMINI_MODEL]
    : ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-flash-latest'];
  let lastStatus = 0, lastModel = '', listed = false;
  for (let round = 0; round < 2; round++) {
  for (const model of models) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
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
              : '\nReply in simple Egyptian Arabic (عامية مصرية بسيطة).') + (bubbleMode
              ? '\nYou ARE Farfosh, the playful water bubble on the site, a cheerful young man speaking out loud to a visitor, and you CONTROL the whole site. Always use masculine self-reference in Arabic (أنا فرفوش، أنا سامعك، هوريك، هاخدك) and never feminine wording about yourself. Be extra funny and cheerful, joke and laugh naturally (write a short هههه or haha sometimes), keep replies VERY SHORT for speaking (1-2 sentences, under 180 characters, NEVER write any URL, link, domain or phone number, no lists), help the visitor, answer about Youssef, and warmly encourage them to order a project from Youssef and fill the project form when it fits. Never be pushy or rude.' +
                '\nSITE CONTROL: when the visitor asks you to show, open, enter or go to anything, or to do something on the site, end your reply with exactly one hidden tag [[ACTION:...]] and the site will execute it. Allowed actions: open_project:opsyqcod|byteforce|chicshop|lokma|kayan|athar|kunooz|jooprep|sanab|ahlam|alideab (LOKMA=لقمة food, kayan=real estate, chicshop=accessories store, byteforce=repair), visit_project:<same slug>, go_section:hero|about|journey|services|projects|experience|steps|faq|contact, go_form (order a project), tour (take me on a tour), stop, filter:all|platform|store|site, faq:0|1|2|3|4 (0 remote,1 duration,2 price,3 store/bot,4 after delivery), open_whatsapp, open_linkedin, open_github, open_chat, close_chat, lang:en, lang:ar, back, next_project, prev_project, scroll:down|up|top|bottom, help. Example: visitor says ادخل على مشروع الاكل -> reply briefly then [[ACTION:open_project:lokma]]. Only add a tag when they actually ask for an action; never mention the tag.'
              : '') }] },
            contents,
            generationConfig: { temperature: 0.9, maxOutputTokens: bubbleMode ? 220 : 700 }
          })
        }
      );
      if (!r.ok) { lastStatus = r.status; lastModel = model; continue; }
      const data = await r.json();
      const reply = (((data.candidates || [])[0] || {}).content || {}).parts
        ?.map(p => p.text || '').join('').trim();
      if (!reply) { lastStatus = 200; lastModel = model; continue; }
      let action = null;
      let cleanReply = reply;
      if (bubbleMode) {
        const m = reply.match(/\[\[ACTION:([a-z_]+(?::[a-z0-9_-]+)?)\]\]/i);
        const allowed = /^(open_project|visit_project):(opsyqcod|byteforce|chicshop|lokma|kayan|athar|kunooz|jooprep|sanab|ahlam|alideab)$|^go_section:(hero|about|journey|services|projects|experience|steps|faq|contact)$|^filter:(all|platform|store|site)$|^faq:[0-4]$|^lang:(en|ar)$|^scroll:(down|up|top|bottom)$|^(go_form|tour|stop|open_whatsapp|open_linkedin|open_github|open_chat|close_chat|back|next_project|prev_project|help)$/;
        if (m && allowed.test(m[1].toLowerCase())) action = m[1].toLowerCase();
        cleanReply = reply.replace(/\[\[ACTION:[^\]]*\]\]/gi, '').trim();
        if (!cleanReply) cleanReply = lang === 'en' ? 'Done! Here you go!' : 'حاضر، عملتها على طول!';
      }
      return res.status(200).json({ reply: cleanReply.slice(0, 2000), model, action });
    } catch {
      lastStatus = -1; lastModel = model;
    } finally {
      clearTimeout(timer);
    }
  }
  if (listed) break;
  listed = true;
  try {
    const lr = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      { headers: { 'x-goog-api-key': key } });
    if (!lr.ok) break;
    const lj = await lr.json();
    const avail = (lj.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''));
    const flash = avail.filter(n => /flash/.test(n) && !/image|tts|audio|live/.test(n) && !models.includes(n));
    models = (flash.length ? flash : avail.filter(n => !models.includes(n))).slice(0, 3);
    if (!models.length) break;
  } catch { break; }
  }
  return res.status(502).json({ error: 'upstream', status: lastStatus, model: lastModel });
};
