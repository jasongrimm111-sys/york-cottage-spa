/* The ways to pay, shared by the booking checkout and gift vouchers (user 2026-11-30): card, Apple Pay, Google Pay (Android),
   PayPal, PayPal Pay in 3 and Klarna Pay in 3. Test mode: nothing is charged.
   CONNECT: all of these come through the Stripe Payment Element (turn each on in the Stripe dashboard: Apple Pay needs the
   website's domain registered; PayPal and Klarna are Stripe payment methods in the UK). Stripe only shows Apple Pay on Apple
   devices with a card in Wallet and Google Pay where it's set up, so real customers see the wallets their device has.
   PayPal's own window offers Pay in 3 to people who qualify. */
(() => {
  const gbp2 = n => '£' + (+n || 0).toLocaleString('en-GB', { minimumFractionDigits: Math.round((+n || 0) * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const isApple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
  const IC = {
    card: '<svg width="22" height="16" viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1" y="1" width="22" height="14" rx="2.5"/><path d="M1 5.5h22M5 11h4"/></svg>',
    applepay: '<span class="pm-logo pm-apple"><svg width="12" height="14" viewBox="0 0 14 17" fill="currentColor"><path d="M11.6 9c0-2 1.7-3 1.8-3.1-1-1.4-2.5-1.6-3-1.6-1.3-.1-2.5.8-3.2.8-.7 0-1.7-.7-2.8-.7C3 4.4 1.7 5.2 1 6.5c-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.5 2.2 2.6 2.1 1-.1 1.4-.7 2.7-.7 1.2 0 1.6.7 2.7.6 1.1 0 1.8-1 2.5-2.1.8-1.2 1.1-2.3 1.1-2.4 0 0-2.1-.8-2.1-3.6zM9.6 3c.6-.7 1-1.7.9-2.7-.8 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6.9.1 1.9-.5 2.5-1.2z"/></svg>Pay</span>',
    googlepay: '<span class="pm-logo pm-google"><b style="color:#4285f4">G</b> Pay</span>',
    paypal: '<span class="pm-logo pm-paypal"><b>Pay</b><i>Pal</i></span>',
    paypal3: '<span class="pm-logo pm-paypal"><b>Pay</b><i>Pal</i></span>',
    klarna: '<span class="klarna-logo">Klarna.</span>',
    bank: '<svg width="22" height="20" viewBox="0 0 24 22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M2 8 12 2l10 6H2Z"/><path d="M4.5 8v9M9.5 8v9M14.5 8v9M19.5 8v9M2 20h20"/></svg>' };
  const M = {
    card: { name: 'Card', sub: 'Visa, Mastercard, Amex' },
    applepay: { name: 'Apple Pay', sub: 'Face ID or Touch ID' },
    googlepay: { name: 'Google Pay', sub: 'Android and Chrome' },
    paypal: { name: 'PayPal', sub: 'Pay with your PayPal account' },
    paypal3: { name: 'PayPal Pay in 3', sub: '3 interest-free payments' },
    klarna: { name: 'Klarna Pay in 3', sub: '3 interest-free payments' },
    bank: { name: 'Pay by bank', sub: 'Approve in your banking app' } };
  // the wallet this device has first (Apple Pay on Apple devices, Google Pay elsewhere); both shown in test mode
  const ORDER = isApple ? ['card', 'applepay', 'googlepay', 'bank', 'paypal', 'paypal3', 'klarna'] : ['card', 'googlepay', 'applepay', 'bank', 'paypal', 'paypal3', 'klarna'];
  // which ways to pay are offered: Settings → Payments in the admin (cfg.payments.methods); card is always offered
  let ON = null;
  const shown = () => ORDER.filter(k => k === 'card' || !ON || ON[k] !== false);
  const thirds = amt => { const a = Math.floor(amt / 3 * 100) / 100; return [a, a, Math.round((amt - 2 * a) * 100) / 100]; };
  const plan = (amt, cls) => `<div class="k-plan ${cls || ''}">${thirds(amt).map((x, i) => `<div><i class="${i === 0 ? 'now' : ''}"></i><b>${gbp2(x)}</b><small>${i === 0 ? 'Today' : 'In ' + (i * 30) + ' days'}</small></div>`).join('')}</div>`;
  const P = {
    config: cfg => { ON = ((cfg || {}).payments || {}).methods || null; },
    ok: sel => shown().includes(sel) ? sel : 'card',
    tabs: sel => `<div class="pm-tabs pm-6 pm-n${shown().length}" role="tablist">${shown().map(k => `<button type="button" class="pm ${sel === k ? 'sel' : ''}" data-pm="${k}" role="tab" aria-selected="${sel === k}">${IC[k]}<span class="pm-t"><b>${M[k].name}</b><small>${M[k].sub}</small></span></button>`).join('')}</div>`,
    panel: (sel, amt) => {
      if (sel === 'klarna') return `<div class="klarna-box"><p><b>Pay in 3 interest-free instalments</b></p>${plan(amt)}<p class="k-small">You’ll be taken to Klarna to confirm. No interest or fees when you pay on time. Subject to Klarna’s approval.</p></div>`;
      if (sel === 'bank') return `<div class="wallet-box"><span class="wallet-ic">${IC.bank}</span><p class="k-small">Press <b>Continue to your bank</b> below, choose your bank and approve ${gbp2(amt)} in your banking app. No card details needed, and the money goes straight from your account. Test mode: nothing is charged.</p></div>`;
      if (sel === 'paypal3') return `<div class="pp-box"><p><b>Pay in 3 interest-free payments with PayPal</b></p>${plan(amt, 'pp')}<p class="k-small">You’ll be taken to PayPal to log in and choose Pay in 3. No interest or late fees. Subject to PayPal’s approval; UK residents only.</p></div>`;
      if (sel === 'paypal') return `<div class="pp-box"><p><b>Pay ${gbp2(amt)} with PayPal</b></p><p class="k-small">You’ll be taken to PayPal to log in and confirm, then brought straight back here.</p></div>`;
      // the wallets are started by the Pay button below, so this is only information, nothing here looks clickable (user 2026-11-30)
      if (sel === 'applepay') return `<div class="wallet-box"><span class="wallet-ic">${IC.applepay}</span><p class="k-small">Press <b>Pay with Apple Pay</b> below and Apple Pay opens on your iPhone, iPad or Mac, so you can confirm ${gbp2(amt)} with Face ID or Touch ID. Test mode: nothing is charged.</p></div>`;
      if (sel === 'googlepay') return `<div class="wallet-box"><span class="wallet-ic">${IC.googlepay}</span><p class="k-small">Press <b>Pay with Google Pay</b> below and Google Pay opens, so you can confirm ${gbp2(amt)} with the card saved in your Google account. Test mode: nothing is charged.</p></div>`;
      return `<div class="card-form"><label>Card number<input value="4242 4242 4242 4242" readonly tabindex="-1"><span class="brands"><i>VISA</i><i>MC</i><i>AMEX</i></span></label>
        <div class="cf-2"><label>Expiry<input value="12 / 34" readonly tabindex="-1"></label><label>CVC<input value="123" readonly tabindex="-1"></label></div>
        <div class="cf-2"><label>Country<input value="United Kingdom" readonly tabindex="-1"></label><label>Postcode<input value="NN29 7NN" readonly tabindex="-1"></label></div>
        <p class="k-small">Card payments ask for the country and postcode only: the bank checks the postcode against the card. Test mode: this uses Stripe’s test card, so you can’t enter a real card and nothing is charged.</p></div>`;
    },
    button: (sel, amt) => ({ klarna: 'Continue with Klarna', paypal: 'Continue to PayPal', paypal3: 'Continue to PayPal', applepay: 'Pay with Apple Pay', googlepay: 'Pay with Google Pay', bank: 'Continue to your bank' })[sel] || 'Pay ' + gbp2(amt),
    // what the confirmation says was paid today
    paidLine: (sel, amt) => sel === 'klarna' || sel === 'paypal3' ? `${gbp2(thirds(amt)[0])} (first of 3 ${sel === 'klarna' ? 'Klarna' : 'PayPal'} payments)` : `${gbp2(amt)} by ${M[sel] ? M[sel].name.replace(/^Card$/, 'card') : 'card'}`,
    name: sel => (M[sel] || M.card).name };
  window.YCPay = P;
  if (window.YC_DEFAULTS) P.config(window.YC_DEFAULTS);
})();
