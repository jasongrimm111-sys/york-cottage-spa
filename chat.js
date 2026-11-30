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
    .then(c => { if (c) KB = CF.build(fillIn(c, JSON.parse(JSON.stringify(window.YC_DEFAULTS || {}))), E); }).catch(() => {});

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const log = [];  // {role:'user'|'assistant', content}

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
    logEl.appendChild(m); logEl.scrollTop = logEl.scrollHeight;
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
    sugg.innerHTML = ''; sugg.remove(); say('user', esc(q)); log.push({ role: 'user', content: q });
    const typing = document.createElement('div'); typing.className = 'ycc-msg assistant typing'; typing.innerHTML = '<i></i><i></i><i></i>'; logEl.appendChild(typing); logEl.scrollTop = logEl.scrollHeight;
    let e = null;
    if (C.endpoint){
      try {
        const r = await fetch(C.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: log.slice(-12) }) });
        const j = await r.json();
        if (r.ok && j.reply) e = { a: j.reply, human: !!j.needsHuman, book: j.book || null };
      } catch (err) { /* fall back to built-in answers */ }
    }
    if (!e){ await new Promise(r => setTimeout(r, 450)); e = local(q); }
    typing.remove();
    say('assistant', esc(e.a).replace(/\n/g, '<br>'), actions(e)); log.push({ role: 'assistant', content: e.a });
    mail.href = mailHref();
  }

  function open(){
    panel.hidden = false; root.classList.add('on'); input.focus();
    if (!logEl.children.length){ const w = document.createElement('div'); w.className = 'ycc-welcome'; w.innerHTML = '<b>Hi, how can we help?</b><span>Ask about times, prices, stays, treatments or booking. Our AI assistant answers, so please don’t share health or payment details.</span>'; logEl.appendChild(w); logEl.appendChild(sugg); showSugg(); }
  }
  function close(){ panel.hidden = true; root.classList.remove('on'); fab.focus(); }
  fab.onclick = () => panel.hidden ? open() : close();
  root.querySelector('.ycc-x').onclick = close;
  form.onsubmit = ev => { ev.preventDefault(); const q = input.value; input.value = ''; ask(q); };
  mail.onclick = () => { mail.href = mailHref(); };
  addEventListener('keydown', ev => { if (ev.key === 'Escape' && !panel.hidden) close(); });
  document.addEventListener('click', ev => { const a = ev.target.closest('[data-chat]'); if (a){ ev.preventDefault(); open(); if (a.dataset.chat) ask(a.dataset.chat); } });
  window.YCChat = { open, ask };
})();
