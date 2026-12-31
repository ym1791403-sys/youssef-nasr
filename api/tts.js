// YN water-bubble voice — server-side only.
// Natural Gemini TTS using the same GEMINI_API_KEY Vercel env var as /api/chat.
// Only the fixed tour lines below can be spoken (step index + lang), so the
// endpoint cannot be used as a general text-to-speech service.

const TEXTS = {
  ar: [
    'أهلًا أهلًا! نورت موقع يوسف نصر! أنا فقاعة المية الفرفوشة بتاعته، وهاخدك في جولة حلوة أوريك كل حاجة هنا. يوسف مطوّر مواقع وبوتات تيليجرام من الفيوم، وشغله هيعجبك. يلا بينا نبدأ!',
    'ده يوسف. بيحب البرمجة من تانية ثانوي، ودلوقتي في أولى حاسبات ومعلومات بجامعة وادي النيل. هنا هتلاقي نبذة عنه، وأرقام سريعة عن شغله.',
    'دي رحلة يوسف، خطوة خطوة. من أول سطر كود كتبه، لأول مشاريع نشرها، لحد شركته أوبسيك كود، وشغل العملاء، والهاكثون.',
    'دي خدمات يوسف، اختار اللي يناسبك! مواقع شركات، ومتاجر إلكترونية، ولوحات تحكم وأنظمة، وبوتات تيليجرام، وكمان نشر ومتابعة بعد التسليم. لو عندك فكرة مشروع، كمّل معايا للآخر وهوصّلك لطلب المشروع على طول.',
    'وهنا الشغل الحقيقي، حداشر مشروع منشور! تقدر تبحث وتفلتر، وتدوس على أي مشروع تشوف صوره وتفاصيله ولينكه. ومشروعك إنت ممكن يكون المشروع اللي جاي هنا!',
    'الجزء ده عن خبرة يوسف. تأسيس أوبسيك كود، ومشروع بايت فورس في الهاكثون، وهواوي، ودراسته في حاسبات ومعلومات.',
    'دي طريقة الشغل مع يوسف. بنبدأ بالنقاش والتخطيط، وبعدين التصميم والبرمجة، لحد النشر والتسليم. كل خطوة واضحة من البداية.',
    'هنا إجابات سريعة على الأسئلة اللي بتتكرر قبل بداية أي مشروع، عشان تبقى عارف كل حاجة قبل ما تكلّم يوسف.',
    'وصلنا لآخر الجولة، ودي أهم خطوة! يلا املا فورم طلب المشروع اللي قدامك دي، اكتب اسمك وتفاصيل فكرتك، ودوس إرسال، ويوسف هيرد عليك على طول. مستنيك تبدأ مشروعك معاه!'
  ],
  en: [
    "Hello hello! Welcome to Youssef Nasr's website! I am his playful water bubble, and I will take you on a fun tour of everything here. Youssef builds websites and Telegram bots, from Fayoum, and you will love his work. Let's start!",
    'This is Youssef. He has loved programming since secondary school, and now studies Computers and Information at Nile Valley University. Here is a quick intro and numbers about his work.',
    "This is Youssef's journey, step by step: his first line of code, his first published projects, his company OPSYQCOD, client work, and the hackathon.",
    "These are Youssef's services, pick what fits you! Business websites, online stores, dashboards and systems, Telegram bots, plus publishing and follow-up after delivery. If you have a project idea, stay with me till the end and I will take you straight to the order form.",
    'Here is the real work: eleven published projects! Search, filter, and open any project to see its screenshots, details, and link. And your project could be the next one here!',
    "This section is Youssef's experience: founding OPSYQCOD, the ByteForce hackathon project, Huawei ICT, and his Computer Science studies.",
    'This is how working with Youssef goes: discussion and planning, then design and development, then publishing and delivery. Every step is clear from the start.',
    'Here are quick answers to common questions before starting a project, so everything is clear before you contact Youssef.',
    'We reached the end of the tour, and this is the most important step! Fill in the project form in front of you, write your name and your idea, hit send, and Youssef will reply right away. He is waiting to start your project with you!'
  ]
};

const cache = new Map(); // step-lang -> {audio, mime}
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 40;
}

function downsample16k(pcm, sampleRate) {
  if (sampleRate <= 16000) return { pcm, sampleRate };
  const inSamples = Math.floor(pcm.length / 2);
  const outSamples = Math.floor(inSamples * 16000 / sampleRate);
  const out = Buffer.alloc(outSamples * 2);
  for (let i = 0; i < outSamples; i++) {
    const pos = i * sampleRate / 16000;
    const a = Math.floor(pos), b = Math.min(a + 1, inSamples - 1), f = pos - a;
    const v = Math.round(pcm.readInt16LE(a * 2) * (1 - f) + pcm.readInt16LE(b * 2) * f);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i * 2);
  }
  return { pcm: out, sampleRate: 16000 };
}

function pcmToWav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'method' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'no_key' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'rate' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (req.method === 'GET') {
    const q = new URL(req.url, 'http://localhost').searchParams;
    body = { step: Number(q.get('step')), lang: q.get('lang') };
  }
  const lang = body && body.lang === 'en' ? 'en' : 'ar';
  const step = body && Number.isInteger(body.step) ? body.step : -1;
  const freeText = body && typeof body.text === 'string' ? body.text.trim().slice(0, 320) : '';
  const text = freeText || TEXTS[lang][step];
  if (!text) return res.status(400).json({ error: 'step' });
  if (freeText && rateLimited(ip + ':free')) return res.status(429).json({ error: 'rate' });

  const cacheKey = freeText ? lang + '-free-' + Buffer.from(freeText).toString('base64').slice(0, 80) : lang + '-' + step;
  const send = payload => {
    if (req.method === 'GET' || freeText) {
      res.setHeader('Content-Type', payload.mime);
      res.setHeader('Cache-Control', 'public, s-maxage=31536000, stale-while-revalidate=86400');
      return res.status(200).send(Buffer.from(payload.audio, 'base64'));
    }
    return res.status(200).json(payload);
  };
  if (cache.has(cacheKey)) return send(cache.get(cacheKey));

  const style = lang === 'en'
    ? 'Say this in the warm, kind, cheerful voice of a friendly young man in his twenties, natural pace, smiling and playful like a nice tour guide. Do not use a female or childlike voice: '
    : 'قول الكلام ده بصوت شاب لطيف في العشرينات، ودود ومرح وبيبتسم وهو بيتكلم، بلهجة مصرية طبيعية وسرعة هادية، زي مرشد لطيف بيشرح لزائر. متستخدمش صوت بنت ولا صوت طفل: ';

  let models = process.env.GEMINI_TTS_MODEL
    ? [process.env.GEMINI_TTS_MODEL]
    : ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'];
  let lastStatus = 0, listed = false;

  for (let round = 0; round < 2; round++) {
    for (const model of models) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      try {
        const r = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
          {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
              contents: [{ parts: [{ text: style + text }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } }
              }
            })
          }
        );
        if (!r.ok) { lastStatus = r.status; continue; }
        const data = await r.json();
        const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
        const inline = parts.map(p => p.inlineData).find(d => d && d.data);
        if (!inline) { lastStatus = 200; continue; }
        const mime = String(inline.mimeType || '');
        let audio = inline.data, outMime = mime || 'audio/wav';
        if (/pcm|L16/i.test(mime) || !/^audio\/(wav|mpeg|mp3|ogg)/i.test(mime)) {
          const rateMatch = mime.match(/rate=(\d+)/);
          const ds = downsample16k(Buffer.from(inline.data, 'base64'), rateMatch ? Number(rateMatch[1]) : 24000);
          const wav = pcmToWav(ds.pcm, ds.sampleRate);
          audio = wav.toString('base64');
          outMime = 'audio/wav';
        }
        const payload = { audio, mime: outMime, model };
        cache.set(cacheKey, payload);
        return send(payload);
      } catch {
        lastStatus = -1;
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
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(n => /tts/i.test(n) && !models.includes(n));
      models = avail.slice(0, 3);
      if (!models.length) break;
    } catch { break; }
  }
  return res.status(502).json({ error: 'upstream', status: lastStatus });
};
