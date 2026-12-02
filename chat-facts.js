/* What the website chat knows (user 2026-11-30: "make sure the chat knows about all the rules of the website").
   One list, used by the built-in chat (chat.js) and by the AI chat server (chat-worker), worked out from the live settings
   (prices, times, rules, ways to pay), so it changes when they're changed in the admin. Each fact:
   k = words a question might use, a = the answer, book / link / human = the buttons under it. */
(function (root) {
  const DN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], ORDER = [1, 2, 3, 4, 5, 6, 0];
  const gbp = n => '£' + (+n || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const and = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
  const or = l => and(l).replace(/ and ([^,]*)$/, ' or $1');
  const dayRun = ds => { const l = ORDER.filter(d => ds.includes(d)); if (l.length === 7) return 'every day'; if (l.length > 2 && ORDER.indexOf(l[l.length - 1]) - ORDER.indexOf(l[0]) === l.length - 1) return DN[l[0]] + ' to ' + DN[l[l.length - 1]]; return and(l.map(d => DN[d])); };

  function build(cfg, E) {
    const P = cfg.products || {}, R = cfg.rules || {}, bz = cfg.business || {}, phone = bz.phone || '01933 580 100', F = [];
    const day = P.day || {}, acc = P.access || {}, brk = P.break || {}, hs = P.house || {}, X = E.exclusiveRates(cfg), G = E.groupRates(cfg), cap = (cfg.spa || {}).capacity || 6;
    const add = (k, a, o) => a && F.push(Object.assign({ k, a }, o || {}));
    const ses = k => (cfg.sessions || []).filter(s => s.product === k && s.active !== false), half = ses('day').filter(s => s.length !== 'full'), full = ses('day').find(s => s.length === 'full'), accFull = ses('access').find(s => s.length === 'full');
    const t = s => s.start + '–' + s.end, kept = E.houseReservedText ? E.houseReservedText(cfg) : '';
    const must = hs.mustInclude || [5, 6], mustT = and(must.map(d => DN[d])), priceN = brk.priceN || {}, nights = Object.keys(priceN).map(Number).sort((a, b) => a - b), bn1 = Math.min(...((brk.arriveDays || {})['1'] || [0]));
    const breakDays = (brk.arriveDays || {})['1'] || [0, 1, 2, 3, 4], breakRun = breakDays.length === 5 && !breakDays.includes(5) && !breakDays.includes(6) ? 'Sunday to Thursday' : dayRun(breakDays);
    const tr = (cfg.treatments || []).filter(x => x.active !== false && +x.price > 0), menu = re => tr.filter(x => re.test(x.cat || '')).map(x => `${x.name} (${x.min} min, ${gbp(x.price)})`);
    const pay = cfg.payments || {}, on = k => !pay.methods || pay.methods[k] !== false, sp = pay.split || { on: true, minGuests: 2, payWithinHours: 48 }, hrs = +sp.payWithinHours || 48;
    const methods = ['card', on('applepay') && 'Apple Pay', on('googlepay') && 'Google Pay', on('bank') && 'Pay by bank', on('paypal') && 'PayPal', on('paypal3') && 'PayPal Pay in 3', on('klarna') && 'Klarna Pay in 3'].filter(Boolean);
    const V = E.voucherRules(cfg), ideas = E.voucherIdeas(cfg), months = V.months, dep = (hs.pay || {}).deposit || 50, weeks = Math.round(((hs.pay || {}).balanceDays || 42) / 7), damage = (hs.pay || {}).damage || 500;
    const bt = (brk.times || {}).default || {}, bs = (brk.times || {})['0'] || bt, ht = (hs.times || {}).default || {}, early = E.earliestText ? E.earliestText(R.minNoticeHours) : 'tomorrow';
    const excl = `${gbp(X.half)} for a half day, ${gbp(X.full)} for a full day or ${gbp(X.night)} a night on a spa break, for each empty place${X.lastOn ? ` (${X.lastPct}% off when you book within ${X.lastDays} days of your visit)` : ''}`;
    const keptT = kept ? ` Weekends are kept for whole-house stays, so spa days and treatments can’t be booked ${kept}.` : '';

    // ---- spa days ----
    add(['session', 'sessions', 'what time are spa days', 'spa day times', 'opening', 'opening times', 'opening hours', 'open', 'when are', 'what days', 'which days', 'hours'], `Spa days are a half day (${or(half.map(t))})${full ? ` or a full day (${t(full)})` : ''}, for both ${acc.name || 'Spa Access Only'} and ${day.name || 'Spa, Lunch & Treatment'}.${keptT}`, { book: 'day' });
    add(['!saturday', '!saturdays', 'weekend', 'weekends', 'friday', 'sunday', 'fridays', 'sundays', 'spa day at the weekend'], kept ? `Weekends are kept for whole-house stays, so spa days, spa access and treatments on their own can’t be booked ${kept}. At other times they run as usual. For a weekend away, the whole house can be booked for ${mustT} nights, and spa breaks run ${breakRun}.` : `Spa days can be booked on any day with space. The whole house is booked for ${mustT} nights, and spa breaks run ${breakRun}.`, { book: 'day' });
    add(['spa day', 'day spa', 'package', 'lunch', 'full day', 'half day', 'included', 'what do i get', 'how much is a spa day', 'spa day price'], `${day.name} is ${gbp(day.price)} per person for a half day${full ? ` or ${gbp(full.price)} for a full day` : ''}. It includes a 20-minute massage or facial, afternoon tea or a sweet & savoury grazing board, hot and cold drinks, and the jacuzzi, sauna and lounge with towel and robe.`, { book: 'day' });
    add(['spa access', 'access only', 'just the spa', 'spa only', 'hot tub only', 'jacuzzi only', 'jacuzzi', 'no treatment', 'without treatment'], `${acc.name} is just the spa: jacuzzi, sauna and lounge, with hot and cold drinks, towel and robe, and no food or treatment. ${gbp(acc.price)} per person for a half day${accFull ? ` or ${gbp(accFull.price)} for a full day` : ''}.`, { book: 'access' });
    add(['how many people', 'busy', 'capacity', 'other guests', 'share the spa', 'crowded'], `No more than ${cap} guests share the spa at once, with ${(cfg.spa || {}).changeover || 30} minutes between groups. Book ${G.from}${E.maxGuests && E.maxGuests(cfg, "day") > G.from ? " to " + E.maxGuests(cfg, "day") : ""} and it’s yours for your session on days it’s free.`);
    add(['private spa', 'just us', 'just for us', 'make it just for us', 'exclusive', 'to ourselves', 'exclusive spa', 'private session', 'empty place'], `Book ${G.from} guests and the spa is yours at no extra cost, on days it’s free. With fewer, tick “Make it just for us” when you book: ${excl}. Guests booked only for treatments may still come in. It’s only offered when nobody else is booked then.`, { book: 'day' });
    add(['group discount', 'discount for groups', 'group of 6', 'six of us', 'big group', 'group price'], G.on ? `Groups of ${G.from} or more get ${G.pct}% off the booking price on spa access, spa days and spa breaks (not extra treatments or breakfast). Only one discount is used per booking: whichever saves you most.` : '', { book: 'day' });
    add(['group', 'groups', 'seven of us', 'eight of us', 'ten of us', 'friends', 'team', 'large party'], `Spa days are for up to ${E.maxGuests ? E.maxGuests(cfg, "day") : day.max || 6} guests when you have the spa to yourselves (${E.shareMax ? E.shareMax(cfg, 'day') : 6} when sharing it). Groups of up to ${brk.max || 16} can book a spa break, ${breakRun} nights, or the whole house at the weekend for up to ${hs.max || 16}.${G.on ? ` ${G.from} or more get ${G.pct}% off spa days and spa breaks.` : ''}`, { book: 'break' });

    // ---- spa breaks ----
    add(['overnight', 'spa break', 'spa breaks', 'stay the night', 'stay over', 'one night', 'two night', 'two nights', '2 nights', 'accommodation', 'midweek', 'mid-week', 'how much is a spa break'], `Spa breaks are ${breakRun} nights, 1 to ${nights[nights.length - 1] || 5} nights, for ${brk.min || 1} to ${brk.max || 16} guests: ${and(nights.map(n => `${gbp(priceN[n])} for ${n}`))} night${nights.length > 1 ? 's' : ''}, per person based on 2 sharing. They include the spa, lunch every day, the kitchen for dinner and a 20-minute massage or facial each.${brk.singleSupp ? ` A room to yourself adds ${gbp(brk.singleSupp)} a night.` : ''}`, { book: 'break' });
    add(['single room', 'room to myself', 'own room', 'single supplement', 'on my own', 'solo'], brk.singleSupp ? `Break prices are for 2 sharing. A guest with a room to themselves adds ${gbp(brk.singleSupp)} a night, except on breaks of ${G.from} or more or booked “just for us”.` : '', { book: 'break' });
    add(['choose a room', 'choose our rooms', 'which room', 'bedroom', 'bedrooms', 'twin', 'ensuite', 'en-suite', 'annex', 'beds'], `There are ${(cfg.rooms || []).filter(r => r.active !== false).length} bedrooms. On a spa break you choose from any that are free when you book, and rooms in The Annex are marked because it’s a separate building. On a whole-house stay they’re all yours.`, { book: 'break' });
    add(['friday night', 'saturday night', 'spa break weekend', 'weekend break'], `Spa breaks run ${breakRun} nights, so they can’t include Friday or Saturday night. At the weekend you can book the whole house.`, { book: 'house' });
    add(['check-in', 'check in', 'checkin', 'check-out', 'check out', 'checkout', 'arrive', 'arrival time', 'leave'], `On spa breaks, check-in is from ${bt.checkIn} (${bs.checkIn} on Sundays) and check-out is by ${bt.checkOut}; the spa is ${bt.spa ? bt.spa.join('–') : ''} on arrival (${bs.spa ? bs.spa.join('–') : ''} on Sundays)${bt.spaMid ? ` and ${bt.spaMid.join('–')} on the days in between` : ''}, and not on check-out day. Whole-house stays check in from ${ht.checkIn} and check out by ${ht.checkOut}.`);
    add(['spa on checkout day', 'spa on check-out day', 'use the spa after check', 'last day'], `On a spa break the spa isn’t included on your check-out day. On a whole-house stay it’s yours until ${ht.spaLastDay || '10:30'} on the last day. You’re welcome to enjoy the house and gardens after checking out of a break.`);
    add(['!booking.com', '!airbnb', '!expedia', 'booked through', 'booking site', 'hotel site'], 'If you booked through Booking.com, Airbnb or Expedia, your stay doesn’t include lunch or a treatment, but you have the same spa times as our spa breaks. Use the button in your welcome email to add treatments. To change or cancel, please use the site you booked on.', { human: true });

    // ---- whole house ----
    add(['whole house', 'exclusive use', 'the house', 'hire the house', '16 guests', 'house price', 'how much is the house'], `The whole house and spa is ${gbp(hs.night)} a night for up to ${hs.max || 16} guests. A stay must include ${mustT} nights${hs.nightOther != null ? `, and you can add nights either side at ${gbp(hs.nightOther)} a night` : ', and you can add nights either side'}. It has 8 bedrooms, a full kitchen, 2 living rooms and exclusive use of the jacuzzi and sauna. Prices can vary by date.`, { book: 'house' });
    add(['house for 1 night', 'one night house', 'house midweek', 'house in the week', 'minimum stay', 'minimum nights'], `A whole-house stay must include ${mustT} nights; you can add nights either side. For ${breakRun}, book a spa break.`, { book: 'house' });
    add(['deposit', 'balance', 'pay later', 'when do i pay'], `Spa days, spa breaks and treatments are paid in full when you book. Whole-house stays take a ${dep}% deposit, with the balance due ${weeks} weeks before arrival (bookings within ${weeks} weeks are paid in full).`);
    add(['!damage', '!damage deposit', 'damage hold', 'security deposit', '500'], `For whole-house stays only, the lead guest adds a card by a secure link before the stay. A ${gbp(damage)} hold is placed on it shortly before arrival and released within 48 hours of check-out after our check. It’s never split between guests.`);
    add(['house rules', 'smoking', 'smoke', 'vape', 'candles', 'event', 'parties allowed', 'noise'], 'On whole-house stays: no parties or events without arranging them with us, no pets (working animals welcome), no smoking or vaping indoors and no candles.', { human: true });
    add(['firewood', 'charcoal', 'bbq', 'fire pit'], 'We include one basket of firewood for the open fire and fire pit. A garage 3 miles away sells more, plus charcoal for the BBQ.');

    // ---- treatments ----
    add(['treatment', 'treatments', 'massage', 'facial', 'facials', 'menu', 'treatment price'], `Treatments: ${and(menu(/facial|massage/i))}. Add them to any booking or book them on their own.`, { link: ['See the treatments', 'treatments.html'] });
    add(['head spa', 'japanese', 'scalp', 'zen', 'ritual', 'renewal'], `Japanese Head Spa: ${and(menu(/head spa/i))}.${R.headSpaOff ? ` They’re ${R.headSpaOff}% off when booked with a spa session or stay.` : ''}`, { link: ['See the head spa', 'treatments.html#head-spa'] });
    add(['only a treatment', 'just a treatment', 'just a massage', 'treatment only', 'treatments only', 'without the spa', 'treatment on its own'], `Yes, you can book treatments on their own: choose the treatment, then a start time when a therapist and room are free. They don’t include the spa.${kept ? ` They can’t be booked ${kept}.` : ''}`, { book: 'treat' });
    add(['add a treatment', 'extra treatment', 'longer treatment', '!longer', 'extend', 'more treatments', 'upgrade my treatment'], `Yes. Add extras when you book; only times that fit everyone are offered. An extra of the same kind as your included treatment makes it longer, up to ${R.combineMax || 55} minutes in total, once per guest.`, { link: ['See the treatments', 'treatments.html'] });
    add(['choose my treatment time', 'treatment time', 'what time is my treatment', 'same time', 'together', 'couples massage', 'couple'], 'You choose the time of every treatment when you book, for each guest, from the times that are free. Two guests in the same booking can ask to be treated together in the same room when there’s space.');
    add(['consultation', 'form', 'health', 'medical', 'medical condition'], 'Every guest having a treatment fills in a short consultation form first: by a link in your booking email, or on our iPad when you arrive. Answers are encrypted and only York Cottage Spa can read them.');
    add(['pregnant', 'pregnancy', 'expecting'], 'Our therapists are trained in pregnancy massage. Please tell us you’re pregnant in your consultation form.');
    add(['arrive early', 'how early', 'late', 'running late'], `Please arrive about ${E.arriveBefore(cfg)} minutes before your session or first treatment, for the welcome and changing. If you’re running late, call us on ${phone}.`);

    // ---- booking, discounts, paying ----
    add(['how far ahead', 'book in advance', 'last minute', 'book today', 'book for today', 'book tomorrow', 'notice', 'same day'], `You can book online up to ${R.bookAheadDays || 365} days ahead, from ${early} onwards. For anything sooner, call us on ${phone}.`);
    add(['why can’t i book', "why can't i book", 'unavailable', 'not available', 'crossed out', 'greyed out', 'fully booked', 'no availability'], `A day can be unavailable because the spa is full or booked “just for” a group, the whole house is booked, or there isn’t therapist time for everyone’s included treatment.${kept ? ` Also, ${kept} are kept for whole-house stays.` : ''} Try another day or session, or call us on ${phone}.`);
    add(['!hold my booking', '!hold my time', 'hold', 'held', '!how long do you hold', 'reserve my time', 'how long do i have'], `Once you go to pay, your times are checked again and held for ${R.holdMinutes || 30} minutes, so nobody else can take them.`);
    add(['waitlist', 'waiting list', 'cancellation list', 'space comes up'], 'If a day is full we can add you to the waiting list. When a space comes up the first person waiting is emailed, then the next. Please message or call us to be added.', { human: true });
    add(['blue light', 'nhs', 'emergency services'], R.blueLight ? `Blue Light Card holders get their included treatments upgraded to ${R.blueLightMin || 30} minutes, free. Tick the box when you book and bring the card.` : 'We don’t have a Blue Light offer at the moment.');
    add(['discount', 'discount code', 'promo', 'promo code', 'offer', 'offers', 'code'], 'Enter a discount code on the payment step and the price updates straight away. Only one discount is used per booking (a code, the head spa offer or the group discount), whichever saves you most. A gift voucher can be used as well.');
    add(['pay', 'payment', 'payment options', 'how can i pay', 'ways to pay', 'klarna', 'paypal', 'apple pay', 'google pay', 'pay by bank', 'card', 'instalment', 'instalments', 'pay in 3'], `You can pay by ${or(methods)}. ${on('klarna') || on('paypal3') ? 'Pay in 3 is three interest-free payments, subject to approval. ' : ''}Card payments ask for your country and postcode.`);
    add(['!split the bill', '!split the cost', 'split', 'pay separately', 'pay their own', 'share the cost', 'pay half', 'each pay'], sp.on !== false ? `Yes. For ${sp.minGuests || 2} or more guests, choose “Split the bill” on the payment step: each person pays their own treatments and an equal part of the rest. You pay your share now and the booking is confirmed; everyone else gets a payment link and has ${hrs} hours. If a share isn’t paid in time, we email you a link for what’s left. It’s offered for visits more than ${hrs} hours away.` : 'One person pays for the booking online; we can’t split it at the moment.');
    add(['gift voucher', 'gift vouchers', 'voucher', 'vouchers', 'gift', 'gift card', 'present'], `Gift vouchers are for any amount from ${gbp(V.min)} to ${gbp(V.max)}. Add a message, choose a design, and we email it to them straight away or on a date you choose, or to you to forward or print. For a guide: ${and(ideas.slice(0, 3).map(i => `${i.name} ${gbp(i.cost)}`))}; a spa break for two is from ${gbp(2 * (priceN[1] || 0))}.`, { link: ['Buy a gift voucher', 'gift-vouchers.html'] });
    add(['voucher expire', 'vouchers expire', 'expire', 'expiry', 'valid', 'how long does a voucher last', 'voucher last'], `Gift vouchers are valid for ${months} months from the day they’re bought.`);
    add(['redeem', 'use my voucher', 'use a voucher', 'voucher code', 'apply a voucher', 'more than one visit', 'left on my voucher', 'voucher balance'], `Enter the code on the payment step and the amount comes off straight away, or quote it when you call. You can spend it over more than one visit until it runs out. One voucher can be added online; tell us about any others in your notes.`);
    add(['print my voucher', 'print the voucher', 'print voucher', 'printable'], 'If you had the voucher sent to yourself, your email has a “Print your voucher” button for a print-friendly A4 version.');
    add(['!voucher refund', '!refund a voucher', '!refund on a voucher', '!refund my voucher', '!refund on my voucher', 'exchange voucher', 'voucher for cash'], 'Gift vouchers can’t be refunded or exchanged for cash.');

    // ---- changing and cancelling ----
    const pol = cfg.policies || {};
    add(['cancel', 'cancellation', 'refund', 'refunds', 'reschedule', 'change my booking', 'move my booking', 'change the date'], ['Spa days: ' + (pol.spa || day.policy || ''), 'Spa breaks: ' + (brk.policy || pol.stay || ''), 'Whole house: ' + (hs.policy || pol.house || '').replace(/ A £500.*$/, '')].filter(x => x.length > 14).join('\n'), { human: true });
    add(['how are refunds', 'refund to', 'where does my refund', 'refund card', 'how long does a refund'], 'A refund goes back to however you paid. Card refunds usually take 5–10 working days; on pay-in-3, it comes off the payments still to come first.');
    add(['manage my booking', 'my booking', 'see my booking', 'confirmation email', 'didn’t get', 'no email'], `Use the “Manage my booking” button in your confirmation email to see your booking or ask for a change. If the email hasn’t arrived, check your junk folder, then call us on ${phone}.`, { human: true });

    // ---- who can come ----
    add(['age', 'age limit', 'child', 'children', 'kid', 'kids', 'teen', 'teenager', 'under 18', 'under 16', 'baby', '16', '17'], '16 and 17-year-olds are welcome on spa days with an adult. Under-16s can use the spa only when it’s booked just for your group, or on a whole-house booking. Under-18s can’t join spa breaks, and the person booking must be 18 or over.');
    add(['!dog', '!dogs', '!pet', '!pets', 'animal'], 'Pets aren’t allowed, but working animals are welcome.');
    add(['bring', 'wear', 'swim', 'swimwear', 'towel', 'towels', 'robe', 'pack'], 'Just bring swimwear. Towels and robes are provided.');

    // ---- food ----
    add(['food', 'eat', 'afternoon tea', 'grazing', 'vegan', 'vegetarian', 'veggie', 'allergy', 'allergies', 'gluten', 'nut', 'nuts', 'dietary'], `${day.name} guests choose afternoon tea or a sweet & savoury grazing board. Spa break guests have lunch every day (a grazing board on a Sunday-night-only stay). Spa access doesn’t include food. We cater for all dietary needs: tell us when you book.`);
    add(['breakfast'], `Continental breakfast is ${gbp(cfg.breakfastPrice || 10)} per person and is pre-ordered with your stay.`);
    add(['!dinner', '!evening meal', 'kitchen', 'cook', 'cooking'], 'Dinner isn’t included. Spa break guests have the use of the kitchen, and whole-house stays have a full kitchen. Takeaways deliver here, and there are pubs and restaurants nearby.', { link: ['Local pubs & restaurants', 'local-dining.html'] });
    add(['takeaway', 'take away', 'deliver', 'delivery'], 'Yes, Indian, Chinese, Italian and Turkish takeaways deliver to us; the menus are in the house guide.');
    add(['own food', 'own drink', 'bring food', 'bring drink', 'alcohol', 'wine', 'prosecco'], 'You’re welcome to bring your own snacks and drinks. We can supply bowls, cutlery and glassware.');
    add(['pub', 'pubs', 'restaurant', 'restaurants', 'eat out'], 'The Red Lion is a walk away in Bozeat. About 10 minutes’ drive in Olney are The Bull, Capadocia (Turkish) and Gabriella’s (Italian).', { link: ['Local pubs & restaurants', 'local-dining.html'] });
    add(['chef', 'private chef'], 'We can put you in touch with a private chef, from relaxed family meals to tasting menus. Please message the team.', { human: true });

    // ---- the place ----
    add(['parking', 'park', 'car park'], 'Yes, there’s plenty of free parking.');
    add(['charger', 'electric car', 'ev', 'charging'], 'We have one electric car charger, first come, first served.');
    add(['wifi', 'wi-fi', 'internet'], 'Yes, free Wi-Fi is available throughout the property.');
    add(['vat', 'vat receipt', 'invoice', 'receipt'], 'Yes. Send us a message and we’ll arrange a VAT receipt.', { human: true });
    add(['luggage', 'bags', 'suitcase'], 'Yes, we’re happy to store your luggage before or after your stay.');
    add(['where', 'where are you', 'address', 'find you', 'directions', 'location', 'postcode', 'what3words'], `We’re at ${bz.address || 'Easton Lane, Bozeat, NN29 7NN'}.${bz.directions ? ' ' + bz.directions : ''}${bz.what3words ? ` what3words: ///${String(bz.what3words).replace(/^\/+/, '')}` : ''}`, { link: ['Find us', 'contact.html'] });
    add(['taxi', 'cab'], 'Lee Cabs of Wellingborough is our recommended taxi firm, with an app for booking and paying.');
    add(['things to do', 'activities', 'vineyard', 'horse', 'riding', 'watersports', 'wakeboard', 'nearby'], 'Nearby: wine tasting at a vineyard about 10 minutes away, horse riding a 10-minute walk away, and wakeboarding and paddleboarding at Xtreme Wake, Grendon Lakes (about 3 miles).', { link: ['Recommendations', 'recommendations.html'] });

    // ---- events ----
    add(['yoga'], 'Private yoga is from £15 per person for 45 minutes, for groups of 6 or more, in the gardens or the yoga space.', { link: ['Yoga', 'yoga.html'] });
    add(['wedding', 'weddings', 'marquee', 'tipi'], 'For weddings and special occasions there’s room for a marquee or tipi for up to 60, accommodation for 16, exclusive spa use and free parking for 20 cars. Please message the team to plan.', { human: true, link: ['Parties & events', 'events.html'] });
    add(['hen', 'hen party', 'hen do', 'party', 'birthday', 'celebration', 'celebrate'], 'For hen parties and celebrations, the whole house sleeps 16 with exclusive spa use, plus options like yoga, BBQs, a private chef and cocktail making. External catering is allowed.', { link: ['Parties & events', 'events.html'], book: 'house' });
    add(['corporate', 'meeting', 'business', 'retreat', 'conference', 'boardroom'], 'For corporate retreats and meetings there’s a boardroom seating 16, marquee space for up to 100, free parking and wellness sessions. Please message the team for day delegate rates.', { human: true, link: ['Corporate', 'corporate.html'] });
    add(['contact', 'phone', 'call', 'email', 'human', 'person', 'someone', 'speak', 'talk', 'whatsapp', 'complaint'], `You can call ${phone}, message us on WhatsApp, or use “Message the team” below.`, { human: true });
    return F;
  }

  // the fact that best answers a question: whole words only (short words must match exactly), longer phrases count for more
  const norm = s => ' ' + String(s || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9£.'&-]+/g, ' ').replace(/[.]+(?= )/g, '').trim() + ' ';
  function answer(F, q) {
    const t = norm(q); let best = null, score = 0;
    // a key starting with ! settles what the question is about (dogs, Saturdays, Booking.com…)
    F.forEach(e => { let s = 0; e.k.forEach(k0 => { const k = norm(k0).trim().replace(/^!/, ''); if (!k) return;
      const hit = t.includes(' ' + k + ' ') || (k.length > 4 && (t.includes(' ' + k + 's ') || t.includes(' ' + k + 'ing ') || t.includes(' ' + k + "'s "))); if (hit) s += k.length + 4 * k.split(' ').length + (k0[0] === '!' ? 30 : 0); });
      if (s > score) { score = s; best = e; } });
    return best;
  }
  const api = { build, answer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.YCChatFacts = api;
})(typeof self !== 'undefined' ? self : this);
