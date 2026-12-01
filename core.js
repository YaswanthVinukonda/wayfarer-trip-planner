'use strict';
/* Wayfarer — a standalone trip planner. All data lives in this browser (localStorage). */

const KEY = 'wayfarer.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
const enc = encodeURIComponent;
const clone = o => JSON.parse(JSON.stringify(o));

const DAY_COLORS = ['#1f5eff', '#ff6a3d', '#0f9d6b', '#9b5cff', '#e0a800', '#e6407a', '#00a3c4', '#6b7a8f'];
const KINDS = ['Sight', 'Food', 'Activity', 'Shopping', 'Nightlife', 'Transport', 'Rest', 'Other'];
const BK_TYPES = ['Flight', 'Stay', 'Train or bus', 'Car', 'Tour or ticket', 'Other'];
const CATS = ['Stay', 'Food', 'Transport', 'Activities', 'Shopping', 'Other'];
const CURS = ['SGD', 'USD', 'EUR', 'GBP', 'INR', 'AED', 'JPY', 'VND', 'THB', 'AUD', 'MYR', 'IDR', 'KRW', 'CNY', 'HKD', 'CHF', 'CAD', 'NZD', 'PHP'];
const PACK_SETS = {
  'Essentials': [['Documents', 'Passport'], ['Documents', 'Visa or e-visa printout'], ['Documents', 'Travel insurance details'], ['Money', 'Cards and some local cash'], ['Tech', 'Phone and charger'], ['Tech', 'Power adapter'], ['Tech', 'Power bank'], ['Health', 'Daily medication'], ['Toiletries', 'Toothbrush and toothpaste']],
  'Hot weather': [['Clothing', 'Light breathable tops'], ['Clothing', 'Shorts'], ['Health', 'Sunscreen'], ['Accessories', 'Sunglasses'], ['Accessories', 'Hat or cap'], ['Accessories', 'Refillable water bottle']],
  'Beach': [['Clothing', 'Swimwear'], ['Accessories', 'Quick-dry towel'], ['Clothing', 'Sandals'], ['Accessories', 'Dry bag']],
  'City walking': [['Clothing', 'Comfortable walking shoes'], ['Accessories', 'Day bag'], ['Clothing', 'One smart outfit']],
  'Cold weather': [['Clothing', 'Warm jacket'], ['Clothing', 'Thermal layers'], ['Clothing', 'Gloves and beanie'], ['Clothing', 'Warm socks']],
  'Rainy season': [['Clothing', 'Light rain jacket'], ['Accessories', 'Compact umbrella'], ['Health', 'Insect repellent']],
  'Desert': [['Clothing', 'Long light sleeves'], ['Accessories', 'Scarf for sun and sand'], ['Health', 'Lip balm and moisturiser']]
};
const MOODS = ['Great', 'Good', 'Okay', 'Tough'];

/* ---------------- state ---------------- */
let state = { trips: [], theme: 'auto' };
let view = { name: 'home' };
let ui = { mapDay: 'all', moneyTab: 'summary', discover: null, discoverFor: null, wx: {}, fx: null };
let map = null, sortables = [];

function load() {
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && Array.isArray(j.trips)) state = Object.assign(state, j); } catch (e) { /* first run */ }
  state.trips.forEach(normalize);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { toast('This browser is out of storage. Export a backup, then remove uploaded cover photos.'); return false; }
}
function normalize(t) {
  ['travelers', 'items', 'bookings', 'expenses', 'settlements', 'packing', 'journal'].forEach(k => { if (!Array.isArray(t[k])) t[k] = []; });
  if (!t.travelers.length) t.travelers = [{ id: 'me', name: 'Me' }];
  t.currency = t.currency || 'USD'; t.budget = +t.budget || 0; t.dest = t.dest || {};
  return t;
}
const trip = () => state.trips.find(t => t.id === view.id);

/* ---------------- dates, money, distance ---------------- */
const pd = s => { const p = String(s).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); };
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const nowHM = () => new Date().toTimeString().slice(0, 5);
const dayDiff = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
function tripDays(t) { const r = []; if (!t.start || !t.end) return r; for (let x = pd(t.start); x <= pd(t.end) && r.length < 90; x += 864e5) r.push(iso(x)); return r; }
function fdate(s, o) { if (!s) return ''; return new Date(pd(s)).toLocaleDateString(undefined, Object.assign({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }, o || {})); }
function frange(t) { if (!t.start) return 'Dates not set'; const sameY = t.start.slice(0, 4) === (t.end || '').slice(0, 4); return fdate(t.start, { weekday: undefined, year: sameY ? undefined : 'numeric' }) + ' – ' + fdate(t.end, { weekday: undefined, year: 'numeric' }); }
function money(n, c) { n = +n || 0; try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: c || 'USD', maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 }).format(n); } catch (e) { return (c || '') + ' ' + n.toFixed(2); } }
function km(a, b) { const R = 6371, r = x => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lon - a.lon); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
const hasLL = p => p && isFinite(p.lat) && isFinite(p.lon) && p.lat !== null && p.lon !== null;
function hopText(d) { const road = d * 1.3; const walk = road / 4.8 * 60, drive = road / 28 * 60 + 4; const f = m => m < 60 ? Math.round(m) + ' min' : (m / 60).toFixed(1).replace('.0', '') + ' h'; return (d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1) + ' km') + ' · ' + (road < 2.5 ? f(walk) + ' walk' : f(drive) + ' by car'); }
function status(t) {
  const td = today();
  if (!t.start) return { label: 'No dates', kind: 'plain' };
  if (td < t.start) { const n = dayDiff(td, t.start); return { label: n === 1 ? 'Tomorrow' : 'In ' + n + ' days', kind: 'accent', n }; }
  if (td > t.end) return { label: 'Completed', kind: 'plain', past: true };
  return { label: 'Day ' + (dayDiff(t.start, td) + 1) + ' of ' + (dayDiff(t.start, t.end) + 1), kind: 'signal', live: true };
}
const gmaps = p => 'https://www.google.com/maps/search/?api=1&query=' + (hasLL(p) ? p.lat + ',' + p.lon : enc(p.name || ''));
const gdir = (a, b) => 'https://www.google.com/maps/dir/?api=1&origin=' + a.lat + ',' + a.lon + '&destination=' + b.lat + ',' + b.lon;

/* ---------------- money logic (splits and settle-up) ---------------- */
function shareMap(x, t) {
  const sh = x.shares || {}, ids = Object.keys(sh).filter(k => +sh[k] > 0 && t.travelers.some(p => p.id === k)), m = {};
  if (x.split === 'exact') ids.forEach(k => { m[k] = +sh[k]; });
  else { const w = sum(ids, k => sh[k]); ids.forEach(k => { m[k] = w ? (+x.amount) * sh[k] / w : 0; }); }
  return m;
}
function ledger(t) {
  const paid = {}, owes = {}; t.travelers.forEach(p => { paid[p.id] = 0; owes[p.id] = 0; });
  t.expenses.forEach(x => { if (paid[x.paidBy] !== undefined) paid[x.paidBy] += +x.amount; const m = shareMap(x, t); for (const k in m) owes[k] += m[k]; });
  const bal = {}; t.travelers.forEach(p => { bal[p.id] = paid[p.id] - owes[p.id]; });
  t.settlements.forEach(s => { if (bal[s.from] !== undefined) bal[s.from] += +s.amount; if (bal[s.to] !== undefined) bal[s.to] -= +s.amount; });
  return { paid, owes, bal };
}
function settleUp(t) {
  const { bal } = ledger(t), debt = [], cred = [];
  for (const k in bal) { const v = Math.round(bal[k] * 100) / 100; if (v > 0.009) cred.push([k, v]); else if (v < -0.009) debt.push([k, -v]); }
  debt.sort((a, b) => b[1] - a[1]); cred.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < debt.length && j < cred.length) { const a = Math.min(debt[i][1], cred[j][1]); out.push({ from: debt[i][0], to: cred[j][0], amount: Math.round(a * 100) / 100 }); debt[i][1] -= a; cred[j][1] -= a; if (debt[i][1] < 0.01) i++; if (cred[j][1] < 0.01) j++; }
  return out;
}
const who = (t, id) => (t.travelers.find(p => p.id === id) || { name: 'Someone' }).name;
const whoColor = (t, id) => DAY_COLORS[Math.max(0, t.travelers.findIndex(p => p.id === id)) % DAY_COLORS.length];
function totals(t) { const bookings = sum(t.bookings, b => b.cost), activities = sum(t.items, i => i.cost), spent = sum(t.expenses, x => x.amount); return { bookings, activities, planned: bookings + activities, spent }; }

/* ---------------- web services (free, no keys) ---------------- */
async function getJSON(url, ms = 12000) {
  const c = new AbortController(), tm = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal, headers: { 'Accept': 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(tm); }
}
async function geocode(q, near) {
  let url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=en&q=' + enc(q);
  if (near && hasLL(near)) { const d = 0.6; url += '&viewbox=' + (near.lon - d) + ',' + (near.lat + d) + ',' + (near.lon + d) + ',' + (near.lat - d); }
  const r = await getJSON(url);
  return r.map(x => ({ name: x.name || x.display_name.split(',')[0], label: x.display_name, lat: +x.lat, lon: +x.lon, country: (x.address && x.address.country) || '', cc: ((x.address && x.address.country_code) || '').toUpperCase(), kind: x.addresstype || x.type }));
}
const BAD_IMG = /flag|map|locator|location|coat[_ ]of[_ ]arms|emblem|seal|logo|icon|symbol|banner|\.svg|\.gif|diagram|chart|montage|collage/i;
function stripTags(h) { const d = document.createElement('div'); d.innerHTML = h || ''; return (d.textContent || '').trim(); }
async function wikiLead(title) {
  const j = await getJSON('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages|info&inprop=url&piprop=thumbnail|name&pithumbsize=1800&titles=' + enc(title));
  const p = Object.values((j.query && j.query.pages) || {})[0];
  if (!p || p.missing !== undefined || !p.thumbnail) return null;
  if (BAD_IMG.test(p.pageimage || '') || BAD_IMG.test(p.thumbnail.source)) return null;
  if (p.thumbnail.width < p.thumbnail.height * 1.05) return null;
  return { url: p.thumbnail.source, credit: 'Wikipedia: ' + p.title, link: p.fullurl };
}
async function commonsSearch(q, limit = 12) {
  const j = await getJSON('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=' + limit + '&gsrsearch=' + enc(q + ' filetype:bitmap') + '&prop=imageinfo&iiprop=url|size|extmetadata&iiextmetadatafilter=Artist|LicenseShortName&iiurlwidth=1800');
  const pages = Object.values((j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  return pages.map(p => {
    const ii = (p.imageinfo || [])[0]; if (!ii) return null;
    if (BAD_IMG.test(p.title) || ii.width < 1000 || ii.width < ii.height * 1.2) return null;
    const md = ii.extmetadata || {}, artist = stripTags(md.Artist && md.Artist.value).slice(0, 60), lic = md.LicenseShortName ? md.LicenseShortName.value : '';
    return { url: ii.thumburl || ii.url, credit: [artist, lic].filter(Boolean).join(' · ') || 'Wikimedia Commons', link: ii.descriptionurl || ('https://commons.wikimedia.org/wiki/' + enc(p.title)) };
  }).filter(Boolean);
}
async function autoCover(dest) {
  const name = dest.name || '', country = dest.country || '';
  const tries = [];
  if (name) tries.push('Tourism in ' + name);
  if (country && country !== name) tries.push('Tourism in ' + country);
  if (name) tries.push(name);
  let reached = false;
  for (const tt of tries) { try { const r = await wikiLead(tt); reached = true; if (r) return r; } catch (e) { /* try next */ } }
  try { const r = await commonsSearch(name + ' skyline landmark', 6); reached = true; if (r[0]) return r[0]; } catch (e) { /* none */ }
  if (!reached) throw new Error('offline');
  return null;
}
async function coverChoices(dest) {
  const name = dest.name || dest.label || '';
  const qs = [name + ' skyline', name + ' landmark', name + ' landscape', name + ' panorama'];
  const seen = new Set(), out = [];
  const res = await Promise.allSettled([autoCover(dest).then(x => x ? [x] : [])].concat(qs.map(q => commonsSearch(q, 10))));
  res.forEach(r => { if (r.status === 'fulfilled') r.value.forEach(x => { if (!seen.has(x.url)) { seen.add(x.url); out.push(x); } }); });
  if (!out.length && res.slice(1).every(r => r.status === 'rejected')) throw new Error('offline');
  return out.slice(0, 24);
}
async function nearbyPlaces(ll) {
  const j = await getJSON('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch&ggscoord=' + ll.lat + '|' + ll.lon + '&ggsradius=10000&ggslimit=50&prop=coordinates|pageimages|description|info&inprop=url&piprop=thumbnail&pithumbsize=240');
  return Object.values((j.query && j.query.pages) || {}).filter(p => p.coordinates && p.coordinates[0]).map(p => ({
    title: p.title, desc: p.description || '', thumb: p.thumbnail ? p.thumbnail.source : '', link: p.fullurl,
    lat: p.coordinates[0].lat, lon: p.coordinates[0].lon, dist: km(ll, { lat: p.coordinates[0].lat, lon: p.coordinates[0].lon })
  })).sort((a, b) => (b.thumb ? 1 : 0) - (a.thumb ? 1 : 0) || a.dist - b.dist);
}
const WMO = c => c === 0 ? 'Clear' : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : 'Storms';
async function weatherFor(t) {
  if (!hasLL(t.dest) || !t.start) return null;
  const key = t.id + t.start + t.end + t.dest.lat;
  if (ui.wx[key]) return ui.wx[key];
  const td = today(), horizon = iso(pd(td) + 15 * 864e5);
  let out;
  if (t.end >= td && t.start <= horizon) {
    const s = t.start < td ? td : t.start, e = t.end > horizon ? horizon : t.end;
    const j = await getJSON('https://api.open-meteo.com/v1/forecast?latitude=' + t.dest.lat + '&longitude=' + t.dest.lon + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&start_date=' + s + '&end_date=' + e);
    out = { kind: 'forecast', days: j.daily.time.map((d, i) => ({ date: d, code: j.daily.weather_code[i], hi: j.daily.temperature_2m_max[i], lo: j.daily.temperature_2m_min[i], rain: j.daily.precipitation_probability_max[i] })) };
  } else {
    const actual = t.end < iso(pd(td) - 6 * 864e5);
    const shift = s => { if (actual) return s; const y = +s.slice(0, 4) - (s > td ? Math.ceil((pd(s) - pd(td)) / 3.156e10) : 1); return y + s.slice(4); };
    const days = tripDays(t).slice(0, 31); if (!days.length) return null;
    const s = shift(days[0]), e = shift(days[days.length - 1]);
    if (s.slice(5) === '02-29' || e.slice(5) === '02-29') return null;
    const j = await getJSON('https://archive-api.open-meteo.com/v1/archive?latitude=' + t.dest.lat + '&longitude=' + t.dest.lon + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&start_date=' + s + '&end_date=' + e);
    out = { kind: actual ? 'actual' : 'typical', year: s.slice(0, 4), days: j.daily.time.map((d, i) => ({ date: days[i] || d, code: j.daily.weather_code[i], hi: j.daily.temperature_2m_max[i], lo: j.daily.temperature_2m_min[i], mm: j.daily.precipitation_sum[i] })) };
  }
  ui.wx[key] = out; return out;
}
async function rates(base) {
  if (ui.fx && ui.fx.base === base && Date.now() - ui.fx.at < 36e5) return ui.fx;
  const j = await getJSON('https://open.er-api.com/v6/latest/' + enc(base));
  if (j.result !== 'success') throw new Error('rates');
  ui.fx = { base, at: Date.now(), rates: j.rates, updated: j.time_last_update_utc }; return ui.fx;
}

/* ---------------- icons ---------------- */
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 18l-6-6 6-6"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pin: '<path d="M12 21s-7-6.3-7-12a7 7 0 0114 0c0 5.7-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>', route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 000-6H9a3 3 0 010-6h6.5"/>',
  plane: '<path d="M3 13l7-2 4-7 2 1-2 7 6 2v2l-7-1-3 5H8l1-5-6-1z"/>', bed: '<path d="M3 18V7M3 13h18v5M21 13a4 4 0 00-4-4h-6v4"/><circle cx="7" cy="11" r="2"/>', train: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/>',
  car: '<path d="M5 16h14l-1.5-6h-11zM5 16v3M19 16v3"/><circle cx="8" cy="16" r="1.5"/><circle cx="16" cy="16" r="1.5"/>', ticket: '<path d="M4 8a2 2 0 002-2h12a2 2 0 002 2v2a2 2 0 000 4v2a2 2 0 00-2 2H6a2 2 0 00-2-2v-2a2 2 0 000-4z"/>',
  dot: '<circle cx="12" cy="12" r="4"/>', image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', moon: '<path d="M20 15A8 8 0 019 4a8 8 0 1011 11z"/>', auto: '<path d="M12 4a8 8 0 100 16 8 8 0 000-16z"/><path d="M12 4a8 8 0 010 16z" fill="currentColor"/>',
  check: '<path d="M5 12l5 5 9-10"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'
};
const ic = n => '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[n] + '</svg>';
const GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="3" r="1.4"/><circle cx="11" cy="3" r="1.4"/><circle cx="5" cy="8" r="1.4"/><circle cx="11" cy="8" r="1.4"/><circle cx="5" cy="13" r="1.4"/><circle cx="11" cy="13" r="1.4"/></svg>';
const bkIcon = ty => ic({ 'Flight': 'plane', 'Stay': 'bed', 'Train or bus': 'train', 'Car': 'car', 'Tour or ticket': 'ticket' }[ty] || 'dot');

/* ---------------- toast, sheet ---------------- */
let toastT;
function toast(msg, undo) {
  const el = $('#toast'); el.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button" id="undo">Undo</button>' : ''); el.hidden = false;
  if (undo) $('#undo').onclick = () => { undo(); el.hidden = true; };
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, undo ? 7000 : 4000);
}
let sheetCtx = null;
function openSheet(o) {
  sheetCtx = o; const s = $('#sheet');
  s.innerHTML = '<div class="sheet' + (o.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="sheetTitle"><div class="sheet-h"><h2 id="sheetTitle">' + esc(o.title) + '</h2><button class="btn sm ghost" type="button" data-sheet="close">Close</button></div><div id="sheetBody">' + o.body + '</div></div>';
  s.hidden = false; document.body.style.overflow = 'hidden';
  const f = $('#sheetBody form'); if (f) f.addEventListener('submit', e => { e.preventDefault(); if (o.submit) o.submit(new FormData(f), f); });
  if (o.mount) o.mount($('#sheetBody'));
  const first = $('#sheetBody input:not([type=hidden]):not([type=checkbox]),#sheetBody select,#sheetBody textarea'); if (first && !o.noFocus) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
}
function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; sheetCtx = null; document.body.style.overflow = ''; }
const sheetErr = m => { const e = $('#sheetErr'); if (e) e.textContent = m; };
const fld = (label, inner) => '<label class="f">' + esc(label) + inner + '</label>';
const inp = (name, val, attrs) => '<input name="' + name + '" id="f-' + name + '" value="' + esc(val == null ? '' : val) + '" ' + (attrs || '') + '>';
const sel = (name, opts, val) => '<select name="' + name + '" id="f-' + name + '">' + opts.map(o => { const v = typeof o === 'object' ? o.v : o, l = typeof o === 'object' ? o.l : o; return '<option value="' + esc(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>';
const formEnd = (cta, extra) => '<div id="sheetErr" class="err" role="alert"></div><div class="row"><button class="btn primary" type="submit">' + esc(cta) + '</button>' + (extra || '') + '</div>';

/* ---------------- mutations with undo ---------------- */
function change(fn, undoMsg) {
  const t = trip(); if (!t) return;
  const before = undoMsg ? clone(t) : null;
  fn(t); save(); render();
  if (undoMsg) toast(undoMsg, () => { const i = state.trips.findIndex(x => x.id === before.id); if (i >= 0) state.trips[i] = normalize(before); save(); render(); });
}

/* ---------------- routing ---------------- */
const TABS = [['overview', 'Overview'], ['plan', 'Itinerary'], ['map', 'Map'], ['discover', 'Discover'], ['bookings', 'Bookings'], ['money', 'Budget'], ['packing', 'Packing'], ['journal', 'Journal']];
function route() {
  const h = location.hash.replace(/^#\/?/, '').split('/');
  if (h[0] === 'trip' && state.trips.some(t => t.id === h[1])) view = { name: 'trip', id: h[1], tab: TABS.some(x => x[0] === h[2]) ? h[2] : 'overview' };
  else view = { name: 'home' };
  render(); window.scrollTo(0, 0);
}
const go = h => { if (location.hash === h) route(); else location.hash = h; };

/* ---------------- render ---------------- */
function render() {
  teardown();
  const app = $('#app');
  if (view.name === 'home') { document.title = 'Wayfarer'; app.innerHTML = renderHome(); return; }
  const t = trip(); if (!t) { go('#/'); return; }
  document.title = t.name + ' · Wayfarer';
  app.innerHTML = renderTripHead(t) + '<div id="panel" style="display:flex;flex-direction:column;gap:16px">' + ({ overview: pOverview, plan: pPlan, map: pMap, discover: pDiscover, bookings: pBookings, money: pMoney, packing: pPacking, journal: pJournal }[view.tab])(t) + '</div>';
  mount(t);
}
function teardown() { sortables.forEach(s => { try { s.destroy(); } catch (e) { /* gone */ } }); sortables = []; if (map) { try { map.remove(); } catch (e) { /* gone */ } map = null; } }
function mount(t) {
  if (view.tab === 'plan') { initSortable(t); initMap(t, 'planMap', true); }
  if (view.tab === 'map') initMap(t, 'fullMap', false);
  if (view.tab === 'overview' || view.tab === 'plan') loadWeather(t);
  if (view.tab === 'discover') loadDiscover(t);
  if (view.tab === 'money' && ui.moneyTab === 'summary') loadFx(t);
}

function coverStyle(t) { return t.cover && t.cover.url ? "background-image:url('" + esc(t.cover.url).replace(/'/g, '%27') + "')" : ''; }
function renderHome() {
  const trips = state.trips.slice().sort((a, b) => { const sa = status(a), sb = status(b); return (sa.past ? 1 : 0) - (sb.past ? 1 : 0) || String(sa.past ? b.start : a.start).localeCompare(String(sa.past ? a.start : b.start)); });
  if (!trips.length) return '<section class="card hero-empty"><h2>Where to next?</h2><p class="muted" style="margin:0;max-width:60ch">Create a trip and Wayfarer finds a photo of the place, lays out every day, and maps your stops. Everything is saved in this browser.</p><button class="btn primary" data-act="new-trip">' + ic('plus') + 'Plan a trip</button><div class="feat"><div><b>Day-by-day plan</b>Drag stops between days, see travel time between them.</div><div><b>Live map</b>Every stop pinned and coloured by day.</div><div><b>Discover nearby</b>Landmarks around your destination, one tap to save.</div><div><b>Split costs</b>Track bookings and expenses, settle up in the fewest payments.</div></div></section>';
  return '<div class="home-head"><div><h1>Your trips</h1><div class="muted">' + trips.length + ' trip' + (trips.length > 1 ? 's' : '') + ' saved on this device</div></div><button class="btn primary" data-act="new-trip">' + ic('plus') + 'New trip</button></div><div class="grid">' + trips.map(t => {
    const s = status(t);
    return '<a class="tripcard" href="#/trip/' + esc(t.id) + '/' + (s.live ? 'plan' : 'overview') + '"><div class="cov' + (t.cover && t.cover.url ? '' : ' ph') + '" style="' + coverStyle(t) + '">' + (t.cover && t.cover.url ? '' : esc((t.name || '?').slice(0, 2).toUpperCase())) + '<span class="pill">' + esc(s.label) + '</span></div><div class="body"><h3>' + esc(t.name) + '</h3><div class="muted small">' + esc(t.dest.name || '') + (t.dest.country && t.dest.country !== t.dest.name ? ', ' + esc(t.dest.country) : '') + '</div><div class="small">' + esc(frange(t)) + ' · ' + t.items.filter(i => i.day).length + ' stops · ' + t.travelers.length + ' traveller' + (t.travelers.length > 1 ? 's' : '') + '</div></div></a>';
  }).join('') + '</div>';
}
function renderTripHead(t) {
  const s = status(t), n = tripDays(t).length, tot = totals(t);
  const counts = { plan: t.items.filter(i => i.day).length, bookings: t.bookings.length, money: t.expenses.length, packing: t.packing.length ? t.packing.filter(p => p.done).length + '/' + t.packing.length : '', journal: t.journal.filter(j => j.text).length || '' };
  return '<a class="btn sm ghost back" href="#/">' + ic('back') + 'All trips</a>'
    + '<section class="hero" style="' + coverStyle(t) + '"><div class="hero-tools"><button class="btn sm" data-act="cover">' + ic('image') + 'Cover</button><button class="btn sm" data-act="edit-trip">' + ic('edit') + 'Edit</button></div><div class="hero-in"><div class="meta"><span class="pill">' + esc(s.label) + '</span></div><h1>' + esc(t.name) + '</h1><div class="meta facts"><span>' + esc(frange(t)) + '</span><span>' + n + ' days</span><span>' + t.travelers.length + ' traveller' + (t.travelers.length > 1 ? 's' : '') + '</span>' + (tot.planned ? '<span class="mono">' + money(tot.planned, t.currency) + ' planned</span>' : '') + '</div></div>'
    + (t.cover && t.cover.credit ? '<div class="credit">Photo: ' + (t.cover.link ? '<a href="' + esc(t.cover.link) + '" target="_blank" rel="noopener">' + esc(t.cover.credit) + '</a>' : esc(t.cover.credit)) + '</div>' : '') + '</section>'
    + '<nav class="tabs" role="tablist" aria-label="Trip sections">' + TABS.map(([k, l]) => '<button class="tab" role="tab" aria-selected="' + (view.tab === k) + '" data-act="tab" data-tab="' + k + '">' + l + (counts[k] ? '<span class="n">' + counts[k] + '</span>' : '') + '</button>').join('') + '</nav>';
}

/* ---------- overview ---------- */
function nextUp(t) {
  const td = today(), hm = nowHM();
  const all = []; tripDays(t).forEach(d => dayItems(t, d).forEach(i => all.push(i)));
  return all.find(i => !i.done && (i.day > td || (i.day === td && (!i.time || i.time >= hm)))) || null;
}
function pOverview(t) {
  const days = tripDays(t), tot = totals(t), s = status(t);
  const planned = days.filter(d => t.items.some(i => i.day === d)).length, paid = t.bookings.filter(b => b.paid).length, packed = t.packing.filter(p => p.done).length;
  const nu = nextUp(t);
  const ready = [
    ['Days with a plan', planned, days.length, 'plan', planned + ' of ' + days.length],
    ['Bookings paid', paid, t.bookings.length, 'bookings', t.bookings.length ? paid + ' of ' + t.bookings.length : 'None yet'],
    ['Packed', packed, t.packing.length, 'packing', t.packing.length ? packed + ' of ' + t.packing.length : 'No list yet'],
    ['Budget used', Math.max(tot.planned, tot.spent), t.budget, 'money', t.budget ? money(Math.max(tot.planned, tot.spent), t.currency) + ' of ' + money(t.budget, t.currency) : 'No budget set']
  ];
  return '<div class="grid">'
    + '<section class="card"><div class="spread"><h2>' + (s.live ? 'Today' : s.past ? 'Trip complete' : 'Coming up') + '</h2><span class="pill ' + (s.kind === 'signal' ? 'signal' : s.kind === 'plain' ? 'plain' : '') + '">' + esc(s.label) + '</span></div>'
    + (nu ? '<div class="line"><div class="l"><b>' + (nu.time ? '<span class="mono" style="color:var(--accent)">' + esc(nu.time) + '</span> ' : '') + esc(nu.title) + '</b><span>' + esc(fdate(nu.day)) + (nu.place && nu.place.name ? ' · ' + esc(nu.place.name) : '') + '</span></div>' + (nu.place && (nu.place.name || hasLL(nu.place)) ? '<a class="btn sm" target="_blank" rel="noopener" href="' + gmaps(nu.place) + '">' + ic('pin') + 'Directions</a>' : '') + '</div>' : '<div class="empty">' + (s.past ? 'All done. Write up the highlights in Journal.' : 'Nothing planned yet. Add stops in Itinerary, or browse Discover for ideas.') + '</div>')
    + '<div class="row"><button class="btn sm" data-act="tab" data-tab="plan">Open itinerary</button>' + (s.past ? '<button class="btn sm" data-act="tab" data-tab="journal">Trip recap</button>' : '') + '</div></section>'
    + '<section class="card"><h2>Readiness</h2>' + ready.map(r => { const p = r[2] ? Math.min(100, Math.round(r[1] / r[2] * 100)) : 0; const over = r[0] === 'Budget used' && t.budget && r[1] > t.budget; return '<div style="display:grid;gap:5px"><div class="spread"><span>' + r[0] + '</span><button class="btn sm ghost" data-act="tab" data-tab="' + r[3] + '">' + esc(r[4]) + '</button></div><div class="bar' + (over ? ' over' : '') + '"><i style="width:' + p + '%"></i></div></div>'; }).join('') + '</section>'
    + '</div>'
    + '<section class="card"><div class="spread"><h2>Weather</h2><span class="muted small" id="wxNote"></span></div><div id="wx" class="wx"><div class="loading">' + (hasLL(t.dest) ? 'Loading weather…' : 'Set a destination to see weather.') + '</div></div></section>'
    + '<section class="card"><div class="spread"><h2>Travellers</h2><button class="btn sm" data-act="trav-add">' + ic('plus') + 'Add</button></div><div class="lines">' + t.travelers.map(p => '<div class="line"><div class="l"><b><span style="color:' + whoColor(t, p.id) + '">●</span> ' + esc(p.name) + '</b></div><div class="row"><button class="btn sm ghost" data-act="trav-edit" data-id="' + esc(p.id) + '">Rename</button>' + (t.travelers.length > 1 ? '<button class="btn sm ghost danger" data-act="trav-del" data-id="' + esc(p.id) + '">Remove</button>' : '') + '</div></div>').join('') + '</div></section>'
    + '<section class="card flat"><div class="spread"><div><h3>Trip tools</h3><div class="muted small">Calendar file works with Google, Apple and Outlook calendars.</div></div><div class="row"><button class="btn sm" data-act="ics">' + ic('cal') + 'Add to calendar</button><button class="btn sm" data-act="export-trip">Export trip</button><button class="btn sm danger" data-act="del-trip">' + ic('trash') + 'Delete trip</button></div></div></section>';
}
async function loadWeather(t) {
  const box = $('#wx'), note = $('#wxNote'); if (!hasLL(t.dest) || !t.start) return;
  try {
    const w = await weatherFor(t); if (!w) { if (box) box.innerHTML = '<div class="muted small">Weather is not available for these dates.</div>'; return; }
    if (note) note.textContent = w.kind === 'forecast' ? 'Forecast · Open-Meteo' : w.kind === 'actual' ? 'Recorded weather · Open-Meteo' : 'Same dates in ' + w.year + ', for a sense of what to expect · Open-Meteo';
    if (box) box.innerHTML = w.days.map(d => '<div class="wxd"><div class="small muted">' + esc(fdate(d.date, { month: undefined })) + '</div><b>' + Math.round(d.hi) + '°</b><div class="small muted mono">' + Math.round(d.lo) + '°</div><div class="ic">' + WMO(d.code) + '</div>' + (d.rain != null ? '<div class="small muted">' + d.rain + '% rain</div>' : d.mm != null ? '<div class="small muted">' + (+d.mm).toFixed(0) + ' mm</div>' : '') + '</div>').join('');
    $$('[data-wx]').forEach(el => { const d = w.days.find(x => x.date === el.dataset.wx); if (d) el.textContent = Math.round(d.hi) + '° ' + WMO(d.code) + (w.kind === 'typical' ? ' (typical)' : ''); });
  } catch (e) { if (box) box.innerHTML = '<div class="muted small">Could not load weather. Check your connection.</div>'; }
}

/* ---------- itinerary ---------- */
function dayItems(t, d) { return t.items.filter(i => i.day === d).sort((a, b) => (a.order || 0) - (b.order || 0)); }
function stayFor(t, d) { return t.bookings.filter(b => b.type === 'Stay' && b.start && b.start <= d && (b.end ? d < b.end : d === b.start)); }
function travelOn(t, d) { return t.bookings.filter(b => b.type !== 'Stay' && b.start === d); }
function itemHtml(t, i) {
  const p = i.place || {};
  return '<div class="item' + (i.done ? ' done' : '') + '" data-id="' + esc(i.id) + '"><span class="grip" title="Drag to move">' + GRIP + '</span><div style="min-width:0"><div class="t">' + (i.time ? '<span class="time">' + esc(i.time) + '</span>' : '') + esc(i.title) + '</div><div class="sub"><span class="kind">' + esc(i.kind || 'Other') + '</span>'
    + (p.name || hasLL(p) ? '<a href="' + gmaps(p) + '" target="_blank" rel="noopener">' + esc(p.name || 'Map') + '</a>' : '') + (+i.cost ? '<span class="mono">' + money(i.cost, t.currency) + '</span>' : '') + (hasLL(p) ? '' : p.name ? '<span title="Not on the map. Edit to pick the exact place.">· not mapped</span>' : '') + '</div>'
    + (i.notes ? '<div class="note">' + esc(i.notes) + '</div>' : '') + '</div><div class="acts"><button class="btn sm ghost" data-act="it-done" data-id="' + esc(i.id) + '" aria-label="' + (i.done ? 'Mark not done' : 'Mark done') + '" title="Done">' + ic('check') + '</button><button class="btn sm ghost" data-act="it-edit" data-id="' + esc(i.id) + '" aria-label="Edit">' + ic('edit') + '</button><button class="btn sm ghost" data-act="it-del" data-id="' + esc(i.id) + '" aria-label="Delete">' + ic('trash') + '</button></div></div>';
}
function listHtml(t, items) {
  let h = '';
  items.forEach((i, k) => {
    h += itemHtml(t, i);
    const n = items[k + 1];
    if (n && hasLL(i.place) && hasLL(n.place)) h += '<div class="hop" data-hop>' + '<a href="' + gdir(i.place, n.place) + '" target="_blank" rel="noopener">' + hopText(km(i.place, n.place)) + '</a></div>';
  });
  return h;
}
function pPlan(t) {
  const days = tripDays(t), td = today(), ideas = t.items.filter(i => !i.day || !days.includes(i.day)).sort((a, b) => (a.order || 0) - (b.order || 0));
  let h = '<div class="plan-wrap"><div class="plan-list">';
  h += '<div class="spread"><div class="muted small">Drag the handle to reorder stops or move them between days.</div><div class="row"><button class="btn sm primary" data-act="it-add" data-day="' + esc(days[0] || '') + '">' + ic('plus') + 'Add stop</button><button class="btn sm" data-act="tab" data-tab="discover">Find places</button></div></div>';
  if (!days.length) h += '<div class="empty">Set trip dates to get a card for every day.</div>';
  days.forEach((d, n) => {
    const items = dayItems(t, d), cost = sum(items, i => i.cost), col = DAY_COLORS[n % DAY_COLORS.length], stays = stayFor(t, d), moves = travelOn(t, d);
    const mapped = items.filter(i => hasLL(i.place)); let dist = 0; for (let k = 1; k < mapped.length; k++) dist += km(mapped[k - 1].place, mapped[k].place);
    const timed = items.filter(i => i.time).map(i => i.time), outOfOrder = timed.some((x, k) => k && x < timed[k - 1]);
    h += '<section class="day" id="day-' + d + '"><div class="day-h"><div class="dn"><span class="day-dot" style="background:' + col + '">' + (n + 1) + '</span><div><h3>' + esc(fdate(d)) + (d === td ? ' <span class="pill signal">Today</span>' : '') + '</h3><div class="day-meta"><span data-wx="' + d + '"></span>' + (items.length ? '<span>' + items.length + ' stop' + (items.length > 1 ? 's' : '') + '</span>' : '') + (dist ? '<span>' + dist.toFixed(1) + ' km</span>' : '') + (cost ? '<span class="mono">' + money(cost, t.currency) + '</span>' : '') + '</div></div></div>'
      + (mapped.length >= 3 ? '<button class="btn sm" data-act="optimize" data-day="' + d + '" title="Reorder stops to cut travel">' + ic('route') + 'Optimise</button>' : '') + '</div>'
      + moves.map(b => '<div class="stay">' + bkIcon(b.type).replace('<svg', '<svg width="15" height="15" style="fill:none;stroke:currentColor;stroke-width:2"') + esc(b.title) + (b.time ? ' · ' + esc(b.time) : '') + (b.from && b.to ? ' · ' + esc(b.from) + ' → ' + esc(b.to) : '') + '</div>').join('')
      + stays.map(b => '<div class="stay">' + ic('bed').replace('<svg', '<svg width="15" height="15" style="fill:none;stroke:currentColor;stroke-width:2"') + 'Staying at ' + esc(b.title) + '</div>').join('')
      + '<div class="list" data-day="' + d + '" data-empty="Nothing planned. Drop a stop here or add one.">' + listHtml(t, items) + '</div>'
      + (outOfOrder ? '<div class="stay" style="color:var(--signal)">Times are out of order. <button class="btn sm ghost" data-act="sort-time" data-day="' + d + '">Sort by time</button></div>' : '')
      + '<div class="day-f"><button class="btn sm ghost" data-act="it-add" data-day="' + d + '">' + ic('plus') + 'Add stop</button></div></section>';
  });
  h += '<section class="day ideas"><div class="day-h"><div class="dn"><span class="day-dot" style="background:var(--signal)">★</span><div><h3>Ideas</h3><div class="day-meta">Saved places without a day yet. Drag one onto a day.</div></div></div></div><div class="list" data-day="" data-empty="Save places from Discover, or add an idea.">' + ideas.map(i => itemHtml(t, i)).join('') + '</div><div class="day-f"><button class="btn sm ghost" data-act="it-add" data-day="">' + ic('plus') + 'Add idea</button></div></section>';
  h += '</div><div class="plan-map"><div id="planMap" class="map" role="region" aria-label="Map of stops"></div></div></div>';
  return h;
}
function initSortable(t) {
  if (!window.Sortable) return;
  $$('.list[data-day]').forEach(el => {
    sortables.push(Sortable.create(el, {
      group: 'stops', handle: '.grip', draggable: '.item', animation: 150, filter: '.hop', forceFallback: true, fallbackTolerance: 4, scroll: true, scrollSensitivity: 80, scrollSpeed: 14, bubbleScroll: true,
      onEnd: () => {
        const tr = trip(); if (!tr) return;
        $$('.list[data-day]').forEach(list => { $$('.item', list).forEach((node, k) => { const it = tr.items.find(x => x.id === node.dataset.id); if (it) { it.day = list.dataset.day; it.order = k; } }); });
        save(); setTimeout(render, 0);
      }
    }));
  });
}
function optimizeDay(t, d) {
  const items = dayItems(t, d), withLL = items.filter(i => hasLL(i.place)), rest = items.filter(i => !hasLL(i.place));
  if (withLL.length < 3) return;
  const route = [withLL.shift()];
  while (withLL.length) { const last = route[route.length - 1].place; let bi = 0, bd = Infinity; withLL.forEach((x, k) => { const dd = km(last, x.place); if (dd < bd) { bd = dd; bi = k; } }); route.push(withLL.splice(bi, 1)[0]); }
  route.concat(rest).forEach((x, k) => { x.order = k; });
}
function routeKm(items) { let d = 0; const m = items.filter(i => hasLL(i.place)); for (let k = 1; k < m.length; k++) d += km(m[k - 1].place, m[k].place); return d; }

/* ---------- map ---------- */
function tileLayer() {
  const dark = document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  return L.tileLayer('https://{s}.basemaps.cartocdn.com/' + (dark ? 'dark_all' : 'rastertiles/voyager') + '/{z}/{x}/{y}{r}.png', { maxZoom: 19, subdomains: 'abcd', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>' });
}
function pinIcon(color, label, idea) { return L.divIcon({ className: '', html: '<div class="pin' + (idea ? ' idea' : '') + '" style="background:' + color + '"><span>' + esc(label) + '</span></div>', iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -26] }); }
function initMap(t, elId, compact) {
  const el = document.getElementById(elId); if (!el || !window.L) { if (el) el.innerHTML = '<div class="loading">The map could not load. Check your connection.</div>'; return; }
  map = L.map(el, { zoomControl: true, scrollWheelZoom: !compact || window.innerWidth >= 1000 });
  tileLayer().addTo(map);
  const days = tripDays(t), pts = [];
  const show = d => ui.mapDay === 'all' || ui.mapDay === d || (ui.mapDay === 'ideas' && !d);
  days.forEach((d, n) => {
    if (!show(d)) return;
    const col = DAY_COLORS[n % DAY_COLORS.length], items = dayItems(t, d).filter(i => hasLL(i.place)), line = [];
    items.forEach((i, k) => {
      const ll = [i.place.lat, i.place.lon]; line.push(ll); pts.push(ll);
      L.marker(ll, { icon: pinIcon(col, (n + 1) + (items.length > 1 ? String.fromCharCode(97 + k) : ''), false), title: i.title }).addTo(map)
        .bindPopup('<b>' + esc(i.title) + '</b><br><span style="color:#5b6878">Day ' + (n + 1) + ' · ' + esc(fdate(d)) + (i.time ? ' · ' + esc(i.time) : '') + '</span><br><a href="' + gmaps(i.place) + '" target="_blank" rel="noopener">Open in Google Maps</a>');
    });
    if (line.length > 1) L.polyline(line, { color: col, weight: 3, opacity: .75, dashArray: '6 6' }).addTo(map);
  });
  if (ui.mapDay === 'all' || ui.mapDay === 'ideas') t.items.filter(i => (!i.day || !days.includes(i.day)) && hasLL(i.place)).forEach(i => { const ll = [i.place.lat, i.place.lon]; pts.push(ll); L.marker(ll, { icon: pinIcon('#fff', '★', true), title: i.title }).addTo(map).bindPopup('<b>' + esc(i.title) + '</b><br><span style="color:#5b6878">Idea, not on a day yet</span>'); });
  t.bookings.filter(b => b.type === 'Stay' && hasLL(b.place)).forEach(b => { const ll = [b.place.lat, b.place.lon]; pts.push(ll); L.marker(ll, { icon: pinIcon('#0f1b2d', 'H', false), title: b.title }).addTo(map).bindPopup('<b>' + esc(b.title) + '</b><br>Stay'); });
  if (pts.length > 1) map.fitBounds(pts, { padding: [36, 36], maxZoom: 15 });
  else if (pts.length === 1) map.setView(pts[0], 14);
  else if (hasLL(t.dest)) map.setView([t.dest.lat, t.dest.lon], 11);
  else map.setView([20, 0], 2);
  setTimeout(() => map && map.invalidateSize(), 120);
}
function pMap(t) {
  const days = tripDays(t);
  const unmapped = t.items.filter(i => !hasLL(i.place)).length;
  return '<div class="chips" role="group" aria-label="Show on map"><button class="chip" data-act="mapday" data-day="all" aria-pressed="' + (ui.mapDay === 'all') + '">All days</button>' + days.map((d, n) => '<button class="chip" data-act="mapday" data-day="' + d + '" aria-pressed="' + (ui.mapDay === d) + '"><span style="color:' + (ui.mapDay === d ? 'inherit' : DAY_COLORS[n % DAY_COLORS.length]) + '">●</span> Day ' + (n + 1) + '</button>').join('') + '<button class="chip" data-act="mapday" data-day="ideas" aria-pressed="' + (ui.mapDay === 'ideas') + '">Ideas</button></div>'
    + '<div class="map-full"><div id="fullMap" class="map" role="region" aria-label="Trip map"></div></div>'
    + (unmapped ? '<div class="muted small">' + unmapped + ' stop' + (unmapped > 1 ? 's are' : ' is') + ' not on the map yet. Edit a stop and search for its place to pin it.</div>' : '');
}

/* ---------- discover ---------- */
function pDiscover(t) {
  return '<section class="card flat"><form id="placeSearch" class="row" style="flex-wrap:nowrap"><label class="f" style="flex:1"><span class="muted small">Search any place in ' + esc(t.dest.name || 'your destination') + '</span><input name="q" placeholder="Restaurant, museum, street, beach…" autocomplete="off"></label><button class="btn primary" style="align-self:flex-end">Search</button></form><div id="searchOut"></div></section>'
    + '<div class="spread"><h2>Landmarks nearby</h2><span class="muted small">From Wikipedia, within 10 km of ' + esc(t.dest.name || 'the destination') + '</span></div><div id="disc" class="places"><div class="loading">' + (hasLL(t.dest) ? 'Finding places…' : 'Edit the trip and pick a destination to see places nearby.') + '</div></div>';
}
function placeCard(t, p, idx, src) {
  const saved = t.items.some(i => i.place && hasLL(i.place) && Math.abs(i.place.lat - p.lat) < 1e-4 && Math.abs(i.place.lon - p.lon) < 1e-4);
  return '<div class="card place"><div class="th" style="' + (p.thumb ? "background-image:url('" + esc(p.thumb).replace(/'/g, '%27') + "')" : '') + '"></div><div style="min-width:0;display:flex;flex-direction:column;gap:4px"><b>' + esc(p.title) + '</b><div class="d">' + esc(p.desc || '') + '</div><div class="small muted">' + (p.dist != null ? p.dist.toFixed(1) + ' km from centre' : '') + (p.link ? ' · <a href="' + esc(p.link) + '" target="_blank" rel="noopener">Read</a>' : '') + '</div><div class="row">'
    + (saved ? '<span class="pill good">Saved</span>' : '<button class="btn sm" data-act="disc-save" data-src="' + src + '" data-i="' + idx + '">' + ic('plus') + 'Save idea</button><button class="btn sm ghost" data-act="disc-day" data-src="' + src + '" data-i="' + idx + '">Add to a day</button>') + '</div></div></div>';
}
async function loadDiscover(t) {
  const box = $('#disc'); if (!box || !hasLL(t.dest)) return;
  try {
    if (ui.discoverFor !== t.dest.lat + ',' + t.dest.lon) { ui.discover = await nearbyPlaces(t.dest); ui.discoverFor = t.dest.lat + ',' + t.dest.lon; }
    const b = $('#disc'); if (!b) return;
    b.innerHTML = ui.discover.length ? ui.discover.map((p, k) => placeCard(t, p, k, 'near')).join('') : '<div class="empty">No landmarks found nearby. Try searching instead.</div>';
  } catch (e) { box.innerHTML = '<div class="empty">Could not reach Wikipedia. Check your connection and open this tab again.</div>'; }
}
