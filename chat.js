/* York Cottage AI chat - on every page.
   Answers from the spa's own facts. If YC_CHAT.endpoint is set (see chat-worker/), questions go to Claude
   through that small server; otherwise the built-in answers below are used. Email is always the last resort. */
window.YC_CHAT = Object.assign({ endpoint: 'https://york-cottage-chat.york-cottage-chat.workers.dev', email: 'our contact form', phone: '01933 580 100' }, window.YC_CHAT || {});

(() => {
  const C = window.YC_CHAT;
  // the answers come from chat-facts.js, worked out from the live settings (the default settings until they've loaded)
  const E = window.YCEngine, CF = window.YCChatFacts;
  const fillIn = (o, d) => { if (o == null) return d; if (typeof d !== 'object' || Array.isArray(d) || !d) return o; for (const k in d) o[k] = k in o ? fillIn(o[k], d[k]) : d[k]; return o; };
  let KB = []; try { if (E && CF && window.YC_DEFAULTS) KB = CF.build(JSON.parse(JSON.stringify(window.YC_DEFAULTS)), E); } catch (e) {}
  if (E && CF) fetch('https://raw.githubusercontent.com/jasongrimm111-sys/york-cottage-spa-live/main/config.json?v=' + Math.floor(Date.now() / 60000), { cache: 'no-store' }).then(r => r.ok ? r.json() : null)
    .then(c => { if (c) KB = CF.build(fillIn(c, JSON.parse(JSON.stringify(window.YC_DEFAULTS || {}))), E); if (c) chatOff(!!(c.chat && c.chat.on === false)); }).catch(() => {});
  // switched off in the admin (Settings → AI Chat, 2026-12-01): no chat buttons anywhere
  function chatOff(off){ try { off ? localStorage.setItem('yc-chat-off', '1') : localStorage.removeItem('yc-chat-off'); } catch (e) {} document.documentElement.classList.toggle('chat-off', off); }
  try { if (localStorage.getItem('yc-chat-off') === '1') document.documentElement.classList.add('chat-off'); } catch (e) {}
  { const st = document.createElement('style'); st.textContent = '.chat-off [data-chat],.chat-off .yc-chat{display:none!important}'; document.head.appendChild(st); }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const log = [];  // {role:'user'|'assistant', content}
  // the conversation so far this visit (sessionStorage: gone when the browser tab closes), with each answer's buttons
  const CKEY = 'yc-chat-v1', acts = [];
  const keep = () => { try { sessionStorage.setItem(CKEY, JSON.stringify({ log: log.slice(-40), acts: acts.slice(-40) })); } catch (e) {} };

  function local(q){
    return (CF && CF.answer(KB, q)) || { a: 'I’m not sure about that one. The team will know: tap “Email the team” below and I’ll send them our chat, or call ' + C.phone + '.', human: true, unsure: true };
  }

  // ---------- UI ----------
  const root = document.createElement('div');
  root.className = 'yc-chat';
  root.innerHTML = `
    <button class="ycc-fab" aria-label="Chat with us"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/></svg><span>Ask us</span></button>
    <div class="ycc-panel" role="dialog" aria-label="York Cottage chat" hidden>
      <div class="ycc-head"><div><b>York Cottage</b><small><i></i>AI assistant, 24/7</small></div><button class="ycc-x" aria-label="Close chat">&times;</button></div>
      <div class="ycc-log" aria-live="polite"></div>
      <div class="ycc-sugg"></div>
      <form class="ycc-form"><input type="text" placeholder="Ask about times, prices, stays…" aria-label="Your question" maxlength="500"><button aria-label="Send"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h15M13 6l6 6-6 6"/></svg></button></form>
      <div class="ycc-foot"><span>Need a person?</span><a class="ycc-mail" href="#">Email the team</a></div>
    </div>`;
  document.body.appendChild(root);
  const fab = root.querySelector('.ycc-fab'), panel = root.querySelector('.ycc-panel'), logEl = root.querySelector('.ycc-log'),
        form = root.querySelector('.ycc-form'), input = form.querySelector('input'), sugg = root.querySelector('.ycc-sugg'), mail = root.querySelector('.ycc-mail');

  const SUGG = ['What time are spa days?', 'Can I book a spa day on a Saturday?', 'How much is the whole house?', 'Can we split the bill?', 'How do gift vouchers work?'];
  function say(role, html, extra){
    const m = document.createElement('div'); m.className = 'ycc-msg ' + role; m.innerHTML = html;
    if (extra) m.appendChild(extra);
    logEl.appendChild(m); logEl.scrollTop = logEl.scrollHeight; return m;
  }
  function actions(e){
    const box = document.createElement('div'); box.className = 'ycc-acts';
    if (e.book){ const b = document.createElement('a'); b.href = '#book'; b.dataset.book = e.book; b.textContent = 'Book now'; b.className = 'ycc-act'; box.appendChild(b); }
    if (e.link){ const l = document.createElement('a'); l.href = e.link[1]; l.textContent = e.link[0]; l.className = 'ycc-act ghost'; if (/^https?:/.test(e.link[1])){ l.target = '_blank'; l.rel = 'noopener'; } box.appendChild(l); }
    if (e.human){ const h = document.createElement('a'); h.href = 'contact.html#cform'; h.textContent = 'Message the team'; h.className = 'ycc-act ghost'; box.appendChild(h); }
    return box.children.length ? box : null;
  }
  function mailHref(){
    const body = 'Hello York Cottage,\n\n[Your question]\n\n--- Chat so far ---\n' + log.map(m => (m.role === 'user' ? 'Me: ' : 'Assistant: ') + m.content).join('\n') + '\n';
    return 'mailto:' + C.email + '?subject=' + encodeURIComponent('Question from the website') + '&body=' + encodeURIComponent(body.slice(0, 1800));
  }
  function showSugg(){ sugg.innerHTML = '<small>Popular questions</small>' + SUGG.map(s => `<button type="button">${esc(s)}</button>`).join(''); sugg.querySelectorAll('button').forEach(b => b.onclick = () => ask(b.textContent)); }

  async function ask(q){
    q = q.trim(); if (!q) return;
    sugg.innerHTML = ''; sugg.remove(); say('user', esc(q)); log.push({ role: 'user', content: q }); keep();
    const typing = document.createElement('div'); typing.className = 'ycc-msg assistant typing'; typing.innerHTML = '<i></i><i></i><i></i>'; logEl.appendChild(typing); logEl.scrollTop = logEl.scrollHeight;
    let e = null;
    if (C.endpoint){
      try {
        const r = await fetch(C.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: log.slice(-12).map(m => ({ role: m.role, content: m.content })) }) });
        const j = await r.json();
        if (r.ok && j.reply) e = { a: j.reply, human: !!j.needsHuman, book: j.book || null };
      } catch (err) { /* fall back to built-in answers */ }
    }
    if (!e){ await new Promise(r => setTimeout(r, 450)); e = local(q); }
    typing.remove();
    const ans = say('assistant', esc(e.a).replace(/\n/g, '<br>'), actions(e));
    logEl.scrollTop += ans.getBoundingClientRect().top - logEl.getBoundingClientRect().top - 60;   // long answers are read from the start (2026-12-03)
    log.push({ role: 'assistant', content: e.a });
    acts[log.length - 1] = { book: e.book || null, human: !!e.human, link: e.link || null }; keep();
    mail.href = mailHref();
  }

  // phones: the open chat is exactly the size of what's visible above the keyboard (2026-12-03)
  const fit = () => { const v = window.visualViewport; if (!v) return; if (innerWidth > 980 || !root.classList.contains('on')) { root.style.removeProperty('--ycc-h'); root.style.transform = ''; return; } root.style.setProperty('--ycc-h', v.height + 'px'); root.style.transform = `translateY(${v.offsetTop}px)`; };
  if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
  function open(){ requestAnimationFrame(fit);
    panel.hidden = false; root.classList.add('on'); if (!matchMedia('(pointer: coarse)').matches) input.focus();   // phones and tablets: no keyboard on open, so the suggested questions at the top stay in view (user 2026-12-01)
    if (!logEl.children.length && log.length){ restore(); return; }
    if (!logEl.children.length){ const w = document.createElement('div'); w.className = 'ycc-welcome'; w.innerHTML = '<b>Hi, how can we help?</b><span>Ask about times, prices, stays, treatments or booking. Our AI assistant answers, so please don’t share health or payment details.</span>'; logEl.appendChild(w); logEl.appendChild(sugg); showSugg(); }
  }
  // shows the chat so far, as it was
  function restore(){
    const w = document.createElement('div'); w.className = 'ycc-welcome'; w.innerHTML = '<b>Welcome back</b><span>Here’s our chat so far. Ask anything else below.</span>'; logEl.appendChild(w);
    log.forEach((m, i) => m.role === 'user' ? say('user', esc(m.content)) : say('assistant', esc(m.content).replace(/\n/g, '<br>'), acts[i] ? actions(acts[i]) : null));
    mail.href = mailHref(); requestAnimationFrame(() => { logEl.scrollTop = logEl.scrollHeight; });
  }
  try { const o = JSON.parse(sessionStorage.getItem(CKEY) || 'null'); if (o && Array.isArray(o.log)) { o.log.forEach(m => { if (m && /^(user|assistant)$/.test(m.role) && typeof m.content === 'string') log.push({ role: m.role, content: m.content }); }); (o.acts || []).forEach((a, i) => { if (a) acts[i] = a; }); } } catch (e) {}
  function close(){ panel.hidden = true; root.classList.remove('on'); fit(); fab.focus(); }
  fab.onclick = () => panel.hidden ? open() : close();
  root.querySelector('.ycc-x').onclick = close;
  form.onsubmit = ev => { ev.preventDefault(); const q = input.value; input.value = ''; ask(q); };
  mail.onclick = () => { mail.href = mailHref(); };
  addEventListener('keydown', ev => { if (ev.key === 'Escape' && !panel.hidden) close(); });
  document.addEventListener('click', ev => { const a = ev.target.closest('[data-chat]'); if (a){ ev.preventDefault(); open(); if (a.dataset.chat) ask(a.dataset.chat); } });
  window.YCChat = { open, ask };
})();
