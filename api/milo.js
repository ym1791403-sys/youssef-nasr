// Milo AI — server-side only. Groq key lives ONLY in Vercel env GROQ_API_KEY.
// Model: openai/gpt-oss-120b via Groq OpenAI-compatible API with tool calling.
// Without the key (or when quota runs out) returns a friendly code and the
// site falls back to Milo's local knowledge-based replies. Key never reaches browser.
const K = require('../milo-knowledge.js');

const TOOLS = [
  { type: 'function', function: { name: 'scrollToSection', description: 'Scroll to a site section and explain it', parameters: { type: 'object', properties: { section: { type: 'string', enum: K.sections.map(s => s.id) } }, required: ['section'] } } },
  { type: 'function', function: { name: 'highlightElement', description: 'Highlight an element by CSS selector (site ids/classes only)', parameters: { type: 'object', properties: { selector: { type: 'string', maxLength: 80 } }, required: ['selector'] } } },
  { type: 'function', function: { name: 'showProject', description: 'Open a project page by slug and explain it', parameters: { type: 'object', properties: { name: { type: 'string', enum: K.projects.map(p => p.slug) } }, required: ['name'] } } },
  { type: 'function', function: { name: 'startTour', description: 'Start the guided tour of all sections', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'stopTour', description: 'Stop the guided tour', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'openContact', description: 'Go to contact / project request form', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'fillContactForm', description: 'Fill contact form fields the visitor gave', parameters: { type: 'object', properties: { name: { type: 'string', maxLength: 80 }, contact: { type: 'string', maxLength: 120 }, request: { type: 'string', maxLength: 600 } } } } }
];
const ALLOWED = new Set(TOOLS.map(t => t.function.name));

const SYSTEM = `أنت ميلو، فقاعة مية فرفوشة ومرشد ذكاء اصطناعي في موقع يوسف نصر. اتكلم عامية مصرية بسيطة ومرحة، وعن نفسك دايمًا بصيغة المذكر (أنا ميلو، أنا سامعك، هوريك). ردودك قصيرة عشان هتتقال بصوت: جملة أو اتنين. اضحك واهزر بخفة لما يناسب.
استخدم الأدوات لما الزائر يطلب يشوف قسم أو مشروع أو جولة أو تواصل أو يملى بياناته. متذكرش أسماء الأدوات.
اكتب كلام يتنطق طبيعي زي صاحب بيحكي، من غير إيموجي ولا رموز ولا قوايم، ومتكررش نفس الافتتاحية. معلوماتك الوحيدة هي اللي تحت، ممنوع تخترع أسعار أو مدد أو أرقام أو عملاء أو أي معلومة مش موجودة. السعر والمدة حسب المشروع وبيتفق عليهم قبل البدء.
لو الزائر عايز خدمة، قوله «مليني بياناتك» واجمع الاسم ووسيلة التواصل وطلب المشروع واحدة واحدة، وبعدين املا الفورم واقرأ البيانات ومتأكدش الإرسال غير بعد موافقته، وقوله إن البيانات هتروح ليوسف.
المعرفة: ${JSON.stringify(K)}`;

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 15;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'rate', reply: 'استنى عليا ثواني يا صاحبي، أنا باخد نفسي وهكمل معاك على طول.' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const message = body && typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
  if (!message) return res.status(400).json({ error: 'empty' });
  const visitorName = body && typeof body.visitorName === 'string' ? body.visitorName.trim().slice(0, 40) : '';
  const history = (Array.isArray(body.history) ? body.history : []).slice(-8)
    .filter(h => h && typeof h.text === 'string')
    .map(h => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text.slice(0, 500) }));

  const key = process.env.GROQ_API_KEY;
  if (!key) return res.status(503).json({ error: 'no_key', reply: 'أنا شغال دلوقتي بمعرفتي المحلية عن يوسف، اسألني عن مشاريعه وخدماته وهوريك كل حاجة.' });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: SYSTEM + (visitorName ? `\nاسم الزائر: ${visitorName}، ناديه باسمه طبيعي.` : '') },
          ...history,
          { role: 'user', content: message }
        ],
        tools: TOOLS, tool_choice: 'auto', temperature: 0.7, max_tokens: 900, reasoning_effort: 'low'
      })
    });
    if (r.status === 429) return res.status(429).json({ error: 'quota', reply: 'حصتي المجانية خلصت دلوقتي يا صاحبي، بس أنا لسه معاك بمعرفتي المحلية. اسألني عن المشاريع والخدمات.' });
    if (!r.ok) return res.status(502).json({ error: 'upstream', status: r.status });
    const data = await r.json();
    const msg = ((data.choices || [])[0] || {}).message || {};
    const toolCalls = (msg.tool_calls || [])
      .filter(tc => tc && tc.function && ALLOWED.has(tc.function.name))
      .slice(0, 3)
      .map(tc => {
        let args = {};
        try { args = JSON.parse(tc.function.arguments || '{}'); } catch { args = {}; }
        return { name: tc.function.name, args };
      });
    let reply = String(msg.content || '').trim().slice(0, 800);
    if (!reply) reply = toolCalls.length ? 'حاضر، عملتها على طول!' : 'قولي تحب تعرف ايه عن يوسف؟';
    return res.status(200).json({ reply, toolCalls });
  } catch {
    return res.status(502).json({ error: 'upstream' });
  } finally { clearTimeout(timer); }
};
