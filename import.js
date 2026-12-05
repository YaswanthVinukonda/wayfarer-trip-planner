'use strict';
/* Wayfarer PDF import.
   Reads a PDF (or pasted text) in the browser, finds trip dates, stops, bookings and costs,
   shows them for review, then adds the chosen ones to the itinerary and budget.
   Reading order: Claude inside a Claude artifact; Claude with your own API key; otherwise a built-in reader. */
(function () {
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const AIKEY = 'wayfarer.aikey';
  const MODEL = 'claude-sonnet-5-5';
  const MAX_TEXT = 60000;
  const AI_TIMEOUT = window.__wfAiTimeout || 180000;
  let pdfLib = null, sampleFn;

  /* ---------- reading the file ---------- */
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfLib) return pdfLib;
    pdfLib = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { if (!window.pdfjsLib) { pdfLib = null; return rej(new Error('pdfjs')); } window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; res(window.pdfjsLib); };
      s.onerror = () => { pdfLib = null; rej(new Error('pdfjs')); };
      document.head.appendChild(s);
    });
    return pdfLib;
  }
  async function pdfToText(buf) {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: buf, isEvalSupported: false }).promise;
    const pages = [];
    for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
      const page = await doc.getPage(p), tc = await page.getTextContent(), rows = new Map();
      tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const y = Math.round(it.transform[5] / 3) * 3; if (!rows.has(y)) rows.set(y, []); rows.get(y).push(it); });
      const lines = [...rows.keys()].sort((a, b) => b - a).map(y => {
        const its = rows.get(y).sort((a, b) => a.transform[4] - b.transform[4]); let s = '', end = null;
        its.forEach(it => { const x = it.transform[4]; if (end !== null && x - end > 1.5 && !/\s$/.test(s) && !/^\s/.test(it.str)) s += ' '; s += it.str; end = x + (it.width || 0); });
        return s.replace(/\s+/g, ' ').trim();
      }).filter(Boolean);
      pages.push(lines.join('\n'));
    }
    return { text: pages.join('\n\n'), pages: doc.numPages };
  }

  /* ---------- dates, times, money ---------- */
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const MONRE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
  function mk(y, m, d) { if (!(y > 1999 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null; const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : null; }
  function yearOf(s, hint) { if (!s) return hint; s = String(s).replace("'", ''); return s.length === 2 ? 2000 + +s : +s; }
  function findDates(line, hint) {
    const found = [], add = (iso, m) => { if (iso && !found.some(f => m.index < f.end && m.index + m[0].length > f.start)) found.push({ iso, start: m.index, end: m.index + m[0].length, text: m[0] }); };
    const rules = [
      [/\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/g, m => mk(+m[1], +m[2], +m[3])],
      [/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/g, m => { const a = +m[1], b = +m[2], y = yearOf(m[3]); return a > 12 ? mk(y, b, a) : b > 12 ? mk(y, a, b) : mk(y, b, a); }],
      [new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?' + MONRE + ',?\\s*(20\\d\\d|\'\\d\\d)?\\b', 'gi'), m => mk(yearOf(m[3], hint), MON[m[2].toLowerCase()], +m[1])],
      [new RegExp('\\b' + MONRE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(20\\d\\d)?\\b', 'gi'), m => mk(yearOf(m[3], hint), MON[m[1].toLowerCase()], +m[2])]
    ];
    rules.forEach(([re, fn]) => { let m; re.lastIndex = 0; while ((m = re.exec(line))) add(fn(m), m); });
    return found.sort((a, b) => a.start - b.start);
  }
  function findTime(line) {
    let m = line.match(/\b([01]?\d|2[0-3])[:h]([0-5]\d)(?:\s*(am|pm|a\.m\.|p\.m\.))?(?![\d:])/i);
    if (!m) { m = line.match(/\b(1[0-2]|0?[1-9])(?:\.([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)/i); }
    if (!m) return null;
    let h = +m[1]; const min = m[2] ? +m[2] : 0, ap = (m[3] || '').toLowerCase().replace(/\./g, '');
    if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
    return { hm: String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0'), text: m[0], index: m.index };
  }
  const SYM = { 'S$': 'SGD', 'US$': 'USD', 'A$': 'AUD', 'HK$': 'HKD', 'NZ$': 'NZD', 'C$': 'CAD', 'RM': 'MYR', 'RS': 'INR', 'RS.': 'INR', '€': 'EUR', '£': 'GBP', '₹': 'INR', '¥': 'JPY', '₫': 'VND', 'Đ': 'VND', 'VNĐ': 'VND', '฿': 'THB', '₩': 'KRW', 'RP': 'IDR', '₱': 'PHP', 'DHS': 'AED', 'DH': 'AED' };
  const CODES = 'SGD|USD|EUR|GBP|INR|AED|VND|THB|MYR|JPY|AUD|IDR|KRW|CNY|HKD|PHP|CHF|CAD|NZD';
  const AMT_PRE = new RegExp('(S\\$|US\\$|A\\$|HK\\$|NZ\\$|C\\$|' + CODES + '|RM|Rs\\.?|Rp|Dhs?|VNĐ|€|£|₹|¥|₫|฿|₩|₱|\\$)\\s?(\\d[\\d,.\' ]*\\d|\\d)', 'i');
  const AMT_POST = new RegExp('(\\d[\\d,.]*\\d|\\d)\\s?(' + CODES + '|VNĐ|₫|đ|€|AED|Dhs?)\\b', 'i');
  function parseNum(s, cur) {
    s = String(s).replace(/['\s]/g, ''); const zeroDec = /^(VND|IDR|KRW|JPY)$/.test(cur || '');
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc > -1 && ld > -1) { const dec = lc > ld ? ',' : '.'; s = s.split(dec === ',' ? '.' : ',').join(''); if (dec === ',') s = s.replace(',', '.'); }
    else if (lc > -1) { s = (s.length - lc - 1 === 3 || s.split(',').length > 2) ? s.replace(/,/g, '') : s.replace(',', '.'); }
    else if (ld > -1) { if (s.split('.').length > 2 || (zeroDec && s.length - ld - 1 === 3)) s = s.replace(/\./g, ''); }
    const n = parseFloat(s); return isFinite(n) ? n : null;
  }
  function findAmount(line, fallbackCur) {
    let m = line.match(AMT_PRE), cur, num;
    if (m) { const k = m[1].toUpperCase(); cur = SYM[k] || SYM[m[1]] || (k === '$' ? (fallbackCur || 'USD') : k); num = parseNum(m[2], cur); }
    else if ((m = line.match(AMT_POST))) { const k = m[2].toUpperCase(); cur = SYM[k] || SYM[m[2]] || (k === 'Đ' ? 'VND' : k); num = parseNum(m[1], cur); }
    if (!m || num == null || num <= 0) return null;
    return { value: num, cur, text: m[0], index: m.index };
  }

  /* ---------- built-in reader ---------- */
  const NOT_PLACE = /^(breakfast|lunch|dinner|brunch|free time|rest|check[- ]?(in|out)|pick[- ]?up|drop[- ]?off|transfer|depart|arrive|return|relax|shopping|meet|overnight|leisure)\b/i;
  function placeGuess(title) {
    const m = title.match(/\b(?:visit|visiting|explore|exploring|at|tour of|cruise (?:on|along)|walk (?:around|along|through)|head to|go to|trip to|to)\s+(?:the\s+)?([A-Z0-9][\w'’.&-]*(?:\s+(?:[A-Z0-9][\w'’.&-]*|of|de|la|le|du|the|and|&))*)/);
    if (m && m[1].length > 2) return m[1].replace(/\s+(and|&|the|of)$/i, '').trim();
    const words = title.split(/\s+/);
    if (!NOT_PLACE.test(title) && words.length <= 6 && words.filter(w => /^[A-Z0-9]/.test(w)).length >= Math.ceil(words.length * 0.6)) return title;
    return '';
  }
  function basicRead(text, ctx) {
    const R = { trip: {}, stops: [], bookings: [], expenses: [] };
    const lines = text.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const yHint = ctx.year, curCount = {};
    lines.forEach(l => { const a = findAmount(l, null); if (a && a.cur) curCount[a.cur] = (curCount[a.cur] || 0) + 1; });
    const mainCur = Object.keys(curCount).sort((a, b) => curCount[b] - curCount[a])[0] || ctx.currency;
    const isFlight = /boarding|e-?ticket|flight\s*(no|number)?|airline|departure|depart/i.test(text);
    const isStay = /check[- ]?in/i.test(text) && /check[- ]?out/i.test(text);
    const isReceipt = /\breceipt\b|tax invoice|\binvoice\b|amount paid|payment received/i.test(text);
    let code = '';
    { const re = /(?:booking|confirmation|reservation|pnr|reference|ref\.?|itinerary)\s*(?:no\.?|number|code|#|id|reference)?\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9-]{4,13})\b/gi; let m;
      while ((m = re.exec(text))) { const c = m[1]; if (/^[A-Z0-9-]+$/.test(c) && /\d/.test(c) || /^[A-Z]{5,8}$/.test(c) && !/^(NUMBER|REFERENCE|CODE)$/.test(c)) { code = c; break; } } }
    const totalLine = lines.slice().reverse().find(l => /\b(grand total|total amount|total price|total paid|amount paid|total due|total)\b/i.test(l) && findAmount(l, mainCur));
    const total = totalLine ? findAmount(totalLine, mainCur) : null;

    // Day-by-day plan: "Day 1", a date heading, then timed or bulleted lines
    let curDate = null, curIdx = null;
    lines.forEach(line => {
      const dm = line.match(/^\s*day\s*(\d{1,2})\b[\s:.\-–—|]*(.*)$/i), ds = findDates(line, yHint);
      if (dm) { curIdx = +dm[1]; curDate = ds[0] ? ds[0].iso : null; return; }
      if (ds.length) { const rest = line.replace(ds[0].text, '').replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b,?/gi, '').replace(/[^a-z]/gi, ''); if (rest.length < 10) { curDate = ds[0].iso; curIdx = null; return; } }
      const tm = findTime(line), bullet = /^[-•*·▪●◦►]\s+/.test(line);
      if (!(tm || bullet) || !(curDate || curIdx)) return;
      const amt = findAmount(line, mainCur);
      let title = line;
      if (tm) title = title.replace(tm.text, ' ');
      if (amt) title = title.replace(amt.text, ' ');
      title = title.replace(/^[-•*·▪●◦►]\s+/, '').replace(/\s*\b(to|until|–|-)\s*\d{1,2}[:h]\d{2}\s*(am|pm)?/i, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–—:|,.]+|[\s\-–—:|,(]+$/g, '').trim();
      if (title.length < 3 || /^(total|subtotal|tax|vat|fee|page \d)/i.test(title)) return;
      R.stops.push({ date: curDate, dayIndex: curDate ? null : curIdx, time: tm ? tm.hm : '', title, place: placeGuess(title), cost: amt ? amt.value : 0, currency: amt ? amt.cur : mainCur, kind: /breakfast|lunch|dinner|meal|cafe|restaurant|food/i.test(title) ? 'Food' : /flight|transfer|train|bus|taxi|ferry|drive|airport/i.test(title) ? 'Transport' : /hotel|check[- ]?in|rest|free time/i.test(title) ? 'Rest' : 'Sight' });
    });

    // Flights: airline code + number, with an airport pair nearby
    if (isFlight) {
      const seen = new Set(), re = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{2,4})\b/g; let m;
      while ((m = re.exec(text))) {
        const fn = m[1] + ' ' + m[2]; if (/^(PO|NO|ID|TO|AT|ON|IN|OF|PM|AM|GS|RM)$/.test(m[1])) continue;
        const win = text.slice(m.index, m.index + 400), pa = win.match(/\b([A-Z]{3})\b\s*(?:-|–|—|→|>|to|\/)\s*\b([A-Z]{3})\b/), pb = win.match(/\(([A-Z]{3})\)[^\n(]{0,80}?\(([A-Z]{3})\)/);
        const pair = pa && pb ? (pa.index <= pb.index ? pa : pb) : (pa || pb);
        if (!pair) continue;
        const d = findDates(win, yHint)[0], t = findTime(win), key = fn + (d ? d.iso : '');
        if (seen.has(key)) continue; seen.add(key);
        R.bookings.push({ type: 'Flight', title: fn + ' ' + pair[1] + '→' + pair[2], provider: '', code, start: d ? d.iso : '', time: t ? t.hm : '', end: '', from: pair[1], to: pair[2], place: '', cost: 0, currency: mainCur, paid: /paid|payment received|ticketed|e-?ticket/i.test(text) });
      }
    }
    // Stay: check-in and check-out dates
    if (isStay) {
      const after = (label) => { const i = text.search(label); return i < 0 ? null : findDates(text.slice(i, i + 120), yHint)[0]; };
      const ci = after(/check[- ]?in/i), co = after(/check[- ]?out/i);
      const nameLine = lines.find(l => /\b(hotel|resort|inn|suites?|hostel|apartments?|residence|villa|homestay|airbnb|lodge|guesthouse)\b/i.test(l) && l.length < 80 && !/check/i.test(l));
      const addr = lines.find(l => /\b(address|street|road|st\.|district|ward)\b/i.test(l) && l.length < 120);
      R.bookings.push({ type: 'Stay', title: nameLine ? nameLine.replace(/^(hotel name|property|accommodation)\s*[:\-]\s*/i, '') : 'Stay', provider: '', code, start: ci ? ci.iso : '', time: '', end: co ? co.iso : '', from: '', to: '', place: nameLine ? nameLine : (addr || ''), cost: 0, currency: mainCur, paid: /paid|payment received|prepaid/i.test(text) && !/pay at (the )?(property|hotel)/i.test(text) });
    }
    if (total) {
      if (R.bookings.length === 1) { R.bookings[0].cost = total.value; R.bookings[0].currency = total.cur; }
      else if (R.bookings.length > 1) { R.bookings[0].cost = total.value; R.bookings[0].currency = total.cur; R.bookings[0].notes = 'Total for all ' + R.bookings.length + ' bookings in this document'; }
      else if (!R.bookings.length && isReceipt) {
        const firstDate = lines.map(l => findDates(l, yHint)[0]).find(Boolean), merchant = lines.find(l => /[a-z]{3}/i.test(l) && !/receipt|invoice|tax|date|no\.|number|page/i.test(l) && l.length < 60);
        R.expenses.push({ title: merchant || 'Receipt', amount: total.value, currency: total.cur, date: firstDate ? firstDate.iso : '', category: /restaurant|cafe|food|bar|bistro|kitchen/i.test(text) ? 'Food' : /taxi|grab|uber|train|bus|fuel/i.test(text) ? 'Transport' : /hotel|stay/i.test(text) ? 'Stay' : /ticket|tour|museum|admission/i.test(text) ? 'Activities' : 'Other' });
      }
    }
    if (code && R.bookings.length && !R.bookings.some(b => b.code)) R.bookings[0].code = code;
    const tb = text.match(/\b(?:total\s+)?budget\s*[:\-]?\s*/i); if (tb) { const a = findAmount(text.slice(tb.index, tb.index + 60), mainCur); if (a) R.trip.budget = a.value; }
    R.trip.currency = mainCur;
    return R;
  }

  /* ---------- Claude reader ---------- */
  function prompt(ctx) {
    return 'You read travel documents (itineraries, tour plans, flight tickets, hotel confirmations, receipts) and turn them into structured trip data.\n'
      + 'Today is ' + today() + '. ' + (ctx.trip ? 'The trip so far: "' + ctx.trip.name + '" to ' + (ctx.trip.dest.name || 'unknown') + ', ' + ctx.trip.start + ' to ' + ctx.trip.end + ', amounts in ' + ctx.trip.currency + '.' : 'This will start a new trip.') + '\n'
      + 'Return ONLY a JSON object, no prose, in this shape:\n'
      + '{"trip":{"name":string|null,"destination":string|null,"start":"YYYY-MM-DD"|null,"end":"YYYY-MM-DD"|null,"currency":"ISO code"|null,"budget":number|null},'
      + '"stops":[{"date":"YYYY-MM-DD"|null,"dayIndex":number|null,"time":"HH:MM"|null,"title":string,"place":string|null,"kind":"Sight"|"Food"|"Activity"|"Shopping"|"Nightlife"|"Transport"|"Rest"|"Other","cost":number|null,"currency":"ISO"|null,"notes":string|null}],'
      + '"bookings":[{"type":"Flight"|"Stay"|"Train or bus"|"Car"|"Tour or ticket"|"Other","title":string,"provider":string|null,"code":string|null,"start":"YYYY-MM-DD"|null,"time":"HH:MM"|null,"end":"YYYY-MM-DD"|null,"from":"IATA or place"|null,"to":"IATA or place"|null,"place":string|null,"cost":number|null,"currency":"ISO"|null,"paid":boolean,"notes":string|null}],'
      + '"expenses":[{"title":string,"amount":number,"currency":"ISO"|null,"date":"YYYY-MM-DD"|null,"category":"Stay"|"Food"|"Transport"|"Activities"|"Shopping"|"Other"}]}\n'
      + 'Rules: stops are planned visits, activities and meals, one per item, in order. If the document numbers days (Day 1, Day 2) without calendar dates, set date null and dayIndex to the day number. Times are 24-hour. '
      + 'Bookings are flights (one per segment), stays (start = check-in, end = check-out), trains, buses, car hire and tours or tickets with a confirmation. Put a booking\'s price on the booking only, never again as a stop or expense. '
      + 'Expenses are only money already spent that is not a booking, such as a restaurant receipt. place is the most specific searchable place name with its city. '
      + 'Costs are for the whole group, in the currency shown. Use null for anything the document does not state. Never invent items.';
  }
  async function claudeInArtifact() {
    if (sampleFn !== undefined) return sampleFn;
    sampleFn = null;
    try { if (window.claude && typeof window.claude.use === 'function') sampleFn = await window.claude.use('sample'); } catch (e) { sampleFn = null; }
    return sampleFn;
  }
  function apiKey() { try { return localStorage.getItem(AIKEY) || ''; } catch (e) { return ''; } }
  function parseJSON(s) { if (s && typeof s === 'object') return s; const t = String(s || '').replace(/^```(?:json)?/i, '').replace(/```\s*$/, '').trim(); const a = t.indexOf('{'), b = t.lastIndexOf('}'); return JSON.parse(a >= 0 ? t.slice(a, b + 1) : t); }
  function withTimeout(run) {
    const ac = new AbortController(); let tm;
    const timeout = new Promise((_, rej) => { tm = setTimeout(() => { rej(Object.assign(new Error('timeout'), { code: 'timeout' })); ac.abort(); }, AI_TIMEOUT); });
    return Promise.race([run(ac.signal), timeout]).finally(() => clearTimeout(tm));
  }
  async function claudeRead(src, ctx) {
    const sample = await claudeInArtifact();
    if (sample && src.text) {
      const r = await withTimeout(signal => sample.json(prompt(ctx) + '\n\nDOCUMENT TEXT:\n' + src.text.slice(0, MAX_TEXT), { modelTier: 'default', signal }));
      return { data: parseJSON(r), by: 'Claude' };
    }
    const key = apiKey(); if (!key) return null;
    const content = src.b64 ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: src.b64 } }, { type: 'text', text: prompt(ctx) }] : [{ type: 'text', text: prompt(ctx) + '\n\nDOCUMENT TEXT:\n' + src.text.slice(0, MAX_TEXT) }];
    const r = await withTimeout(signal => fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: MODEL, max_tokens: 8000, messages: [{ role: 'user', content }] }) }));
    if (r.status === 401) throw Object.assign(new Error('key'), { code: 'bad_key' });
    if (!r.ok) throw Object.assign(new Error('api ' + r.status), { code: 'api' });
    const j = await r.json(), txt = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    return { data: parseJSON(txt), by: 'Claude' };
  }

  /* ---------- clean whatever came back ---------- */
  const isoOk = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(pd(s)) ? s : '';
  const hmOk = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '') ? s : '';
  const str = (s, n) => (s == null ? '' : String(s)).replace(/\s+/g, ' ').trim().slice(0, n || 140);
  const num0 = n => { n = +n; return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  const curOk = (c, d) => /^[A-Z]{3}$/.test(String(c || '').toUpperCase()) ? String(c).toUpperCase() : d;
  function clean(raw, ctx) {
    const d = ctx.trip ? ctx.trip.currency : 'SGD', t = raw && raw.trip || {};
    const out = {
      trip: { name: str(t.name, 60), destination: str(t.destination, 80), start: isoOk(t.start), end: isoOk(t.end), currency: curOk(t.currency, ''), budget: num0(t.budget) },
      stops: (raw.stops || []).filter(s => s && str(s.title)).slice(0, 300).map(s => ({ date: isoOk(s.date), dayIndex: +s.dayIndex > 0 && +s.dayIndex < 91 ? Math.round(+s.dayIndex) : null, time: hmOk(s.time), title: str(s.title, 120), place: str(s.place, 120), kind: KINDS.includes(s.kind) ? s.kind : 'Sight', cost: num0(s.cost), currency: curOk(s.currency, t.currency ? curOk(t.currency, d) : d), notes: str(s.notes, 300) })),
      bookings: (raw.bookings || []).filter(b => b && str(b.title)).slice(0, 60).map(b => ({ type: BK_TYPES.includes(b.type) ? b.type : 'Other', title: str(b.title, 120), provider: str(b.provider, 60), code: str(b.code, 24).toUpperCase(), start: isoOk(b.start), time: hmOk(b.time), end: isoOk(b.end), from: str(b.from, 40).toUpperCase(), to: str(b.to, 40).toUpperCase(), place: str(b.place, 120), cost: num0(b.cost), currency: curOk(b.currency, t.currency ? curOk(t.currency, d) : d), paid: !!b.paid, notes: str(b.notes, 300) })),
      expenses: (raw.expenses || []).filter(x => x && str(x.title) && num0(x.amount)).slice(0, 100).map(x => ({ title: str(x.title, 120), amount: num0(x.amount), currency: curOk(x.currency, t.currency ? curOk(t.currency, d) : d), date: isoOk(x.date), category: CATS.includes(x.category) ? x.category : 'Other' }))
    };
    if (out.trip.end && out.trip.start && out.trip.end < out.trip.start) out.trip.end = '';
    return out;
  }

  /* ---------- review and apply ---------- */
  function guessRange(R) {
    const ds = [].concat(R.stops.map(s => s.date), R.bookings.map(b => b.start), R.bookings.map(b => b.end)).filter(Boolean).sort();
    return { start: R.trip.start || ds[0] || '', end: R.trip.end || ds[ds.length - 1] || '' };
  }
  function fmtDay(s, idx, start) { if (s) return fdate(s); if (idx) return 'Day ' + idx + (start ? ' · ' + fdate(iso(pd(start) + (idx - 1) * 864e5)) : ''); return 'No date'; }
  async function convertTo(R, target) {
    const curs = new Set([].concat(R.stops.filter(s => s.cost).map(s => s.currency), R.bookings.filter(b => b.cost).map(b => b.currency), R.expenses.map(x => x.currency)).filter(c => c && c !== target));
    if (!curs.size) return { note: '' };
    let table = {};
    try { table = (await rates(target)).rates || {}; } catch (e) { table = {}; }
    const ok = c => !c || c === target || !!table[c];
    const conv = (v, c) => (c && c !== target) ? Math.round(v / table[c] * 100) / 100 : v;
    // A cost that cannot be converted keeps its original amount in the notes and stays out of the budget.
    const fix = (o, key) => { const v = o[key], c = o.currency; if (!v || !c || c === target) return; if (ok(c)) { o.orig = money(v, c); o[key] = conv(v, c); } else { o.unconv = money(v, c); o[key] = 0; } };
    R.stops.forEach(s => fix(s, 'cost')); R.bookings.forEach(b => fix(b, 'cost')); R.expenses.forEach(x => fix(x, 'amount'));
    const good = [...curs].filter(ok), bad = [...curs].filter(c => !ok(c));
    return { note: (good.length ? 'Amounts in ' + good.join(', ') + ' were converted to ' + target + ' at today’s rate. ' : '') + (bad.length ? 'Amounts in ' + bad.join(', ') + ' could not be converted to ' + target + (Object.keys(table).length ? '' : ' because exchange rates could not be loaded') + '. They are kept in each item’s notes and left out of the budget.' : '') };
  }

  function review(R, info, t) {
    const isNew = !t, range = guessRange(R);
    const exists = (title, day) => t && t.items.some(i => i.title.toLowerCase() === title.toLowerCase() && (i.day || '') === (day || ''));
    const bkExists = b => t && t.bookings.some(x => x.title.toLowerCase() === b.title.toLowerCase() && (x.start || '') === (b.start || ''));
    const total = R.stops.length + R.bookings.length + R.expenses.length, inClaude = !!(window.claude && typeof window.claude.use === 'function');
    const cur = isNew ? (R.trip.currency || 'SGD') : t.currency;
    const head = '<div class="muted small">Read ' + esc(info.name) + (info.pages ? ' · ' + info.pages + ' page' + (info.pages > 1 ? 's' : '') : '') + ' · ' + (info.by === 'Claude' ? 'read by Claude' : 'basic reading') + '</div>'
      + (info.convNote ? '<div class="small" style="color:var(--signal)">' + esc(info.convNote) + '</div>' : '')
      + (info.by !== 'Claude' ? '<div class="small muted">Basic reading finds dated or timed lines, flights, hotel stays and totals. Check each item' + (inClaude ? '.' : ', or turn on reading by Claude below for full understanding.') + '</div>' : '');
    let tripBlock = '';
    if (isNew) {
      tripBlock = '<section class="card flat" style="gap:10px"><h3>New trip</h3>' + fld('Trip name', inp('pname', R.trip.name || R.trip.destination || 'My trip')) + fld('Destination', inp('pdest', R.trip.destination || '', 'placeholder="City or country"'))
        + '<div class="f2">' + fld('Start', inp('pstart', range.start, 'type="date"')) + fld('End', inp('pend', range.end, 'type="date"')) + '</div><div class="f2">' + fld('Currency', sel('pcur', CURS.includes(cur) ? CURS : CURS.concat([cur]), cur)) + fld('Budget', inp('pbudget', R.trip.budget || '', 'type="number" min="0" step="any" inputmode="decimal"')) + '</div></section>';
    } else {
      const opts = [];
      if (range.start && range.end && (range.start < t.start || range.end > t.end)) opts.push('<label class="c"><input type="checkbox" id="pDates" checked style="width:20px;height:20px;accent-color:var(--accent)"> Change trip dates to ' + esc(fdate(range.start < t.start ? range.start : t.start, { weekday: undefined })) + ' – ' + esc(fdate(range.end > t.end ? range.end : t.end, { weekday: undefined, year: 'numeric' })) + '</label>');
      if (R.trip.budget && R.trip.budget !== t.budget) opts.push('<label class="c"><input type="checkbox" id="pBudget" style="width:20px;height:20px;accent-color:var(--accent)"> Set the budget to ' + money(R.trip.budget, t.currency) + '</label>');
      if (opts.length) tripBlock = '<section class="card flat" style="gap:8px"><h3>Trip</h3>' + opts.join('') + '</section>';
    }
    const row = (kind, k, checked, main, sub, flag) => '<label class="check' + '"><input type="checkbox" data-pk="' + kind + '" data-k="' + k + '"' + (checked ? ' checked' : '') + '><span style="flex:1;min-width:0"><b style="display:block;overflow-wrap:anywhere">' + main + '</b><span class="small muted">' + sub + '</span>' + (flag ? ' <span class="pill plain">' + flag + '</span>' : '') + '</span></label>';
    const startForIdx = isNew ? range.start : t.start;
    const stopRows = R.stops.map((s, k) => { const dup = exists(s.title, s.date); return row('s', k, !dup, (s.time ? '<span class="mono" style="color:var(--accent)">' + esc(s.time) + '</span> ' : '') + esc(s.title), esc(fmtDay(s.date, s.dayIndex, startForIdx)) + (s.place && s.place !== s.title ? ' · ' + esc(s.place) : '') + (s.cost ? ' · <span class="mono">' + money(s.cost, cur) + '</span>' + (s.orig ? ' (' + esc(s.orig) + ')' : '') : '') + (s.unconv ? ' · ' + esc(s.unconv) + ', in notes' : ''), dup ? 'Already in trip' : ''); }).join('');
    const bkRows = R.bookings.map((b, k) => { const dup = bkExists(b); return row('b', k, !dup, esc(b.type) + ' · ' + esc(b.title), [b.start ? fdate(b.start) + (b.time ? ' ' + b.time : '') : '', b.end && b.end !== b.start ? 'to ' + fdate(b.end) : '', b.code ? 'Ref ' + b.code : '', b.cost ? money(b.cost, cur) + (b.orig ? ' (' + b.orig + ')' : '') : '', b.unconv ? b.unconv + ', in notes' : ''].filter(Boolean).map(esc).join(' · '), dup ? 'Already in trip' : ''); }).join('');
    const exRows = R.expenses.map((x, k) => x.unconv
      ? '<div class="check"><input type="checkbox" disabled aria-label="Cannot add"><span style="flex:1;min-width:0"><b style="display:block;overflow-wrap:anywhere">' + esc(x.title) + '</b><span class="small muted">' + esc([x.date ? fdate(x.date) : '', x.category, x.unconv].filter(Boolean).join(' · ')) + '</span> <span class="pill plain">Add by hand once rates load</span></span></div>'
      : row('x', k, true, esc(x.title), [x.date ? fdate(x.date) : '', x.category, money(x.amount, cur) + (x.orig ? ' (' + x.orig + ')' : '')].filter(Boolean).map(esc).join(' · '))).join('');
    const travelers = t ? t.travelers : [{ id: 'me', name: 'Me' }];
    const body = '<div style="display:grid;gap:14px">' + head + tripBlock
      + (total ? '' : '<div class="empty">No stops, bookings or costs were found in this document.' + (info.by !== 'Claude' && !inClaude ? ' Turn on reading by Claude below and try again.' : '') + '</div>')
      + (R.stops.length ? '<section class="card flat" style="gap:4px"><div class="spread"><h3>Itinerary stops (' + R.stops.length + ')</h3><button type="button" class="btn sm ghost" data-pdf="toggle" data-kind="s">Select all</button></div>' + stopRows + '</section>' : '')
      + (R.bookings.length ? '<section class="card flat" style="gap:4px"><div class="spread"><h3>Bookings (' + R.bookings.length + ')</h3><button type="button" class="btn sm ghost" data-pdf="toggle" data-kind="b">Select all</button></div>' + bkRows + '</section>' : '')
      + (R.expenses.length ? '<section class="card flat" style="gap:4px"><div class="spread"><h3>Expenses (' + R.expenses.length + ')</h3><button type="button" class="btn sm ghost" data-pdf="toggle" data-kind="x">Select all</button></div>' + exRows + (t ? fld('Paid by', '<select id="pPayer">' + travelers.map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('') + '</select>') + '<div class="small muted">Split equally between all travellers. You can change the split later.</div>' : '') + '</section>' : '')
      + (total ? '<label class="c"><input type="checkbox" id="pPins" checked style="width:20px;height:20px;accent-color:var(--accent)"> Pin the places on the map (looks up about one place per second)</label>' : '')
      + '<div id="sheetErr" class="err" role="alert"></div><div class="row">' + (total ? '<button class="btn primary" type="button" data-pdf="apply">' + (isNew ? 'Create trip' : 'Add selected') + '</button>' : '') + '<button class="btn" type="button" data-pdf="again">Choose another file</button></div>'
      + aiSettingsHtml() + '</div>';
    openSheet({ title: isNew ? 'New trip from PDF' : 'Import from PDF', wide: true, noFocus: true, body, pdf: { R, isNew, tripId: t && t.id } });
  }
  function picked(kind) { return $$('[data-pk="' + kind + '"]:checked').map(c => +c.dataset.k); }
  function applyImport() {
    const c = sheetCtx && sheetCtx.pdf; if (!c) return;
    const R = c.R, S = picked('s').map(k => R.stops[k]), B = picked('b').map(k => R.bookings[k]), X = picked('x').map(k => R.expenses[k]);
    if (!S.length && !B.length && !X.length && !c.isNew) return sheetErr('Tick at least one item to add.');
    let t;
    if (c.isNew) {
      const name = $('#f-pname').value.trim(), dest = $('#f-pdest').value.trim(), start = $('#f-pstart').value, end = $('#f-pend').value;
      if (!name) return sheetErr('Give the trip a name.'); if (!start || !end) return sheetErr('Pick a start and end date for the trip.'); if (end < start) return sheetErr('The end date is before the start date.'); if (dayDiff(start, end) > 89) return sheetErr('Trips can be up to 90 days.');
      t = normalize({ id: uid(), created: Date.now(), name, start, end, currency: $('#f-pcur').value, budget: +$('#f-pbudget').value || 0, dest: { name: dest || name, label: dest || name }, travelers: [{ id: 'me', name: 'Me' }] });
      const pins = $('#pPins') ? $('#pPins').checked : false;
      addItems(t, S, B, X, 'me'); state.trips.push(t); save(); closeSheet(); go('#/trip/' + t.id + '/plan');
      toast(summary(S, B, X) + ' added to your new trip.');
      locateDest(t.id).then(() => { if (pins) pinPlaces(t.id); });
    } else {
      const pins = $('#pPins') ? $('#pPins').checked : false, upDates = $('#pDates') && $('#pDates').checked, upBudget = $('#pBudget') && $('#pBudget').checked, payer = $('#pPayer') ? $('#pPayer').value : null, range = guessRange(R);
      closeSheet();
      change(x => {
        if (upDates) { if (range.start < x.start) x.start = range.start; if (range.end > x.end) x.end = range.end; }
        if (upBudget) x.budget = R.trip.budget;
        addItems(x, S, B, X, payer || x.travelers[0].id);
      }, summary(S, B, X) + ' added.');
      if (pins) pinPlaces(c.tripId);
    }
  }
  function summary(S, B, X) { const p = []; if (S.length) p.push(S.length + ' stop' + (S.length > 1 ? 's' : '')); if (B.length) p.push(B.length + ' booking' + (B.length > 1 ? 's' : '')); if (X.length) p.push(X.length + ' expense' + (X.length > 1 ? 's' : '')); return p.join(', ') || 'Trip'; }
  function addItems(t, S, B, X, payer) {
    const days = tripDays(t);
    S.forEach(s => {
      let d = s.date; if (!d && s.dayIndex && t.start) d = iso(pd(t.start) + (s.dayIndex - 1) * 864e5);
      const inTrip = d && days.includes(d), note = [s.notes, !inTrip && d ? 'Planned for ' + fdate(d) : '', s.unconv ? 'Cost ' + s.unconv + ' (not converted)' : ''].filter(Boolean).join('\n');
      t.items.push({ id: uid(), title: s.title, day: inTrip ? d : '', order: (inTrip ? dayItems(t, d).length : 1000 + t.items.length), time: s.time, kind: s.kind, place: s.place ? { name: s.place } : null, cost: s.cost || 0, notes: note, done: false, imported: true });
    });
    B.forEach(b => t.bookings.push({ id: uid(), type: b.type, provider: b.provider, title: b.title, from: b.from, to: b.to, start: b.start, time: b.time, end: b.end, code: b.code, place: b.place ? { name: b.place } : null, cost: b.cost || 0, paid: b.paid, notes: [b.notes, b.orig ? 'Originally ' + b.orig : '', b.unconv ? 'Cost ' + b.unconv + ' (not converted)' : ''].filter(Boolean).join('\n') }));
    X.forEach(x => { const sh = {}; t.travelers.forEach(p => { sh[p.id] = 1; }); t.expenses.push({ id: uid(), title: x.title, amount: x.amount, date: x.date || today(), paidBy: payer, cat: x.category, split: 'equal', shares: sh }); });
  }
  async function locateDest(id) {
    const t = state.trips.find(x => x.id === id); if (!t || !t.dest.name) return;
    try { const r = await geocode(t.dest.name); const tr = state.trips.find(x => x.id === id); if (r[0] && tr) { Object.assign(tr.dest, { lat: r[0].lat, lon: r[0].lon, country: r[0].country, cc: r[0].cc, label: r[0].label }); save(); if (view.id === id) render(); fetchCover(id, true); } } catch (e) { /* offline: trip still works without a map */ }
  }
  let pinning = false;
  async function pinPlaces(id) {
    if (pinning) return; pinning = true;
    try {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      for (let guard = 0; guard < 150; guard++) {
        const t = state.trips.find(x => x.id === id); if (!t) break;
        const target = t.items.find(i => i.imported && i.place && i.place.name && !hasLL(i.place) && !i.place.tried) || t.bookings.find(b => b.type === 'Stay' && b.place && b.place.name && !hasLL(b.place) && !b.place.tried);
        if (!target) break;
        target.place.tried = true;
        try {
          const near = hasLL(t.dest) ? t.dest : null, q = target.place.name + (t.dest.name && !target.place.name.toLowerCase().includes(t.dest.name.toLowerCase()) ? ', ' + t.dest.name : '');
          const r = await geocode(q, near), hit = r.find(x => !near || km(near, x) < 300);
          if (hit) { target.place.lat = hit.lat; target.place.lon = hit.lon; target.place.label = hit.label; }
        } catch (e) { break; }
        save(); if (view.id === id && (view.tab === 'plan' || view.tab === 'map')) render();
        await wait(1100);
      }
    } finally { pinning = false; }
  }

  /* ---------- AI settings ---------- */
  function aiSettingsHtml() {
    const inClaude = !!(window.claude && typeof window.claude.use === 'function'), key = apiKey();
    if (inClaude) return '<div class="small muted">Reading by Claude is on in this preview.</div>';
    return '<details class="card flat" style="gap:8px"' + (key ? '' : '') + '><summary style="cursor:pointer;font-weight:600">Reading by Claude: ' + (key ? 'on' : 'off') + '</summary><div class="small muted">Optional. Add an Anthropic API key and Claude reads the whole PDF, including scanned pages and unusual layouts. The key is saved only in this browser and sent only to Anthropic. Usage is billed to your Anthropic account.</div><div class="row" style="flex-wrap:nowrap"><input id="pKey" type="password" autocomplete="off" placeholder="sk-ant-…" value="' + (key ? '••••••••' : '') + '" style="flex:1;min-width:0;border:1px solid var(--line);background:var(--surface2);border-radius:10px;padding:10px 12px;font-size:16px"><button type="button" class="btn sm" data-pdf="savekey">Save</button>' + (key ? '<button type="button" class="btn sm ghost danger" data-pdf="delkey">Remove</button>' : '') + '</div><div class="small muted">Get a key at console.anthropic.com.</div></details>';
  }

  /* ---------- entry points ---------- */
  function startSheet(t) {
    openSheet({
      title: t ? 'Import from PDF' : 'New trip from PDF', noFocus: true,
      body: '<div style="display:grid;gap:14px"><p class="muted" style="margin:0">Choose a tour itinerary, flight e-ticket, hotel confirmation or receipt. You review everything before it is added' + (t ? ' to ' + esc(t.name) : '') + '.</p>'
        + '<div class="row"><button type="button" class="btn primary" data-pdf="pick">Choose PDF</button></div>'
        + '<details><summary style="cursor:pointer;font-weight:600">Or paste text from an email</summary><div style="display:grid;gap:8px;margin-top:8px"><textarea id="pText" rows="6" placeholder="Paste the booking or itinerary text here" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--surface2);font-size:15px"></textarea><div class="row"><button type="button" class="btn" data-pdf="paste">Read text</button></div></div></details>'
        + '<div id="sheetErr" class="err" role="alert"></div>' + aiSettingsHtml() + '</div>',
      pdfStart: { tripId: t && t.id }
    });
  }
  function chooseFile() {
    let fi = document.getElementById('pdfIn');
    if (!fi) { fi = document.createElement('input'); fi.type = 'file'; fi.id = 'pdfIn'; fi.accept = 'application/pdf,.pdf'; fi.hidden = true; document.body.appendChild(fi); }
    fi.value = ''; fi.onchange = () => { const f = fi.files[0]; if (f) readFile(f); };
    fi.click();
  }
  function busy(msg) { const b = $('#sheetBody'); if (b) b.innerHTML = '<div class="loading">' + esc(msg) + '</div>'; }
  function ctxFor() { const id = sheetCtx && (sheetCtx.pdfStart || sheetCtx.pdf || {}).tripId; const t = id ? state.trips.find(x => x.id === id) : null; return { trip: t, year: t ? +t.start.slice(0, 4) : new Date().getFullYear(), currency: t ? t.currency : 'SGD' }; }
  async function readFile(f) {
    const ctx = ctxFor();
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return sheetErr('That is not a PDF. Choose a .pdf file.');
    if (f.size > 30 * 1024 * 1024) return sheetErr('That PDF is larger than 30 MB. Choose a smaller file.');
    busy('Reading ' + f.name + '…');
    try {
      const buf = await f.arrayBuffer(); let text = '', pages = 0, b64 = '';
      try { const r = await pdfToText(buf.slice(0)); text = r.text; pages = r.pages; }
      catch (e) { if (/password/i.test(String(e && (e.name || e.message)))) return fail(ctx, 'This PDF is password protected. Open it, save an unlocked copy, and import that.'); if (!apiKey()) return fail(ctx, 'This file could not be opened as a PDF. ' + (navigator.onLine === false ? 'You appear to be offline; the PDF reader loads from the internet the first time.' : 'It may be damaged.')); }
      if (apiKey()) { const bytes = new Uint8Array(buf); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); b64 = btoa(s); }
      await process({ text, b64, name: f.name, pages }, ctx);
    } catch (e) { console.error(e); fail(ctx, 'Something went wrong reading the file. Try again.'); }
  }
  function fail(ctx, msg) { startSheet(ctx.trip); setTimeout(() => sheetErr(msg), 0); }
  async function process(src, ctx) {
    const scanned = !src.b64 && src.text.replace(/\s/g, '').length < 40;
    const ai = !!((await claudeInArtifact()) && src.text) || !!apiKey();
    if (scanned && !apiKey()) return fail(ctx, 'This PDF has no readable text, so it is probably a scan or photo. Turn on reading by Claude below to read scanned pages, or paste the text instead.');
    busy(ai ? 'Claude is reading ' + src.name + '…' : 'Finding stops, bookings and costs…');
    let R = null, by = 'basic';
    if (ai) {
      try { const r = await claudeRead(src, ctx); if (r) { R = clean(r.data, ctx); by = 'Claude'; } }
      catch (e) { console.warn(e); toast(e.code === 'bad_key' ? 'Your Claude API key was rejected. Using basic reading.' : e.code === 'timeout' ? 'Claude took too long to answer. Using basic reading.' : e.code === 'not_granted' ? 'Claude was not allowed to read it. Using basic reading.' : 'Claude could not read it this time. Using basic reading.'); }
    }
    const count = X => X.stops.length + X.bookings.length + X.expenses.length;
    if (R && !count(R) && src.text) { const B = clean(basicRead(src.text, ctx), ctx); if (count(B)) { R = B; by = 'basic'; toast('Claude found nothing to add, so basic reading was used.'); } }
    if (!R) R = clean(basicRead(src.text || '', ctx), ctx);
    const target = ctx.trip ? ctx.trip.currency : (R.trip.currency || 'SGD');
    const conv = await convertTo(R, target);
    review(R, { name: src.name, pages: src.pages, by, convNote: conv.note }, ctx.trip);
  }

  /* ---------- buttons on existing screens ---------- */
  const BTN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M12 18v-6M9 15l3 3 3-3"/></svg>';
  function addBtn(container, cls, label) { if (!container || container.querySelector('[data-pdf="open"]')) return; container.insertAdjacentHTML('beforeend', '<button class="btn ' + cls + '" data-pdf="open">' + BTN + label + '</button>'); }
  function decorate() {
    if (view.name === 'home') { const h = $('.home-head'); if (h) { if (!$('.home-head .home-acts')) { const b = h.querySelector('[data-act="new-trip"]'); if (b) { const w = document.createElement('div'); w.className = 'row home-acts'; b.replaceWith(w); w.appendChild(b); } } addBtn($('.home-head .home-acts'), '', 'Import PDF'); } addBtn($('.hero-empty'), '', 'Start from a PDF'); return; }
    if (view.tab === 'plan') addBtn($('.plan-list > .spread .row'), 'sm', 'Import PDF');
    if (view.tab === 'overview') { const ics = $('[data-act="ics"]'); if (ics) addBtn(ics.parentElement, 'sm', 'Import PDF'); }
    if (view.tab === 'bookings') { const b = $('[data-act="bk-add"]'); if (b) addBtn(b.parentElement, '', 'Import PDF'); }
    if (view.tab === 'money') { const b = $('[data-act="ex-add"]'); if (b) addBtn(b.parentElement, '', 'Import PDF'); }
  }
  const baseRender = render;
  render = function () { baseRender(); try { decorate(); } catch (e) { console.error(e); } };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pdf]'); if (!b) return;
    const a = b.dataset.pdf; e.preventDefault();
    if (a === 'open') startSheet(view.name === 'trip' ? trip() : null);
    else if (a === 'pick' || a === 'again') { if (a === 'again') startSheet(ctxFor().trip); chooseFile(); }
    else if (a === 'paste') { const txt = ($('#pText') || {}).value || ''; if (txt.trim().length < 20) return sheetErr('Paste more of the text first.'); const ctx = ctxFor(); process({ text: txt, name: 'pasted text', pages: 0 }, ctx); }
    else if (a === 'apply') applyImport();
    else if (a === 'toggle') { const boxes = $$('[data-pk="' + b.dataset.kind + '"]'), on = boxes.some(x => !x.checked); boxes.forEach(x => { x.checked = on; }); b.textContent = on ? 'Select none' : 'Select all'; }
    else if (a === 'savekey') { const v = ($('#pKey') || {}).value || ''; if (v.startsWith('••')) return; if (!/^sk-ant-/.test(v.trim())) return toast('That does not look like an Anthropic API key. It starts with sk-ant-.'); try { localStorage.setItem(AIKEY, v.trim()); toast('Reading by Claude is on.'); } catch (er) { toast('This browser blocked saving the key.'); } const d = b.closest('details'); if (d) d.outerHTML = aiSettingsHtml(); }
    else if (a === 'delkey') { try { localStorage.removeItem(AIKEY); } catch (er) { /* ignore */ } toast('Key removed. Basic reading will be used.'); const d = b.closest('details'); if (d) d.outerHTML = aiSettingsHtml(); }
  });

  window.WayfarerImport = { basicRead, clean, findDates, findAmount, findTime, parseNum, review, convertTo, claudeInArtifact, apiKey, withTimeout, parseJSON, aiSettingsHtml, MODEL };
})();
