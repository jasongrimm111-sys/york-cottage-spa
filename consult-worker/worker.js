// York Cottage receiver for the website (one small service, three jobs):
//  POST /            consultation forms, ALREADY ENCRYPTED in the guest's browser (it can't read them) -> consult/inbox/
//  POST /contact     a new message from the contact form (a support ticket)                            -> support/inbox/
//  POST /reply       a guest adding to their ticket (needs the ticket's private key)                    -> support/inbox/
//  GET  /ticket      the conversation for one ticket (needs its private key), for ticket.html
//  POST /hold        just before paying: re-checks the chosen times against every booking and live hold, then holds
//                    them for rules.holdMinutes (30). Saved with GitHub's version check, so two guests paying for the
//                    same time at the same moment can't both get it: the second is told it's gone (user 2026-11-27)
//  POST /release     lets a hold go (the guest started again)
//  GET  /holds       the live holds (times only, no names), so the website counts them as taken
//  POST /voucher     checks a gift voucher code privately and returns only its balance and expiry (user 2026-11-27).
//                    Codes and balances never go in the public data. Tries are limited per visitor.
//                    /hold then reserves the amount used for 30 minutes, and
//  GET  /booking     "Manage my booking": one booking, by its private link (ref + month + token from the emails) (user 2026-11-27)
//  POST /booking-request   a guest asking to move, cancel or change it: becomes a support ticket linked to the booking
//  POST /beds24-hook?k=…  Beds24 webhook: a booking changed on a booking site; starts the booking-sites job (2026-11-28)
//  POST /treatments  a booking-site guest choosing their included treatments (2026-11-28)
//  POST /redeem      after payment, takes it off the voucher (vouchers.json, GitHub version check), keeping what's left.
// Everything is filed in the private data store, where the booking jobs pick it up.
// Secrets: GITHUB_TOKEN (fine-grained, york-cottage-spa-data only, Contents: read and write).
const GH = env => ({ Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'york-cottage-receiver', 'Content-Type': 'application/json' });
const rid = (n = 6) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const b64 = s => btoa(unescape(encodeURIComponent(s)));
import E from '../engine.js';

// ---- holds: holds/active.json in the data store ----
const raw = async (env, path) => { const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/${path}`, { headers: GH(env) }); if (r.status === 404) return { data: null, sha: null }; if (!r.ok) throw new Error('read ' + path); const j = await r.json(); return { data: JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\s/g, ''))))), sha: j.sha }; };
// what the public /holds list shows: no id (the id is what lets a guest release or use their hold), just a tag
const publicHold = h => { const v = holdView(h); delete v.id; delete v.price; return v; };
const monthsOf = (date, nights) => [...new Set([0, nights || 0, 31].map(n => E.addD(date, n).slice(0, 7)))];
const live = list => (list || []).filter(h => new Date(h.expires).getTime() > Date.now());
const holdView = h => ({ id: h.id, pub: h.pub || null, product: h.product, date: h.date, nights: h.nights || 0, sessionId: h.sessionId || null, guests: h.guests, rooms: h.rooms || [], items: (h.items || []).map(i => ({ key: i.key, date: i.date, start: i.start, min: i.min, buffer: i.buffer, staff: i.staff, troom: i.troom, tid: i.tid, guest: i.guest })), food: h.food || null, status: 'hold', expires: h.expires, ...(h.price ? { price: h.price } : {}) });
// ---- gift vouchers: vouchers.json in the data store ----
const VCODE = /^[A-Z0-9][A-Z0-9-]{3,30}$/;
const todayUK = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const reservedOn = (holds, code, except) => live(holds).filter(h => h.voucher && h.voucher.code === code && h.id !== except && !h.voucher.done).reduce((a, h) => a + h.voucher.amount, 0);
function voucherState(list, holds, code, except) {
  const v = (list || []).find(x => String(x.code).toUpperCase() === code);
  if (!v) return { why: 'We can’t find that code. Please check it and try again.' };
  if (v.status === 'used' || !(v.balance > 0)) return { why: 'That gift voucher has been fully used.' };
  if (v.status && v.status !== 'active') return { why: 'That gift voucher can’t be used. Please contact us.' };
  if (v.expires && v.expires < todayUK()) return { why: 'That gift voucher expired on ' + v.expires + '. Please contact us.' };
  const free = Math.round((v.balance - reservedOn(holds, String(v.code).toUpperCase(), except)) * 100) / 100;
  if (free <= 0) return { why: 'That gift voucher is being used in another booking right now.' };
  return { v, free };
}
// a few tries per visitor, so codes can't be guessed
const tries = new Map();
const tooMany = (ip, max = 8) => { const now = Date.now(), t = (tries.get(ip) || []).filter(x => now - x < 10 * 60000); t.push(now); tries.set(ip, t); if (tries.size > 5000) tries.clear(); return t.length > max; };
async function redeem(env, holdId, ref) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [vs, hs] = await Promise.all([raw(env, 'vouchers.json'), raw(env, 'holds/active.json')]);
    const h = (hs.data || []).find(x => x.id === holdId);
    if (!h || !h.voucher) return { ok: false, why: 'Nothing to take off' };
    const list = vs.data || [], v = list.find(x => String(x.code).toUpperCase() === h.voucher.code);
    if (!v) return { ok: false, why: 'Voucher not found' };
    if ((v.uses || []).some(u => u.hold === h.id)) return { ok: true, balance: v.balance };   // already done
    const amount = Math.min(h.voucher.amount, v.balance);
    v.balance = Math.round((v.balance - amount) * 100) / 100;
    (v.uses = v.uses || []).push({ at: new Date().toISOString(), amount, ref: clean(ref, 12), hold: h.id, via: 'online' });
    if (!v.balance) v.status = 'used';
    const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/vouchers.json`, { method: 'PUT', headers: GH(env), body: JSON.stringify({ message: `Voucher ${v.code}: £${amount} used online on ${clean(ref, 12)}`, content: b64(JSON.stringify(list)), sha: vs.sha }) });
    if (r.ok) {
      // mark the hold's voucher as done (best effort: the voucher's own record already stops a second deduction)
      for (let k = 0; k < 3; k++) { const cur = await raw(env, 'holds/active.json'); const x = (cur.data || []).find(y => y.id === holdId); if (!x || !x.voucher) break; x.voucher.done = true;
        const w = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/holds/active.json`, { method: 'PUT', headers: GH(env), body: JSON.stringify({ message: 'Voucher used on ' + holdId, content: b64(JSON.stringify(cur.data)), sha: cur.sha }) }); if (w.ok) break; }
      return { ok: true, balance: v.balance };
    }
    if (r.status !== 409 && r.status !== 422) throw new Error('save voucher ' + r.status);
  }
  return { ok: false, why: 'Busy just now' };
}

// ---- manage my booking ----
async function findBooking(env, ref, m, k) {
  if (!/^YC-[A-Z0-9]{4,8}$/.test(ref) || !/^\d{4}-\d\d$/.test(m) || !/^[a-z0-9]{12,40}$/.test(k)) return null;
  const { data } = await raw(env, `bookings/${m}.json`);
  return (data || []).find(b => b.ref === ref && b.manageToken && b.manageToken === k) || null;
}
function bookingView(cfg, b, today) {
  const p = cfg.products[b.product] || {}, q = b.quote || E.quote(cfg, b), paid = E.paid(b), ses = E.session(cfg, b.sessionId);
  const tn = id => (E.tr(cfg, id) || {}).name || '';
  const fn = id => ((cfg.foods || []).find(f => f.id === id) || {}).name || '';
  const st = p.times ? E.stayTimes(cfg, b.product, b.date, b.nights) : null;
  const c = cfg.consult || {}, consult = c.endpoint && c.publicKey && b.consultToken ? `consult.html?ref=${encodeURIComponent(b.ref)}&t=${b.consultToken}` : '';
  const terms = E.live(b) ? E.cancelTerms(cfg, b, today) : null;
  const kind = p.kind === 'house' ? 'house' : p.kind === 'stay' ? 'stay' : 'spa';
  return {
    ref: b.ref, status: b.status, product: p.name || b.product, kind: p.kind, date: b.date, nights: b.nights || 0, end: b.nights ? E.addD(b.date, b.nights) : b.date,
    session: ses ? { name: ses.name, start: ses.start, end: ses.end, arrive: ses.arrive || ses.start } : null, stay: st, guests: b.guests,
    arrive: E.arriveAt ? E.arriveAt(cfg, b) : '', arriveMins: E.arriveBefore ? E.arriveBefore(cfg) : 15,
    lead: (b.customer || {}).first || '',
    guestList: (b.guestList || []).map((g, i) => ({ name: (g.name || (i ? '' : `${(b.customer || {}).first || ''} ${(b.customer || {}).last || ''}`)).trim() || `Guest ${i + 1}`,   // full names (2026-11-28): guests with the same first name are told apart
      food: g.food ? fn(g.food) : '', consult: g.consult === 'done', included: g.included || '',
      items: (b.items || []).filter(x => x.guest === i).sort((a, z) => ((a.date || b.date) + a.start).localeCompare((z.date || b.date) + z.start)).map(x => ({ name: E.itemName ? E.itemName(cfg, x) : tn(x.tid), date: x.date || b.date, start: x.start, min: x.min })) })),
    stayLines: E.stayLines ? E.stayLines(cfg, b, (b.guestList || []).map((g, i) => (g.name || (i ? '' : `${(b.customer || {}).first || ''} ${(b.customer || {}).last || ''}`)).trim() || `Guest ${i + 1}`)) : [],
    whenText: E.whenText ? E.whenText(cfg, b) : '', session2: ses ? ses.name : '',
    total: q.total, paid, due: Math.round((q.total - paid) * 100) / 100, balanceDue: q.balanceDue || null,
    policy: (cfg.policies || {})[kind] || '', terms: terms ? { text: terms.text, refund: terms.refund, canMove: terms.canMove, days: terms.days } : null,
    channel: b.channel ? b.channel.name : '', channelPaid: !!(b.channel && (b.payments || []).some(x => x.by === b.channel.name)),
    treatmentsPending: !!b.treatmentsPending, includedOptions: b.treatmentsPending ? (E.includedFor(cfg, b.product) || []).map(t => ({ id: t.id, name: t.name, min: t.min })) : [],
    consult, business: { name: (cfg.business || {}).name, phone: (cfg.business || {}).phone, email: (cfg.business || {}).email, address: (cfg.business || {}).address }
  };
}

async function takeHold(env, b, release, voucher) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [{ data: cfg }, holds, vs] = await Promise.all([raw(env, 'config.json'), raw(env, 'holds/active.json'), voucher ? raw(env, 'vouchers.json') : Promise.resolve({ data: null })]);
    const rel = [].concat(release || []);
    let list = live(holds.data).filter(h => !rel.includes(h.id));
    // the gift voucher must still have enough on it, counting other people paying with it right now
    if (voucher) { const st = voucherState(vs.data, list, voucher.code); if (st.why || st.free + 0.001 < voucher.amount) return { ok: false, voucher: { balance: st.free || 0 }, why: st.why || `That gift voucher now has £${st.free} on it. Please check the price and try again.` }; }
    if (b) {
      E.migrate(cfg);
      const books = (await Promise.all(monthsOf(b.date, b.nights).map(m => raw(env, `bookings/${m}.json`).then(r => r.data || [])))).flat();
      const ix = E.index(cfg, books.concat(list));
      const why = (E.dateCheck(cfg, ix, { product: b.product, date: b.date, nights: b.nights || 0, guests: b.guests }) || {}).why || '';
      const ses = b.sessionId ? (E.sessions(cfg, ix, b.product, b.date, b.guests).find(x => x.id === b.sessionId) || { ok: false, why: 'That session isn’t running' }) : { ok: true };
      const roomsTaken = (b.rooms || []).some(r => E.nightsOf(b).some(d => ((ix.rooms || {})[d] || []).includes(r)));
      const plan = E.plan(cfg, ix, b);
      const moved = plan.ok && plan.items.some(i => b.times && b.times[i.key] && (b.times[i.key].start !== i.start || (b.times[i.key].date || b.date) !== (i.date || b.date)));
      if (why || !ses.ok || roomsTaken || !plan.ok || moved) return { ok: false, gone: true, why: why || (!ses.ok ? ses.why : roomsTaken ? 'A room you chose has just been booked' : 'Someone has just booked one of your treatment times') };
      const mins = +((cfg.rules || {}).holdMinutes) || 30;
      var hold = holdView({ ...b, id: 'H-' + rid(8), pub: rid(10), items: plan.items, expires: new Date(Date.now() + mins * 60000).toISOString(), price: { exclusive: !!b.exclusive, breakfast: !!b.breakfast, blueLight: !!b.blueLight, guestList: b.guestList } });
      if (voucher) hold.voucher = { code: voucher.code, amount: voucher.amount };
      list = list.concat(hold);
    }
    const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/holds/active.json`, { method: 'PUT', headers: GH(env), body: JSON.stringify({ message: b ? 'Hold ' + hold.id : 'Release hold', content: b64(JSON.stringify(list)), ...(holds.sha ? { sha: holds.sha } : {}) }) });
    if (r.ok) return { ok: true, hold: hold ? hold.id : null, pub: hold ? hold.pub : null, expires: hold ? hold.expires : null };
    if (r.status !== 409 && r.status !== 422) throw new Error('save hold ' + r.status);
    // someone else saved a hold at the same moment: read again and re-check against theirs
  }
  return { ok: false, why: 'Busy just now, please try again' };
}

async function file(env, path, rec, message) {
  const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/${path}`, { method: 'PUT', headers: GH(env), body: JSON.stringify({ message, content: b64(JSON.stringify(rec)) }) });
  return r.ok;
}



// ways to pay (2026-11-30): what's switched on in the Management System (Settings → Ways to pay), and also switched on in Stripe.
// Apple Pay and Google Pay come with card. PayPal Pay in 3 is offered inside PayPal.
// Stripe keeps one "York Cottage website" payment setup in step with the settings: each way to pay on or off. Payments use it, so
// the payment form only ever shows what's switched on here (and switched on in Stripe).
const PMC_NAME = 'York Cottage website';
// the website addresses that can show Apple Pay and Google Pay (from ALLOWED_ORIGINS), registered with Stripe once
let domainsDone = 0;
async function payDomains(env) {
  if (Date.now() - domainsDone < 6 * 3600e3) return; domainsDone = Date.now();
  const want = (env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim().replace(/^https?:\/\//, '')).filter(d => d && !/github\.io$|localhost/.test(d));
  const have = await stripeApi(env, 'GET', 'payment_method_domains?limit=50').then(r => (r.data || []).map(d => d.domain_name)).catch(() => []);
  for (const d of want.filter(d => !have.includes(d))) await stripeApi(env, 'POST', 'payment_method_domains', { domain_name: d }).catch(e => console.log('domain', d, e.message));
}
let ptCache = null;
async function payTypes(env, cfg) {
  const M = (cfg.payments || {}).methods || {}, on = k => M[k] !== false;
  const want = { card: true, apple_pay: on('applepay'), google_pay: on('googlepay'), klarna: on('klarna'), paypal: on('paypal') || on('paypal3'), pay_by_bank: on('bank') };
  const key = JSON.stringify(want);
  await payDomains(env).catch(() => {});
  if (ptCache && ptCache.key === key && Date.now() - ptCache.at < 10 * 60000) return ptCache.v;
  const r = await stripeApi(env, 'GET', 'payment_method_configurations?limit=50');
  let c = (r.data || []).find(x => x.name === PMC_NAME);
  const pref = (cfgObj, k) => (((cfgObj || {})[k] || {}).display_preference || {}).preference;
  // every other way to pay Stripe offers is switched off in this setup
  const others = c ? Object.keys(c).filter(k => c[k] && typeof c[k] === 'object' && c[k].display_preference && !(k in want)) : ['link', 'revolut_pay', 'amazon_pay', 'cashapp', 'bancontact', 'eps', 'ideal', 'giropay', 'sofort', 'p24', 'blik', 'twint', 'mobilepay', 'samsung_pay', 'kakao_pay', 'naver_pay', 'payco', 'kr_card', 'satispay', 'billie', 'zip', 'afterpay_clearpay', 'affirm', 'alipay', 'wechat_pay', 'multibanco', 'swish', 'mb_way'];
  const form = {}; for (const [k, v] of Object.entries(want)) if (!c || pref(c, k) !== (v ? 'on' : 'off')) form[k + '[display_preference][preference]'] = v ? 'on' : 'off';
  for (const k of others) if (!c || pref(c, k) !== 'off') form[k + '[display_preference][preference]'] = 'off';
  if (!c) c = await stripeApi(env, 'POST', 'payment_method_configurations', { name: PMC_NAME, ...form }).catch(async e => {   // types this account can't use are left out
    const keep = Object.fromEntries(Object.entries(form).filter(([k]) => ['card', 'apple_pay', 'google_pay', 'klarna', 'paypal', 'pay_by_bank', 'link'].includes(k.split('[')[0]))); return stripeApi(env, 'POST', 'payment_method_configurations', { name: PMC_NAME, ...keep }); });
  else if (Object.keys(form).length) { for (const [k, v] of Object.entries(form)) await stripeApi(env, 'POST', 'payment_method_configurations/' + c.id, { [k]: v }).catch(() => {}); c = await stripeApi(env, 'GET', 'payment_method_configurations/' + c.id); }
  const types = Object.keys(want).filter(k => want[k] && ((c[k] || {}).available === true));
  const v = { pmc: c.id, types, wallets: { applePay: want.apple_pay ? 'auto' : 'never', googlePay: want.google_pay ? 'auto' : 'never' } };
  ptCache = { at: Date.now(), key, v }; return v;
}
const piTypes = pt => ({ 'automatic_payment_methods[enabled]': 'true', payment_method_configuration: pt.pmc });

// ---- buying a gift voucher (2026-11-30): /vbuy-start checks the order against the voucher rules and starts the payment;
// /vbuy-done checks with Stripe and files it in web/vinbox/, where the booking job adds the voucher and sends its emails ----
const okMail = e => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(e || '');
async function vbuyStart(env, body) {
  if (!env.STRIPE_SECRET_KEY) return { status: 503, error: 'Card payments aren’t switched on yet' };
  const [{ data: cfg }, vs] = await Promise.all([raw(env, 'config.json'), raw(env, 'vouchers.json')]);
  const R = E.voucherRules(cfg), amount = Math.round(+body.amount * 100) / 100, today = todayUK();
  if (!(amount >= R.min && amount <= R.max)) return { status: 400, error: `Please choose an amount from £${R.min} to £${R.max}` };
  const send = body.send === 'them' ? 'them' : 'me', buyerEmail = clean(body.email, 120).toLowerCase(), toEmail = clean(body.toEmail, 120).toLowerCase();
  const sendOn = send === 'them' && body.when === 'date' ? clean(body.sendOn, 10) : '';
  if (!okMail(buyerEmail) || (send === 'them' && !okMail(toEmail))) return { status: 400, error: 'Please check the email addresses' };
  if (sendOn && !(/^\d{4}-\d\d-\d\d$/.test(sendOn) && sendOn > today && sendOn <= E.addD(today, Math.round(R.months * 30.44)))) return { status: 400, error: 'Please choose the day it should arrive again' };
  const taken = new Set((vs.data || []).map(v => String(v.code).toUpperCase())); let code; do { code = 'YCV-' + rid(6); } while (taken.has(code));
  const order = { code, at: new Date().toISOString(), amount, recipient: clean(body.to, 80), buyer: clean(body.from, 80), buyerEmail, email: send === 'them' ? toEmail : buyerEmail, message: clean(body.msg, 600),
    design: clean(body.design, 20) || 'sage', occasion: clean(body.occ, 20), send, sendOn, test: env.STRIPE_SECRET_KEY.startsWith('sk_test_') };
  if (!order.recipient || !order.buyer) return { status: 400, error: 'Please add who it’s for and who it’s from' };
  const pt = await payTypes(env, cfg);
  const pi = await stripeApi(env, 'POST', 'payment_intents', { amount: String(Math.round(amount * 100)), currency: 'gbp', ...piTypes(pt), description: `Gift voucher ${code} · £${amount}`,
    'metadata[code]': code, 'metadata[kind]': 'voucher', receipt_email: buyerEmail });
  order.pi = pi.id;
  if (!(await file(env, 'web/vpending/' + code + '.json', order, 'Gift voucher ' + code + ' waiting for payment'))) { await stripeApi(env, 'POST', 'payment_intents/' + pi.id + '/cancel').catch(() => {}); return { status: 502, error: 'We couldn’t start the payment just now. Nothing has been charged; please try again.' }; }
  return { ok: true, code, clientSecret: pi.client_secret, test: order.test };
}
async function vbuyDone(env, body) {
  const code = clean(body.code, 12).toUpperCase(), piId = clean(body.pi, 60);
  if (!/^YCV-[A-Z0-9]{6}$/.test(code) || !/^pi_[A-Za-z0-9]+$/.test(piId)) return { status: 400, error: 'Bad request' };
  const pi = await stripeApi(env, 'GET', 'payment_intents/' + piId);
  if ((pi.metadata || {}).code !== code) return { status: 400, error: 'Bad request' };
  if (!['succeeded', 'processing'].includes(pi.status)) return { status: 402, error: 'The payment didn’t go through. Please try again or use another way to pay.' };
  const already = await raw(env, 'web/vinbox/' + code + '.json').catch(() => ({ data: null })); if (already.data) return { ok: true, code };
  const { data: order } = await raw(env, 'web/vpending/' + code + '.json'); if (!order) return { status: 404, error: 'We can’t find that order. Please contact us: your payment is safe.' };
  if (!(await file(env, 'web/vinbox/' + code + '.json', { ...order, payment: { pi: pi.id, amount: pi.amount / 100, status: pi.status, method: (pi.payment_method_types || [])[0] || 'card' } }, 'Gift voucher ' + code + ' paid')))
    return { status: 502, error: 'Your payment went through, but we couldn’t save the voucher just now. Please try again in a moment.' };
  return { ok: true, code };
}

// ---- paying for a booking (2026-11-30) ----
// /pay-start works the price out here, from the private settings and the hold (never from the page), checks it matches what the
// guest was shown, and starts a Stripe payment for today's amount. /pay-done checks with Stripe that it was paid, then files the
// booking in web/inbox/, where the booking job adds it, emails the confirmation and tells the booking sites.
const stripeApi = async (env, method, p, form) => { const r = await fetch('https://api.stripe.com/v1/' + p, { method, headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form ? new URLSearchParams(form).toString() : undefined });
  const j = await r.json(); if (!r.ok) throw new Error('Stripe: ' + ((j.error || {}).message || r.status)); return j; };
const r2 = x => Math.round(x * 100) / 100;
// the price, today's amount and each guest's share, the same rules as the website shows them
function serverPrice(cfg, b, opts) {
  const today = todayUK(), q = E.quote(cfg, b, today); if (!q) return null;
  const p = cfg.products[b.product] || {};
  const voucher = opts.voucher ? r2(Math.min(opts.voucher, q.total)) : 0;
  let now = q.deposit, bal = q.balance; const vNow = Math.min(voucher, now); now = r2(now - vNow); bal = r2(bal - (voucher - vNow));
  let shares = null;
  const sc = ((cfg.payments || {}).split) || { on: true, minGuests: 2, payWithinHours: 48 }, hrs = +sc.payWithinHours || 48;
  if (opts.split && now > 0 && sc.on !== false && b.guests >= (+sc.minGuests || 2) && (Date.parse(b.date + 'T00:00:00Z') - Date.now()) / 3600e3 > hrs) {
    // each guest: their own treatments (after the head spa offer, unless a code is used) plus an equal part of everything else
    const own = Array.from({ length: b.guests }, () => 0), headOff = ((cfg.rules || {}).headSpaOff || 0) / 100;
    E.extraCharges(cfg, b).forEach(c => { const t = E.tr(cfg, c.tid) || {}; own[c.guest] = (own[c.guest] || 0) + c.price - (t.head && p.kind !== 'treat' && !b.promo ? c.price * headOff : 0); });
    const ownR = own.map(r2), ownT = ownR.reduce((a, x) => a + x, 0), pool = Math.max(0, q.total - ownT), cost = ownR.map(x => pool / b.guests + x), all = cost.reduce((a, x) => a + x, 0) || 1;
    shares = cost.map(c => Math.floor(now * c / all * 100) / 100); shares[0] = r2(now - shares.slice(1).reduce((a, x) => a + x, 0));
  }
  return { quote: q, total: q.total, now, bal, voucher, shares, payNow: shares ? shares[0] : now, splitHrs: hrs };
}
async function payStart(env, body) {
  if (!env.STRIPE_SECRET_KEY) return { status: 503, error: 'Card payments aren’t switched on yet' };
  const holdId = clean(body.hold, 12); if (!/^H-[A-Z0-9]{8}$/.test(holdId)) return { status: 400, error: 'Bad request' };
  const c = body.customer || {}, cust = { first: clean(c.first, 60), last: clean(c.last, 60), email: clean(c.email, 120).toLowerCase(), phone: clean(c.phone, 40) };
  if (!cust.first || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(cust.email)) return { status: 400, error: 'Please check your name and email' };
  const [{ data: cfg }, hs] = await Promise.all([raw(env, 'config.json'), raw(env, 'holds/active.json')]);
  E.migrate(cfg);
  const h = live(hs.data).find(x => x.id === holdId);
  if (!h || !h.price) return { status: 409, gone: true, error: 'Your times are no longer held. Please choose them again; nothing has been charged.' };
  const names = (Array.isArray(body.names) ? body.names : []).slice(0, h.guests).map(n => clean(n, 80));
  const b = { product: h.product, date: h.date, nights: h.nights || 0, sessionId: h.sessionId || null, guests: h.guests, rooms: h.rooms || [], items: h.items || [],
    exclusive: !!h.price.exclusive, breakfast: !!h.price.breakfast, blueLight: !!h.price.blueLight,
    guestList: (h.price.guestList || []).map((g, i) => ({ ...g, name: names[i] || (i ? '' : (cust.first + ' ' + cust.last).trim()) })) };
  // a discount code is checked here against the private list
  const code = clean(body.promo, 40).toUpperCase();
  if (code) { const pr = (cfg.promos || []).find(x => String(x.code || '').trim().toUpperCase() === code); const why = E.promoCheck(cfg, pr, b, todayUK());
    if (why) return { status: 409, error: why + '. Please remove it and try again.' };
    b.promo = { code: pr.code, type: pr.type, value: pr.value, on: pr.on || 'base' }; }
  const pv = serverPrice(cfg, b, { voucher: h.voucher && !h.voucher.done ? h.voucher.amount : 0, split: !!(body.split && body.split.on) });
  if (!pv) return { status: 400, error: 'Bad request' };
  const ex = body.expect || {};
  if (Math.abs((+ex.total || 0) - pv.total) > 0.01 || Math.abs((+ex.now || 0) - pv.payNow) > 0.01) return { status: 409, priceChanged: true, total: pv.total, now: pv.payNow, error: `The price is £${pv.total.toFixed(2)} and today’s payment £${pv.payNow.toFixed(2)}. Please check your booking and try again; nothing has been charged.` };
  const ref = 'YC-' + rid(6), test = env.STRIPE_SECRET_KEY.startsWith('sk_test_');
  const splitList = pv.shares ? pv.shares.map((a, i) => ({ guest: i, name: b.guestList[i].name || 'Guest ' + (i + 1), email: i ? clean(((body.split || {}).emails || {})[i], 120).toLowerCase() : cust.email, amount: a, paid: i === 0 })) : null;
  if (splitList && splitList.slice(1).some(x => !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(x.email))) return { status: 400, error: 'Please add an email address for everyone sharing the bill' };
  const draft = { ref, at: new Date().toISOString(), hold: holdId, test, booking: b, customer: cust, contact: clean(body.contact, 10) || 'email', notes: clean(body.notes, 1000), quote: pv.quote, total: pv.total, now: pv.now, payNow: pv.payNow, balance: pv.bal,
    voucher: h.voucher && pv.voucher ? { code: h.voucher.code, amount: pv.voucher } : null, split: splitList, splitDue: splitList ? new Date(Date.now() + pv.splitHrs * 3600e3).toISOString() : null };
  if (pv.payNow <= 0) { draft.payment = null; if (!(await file(env, 'web/inbox/' + ref + '.json', draft, 'Website booking ' + ref + ' (nothing to pay today)'))) return { status: 502, error: 'We couldn’t save your booking just now. Nothing has been charged; please try again.' };
    if (draft.voucher) await redeem(env, holdId, ref).catch(() => {}); return { ok: true, ref, done: true }; }
  const pt = await payTypes(env, cfg);
  const pi = await stripeApi(env, 'POST', 'payment_intents', { amount: String(Math.round(pv.payNow * 100)), currency: 'gbp', ...piTypes(pt), description: `${(cfg.products[b.product] || {}).name || 'Booking'} · ${ref}`,
    'metadata[ref]': ref, 'metadata[hold]': holdId, 'metadata[kind]': 'booking', ...(cust.email ? { receipt_email: cust.email } : {}) });
  draft.pi = pi.id;
  if (!(await file(env, 'web/pending/' + ref + '.json', draft, 'Website booking ' + ref + ' waiting for payment'))) { await stripeApi(env, 'POST', 'payment_intents/' + pi.id + '/cancel').catch(() => {}); return { status: 502, error: 'We couldn’t start the payment just now. Nothing has been charged; please try again.' }; }
  return { ok: true, ref, clientSecret: pi.client_secret, amount: pv.payNow, test };
}
async function payDone(env, body) {
  const ref = clean(body.ref, 12).toUpperCase(), piId = clean(body.pi, 60);
  if (!/^YC-[A-Z0-9]{6}$/.test(ref) || !/^pi_[A-Za-z0-9]+$/.test(piId)) return { status: 400, error: 'Bad request' };
  const done = await raw(env, 'web/done/' + ref + '.json').catch(() => ({ data: null }));
  if (done.data) return { ok: true, ref };   // already filed
  const pi = await stripeApi(env, 'GET', 'payment_intents/' + piId);
  if ((pi.metadata || {}).ref !== ref) return { status: 400, error: 'Bad request' };
  if (!['succeeded', 'processing'].includes(pi.status)) return { status: 402, error: pi.status === 'requires_payment_method' ? 'The payment didn’t go through. Please try again or use another way to pay.' : 'The payment isn’t finished yet.' };
  const { data: draft } = await raw(env, 'web/pending/' + ref + '.json');
  if (!draft) return { status: 404, error: 'We can’t find that booking. Please contact us: your payment is safe.' };
  const method = ((pi.payment_method_types || [])[0]) || 'card';
  const rec = { ...draft, payment: { pi: pi.id, amount: pi.amount / 100, status: pi.status, method } };
  if (!(await file(env, 'web/inbox/' + ref + '.json', rec, 'Website booking ' + ref + ' paid'))) {
    const again = await raw(env, 'web/inbox/' + ref + '.json').catch(() => ({ data: null })); if (!again.data) return { status: 502, error: 'Your payment went through, but we couldn’t save the booking just now. Please try again in a moment.' }; }
  await file(env, 'web/done/' + ref + '.json', { at: new Date().toISOString(), pi: pi.id }, 'Website booking ' + ref + ' done').catch(() => {});
  if (draft.voucher) await redeem(env, draft.hold, ref).catch(() => {});
  return { ok: true, ref };
}

export { bookingView, serverPrice };   // for previews of the manage page (2026-11-28)
export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    const cors = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
    const out = (o, status = 200) => Response.json(o, { status, headers: cors });
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    // Beds24 webhook (2026-11-28): Beds24 calls this when a booking is made, changed or cancelled on any site. It only files a
    // ping, which starts the booking-sites job straight away; the job then reads the booking from Beds24 itself. The address
    // carries a private key (BEDS24_HOOK_KEY secret), so nobody else can start it. Comes from Beds24's server, not a browser.
    if (url.pathname === '/beds24-hook') {
      const k = url.searchParams.get('k') || '';
      if (!env.BEDS24_HOOK_KEY || k !== env.BEDS24_HOOK_KEY) return new Response('Not allowed', { status: 403 });
      if (tooMany('hook', 120)) return new Response('Busy', { status: 429 });
      const ok = await file(env, 'channels/ping/' + Date.now() + '.json', { at: new Date().toISOString() }, 'Beds24 booking ping');
      return new Response(ok ? 'OK' : 'Could not save', { status: ok ? 200 : 502 });
    }
    // health check (2026-11-30): only says whether each key works, never the key itself
    if (request.method === 'GET' && url.pathname === '/health') {
      if (tooMany('health', 30)) return new Response('Busy', { status: 429 });
      const gh = env.GITHUB_TOKEN ? (await fetch('https://api.github.com/repos/' + env.DATA_REPO, { headers: GH(env) })).ok : false;
      let stripe = 'missing'; if (env.STRIPE_SECRET_KEY) { const r = await fetch('https://api.stripe.com/v1/balance', { headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY } }); stripe = r.ok ? (env.STRIPE_SECRET_KEY.startsWith('sk_live_') ? 'live' : 'test') : 'not working'; }
      let wallets = []; if (stripe === 'test' || stripe === 'live') wallets = await stripeApi(env, 'GET', 'payment_method_domains?limit=50').then(r => (r.data || []).map(d => d.domain_name + ': Apple Pay ' + ((d.apple_pay || {}).status || '?') + ', Google Pay ' + ((d.google_pay || {}).status || '?'))).catch(() => []);
      return Response.json({ github: gh ? 'working' : 'not working', stripe, wallets }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (!allowed.includes(origin)) return out({ error: 'Not allowed' }, 403);

    // the conversation for a ticket (ticket.html)
    if (request.method === 'GET' && url.pathname === '/ticket') {
      const id = url.searchParams.get('t') || '', k = url.searchParams.get('k') || '';
      if (!/^T-[A-Z0-9]{6}$/.test(id) || !/^[a-f0-9]{32}$/.test(k)) return out({ error: 'Bad request' }, 400);
      const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/support/tickets.json`, { headers: { ...GH(env), Accept: 'application/vnd.github.raw' } });
      const list = r.ok ? await r.json() : [];
      const t = list.find(x => x.id === id && x.key === k);
      if (!t) return out({ pending: true });   // just sent: not filed yet
      return out({ id: t.id, status: t.status, topic: t.topic, name: (t.name || '').split(' ')[0], messages: t.messages.map(m => ({ from: m.from, at: m.at, text: m.text, by: m.from === 'staff' ? (m.by || 'York Cottage') : undefined })) });
    }
    if (request.method === 'GET' && url.pathname === '/booking') {
      const ref = clean(url.searchParams.get('ref'), 12).toUpperCase(), m = clean(url.searchParams.get('m'), 7), k = clean(url.searchParams.get('k'), 40);
      if (tooMany('b' + (request.headers.get('CF-Connecting-IP') || 'x'))) return out({ error: 'Too many tries. Please wait 10 minutes.' }, 429);
      try {
        const b = await findBooking(env, ref, m, k);
        if (!b) return out({ error: 'We can’t find that booking. Please use the link in your email.' }, 404);
        const { data: cfg } = await raw(env, 'config.json'); E.migrate(cfg);
        return out({ ok: true, booking: bookingView(cfg, b, todayUK()) });
      } catch (e) { return out({ error: 'We couldn’t load your booking just now. Please try again.' }, 502); }
    }
    if (request.method === 'GET' && url.pathname === '/pay-methods') {
      try { const { data: cfg } = await raw(env, 'config.json'); return out(await payTypes(env, cfg)); } catch (e) { console.log('pay methods error', e.message); return out({ types: ['card'], wallets: {} }); }
    }
    if (request.method === 'GET' && url.pathname === '/holds') {
      const { data } = await raw(env, 'holds/active.json');
      return out({ holds: live(data).map(publicHold) });
    }
    if (request.method !== 'POST') return out({ error: 'Not allowed' }, 405);
    // per-visitor limits, so a script can't flood the data store or hold every slot (pen test 2026-11-28)
    const ip = request.headers.get('CF-Connecting-IP') || 'x';
    const LIMIT = { '/vbuy-start': 10, '/vbuy-done': 30, '/pay-start': 12, '/pay-done': 30, '/hold': 20, '/release': 30, '/redeem': 10, '/contact': 6, '/booking-request': 6, '/treatments': 6, '/reply': 15, '/unsubscribe': 10, '/': 40 };
    if (LIMIT[url.pathname] && tooMany(url.pathname + ip, LIMIT[url.pathname])) return out({ error: 'Too many tries. Please wait 10 minutes and try again.' }, 429);
    const text = await request.text();
    if (text.length > 40000) return out({ error: 'Too large' }, 413);
    let body; try { body = JSON.parse(text); } catch { return out({ error: 'Bad request' }, 400); }

    if (['/pay-start', '/pay-done', '/vbuy-start', '/vbuy-done'].includes(url.pathname)) {
      try { const r = await ({ '/pay-start': payStart, '/pay-done': payDone, '/vbuy-start': vbuyStart, '/vbuy-done': vbuyDone })[url.pathname](env, body); const { status, ...o } = r; return out(o, status || 200); }
      catch (e) { console.log('payment error', url.pathname, e.message); return out({ error: 'Something went wrong starting the payment. Nothing has been charged; please try again.' }, 502); }
    }
    if (url.pathname === '/hold' || url.pathname === '/release') {
      try {
        if (url.pathname === '/release') return out(await takeHold(env, null, clean(body.hold, 12)));
        const b = body.booking || {};
        if (!b.product || !/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || !(b.guests >= 1 && b.guests <= 30) || !((+b.nights || 0) >= 0 && (+b.nights || 0) <= 14)) return out({ error: 'Bad request' }, 400);
        // names and notes are never kept in a hold; only what's needed to keep the times
        const bk = { product: clean(b.product, 20), date: b.date, nights: +b.nights || 0, sessionId: b.sessionId ? clean(b.sessionId, 30) : null, guests: +b.guests, blueLight: !!b.blueLight, rooms: (b.rooms || []).map(r => clean(r, 20)).slice(0, 12), times: Object.fromEntries(Object.entries(b.times && typeof b.times === 'object' ? b.times : {}).slice(0, 80).filter(([, v]) => v && /^\d\d:\d\d$/.test(v.start || '') && (!v.date || /^\d{4}-\d\d-\d\d$/.test(v.date))).map(([k, v]) => [clean(k, 40), { start: v.start, ...(v.date ? { date: v.date } : {}) }])), pairs: Object.fromEntries(Object.entries(b.pairs || {}).slice(0, 30).map(([k, v]) => [clean(k, 20), clean(v, 20)])),
          guestList: (b.guestList || []).slice(0, 30).map(g => ({ included: g.included ? clean(g.included, 40) : null, food: g.food ? clean(g.food, 40) : null, extras: (g.extras || []).slice(0, 6).map(x => clean(x, 40)) })),
          exclusive: !!b.exclusive, breakfast: !!b.breakfast, times: b.times && typeof b.times === 'object' ? b.times : {}, pairs: b.pairs && typeof b.pairs === 'object' ? b.pairs : {} };
        const vcode = body.voucher ? clean(body.voucher.code, 32).toUpperCase() : '';
        const vc = vcode && VCODE.test(vcode) && +body.voucher.amount > 0 ? { code: vcode, amount: Math.round(+body.voucher.amount * 100) / 100 } : null;
        // the guest's own earlier holds (this one, and any from other tabs in the same browser) are let go first
        const rel = [].concat(body.release || [], Array.isArray(body.mine) ? body.mine : []).map(x => clean(x, 12)).filter(x => /^H-[A-Z0-9]{8}$/.test(x)).slice(0, 8);
        const r = await takeHold(env, bk, rel, vc);
        return out(r, r.ok ? 200 : 409);
      } catch (e) { return out({ error: 'Could not check availability just now' }, 502); }
    }
    // check a gift voucher: only its balance (less anything held for someone paying right now) and expiry come back
    if (url.pathname === '/voucher') {
      const code = clean(body.code, 32).toUpperCase().replace(/\s+/g, '');
      if (tooMany(request.headers.get('CF-Connecting-IP') || 'x')) return out({ ok: false, why: 'Too many tries. Please wait 10 minutes and try again.' }, 429);
      if (!VCODE.test(code)) return out({ ok: false, why: 'We can’t find that code. Please check it and try again.' });
      try {
        const [vs, hs] = await Promise.all([raw(env, 'vouchers.json'), raw(env, 'holds/active.json')]);
        const st = voucherState(vs.data, hs.data, code);
        if (st.why) return out({ ok: false, why: st.why });
        return out({ ok: true, code: String(st.v.code).toUpperCase(), balance: st.free, expires: st.v.expires || null });
      } catch (e) { return out({ error: 'We couldn’t check that code just now. Please try again.' }, 502); }
    }
    if (url.pathname === '/redeem') {
      const h = clean(body.hold, 12); if (!/^H-[A-Z0-9]{8}$/.test(h)) return out({ error: 'Bad request' }, 400);
      try { return out(await redeem(env, h, body.ref)); } catch (e) { return out({ error: 'Could not update the voucher' }, 502); }
    }
    // a guest from a booking site choosing their included treatments (2026-11-28): checked against the private link, then filed
    // for the booking-sites job, which sets them and fits the times
    if (url.pathname === '/treatments') {
      const ref = clean(body.ref, 12).toUpperCase(), m = clean(body.m, 7), k = clean(body.k, 40);
      try {
        const b = await findBooking(env, ref, m, k);
        if (!b) return out({ error: 'We can’t find that booking. Please use the link in your email.' }, 404);
        if (!b.treatmentsPending) return out({ error: 'Your treatments are already arranged. Use Contact us if you’d like a change.' }, 409);
        const guests = (Array.isArray(body.guests) ? body.guests : []).slice(0, b.guests || 16).map(g => ({ name: clean(g && g.name, 80), included: clean(g && g.included, 40) }));
        if (!guests.length) return out({ error: 'Please choose a treatment for each guest.' }, 400);
        if (!(await file(env, 'channels/choices/' + Date.now() + '-' + b.ref + '.json', { ref: b.ref, k, at: new Date().toISOString(), guests }, 'Treatment choices for ' + b.ref))) return out({ error: 'Could not save' }, 502);
        return out({ ok: true });
      } catch (e) { return out({ error: 'We couldn’t save that just now. Please try again.' }, 502); }
    }
    // a guest asking to change their booking: checked against the private link, then filed as a support ticket
    if (url.pathname === '/booking-request') {
      const ref = clean(body.ref, 12).toUpperCase(), m = clean(body.m, 7), k = clean(body.k, 40);
      const KINDS = { move: 'Move my booking', cancel: 'Cancel my booking', add: 'Add to my booking', other: 'Question about my booking' };
      const kind = KINDS[body.kind] ? body.kind : 'other', message = clean(body.message, 3000);
      try {
        const b = await findBooking(env, ref, m, k);
        if (!b) return out({ error: 'We can’t find that booking. Please use the link in your email.' }, 404);
        const c = b.customer || {};
        const rec = { kind: 'new', id: 'T-' + rid(), k: key(), at: new Date().toISOString(), name: `${c.first || ''} ${c.last || ''}`.trim(), email: c.email || '', phone: c.phone || '', topic: KINDS[kind], ref: b.ref, request: kind,
          message: `${KINDS[kind]} (${b.ref})${message ? '\n\n' + message : ''}` };
        if (!(await file(env, `support/inbox/${Date.now()}-${rec.id}.json`, rec, `Booking request ${rec.id} for ${b.ref}`))) return out({ error: 'Could not save' }, 502);
        return out({ ok: true, id: rec.id, k: rec.k });
      } catch (e) { return out({ error: 'We couldn’t send that just now. Please try again.' }, 502); }
    }
    // unsubscribe from marketing emails (user 2026-11-27): checked against the guest's own key, then filed for the email job
    if (url.pathname === '/unsubscribe') {
      const e = clean(body.e, 200).toLowerCase(), k = clean(body.k, 40);
      if (!/^\S+@\S+\.\S+$/.test(e) || !/^[a-f0-9]{24}$/.test(k)) return out({ error: 'This unsubscribe link isn’t complete. Please reply to any of our emails and we’ll take you off the list.' }, 400);
      try {
        const { data } = await raw(env, 'customers.json'); const kk = Object.keys(data || {}).find(x => x.toLowerCase() === e);
        if (!kk || data[kk].unsubKey !== k) return out({ error: 'We couldn’t match this link. Please reply to any of our emails and we’ll take you off the list.' }, 404);
        if (data[kk].marketing === false && data[kk].unsubscribedAt) return out({ ok: true, already: true });
        if (!(await file(env, `marketing/unsub/${Date.now()}-${rid()}.json`, { e, k, at: new Date().toISOString() }, 'Unsubscribe from marketing'))) return out({ error: 'Could not save just now. Please try again.' }, 502);
        return out({ ok: true });
      } catch (x) { return out({ error: 'Something went wrong. Please try again in a minute.' }, 502); }
    }
    // a new message from the contact form
    if (url.pathname === '/contact') {
      if (body.website) return out({ ok: true });   // the hidden trap field: only robots fill it in
      const rec = { kind: 'new', id: 'T-' + rid(), k: key(), at: new Date().toISOString(), name: clean(body.name, 120), email: clean(body.email, 200), phone: clean(body.phone, 40), topic: clean(body.topic, 60), ref: clean(body.ref, 12), message: clean(body.message, 5000) };
      if (!rec.name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rec.email) || rec.message.length < 2) return out({ error: 'Please add your name, email and message' }, 400);
      if (!(await file(env, `support/inbox/${Date.now()}-${rec.id}.json`, rec, `Support message ${rec.id}`))) return out({ error: 'Could not save' }, 502);
      return out({ ok: true, id: rec.id, k: rec.k });
    }
    // a guest adding to their ticket
    if (url.pathname === '/reply') {
      const rec = { kind: 'reply', id: clean(body.t, 12), k: clean(body.k, 40), at: new Date().toISOString(), message: clean(body.message, 5000) };
      if (!/^T-[A-Z0-9]{6}$/.test(rec.id) || !/^[a-f0-9]{32}$/.test(rec.k) || rec.message.length < 1) return out({ error: 'Bad request' }, 400);
      if (!(await file(env, `support/inbox/${Date.now()}-${rec.id}-r.json`, rec, `Support reply ${rec.id}`))) return out({ error: 'Could not save' }, 502);
      return out({ ok: true });
    }

    // consultation forms (the original job, at the root address)
    if (text.length > 40000) return out({ error: 'Too large' }, 413);
    const { ref, t, g, sealed } = body || {};
    const ok = /^YC-[A-Z0-9]{4,8}$/.test(ref || '') && /^[a-z0-9]{8,32}$/.test(t || '') && Number.isInteger(g) && g >= 0 && g < 20
      && sealed && sealed.v === 1 && ['k', 'iv', 'ct'].every(k => typeof sealed[k] === 'string' && /^[A-Za-z0-9+/=]+$/.test(sealed[k]));
    if (!ok) return out({ error: 'Bad request' }, 400);
    const oi = body.optin && typeof body.optin === 'object' && /^\S+@\S+\.\S+$/.test(String(body.optin.email || '')) ? { yes: !!body.optin.yes, email: String(body.optin.email).toLowerCase().slice(0, 200), name: String(body.optin.name || '').slice(0, 120) } : null;
    const rec = { ref, t, g, via: 'online', at: new Date().toISOString(), ...(oi ? { optin: oi } : {}), flags: Math.max(0, Math.min(99, parseInt(body.flags, 10) || 0)), sealed: { v: 1, alg: sealed.alg || 'RSA-OAEP-256+A256GCM', k: sealed.k, iv: sealed.iv, ct: sealed.ct } };
    const path = `consult/inbox/${ref}-g${g}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.json`;
    if (!(await file(env, path, rec, `Consultation form for ${ref} (encrypted)`))) return out({ error: 'Could not save' }, 502);
    return out({ ok: true });
  }
};
