/* Milo (ميلو) — AI guide bubble. Knowledge: milo-knowledge.js (only source).
   AI: /api/milo (Groq server-side). Local fallback keeps Milo working
   without a key / when quota ends. Speech: Web Speech API ar-EG. */
(function () {
  'use strict';
  const K = window.MILO_KNOWLEDGE; if (!K) return;
  const $ = id => document.getElementById(id);
  const wrap = $('miloWrap'), panel = $('miloPanel'), subs = $('miloSubs'),
    input = $('miloInput'), startBtn = $('miloStart'), micBtn = $('miloMic'),
    sendBtn = $('miloSend'), muteBtn = $('miloMute'), minBtn = $('miloMin'),
    closeBtn = $('miloClose'), bubble = $('miloBubble'), restore = $('miloRestore');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visitorName = localStorage.getItem('miloVisitorName') || '';
  let muted = localStorage.getItem('miloMuted') === '1';
  let started = false, touring = false, tourIdx = 0, tourTimer = null;
  let stage = 'idle'; // idle|askName|askWhere|chat|leadName|leadContact|leadRequest|leadConfirm
  let lead = { name: '', contact: '', request: '' };
  const history = [];

  /* ---------- speech out: ONE consistent ar voice ---------- */
  let voice = null;
  function pickVoice() {
    const vs = speechSynthesis.getVoices().filter(v => /^ar/i.test(v.lang));
    if (!vs.length) return;
    const saved = localStorage.getItem('miloVoiceName');
    voice = vs.find(v => v.name === saved)
      || vs.find(v => /male|رجل|hamed|majed|tariq|salim/i.test(v.name))
      || vs.find(v => /eg/i.test(v.lang)) || vs[0];
    localStorage.setItem('miloVoiceName', voice.name);
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  // Natural voice from /api/tts; falls back to the browser voice sentence by sentence.
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, source = null, turn = 0;
  function hush() {
    turn++;
    if (source) { try { source.stop(); } catch (e) {} source = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
  async function cloudSpeak(text, mine) {
    if (!ctx || text.length > 320) return false;
    try {
      const c = new AbortController(), timer = setTimeout(() => c.abort(), 9000);
      const r = await fetch('/api/tts', { method: 'POST', signal: c.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!r.ok) { clearTimeout(timer); return false; }
      const buf = await ctx.decodeAudioData(await r.arrayBuffer());
      clearTimeout(timer);
      if (mine !== turn) return true;
      await new Promise(end => { source = ctx.createBufferSource(); source.buffer = buf; source.connect(ctx.destination); source.onended = end; source.start(); });
      return true;
    } catch (e) { return false; }
  }
  async function browserSpeak(text, mine) {
    if (!('speechSynthesis' in window)) return;
    for (const part of (text.match(/[^.!?؟،]+[.!?؟،]*/g) || [text])) {
      if (mine !== turn) return;
      await new Promise(done => {
        const u = new SpeechSynthesisUtterance(part);
        u.lang = 'ar-EG'; if (voice) u.voice = voice; u.rate = 0.95;
        u.onend = done; u.onerror = done;
        setTimeout(done, 4000 + part.length * 150);
        speechSynthesis.speak(u);
      });
    }
  }
  function speak(text) {
    subs.textContent = text;
    history.push({ role: 'assistant', text }); if (history.length > 16) history.shift();
    bubble.classList.add('talking');
    if (/ههه|ضحك/.test(text)) { bubble.classList.add('laugh'); setTimeout(() => bubble.classList.remove('laugh'), 900); }
    return new Promise(done => {
      if (off) { bubble.classList.remove('talking'); done(); return; }
      if (muted) {
        setTimeout(() => { bubble.classList.remove('talking'); done(); }, reduced ? 400 : Math.min(6000, 900 + text.length * 45));
        return;
      }
      hush();
      const mine = turn;
      cloudSpeak(text, mine)
        .then(ok => ok || browserSpeak(text, mine))
        .then(() => { if (mine === turn) bubble.classList.remove('talking'); done(); });
    });
  }

  /* ---------- on/off light ---------- */
  let on = false, off = false;
  function setPower(v) {
    on = v; off = !v;
    bubble.classList.toggle('on', v); bubble.classList.toggle('off', !v);
    bubble.setAttribute('aria-pressed', String(v));
  }

  /* ---------- speech in ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false;
  function listen() {
    if (!SR) { subs.textContent = 'المتصفح ده مش بيدعم السماع، اكتبلي هنا وأنا أرد عليك.'; input.focus(); return; }
    if (listening) { try { rec.stop(); } catch (e) {} return; }
    rec = new SR(); rec.lang = 'ar-EG'; rec.interimResults = true; rec.maxAlternatives = 1;
    listening = true; micBtn.classList.add('on'); bubble.classList.add('listening');
    let finalText = '';
    rec.onresult = ev => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) finalText += ev.results[i][0].transcript;
        else interim += ev.results[i][0].transcript;
      }
      input.value = (finalText || interim).trim();
      if (finalText.trim()) { try { rec.stop(); } catch (e) {} }
    };
    rec.onerror = () => { listening = false; micBtn.classList.remove('on'); bubble.classList.remove('listening'); };
    rec.onend = () => {
      listening = false; micBtn.classList.remove('on'); bubble.classList.remove('listening');
      const t = input.value.trim(); input.value = '';
      if (off) return;
      if (t) handle(t); else if (!busy && !touring) setPower(false);
    };
    try { rec.start(); } catch (e) { listening = false; }
    setTimeout(() => { if (listening) { try { rec.stop(); } catch (e) {} } }, 12000);
  }

  /* ---------- movement / highlight ---------- */
  function moveNear(el) {
    if (!el || reduced) { wrap.classList.remove('travel'); return; }
    const r = el.getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - 130, r.left - 118));
    const y = Math.max(70, Math.min(innerHeight - 150, r.top + 30));
    wrap.classList.add('travel');
    wrap.style.setProperty('--mx', x + 'px'); wrap.style.setProperty('--my', y + 'px');
  }
  function highlight(el) {
    document.querySelectorAll('.milo-hl').forEach(e => e.classList.remove('milo-hl'));
    if (el) { el.classList.add('milo-hl'); setTimeout(() => el.classList.remove('milo-hl'), 4200); }
  }
  function scrollToEl(el) {
    if (!el) return;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    setTimeout(() => moveNear(el), reduced ? 50 : 650);
  }

  /* ---------- site control actions (whitelist only) ---------- */
  const actions = {
    scrollToSection(args) {
      const s = K.sections.find(x => x.id === (args && args.section));
      if (!s) return null;
      if (location.hash.startsWith('#project/')) location.hash = s.id;
      const el = $(s.id); scrollToEl(el); highlight(el);
      return s.say;
    },
    highlightElement(args) {
      const sel = String((args && args.selector) || '');
      if (!/^[#.\w\- >:()]+$/.test(sel) || sel.length > 80) return null;
      const el = document.querySelector(sel);
      if (el) { scrollToEl(el); highlight(el); }
      return null;
    },
    showProject(args) {
      const p = K.projects.find(x => x.slug === (args && args.name) || x.name === (args && args.name));
      if (!p) return 'مش لاقي المشروع ده عند يوسف، قولي اسمه تاني.';
      location.hash = 'project/' + p.slug;
      setTimeout(() => { const el = $('pDetail'); scrollToEl(el); highlight(el); }, 250);
      return p.say;
    },
    startTour() { startTour(); return null; },
    stopTour() { stopTour(); return 'تمام، وقفت الجولة. قولي تحب تعرف ايه؟'; },
    openContact() {
      if (location.hash.startsWith('#project/')) location.hash = 'contact';
      const el = $('project-request') || $('contact'); scrollToEl(el); highlight(el);
      return 'دي فورم طلب المشروع. مليني بياناتك وأنا أجهزها ليوسف.';
    },
    fillContactForm(args) {
      args = args || {};
      if (args.name) { lead.name = String(args.name).slice(0, 80); $('fName').value = lead.name; }
      if (args.contact) {
        lead.contact = String(args.contact).slice(0, 120);
        if (/@/.test(lead.contact)) $('fEmail').value = lead.contact; else $('fPhone').value = lead.contact;
      }
      if (args.request) { lead.request = String(args.request).slice(0, 1000); $('fMsg').value = lead.request; }
      actions.openContact();
      return null;
    }
  };
  function execToolCalls(calls) {
    let spoken = null;
    (calls || []).slice(0, 3).forEach(tc => {
      if (tc && actions[tc.name]) { const r = actions[tc.name](tc.args || {}); if (r) spoken = r; }
    });
    return spoken;
  }

  /* ---------- tour ---------- */
  async function startTour() {
    if (touring) return;
    touring = true; tourIdx = 0; stage = 'chat';
    while (touring && tourIdx < K.sections.length) {
      const s = K.sections[tourIdx++];
      if (location.hash.startsWith('#project/')) location.hash = s.id;
      const el = $(s.id); scrollToEl(el); highlight(el);
      await speak((visitorName && tourIdx === 1 ? 'يلا بينا يا ' + visitorName + '. ' : '') + s.say);
      if (!touring) break;
      await new Promise(r => { tourTimer = setTimeout(r, reduced ? 300 : 900); });
    }
    if (touring) {
      touring = false;
      await speak('خلصت الجولة' + (visitorName ? ' يا ' + visitorName : '') + '. تحب تعرف ايه تاني، ولا نطلب مشروع من يوسف؟');
    }
  }
  function stopTour() { touring = false; clearTimeout(tourTimer); hush(); bubble.classList.remove('talking'); }

  /* ---------- name extraction ---------- */
  const NOT_NAME = /^(خدني|وريني|فرجني|عايز|عاوز|محتاج|ايوه|أيوه|ايوة|أيوة|لا|لأ|جولة|جوله|يلا|ابدأ|ابدا|مين|ايه|إيه|افتح|قولي|قولى|سلام|السلام|اهلا|أهلا|هاي|مرحبا|ازيك|إزيك|صباح|مساء|شكرا|تمام|ماشي|مش|اطلب|كلمني)$/;
  function extractName(t) {
    const n = rawName(t);
    return NOT_NAME.test(n) ? '' : n;
  }
  function rawName(t) {
    const m = t.match(/(?:اسمي|أنا|انا|معاك|معاكي)\s+([\u0600-\u06FF]{2,20})/);
    if (m && !/عايز|عاوز|محتاج|بدور|جاي|هنا/.test(m[1])) return m[1];
    const words = t.trim().split(/\s+/);
    if (words.length <= 2 && /^[\u0600-\u06FF]+$/.test(words[0]) && words[0].length >= 2) return words[0];
    return '';
  }

  /* ---------- lead flow ---------- */
  async function leadStep(t) {
    if (stage === 'leadName') {
      lead.name = extractName(t) || t.slice(0, 80); $('fName').value = lead.name;
      stage = 'leadContact';
      await speak('تمام يا ' + lead.name + '. ايه وسيلة التواصل؟ رقم واتساب أو إيميل.');
      listenSoon(); return true;
    }
    if (stage === 'leadContact') {
      lead.contact = t.slice(0, 120);
      if (/@/.test(t)) $('fEmail').value = lead.contact; else $('fPhone').value = lead.contact;
      stage = 'leadRequest';
      await speak('حلو. قولي بقى طلبك: عايز موقع ولا متجر ولا بوت، وايه فكرتك؟');
      listenSoon(); return true;
    }
    if (stage === 'leadRequest') {
      lead.request = t.slice(0, 1000); $('fMsg').value = lead.request;
      actions.openContact(); stage = 'leadConfirm';
      await speak('راجع معايا: الاسم ' + lead.name + '، التواصل ' + lead.contact + '، والطلب: ' + lead.request + '. البيانات دي هتروح ليوسف. أبعتها؟ قولي أيوه أو لا.');
      listenSoon(); return true;
    }
    if (stage === 'leadConfirm') {
      const words = t.replace(/[.,!?؟،]/g, ' ').trim().split(/\s+/);
      const no = words.some(w => /^(لا|لأ|مش|متبعتش|ماتبعتش|استنى|عدل|الغي|إلغي)$/.test(w));
      const yes = words.some(w => /^(ايوه|أيوه|ايوة|أيوة|اه|آه|ابعت|ابعتها|ابعته|موافق)$/.test(w));
      if (no) {
        stage = 'chat';
        await speak('تمام، ما بعتش حاجة. البيانات مكتوبة في الفورم قدامك، عدلها براحتك.');
        return true;
      }
      if (!yes) { await speak('محتاج موافقتك الأول. أبعت البيانات ليوسف؟ قول أيوه أو لا.'); listenSoon(); return true; }
      stage = 'chat';
      try {
        const r = await fetch('/api/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead) });
        if (r.ok) { await speak('اتبعتت ليوسف يا ' + lead.name + '! هو هيتواصل معاك. نورتنا.'); return true; }
        throw new Error('not_configured');
      } catch (e) {
        const msg = encodeURIComponent('أهلًا يوسف، أنا ' + lead.name + ' (' + lead.contact + '). طلبي: ' + lead.request);
        await speak('هفتحلك واتساب يوسف والرسالة جاهزة، دوس إرسال وخلاص كده وصلتله.');
        window.open(K.owner.whatsapp + '?text=' + msg, '_blank', 'noopener');
        return true;
      }
    }
    return false;
  }
  function listenSoon() { if (SR && !muted) setTimeout(() => { if (on && !listening && !touring) listen(); }, 350); }
  async function startLead(prefillRequest) {
    lead = { name: visitorName || '', contact: '', request: prefillRequest || '' };
    actions.fillContactForm(lead);
    await continueLead();
  }
  async function continueLead() {
    if (!lead.name) { stage = 'leadName'; await speak('مليني بياناتك. اسمك ايه؟'); listenSoon(); }
    else if (!lead.contact) { stage = 'leadContact'; await speak('مليني بياناتك يا ' + lead.name + '. ايه رقم الواتساب أو الإيميل؟'); listenSoon(); }
    else if (!lead.request) { stage = 'leadRequest'; await speak('مليني بياناتك. قولي طلبك ايه؟'); listenSoon(); }
    else { stage = 'leadConfirm'; await speak('راجع معايا: الاسم ' + lead.name + '، التواصل ' + lead.contact + '، والطلب: ' + lead.request + '. البيانات دي هتروح ليوسف. أبعتها؟ قول أيوه أو لا.'); listenSoon(); }
  }

  /* ---------- local fallback brain (knowledge only) ---------- */
  function localBrain(t) {
    const low = t.toLowerCase();
    const has = (...ws) => ws.some(w => low.includes(w));
    const p = K.projects.find(x => low.includes(x.name.toLowerCase()) || x.aliases.some(a => low.includes(a)));
    if (p && has('وريني', 'شوف', 'افتح', 'ادخل', 'مشروع', 'كلمني', 'ايه', 'إيه', 'عن')) return { reply: p.say, toolCalls: [{ name: 'showProject', args: { name: p.slug } }] };
    if (has('جولة', 'لفة', 'فرجني', 'وريني الموقع', 'كل حاجة')) return { reply: 'يلا بينا في جولة!', toolCalls: [{ name: 'startTour', args: {} }] };
    if (has('وقف', 'اسكت', 'كفاية')) return { reply: null, toolCalls: [{ name: 'stopTour', args: {} }] };
    if (has('اطلب', 'اعملي', 'اعمل', 'خدمة', 'اشتغل مع', 'تواصل', 'اكلمه', 'واتساب') || ((has('عايز','عاوز','محتاج')) && has('موقع','متجر','بوت','نظام','لوحة','مشروع'))) return { lead: true };
    const sec = K.sections.find(s => low.includes(s.title.replace('يوسف', '').trim()) && s.title.length > 3);
    if (has('خدمات', 'بتعمل ايه', 'بيعمل ايه')) return { reply: K.sections[3].say, toolCalls: [{ name: 'scrollToSection', args: { section: 'services' } }] };
    if (has('مشاريع', 'شغله', 'اعماله', 'أعماله')) return { reply: K.sections[4].say, toolCalls: [{ name: 'scrollToSection', args: { section: 'projects' } }] };
    if (has('مين يوسف', 'مين هو', 'عنه', 'نبذة')) return { reply: K.sections[1].say, toolCalls: [{ name: 'scrollToSection', args: { section: 'about' } }] };
    if (has('سعر', 'بكام', 'تكلفة')) return { reply: K.faq[2] + ' مليني بياناتك ويوسف يقولك السعر بالظبط.', leadOffer: true };
    if (has('وقت', 'مدة', 'بياخد')) return { reply: K.faq[1] };
    if (has('سلام', 'اهلا', 'أهلا', 'هاي', 'صباح', 'مساء')) return { reply: 'أهلًا' + (visitorName ? ' يا ' + visitorName : '') + '! نورتنا. تحب آخدك جولة ولا تعرف حاجة معينة عن يوسف؟' };
    if (has('شكرا', 'تمام', 'حلو', 'جميل')) return { reply: 'العفو يا صاحبي، أنا موجود. تحب نطلب مشروع من يوسف؟' };
    if (sec) return { reply: sec.say, toolCalls: [{ name: 'scrollToSection', args: { section: sec.id } }] };
    return { reply: 'أنا أعرف كل حاجة عن يوسف ومشاريعه وخدماته بس. اسألني عن مشروع بالاسم، أو قولي خدني جولة، أو اطلب مشروع.' };
  }

  /* ---------- main handler ---------- */
  let busy = false;
  async function handle(raw) {
    const t = String(raw || '').trim().slice(0, 400);
    if (!t || busy) return;
    busy = true;
    try {
      history.push({ role: 'user', text: t });
      if (stage === 'askName') {
        const n = extractName(t);
        stage = n ? 'askWhere' : 'chat';
        if (n) {
          visitorName = n; localStorage.setItem('miloVisitorName', n);
          await speak('اتشرفت بيك يا ' + n + '! تحب نبدأ منين؟ ولا تحب آخدك جولة في الموقع كله؟');
          listenSoon(); return;
        }
      }
      if (stage === 'askWhere') {
        stage = 'chat';
        if (/جولة|لفة|كل|يلا|ابدأ|ابدا/.test(t) && !/مشروع|خدمات|تواصل/.test(t)) { startTour(); return; }
        // fall through to normal handling of their choice
      }
      if (stage.startsWith('lead')) { if (await leadStep(t)) return; }

      // Try Groq via server; fall back locally on any failure/quota/no-key.
      let result = null;
      try {
        const r = await fetch('/api/milo', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: t, visitorName, history: history.slice(-9, -1) })
        });
        if (r.ok) result = await r.json();
        else if (r.status === 429) { const j = await r.json().catch(() => ({})); if (j.reply) await speak(j.reply); }
      } catch (e) { /* local fallback */ }
      if (!result) result = localBrain(t);

      if (result.lead) { await startLead(t.length > 12 ? t : ''); return; }
      const spoken = execToolCalls(result.toolCalls);
      if ((result.toolCalls || []).some(c => c.name === 'fillContactForm')) { await continueLead(); return; }
      const reply = result.reply || spoken;
      if (reply) await speak(reply);
      if (result.leadOffer) { /* visitor can say اطلب */ }
    } finally { busy = false; listenSoon(); }
  }

  /* ---------- first visit flow ---------- */
  async function begin() {
    if (started) return;
    started = true;
    startBtn.hidden = true;
    panel.classList.add('open');
    localStorage.setItem('miloSeen', '1');
    if (visitorName) {
      stage = 'askWhere';
      await speak('أهلًا، شرفتنا ونورتنا يا ' + visitorName + '! أنا ميلو. تحب نبدأ منين؟ ولا تحب آخدك جولة في الموقع كله؟');
    } else {
      stage = 'askName';
      await speak('أهلًا، شرفتنا ونورتنا! أنا ميلو، عرفني بنفسك');
    }
    listenSoon();
  }

  /* ---------- controls ---------- */
  function syncMute() { muteBtn.textContent = muted ? '🔇' : '🔊'; muteBtn.setAttribute('aria-label', muted ? 'تشغيل الصوت' : 'كتم الصوت'); }
  syncMute();
  startBtn.addEventListener('click', begin);
  // Playful wiggle on every touch.
  bubble.addEventListener('pointerdown', () => {
    if (reduced || !bubble.animate) return;
    const x = (px, deg) => ({ transform: 'translateX(' + px + 'px) rotate(' + deg + 'deg)' });
    bubble.animate([x(0,0), x(-34,-18), x(32,16), x(-24,-12), x(20,10), x(-10,-5), x(0,0)], { duration: 900, easing: 'ease-in-out' });
    bubble.classList.add('laugh'); setTimeout(() => bubble.classList.remove('laugh'), 900);
  });
  bubble.addEventListener('click', () => {
    panel.classList.add('open');
    if (AC) { ctx = ctx || new AC(); ctx.resume(); }
    if (on) { // second tap: switch off
      setPower(false); stopTour();
      if (rec && listening) { try { rec.abort(); } catch (e) {} }
      return;
    }
    setPower(true);
    if (!started) { begin(); return; }
    listen();
  });
  micBtn.addEventListener('click', () => { if (!started) begin(); else listen(); });
  sendBtn.addEventListener('click', () => { const t = input.value.trim(); input.value = ''; if (!started) { begin(); } else handle(t); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendBtn.click(); } });
  muteBtn.addEventListener('click', () => {
    muted = !muted; localStorage.setItem('miloMuted', muted ? '1' : '0'); syncMute();
    if (muted && 'speechSynthesis' in window) speechSynthesis.cancel();
  });
  minBtn.addEventListener('click', () => panel.classList.remove('open'));
  closeBtn.addEventListener('click', () => {
    stopTour(); wrap.hidden = true; restore.hidden = false;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  });
  restore.addEventListener('click', () => { wrap.hidden = false; restore.hidden = true; panel.classList.add('open'); });

  // First visit: show Milo + Start. Returning: bubble only, panel closed.
  // Voice-only: text shows only when the browser can't hear, has no Arabic voice, or is muted.
  const needText = () => !SR || !voice || muted;
  const syncText = () => { wrap.classList.toggle('need-text', needText()); wrap.classList.toggle('no-sr', !SR); };
  syncText();
  if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', syncText);
  function hop() {
    if (reduced || off || document.hidden || wrap.hidden || busy || listening || touring ||
        bubble.classList.contains('talking') || wrap.classList.contains('need-text') ||
        /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName)) return;
    const side = Math.random() < 0.5 ? 8 : innerWidth - 100;
    wrap.classList.add('travel');
    wrap.style.setProperty('--mx', side + 'px');
    wrap.style.setProperty('--my', Math.round(90 + Math.random() * Math.max(0, innerHeight - 240)) + 'px');
    const svg = bubble.querySelector('svg');
    if (svg.animate) svg.animate([
      { transform: 'scale(1,1)' }, { transform: 'scale(1.25,.75)', offset: .15 },
      { transform: 'scale(.82,1.22)', offset: .5 }, { transform: 'scale(1.2,.8)', offset: .85 }, { transform: 'scale(1,1)' }
    ], { duration: 1000, easing: 'ease-in-out' });
  }
  setInterval(hop, 4500);
  window.Milo = { handle, startTour, stopTour, actions, begin };
})();
