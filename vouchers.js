/* Gift vouchers, bought by value (user 2026-11-30): the buyer picks an amount, sees what it typically covers (today's prices,
   E.voucherIdeas), personalises it with a live preview, chooses how and when it arrives, then pays (test mode: nothing is charged).
   CONNECT: send the order to the receiver (consult-worker) to take the Stripe payment, save it in vouchers.json and queue the
   'voucher' email (to the recipient, on the chosen day) and the 'voucherReceipt' email (to the buyer) - see E.voucherMail. */
(() => {
  const root = document.querySelector('[data-vouchers]'); if (!root) return;
  const YE = window.YCEngine, LIVE_URL = 'https://raw.githubusercontent.com/jasongrimm111-sys/york-cottage-spa-live/main/';
  let cfg = window.YC_DEFAULTS ? JSON.parse(JSON.stringify(window.YC_DEFAULTS)) : { products: {}, treatments: [], vouchers: {} };
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gbp = n => '£' + (+n || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const today = iso(new Date()), addMonths = (d, m) => { const x = new Date(d + 'T12:00:00'); x.setMonth(x.getMonth() + m); return iso(x); };
  const nice = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  const okEmail = s => window.YCValidEmail ? window.YCValidEmail(s) : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s || '');
  const rules = () => YE ? YE.voucherRules(cfg) : { amounts: [50, 100, 150, 200, 300, 500], min: 25, max: 2000, months: 12 };
  const ideas = () => YE ? YE.voucherIdeas(cfg) : [];

  const DESIGNS = [['sage', 'Calm'], ['clay', 'Warm'], ['linen', 'Classic'], ['winter', 'Festive']];
  const OCC = [['birthday', 'Birthday', 'Happy birthday! Treat yourself to some time to relax.'], ['christmas', 'Christmas', 'Merry Christmas! Something to look forward to in the new year.'],
    ['valentine', 'Valentine’s', 'Happy Valentine’s Day. Some time together, just for us.'], ['thanks', 'Thank you', 'A little thank you, for everything.'], ['anniversary', 'Anniversary', 'Happy anniversary. Here’s to some time together.'], ['mum', 'For Mum', 'For the best mum. You deserve a day just for you.'], ['because', 'Just because', 'Just because. Enjoy some time for you.']];
  const S = { amt: 100, custom: '', design: 'sage', occ: '', to: '', from: '', msg: '', send: 'them', when: 'now', sendOn: '', toEmail: '', email: '', pm: 'card', paid: null, designPicked: false };
  const value = () => S.custom !== '' ? Math.round((+S.custom || 0) * 100) / 100 : S.amt;

  // what an amount covers, in words: the biggest thing it pays for, then what the rest could go towards
  function covers(v) {
    const L = ideas(); if (!L.length) return '';
    const fit = L.filter(i => i.cost <= v); if (!fit.length) return `A lovely start towards <b>${esc(L[0].name.replace(/^A /, 'a '))}</b> (${gbp(L[0].cost)}).`;
    const a = fit[fit.length - 1], rest = Math.round((v - a.cost) * 100) / 100, b = L.filter(i => i.cost <= rest).pop();
    return `Enough for <b>${esc(a.name.replace(/^A /, 'a '))}</b>${b ? `, plus <b>${esc(b.name.replace(/^A /, 'a '))}</b>` : rest > 0 ? `, with ${gbp(rest)} to spare` : ''}.`;
  }

  function cardHtml(big) {
    const v = value(), m = S.msg.trim();
    return `<div class="gv-card d-${S.design}${big ? ' big' : ''}" aria-label="Preview of the gift voucher">
      <img class="gv-lotus" src="img/lotus.svg" alt="">
      <div class="gv-top"><div><small>York Cottage Spa</small><i>Gift voucher</i></div><b class="gv-val">${v > 0 ? gbp(v) : '£—'}</b></div>
      <div class="gv-who">${S.to.trim() ? `For <b>${esc(S.to.trim())}</b>` : '<span class="gv-ph">For someone special</span>'}${S.from.trim() ? ` <span class="gv-dot">·</span> From <b>${esc(S.from.trim())}</b>` : ''}</div>
      <p class="gv-msg">${m ? esc(m) : '<span class="gv-ph">Your message appears here</span>'}</p>
      <div class="gv-foot"><div><small>Code</small><span class="gv-code">${S.paid ? esc(S.paid.code) : 'YCV-••••••'}</span></div><div class="r"><small>Valid until</small><span>${new Date(addMonths(S.paid ? S.paid.sold : today, rules().months) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div></div></div>`;
  }

  function ideasHtml() {
    const v = value(), L = ideas();
    // compact (user 2026-11-30: the full list pushed step 2 too far down): one line on what it covers, then small price tags,
    // ticked when the amount covers them; hover a tag for the details
    return `<p class="gv-covers">${covers(v)}</p><div class="gv-tags">${L.map(i => { const ok = i.cost <= v;
      return `<span class="gv-tag${ok ? ' ok' : ''}" title="${esc(i.sub)}">${ok ? '<i aria-hidden="true">✓</i>' : ''}${esc(i.name)} <b>${gbp(i.cost)}</b></span>`; }).join('')}</div>`;
  }

  const field = (id, label, opts = {}) => `<label class="gv-f${opts.wide ? ' wide' : ''}" data-fd="${id}"><span>${label}${opts.opt ? ' <em>optional</em>' : ''}</span>${opts.area
    ? `<textarea id="g_${id}" rows="3" maxlength="200" placeholder="${esc(opts.ph || '')}">${esc(S[id])}</textarea><small class="gv-count">${S[id].length}/200</small>`
    : `<input id="g_${id}" type="${opts.type || 'text'}" value="${esc(S[id])}" placeholder="${esc(opts.ph || '')}" ${opts.attrs || ''}>`}<small class="gv-err">${opts.err || 'Please fill this in'}</small></label>`;

  // ---- the "send it on" date picker (user 2026-11-30): quick picks for the big gifting days, then a month calendar ----
  const addD = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return iso(x); };
  const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return iso(new Date(y, mo - 1, da, 12)); };
  const thirdSunJune = y => { const d = new Date(y, 5, 1, 12); d.setDate(1 + (7 - d.getDay()) % 7 + 14); return iso(d); };
  // key gifting days (UK), so the calendar can mark them (user 2026-11-30: "make it better so i dont just see a long list")
  const KEY = [['New Year’s Day', y => `${y}-01-01`], ['Valentine’s Day', y => `${y}-02-14`], ['Mother’s Day', y => addD(easter(y), -21)], ['Easter Sunday', easter],
    ['Father’s Day', thirdSunJune], ['Christmas Eve', y => `${y}-12-24`], ['Christmas Day', y => `${y}-12-25`], ['Boxing Day', y => `${y}-12-26`], ['New Year’s Eve', y => `${y}-12-31`]];
  const keyDates = maxDate => { const y = +today.slice(0, 4), out = {}; for (const yr of [y, y + 1]) for (const [n, f] of KEY) { const d = f(yr); if (d > today && d <= maxDate) out[d] = n; } return out; };
  // just three suggestions: tomorrow, the occasion's own day (Christmas, Mother's Day) and the next key day
  function quickDays(maxDate) {
    const K = keyDates(maxDate), ds = Object.keys(K).sort(), list = [['Tomorrow', addD(today, 1)]];
    const own = { christmas: 'Christmas Day', mum: 'Mother’s Day', valentine: 'Valentine’s Day' }[S.occ], ownD = own && ds.find(d => K[d] === own);
    if (ownD) list.push([own, ownD]);
    const nx = ds.find(d => !list.some(x => x[1] === d)); if (nx) list.push([K[nx], nx]);
    return list.slice(0, 3);
  }
  function calHtml(maxDate) {
    const K = keyDates(maxDate), m = S.calM || (S.sendOn || addD(today, 1)).slice(0, 7), [yy, mm] = m.split('-').map(Number), first = new Date(yy, mm - 1, 1, 12), lead = (first.getDay() + 6) % 7, n = new Date(yy, mm, 0).getDate();
    const prev = iso(new Date(yy, mm - 2, 1, 12)).slice(0, 7), next = iso(new Date(yy, mm, 1, 12)).slice(0, 7), short = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const cells = Array.from({ length: lead }, () => '<span></span>').concat(Array.from({ length: n }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`, off = d <= today || d > maxDate;
      return `<button type="button" class="gv-day${d === S.sendOn ? ' sel' : ''}${d === today ? ' now' : ''}${K[d] ? ' key' : ''}" data-day="${d}" ${off ? 'disabled' : ''} title="${K[d] ? esc(K[d]) : ''}" aria-label="${nice(d)}${K[d] ? ', ' + esc(K[d]) : ''}">${i + 1}</button>`; }));
    const inMonth = Object.keys(K).filter(d => d.startsWith(m)).sort(), monthName = first.toLocaleDateString('en-GB', { month: 'long' });
    return `<div class="gv-f gv-cal" data-fd="sendOn"><div class="gv-quick">${quickDays(maxDate).map(([t, d]) => `<button type="button" class="gv-q${d === S.sendOn ? ' sel' : ''}" data-qd="${d}"><b>${t}</b><small>${short(d)}</small></button>`).join('')}</div>
      <div class="gv-month"><div class="gv-mh"><button type="button" data-calm="${prev}" ${prev < today.slice(0, 7) ? 'disabled' : ''} aria-label="Previous month">‹</button><b>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><button type="button" data-calm="${next}" ${next > maxDate.slice(0, 7) ? 'disabled' : ''} aria-label="Next month">›</button></div>
        <div class="gv-wd">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => `<span>${x}</span>`).join('')}</div><div class="gv-days">${cells.join('')}</div>
        <div class="gv-keys">${inMonth.length ? `<span>In ${monthName}:</span>${inMonth.map(d => `<button type="button" class="gv-key${d === S.sendOn ? ' sel' : ''}" data-qd="${d}">${esc(K[d])} <em>${+d.slice(8)}</em></button>`).join('')}` : `<span>Pick any day, or use ‹ › to see other months. Key dates are marked with a dot.</span>`}</div></div>
      <p class="gv-when">${S.sendOn ? `It arrives on <b>${nice(S.sendOn)}</b>${K[S.sendOn] ? ' (' + esc(K[S.sendOn]) + ')' : ''}, in the morning. You get your receipt today.` : 'Choose the day it should arrive.'}</p><small class="gv-err">Please choose a date</small></div>`;
  }

  // three steps, one at a time (user 2026-11-30: "a 3 step process rather than 1 long page"); the preview stays alongside
  const STEPS = [['Amount', 'Choose an <em>amount</em>'], ['Personalise', 'Make it <em>personal</em>'], ['Delivery', 'How should it <em>arrive</em>?'], ['Pay', 'Check and <em>pay</em>']];
  S.step = S.step || 0;
  function stepHtml(R, v, maxDate) {
    if (S.step === 0) return `<div class="gv-amts" role="group" aria-label="Amount">${R.amounts.map(a => `<button type="button" class="gv-amt ${S.custom === '' && S.amt === a ? 'sel' : ''}" data-amt="${a}">${gbp(a)}</button>`).join('')}
        <label class="gv-other ${S.custom !== '' ? 'sel' : ''}"><span>Other</span><i>£</i><input id="g_custom" inputmode="decimal" value="${esc(S.custom)}" placeholder="${R.min}–${R.max}" aria-label="Other amount"></label></div>
      <p class="gv-err gv-amt-err" ${v && (v < R.min || v > R.max) ? '' : 'hidden'}>Please choose between ${gbp(R.min)} and ${gbp(R.max)}.</p>
      <div class="gv-idbox"><div class="gv-idh">What could it cover?</div><div id="gvIdeas">${ideasHtml()}</div></div>`;
    if (S.step === 1) return `<div class="gv-2">${field('to', 'Who’s it for?', { ph: 'Their name' })}${field('from', 'Who’s it from?', { ph: 'Your name(s)' })}</div>
      <div class="gv-lbl">The occasion <em>optional</em></div><div class="gv-chips">${OCC.map(([k, t]) => `<button type="button" class="gv-chip ${S.occ === k ? 'sel' : ''}" data-occ="${k}">${t}</button>`).join('')}</div>
      ${field('msg', 'Your message', { area: true, opt: true, ph: 'Write a few words for them' })}
      <div class="gv-lbl">Choose a design</div><div class="gv-designs">${DESIGNS.map(([k, t]) => `<button type="button" class="gv-des ${S.design === k ? 'sel' : ''}" data-des="${k}" aria-label="${t} design"><span class="gv-sw d-${k}"></span>${t}</button>`).join('')}</div>`;
    if (S.step === 3) { const arrive = S.send === 'them' ? (S.when === 'date' ? `${esc(S.toEmail)}, on ${nice(S.sendOn)}` : `${esc(S.toEmail)}, straight away`) : esc(S.email);
      return `<div class="gv-pay2"><ul class="gv-sum">${[['Gift voucher', gbp(v), 0], ['For', esc(S.to), 1], ['From', esc(S.from), 1], S.msg.trim() && ['Message', esc(S.msg.trim()), 1], ['Design', esc((DESIGNS.find(d => d[0] === S.design) || [, ''])[1]), 1], ['Sent to', arrive, 2], S.send === 'them' && ['Receipt to', esc(S.email), 2]].filter(Boolean)
          .map(([a, b, st]) => `<li><span>${a}</span><b>${b}</b>${st ? `<button type="button" class="gv-chg" data-go="${st}">Change</button>` : ''}</li>`).join('')}</ul>
        <div class="stripe"><div class="stripe-top"><span class="stripe-test">Test mode</span><span>Powered by <b>stripe</b></span></div>
          ${live() ? `<div id="gpe" class="pe-box"><p class="gv-fine">Loading the secure payment form…</p></div>${vTest() ? '<p class="gv-fine pe-test">Test mode: use card 4242 4242 4242 4242 with any future date and any 3 digits. No money is taken.</p>' : ''}` : window.YCPay ? YCPay.tabs(S.pm = YCPay.ok(S.pm)) + YCPay.panel(S.pm, v) : ''}</div>
        <p class="gv-fine">Valid for ${R.months} months from today. Gift vouchers can’t be refunded or exchanged for cash.</p></div>`; }
    return `<div class="gv-send">${[['them', 'Email it to them', 'We send it to them, now or on the day you choose'], ['me', 'Email it to me', 'To forward, or print and put in a card']].map(([k, t, sub]) => `<button type="button" class="gv-opt ${S.send === k ? 'sel' : ''}" data-send="${k}"><span class="gv-r"></span><b>${t}</b><small>${sub}</small></button>`).join('')}</div>
      ${S.send === 'them' ? `${field('toEmail', 'Their email address', { type: 'email', wide: true, ph: 'name@example.com', err: 'Please enter a valid email address' })}
        <div class="gv-lbl">When should it arrive?</div><div class="gv-chips">${[['now', 'Straight away'], ['date', 'On a date']].map(([k, t]) => `<button type="button" class="gv-chip ${S.when === k ? 'sel' : ''}" data-when="${k}">${t}</button>`).join('')}</div>
        ${S.when === 'date' ? calHtml(maxDate) : ''}` : ''}
      ${field('email', S.send === 'them' ? 'Your email, for the receipt' : 'Your email', { type: 'email', wide: true, ph: 'name@example.com', err: 'Please enter a valid email address' })}`;
  }
  // real payments (2026-11-30): Stripe's own form, with the ways to pay set in the Management System; the booking server checks
  // the order, takes the payment, and the booking job makes the voucher and sends its emails
  const VL = { stripe: null, elements: null, pe: null, types: null, load: null };
  const ep = () => ((cfg.consult || {}).endpoint || '').replace(/\/$/, '');
  const live = () => !!(((cfg.payments || {}).stripePk) && ep());
  const vTest = () => /^pk_test_/.test((cfg.payments || {}).stripePk || '');
  const stripeReady = () => window.Stripe ? Promise.resolve() : VL.load || (VL.load = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://js.stripe.com/v3/'; sc.onload = res; sc.onerror = () => { VL.load = null; rej(new Error('Stripe')); }; document.head.appendChild(sc); }));
  async function mountV() {
    const box = $('#gpe', root), amt = Math.round(value() * 100); if (!box || amt <= 0) return;
    try { await stripeReady(); if (!VL.types) VL.types = await fetch(ep() + '/pay-methods').then(r => r.json()).catch(() => ({ types: ['card'], wallets: {} })); }
    catch (e) { box.innerHTML = '<p class="gv-fine">We couldn’t load the secure payment form. Please check your connection and try again.</p>'; return; }
    if (!VL.stripe) VL.stripe = window.Stripe(cfg.payments.stripePk);
    if (!VL.elements) { VL.elements = VL.stripe.elements({ mode: 'payment', amount: amt, currency: 'gbp', ...(VL.types.pmc ? { paymentMethodConfiguration: VL.types.pmc } : {}), fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600&display=swap' }],
        appearance: { theme: 'stripe', variables: { colorPrimary: '#2f3b32', colorText: '#23281f', fontFamily: 'Manrope, system-ui, sans-serif', borderRadius: '10px' } } });
      VL.pe = VL.elements.create('payment', { layout: { type: 'accordion', defaultCollapsed: false, radios: true, spacedAccordionItems: true }, wallets: VL.types.wallets || {}, defaultValues: { billingDetails: { name: S.from, email: S.email } } }); }
    else VL.elements.update({ amount: amt });
    if (!$('#gpe', root)) return; try { VL.pe.unmount(); } catch (e) {} $('#gpe', root).innerHTML = ''; VL.pe.mount('#gpe');
  }
  const SK = 'yc-voucher-v1';
  function paidNow(code) { S.paid = { code, sold: today, live: true }; try { sessionStorage.removeItem(SK); } catch (e) {} draw(); scrollTo(0, 0); }
  async function payV() {
    const g = $('.gv-go', root), msg = $('.gv-buymsg', root), fail = t => { g.disabled = false; g.innerHTML = 'Pay ' + gbp(value()) + ' <span class="arrow">→</span>'; msg.hidden = false; msg.textContent = t; };
    g.disabled = true; g.innerHTML = '<span class="spin"></span> Processing…'; msg.hidden = true;
    try {
      if (!VL.elements) return fail('The payment form is still loading. Please try again in a moment.');
      const { error } = await VL.elements.submit().catch(e => ({ error: { message: (e && e.message) || 'That way to pay isn’t available here. Please choose another.' } })); if (error) return fail(error.message || 'Please check your payment details');
      const r = await fetch(ep() + '/vbuy-start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: value(), to: S.to, from: S.from, msg: S.msg, design: S.design, occ: S.occ, send: S.send, toEmail: S.toEmail, email: S.email, when: S.when, sendOn: S.sendOn }) });
      const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) return fail(j.error || 'We couldn’t start the payment. Nothing has been charged; please try again.');
      try { sessionStorage.setItem(SK, JSON.stringify({ ...S, pending: j.code })); } catch (e) {}   // PayPal, Klarna and banks leave the page and come back
      const res = await VL.stripe.confirmPayment({ elements: VL.elements, clientSecret: j.clientSecret, redirect: 'if_required', confirmParams: { return_url: location.href.split('#')[0].split('?')[0] + '?vpaid=' + j.code, payment_method_data: { billing_details: { name: S.from, email: S.email } } } });
      if (res.error) return fail(res.error.message || 'The payment didn’t go through. Nothing has been charged; please try again.');
      await fetch(ep() + '/vbuy-done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: j.code, pi: res.paymentIntent.id }) }).catch(() => {});
      paidNow(j.code);
    } catch (e) { fail('Something went wrong. Nothing has been charged; please try again.'); }
  }
  function draw() {
    const R = rules(), v = value(), maxDate = addMonths(today, R.months), last = S.step === 3;
    { const it = document.querySelector('.gv-intro'); if (it) it.hidden = !!S.paid; }   // the intro isn't needed on the thank-you (user 2026-11-30)
    if (S.paid) return doneView(R);
    root.innerHTML = `<div class="gv-grid">
      <div class="gv-left"><div class="gv-stick">${cardHtml()}<ul class="gv-perks"><li>Sent by email, straight away or on the day you choose</li><li>Valid for ${R.months} months, for spa days, treatments and stays</li><li>Spend it over more than one visit</li></ul></div></div>
      <div class="gv-right">
        
        <div class="gv-step"><ol class="gv-stepper">${STEPS.map(([t], i) => `<li class="${i === S.step ? 'now' : i < S.step ? 'done' : ''}"><button type="button" data-step="${i}" ${i > S.step ? 'disabled' : ''}><i>${i < S.step ? '✓' : i + 1}</i>${t}</button></li>`).join('')}</ol><div class="gv-h"><h3>${STEPS[S.step][1]}</h3></div>${stepHtml(R, v, maxDate)}</div>
        <div class="gv-nav">${S.step ? '<button type="button" class="gv-back">← Back</button>' : '<span></span>'}
          <div class="gv-navr"><span class="gv-tot"><small>Gift voucher</small><b id="gvTot">${v > 0 ? gbp(v) : '£—'}</b></span><button type="button" class="btn btn-clay gv-go">${last ? (live() ? 'Pay ' + gbp(v) : window.YCPay ? YCPay.button(YCPay.ok(S.pm), v) : 'Pay ' + gbp(v)) : S.step === 2 ? 'Continue to pay' : 'Continue'} <span class="arrow">→</span></button></div></div>
        <p class="gv-fine gv-buymsg" hidden></p>
      </div></div>`;
    if (S.step === 3 && live()) mountV();
    wire();
  }

  // typing only refreshes the preview and the ideas, so the cursor stays put
  function soft() {
    const v = value(), st = $('.gv-stick', root); if (st) st.firstElementChild.outerHTML = cardHtml();
    const id = $('#gvIdeas', root); if (id) id.innerHTML = ideasHtml(); $('#gvTot', root).textContent = v > 0 ? gbp(v) : '£—';
    const R = rules(), er = $('.gv-amt-err', root); if (er) er.hidden = !(v && (v < R.min || v > R.max));
    const c = $('.gv-count', root); if (c) c.textContent = S.msg.length + '/200';
  }

  function wire() {
    $$('[data-amt]', root).forEach(b => b.onclick = () => { S.amt = +b.dataset.amt; S.custom = ''; draw(); });
    const cu = $('#g_custom', root); if (cu) { cu.oninput = () => { S.custom = cu.value.replace(/[^\d.]/g, ''); $$('[data-amt]', root).forEach(b => b.classList.toggle('sel', S.custom === '' && +b.dataset.amt === S.amt)); cu.closest('.gv-other').classList.toggle('sel', S.custom !== ''); soft(); };
      cu.onblur = () => { if (S.custom !== '' && !(+S.custom > 0)) { S.custom = ''; draw(); } }; }
    $$('[data-occ]', root).forEach(b => b.onclick = () => { const o = OCC.find(x => x[0] === b.dataset.occ), prev = OCC.find(x => x[0] === S.occ);
      if (S.occ === o[0]) { S.occ = ''; if (S.msg === o[2]) S.msg = ''; }
      else { if (!S.msg.trim() || (prev && S.msg === prev[2])) S.msg = o[2]; S.occ = o[0]; if (!S.designPicked) S.design = o[0] === 'christmas' ? 'winter' : 'sage'; }
      draw(); });
    $$('[data-des]', root).forEach(b => b.onclick = () => { S.design = b.dataset.des; S.designPicked = true; draw(); });
    $$('[data-send]', root).forEach(b => b.onclick = () => { S.send = b.dataset.send; draw(); });
    $$('[data-when]', root).forEach(b => b.onclick = () => { S.when = b.dataset.when; draw(); });
    ['to', 'from', 'msg', 'toEmail', 'email'].forEach(k => { const el = $('#g_' + k, root); if (el) el.oninput = () => { S[k] = el.value; el.closest('.gv-f').classList.remove('bad'); if (['to', 'from', 'msg'].includes(k)) soft(); }; });
    $$('[data-day],[data-qd]', root).forEach(b => b.onclick = () => { S.sendOn = b.dataset.day || b.dataset.qd; S.calM = S.sendOn.slice(0, 7); draw(); });
    $$('[data-calm]', root).forEach(b => b.onclick = () => { S.calM = b.dataset.calm; draw(); });
    $$('[data-pm]', root).forEach(b => b.onclick = () => { S.pm = b.dataset.pm; draw(); });
    $$('[data-go]', root).forEach(b => b.onclick = () => { S.step = +b.dataset.go; draw(); top(); });
    $$('[data-step]', root).forEach(b => b.onclick = () => { const n = +b.dataset.step; if (n < S.step) { S.step = n; draw(); top(); } });
    const bk = $('.gv-back', root); if (bk) bk.onclick = () => { S.step--; draw(); top(); };
    $('.gv-go', root).onclick = go;
  }
  // after changing step, bring the top of the form into view (just below the menu)
  const top = () => { const r = $('.gv-stepper', root); if (r && r.getBoundingClientRect().top < 90) scrollTo({ top: scrollY + r.getBoundingClientRect().top - 150, behavior: 'smooth' }); };

  // each step is checked before moving on; the last one opens the payment
  function go() {
    const R = rules(), v = value(), bad = [], msg = $('.gv-buymsg', root);
    $$('.gv-f.bad', root).forEach(x => x.classList.remove('bad'));
    if (S.step === 0 && !(v >= R.min && v <= R.max)) { $('.gv-amt-err', root).hidden = false; bad.push($('.gv-amts', root)); }
    const need = S.step === 1 ? ['to', 'from'] : S.step === 2 ? ['email'].concat(S.send === 'them' ? ['toEmail'].concat(S.when === 'date' ? ['sendOn'] : []) : []) : [];
    for (const k of need) { const ok = /email/i.test(k) ? okEmail(S[k]) : k === 'sendOn' ? (S.sendOn > today && S.sendOn <= addMonths(today, R.months)) : !!S[k].trim();
      if (!ok) { const f = $(`[data-fd="${k}"]`, root); f.classList.add('bad'); bad.push(f); } }
    if (bad.length) { msg.hidden = false; msg.textContent = 'Please check the highlighted parts.'; bad[0].scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    msg.hidden = true;
    if (S.step < 3) { S.step++; draw(); top(); const f = $('.gv-step input, .gv-step button', root); if (f && S.step === 1) setTimeout(() => { try { $('#g_to', root).focus({ preventScroll: true }); } catch (e) {} }, 50); return; }
    if (live()) { payV(); return; }
    // the payment (test mode, when the booking server isn't on)
    const g = $('.gv-go', root); g.disabled = true; g.innerHTML = '<span class="spin"></span> Processing…';
    setTimeout(() => { S.paid = { code: 'YCV-' + Math.random().toString(36).slice(2, 8).toUpperCase(), sold: today }; draw();
      // the thank-you opens at the top, held there for a moment in case the page is still moving
      const h = document.documentElement, was = h.style.scrollBehavior, t0 = Date.now(); let on = true; h.style.scrollBehavior = 'auto'; const let_go = () => { if (Date.now() - t0 > 250) on = false; }; ['wheel', 'touchmove'].forEach(e => addEventListener(e, let_go, { passive: true, once: false }));
      const tick = () => { if (on && Date.now() - t0 < 1500) { scrollTo(0, 0); requestAnimationFrame(tick); } else { h.style.scrollBehavior = was; ['wheel', 'touchmove'].forEach(e => removeEventListener(e, let_go)); } }; tick(); }, 1200);
  }
  // after paying: the thank-you, in the same panel, with the finished voucher alongside
  function doneView(R) {
    root.innerHTML = `<div class="gv-grid"><div class="gv-left"><div class="gv-stick">${cardHtml()}</div></div><div class="gv-right"><div class="gv-step gv-done2">
      <div class="done-ico"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m5 12 5 5L20 7"/></svg></div>
      <h3>A lovely gift, <em>${esc(S.from.split(' ')[0])}</em></h3><p class="gv-fine">${S.paid.live && !vTest() ? 'Paid. Thank you.' : 'Stripe test payment · no money was taken.'}</p>
      <ol class="next">${S.send === 'them' ? `<li>${S.when === 'date' ? `We’ll email it to ${esc(S.to)} on ${nice(S.sendOn)}, in the morning.` : `We’ve emailed it to ${esc(S.to)} at ${esc(S.toEmail)}.`}</li><li>Your receipt, with a copy of the voucher, is on its way to ${esc(S.email)}.</li>`
        : `<li>The voucher is on its way to ${esc(S.email)}, to forward, or to print with the print-friendly version.</li>`}<li>${esc(S.to)} enters the code ${esc(S.paid.code)} when they book online, or quotes it when they call.</li></ol></div>
      <div class="gv-nav">${S.send === 'me' && YE ? `<a class="gv-back" href="${esc(YE.voucherPrintURL(location.origin, { code: S.paid.code, value: value(), recipient: S.to.trim(), buyer: S.from.trim(), message: S.msg.trim(), design: S.design, expires: addMonths(S.paid.sold, R.months) }))}" target="_blank" rel="noopener"><svg class="i-print" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M7 9V3h10v6M7 17H4v-7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v7h-3"/><path d="M7 14h10v7H7z"/></svg>Print the voucher</a>` : '<span></span>'}<button type="button" class="btn btn-clay gv-again">Buy another voucher <span class="arrow">→</span></button></div></div></div>`;
    $('.gv-again', root).onclick = () => { Object.assign(S, { paid: null, step: 0, to: '', msg: '', occ: '', toEmail: '', sendOn: '', when: 'now', calM: '' }); draw(); top(); };
  }

  // ---- paying (Stripe test mode, like the booking checkout) ----
  const box = document.createElement('div');
  box.className = 'bk gv-pay'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Pay for your gift voucher');
  box.innerHTML = '<div class="bk-box"><div class="bk-main"><div class="bk-body"></div><div class="bk-nav"></div></div><aside class="bk-side"></aside></div>';
  document.body.appendChild(box);
  const pb = $('.bk-body', box), pn = $('.bk-nav', box), ps = $('.bk-side', box);
  const close = () => { box.classList.remove('on'); document.body.classList.remove('bk-open'); if (S.paid) { Object.assign(S, { paid: null, step: 0, to: '', msg: '', occ: '', toEmail: '', sendOn: '', when: 'now' }); draw(); root.scrollIntoView({ behavior: 'smooth' }); } };
  box.addEventListener('click', e => { if (e.target === box) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && box.classList.contains('on')) close(); });
  function openPay() { box.classList.add('on'); document.body.classList.add('bk-open'); payDraw(); }
  function payDraw() {
    const v = value(), arrive = S.send === 'them' ? (S.when === 'date' ? `${esc(S.toEmail)}, on ${nice(S.sendOn)}` : `${esc(S.toEmail)}, straight away`) : esc(S.email);
    ps.innerHTML = `<div class="side-top"><div class="eyebrow">Your gift</div><button class="side-x" aria-label="Close">&times;</button></div>${cardHtml()}
      <div class="sum-tot"><div class="big"><span>Total</span><b>${gbp(v)}</b></div><p>Valid for ${rules().months} months. Non-refundable.</p></div><p class="foot-note">Questions? Call 01933 580 100.</p>`;
    $('.side-x', ps).onclick = close;
    if (S.paid) {
      const p = S.paid;
      pb.innerHTML = `<div class="done-ico"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m5 12 5 5L20 7"/></svg></div>
        <h2>A lovely gift, <em>${esc(S.from.split(' ')[0])}</em></h2><p class="bk-sub">Stripe test payment · no money was taken.</p>
        <div class="gv-done">${cardHtml(true)}</div>
        <ol class="next">${S.send === 'them' ? `<li>${S.when === 'date' ? `We’ll email it to ${esc(S.to)} on ${nice(S.sendOn)}, in the morning.` : `We’ve emailed it to ${esc(S.to)} at ${esc(S.toEmail)}.`}</li><li>Your receipt, with a copy of the voucher, is on its way to ${esc(S.email)}.</li>`
          : `<li>The voucher is on its way to ${esc(S.email)}, ready to forward or print.</li>`}<li>${esc(S.to)} enters the code when they book online, or quotes it when they call.</li></ol>`;
      pn.innerHTML = '<span></span><button class="btn btn-solid go">Done</button>'; $('.go', pn).onclick = close; return;
    }
    pb.innerHTML = `<h2>Review &amp; <em>pay</em></h2><div class="pay-grid"><div class="pay"><ul class="sum" style="color:var(--ink)">
      ${[['Gift voucher', gbp(v)], ['For', esc(S.to)], ['From', esc(S.from)], S.msg.trim() && ['Message', esc(S.msg.trim())], ['Sent to', arrive], S.send === 'them' && ['Receipt to', esc(S.email)]].filter(Boolean).map(([a, b]) => `<li><span style="color:var(--muted)">${a}</span><b>${b}</b></li>`).join('')}</ul></div>
      <div class="stripe"><div class="stripe-top"><span class="stripe-test">Test mode</span><span>Powered by <b>stripe</b></span></div>
      <div class="pm-tabs"><button class="pm ${S.pm === 'card' ? 'sel' : ''}" data-pm="card">Card</button><button class="pm ${S.pm === 'klarna' ? 'sel' : ''}" data-pm="klarna"><span class="klarna-logo">Klarna.</span>Pay in 3</button></div>
      ${S.pm === 'card' ? `<div class="card-form"><label>Card number<input value="4242 4242 4242 4242" readonly tabindex="-1"></label><div class="cf-2"><label>Expiry<input value="12 / 34" readonly tabindex="-1"></label><label>CVC<input value="123" readonly tabindex="-1"></label></div><p class="k-small">Test mode: Stripe’s test card is used and nothing is charged.</p></div>`
        : `<div class="klarna-box"><p><b>3 interest-free payments of ${gbp(Math.round(v / 3 * 100) / 100)}</b></p><p class="k-small">You’ll confirm with Klarna. Subject to approval.</p></div>`}</div></div>`;
    pn.innerHTML = `<button class="back">← Change something</button><span class="bk-msg"></span><button class="btn btn-solid go">${S.pm === 'klarna' ? 'Continue with Klarna' : 'Pay ' + gbp(v)} <span class="arrow">→</span></button>`;
    $$('[data-pm]', pb).forEach(b => b.onclick = () => { S.pm = b.dataset.pm; payDraw(); });
    $('.back', pn).onclick = close;
    $('.go', pn).onclick = () => { $('.go', pn).innerHTML = '<span class="spin"></span> Processing…';
      setTimeout(() => { S.paid = { code: 'YCV-' + Math.random().toString(36).slice(2, 8).toUpperCase(), sold: today }; payDraw(); pb.scrollTop = 0; }, 1200); };
  }

  { const q = +new URLSearchParams(location.search).get('amt'); if (q > 0) { if (rules().amounts.includes(q)) S.amt = q; else S.custom = String(q); } }   // from the home page cards
  // the preview sits just under the header as you scroll (user 2026-11-30): the header's height changes with the offer banner
  const hdrTop = () => { const h = document.querySelector('header'); if (h) root.style.setProperty('--gv-top', Math.max(0, Math.round(h.getBoundingClientRect().bottom)) + 'px'); };
  // coming back from PayPal, Klarna or a bank
  { const q = new URLSearchParams(location.search), code = q.get('vpaid'), pi = q.get('payment_intent');
    if (code && pi) { history.replaceState(null, '', location.pathname); let o = null; try { o = JSON.parse(sessionStorage.getItem(SK) || 'null'); } catch (e) {}
      if (o && o.pending === code) { Object.assign(S, o, { paid: null }); delete S.pending;
        if (q.get('redirect_status') === 'succeeded') setTimeout(() => { fetch(ep() + '/vbuy-done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, pi }) }).catch(() => {}).finally(() => paidNow(code)); }, 1500);
        else S.step = 3; } } }
  addEventListener('scroll', hdrTop, { passive: true }); addEventListener('resize', hdrTop); setTimeout(hdrTop, 300);
  draw();
  // today's prices from the live settings (the admin publishes them), so the ideas match what things cost
  if (YE) fetch(LIVE_URL + 'config.json?v=' + Math.floor(Date.now() / 60000), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(c => {
    if (!c) return; const fill = (o, d) => { if (o == null) return d; if (typeof d !== 'object' || Array.isArray(d) || !d) return o; for (const k in d) o[k] = k in o ? fill(o[k], d[k]) : d[k]; return o; };
    cfg = fill(c, JSON.parse(JSON.stringify(window.YC_DEFAULTS || {}))); if (window.YCPay) YCPay.config(cfg); if (!rules().amounts.includes(S.amt)) S.amt = rules().amounts[Math.min(1, rules().amounts.length - 1)];
    if (!root.contains(document.activeElement)) draw(); else soft(); }).catch(() => {});
})();
