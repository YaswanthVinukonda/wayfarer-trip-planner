
/* ---------- bookings ---------- */
function pBookings(t) {
  const tot = sum(t.bookings, b => b.cost), due = sum(t.bookings.filter(b => !b.paid), b => b.cost);
  const list = t.bookings.slice().sort((a, b) => ((a.start || '9') + (a.time || '')).localeCompare((b.start || '9') + (b.time || '')));
  let h = '<div class="kpis"><div class="kpi"><span>Bookings</span><b>' + t.bookings.length + '</b></div><div class="kpi"><span>Total</span><b>' + money(tot, t.currency) + '</b></div><div class="kpi"><span>Still to pay</span><b class="' + (due ? 'neg' : '') + '">' + money(due, t.currency) + '</b></div></div>'
    + '<div class="row"><button class="btn primary" data-act="bk-add">' + ic('plus') + 'Add booking</button></div>';
  if (!list.length) return h + '<div class="empty">Keep flights, stays, trains and tickets here with their confirmation codes. Stays show on each day of the itinerary.</div>';
  h += list.map(b => {
    const isFlight = b.type === 'Flight' || b.type === 'Train or bus';
    return '<article class="card"><div class="bk"><div class="bk-ic">' + bkIcon(b.type) + '</div><div style="min-width:0"><div class="small muted">' + esc(b.type) + (b.provider ? ' · ' + esc(b.provider) : '') + '</div><h3>' + esc(b.title) + '</h3>'
      + (isFlight && (b.from || b.to) ? '<div class="route">' + esc(b.from || '?') + ' → ' + esc(b.to || '?') + '</div>' : '')
      + '<div class="small">' + (b.start ? esc(fdate(b.start, { year: 'numeric' })) + (b.time ? ' · ' + esc(b.time) : '') : 'No date') + (b.end && b.end !== b.start ? ' – ' + esc(fdate(b.end, { year: 'numeric' })) + (b.type === 'Stay' ? ' · ' + dayDiff(b.start, b.end) + ' night' + (dayDiff(b.start, b.end) === 1 ? '' : 's') : '') : '') + '</div>'
      + (b.place && b.place.name ? '<div class="small"><a href="' + gmaps(b.place) + '" target="_blank" rel="noopener">' + esc(b.place.name) + '</a></div>' : '') + (b.notes ? '<div class="small muted" style="white-space:pre-wrap">' + esc(b.notes) + '</div>' : '') + '</div>'
      + '<div style="text-align:right"><div class="mono">' + money(b.cost, t.currency) + '</div><span class="pill ' + (b.paid ? 'good' : 'signal') + '">' + (b.paid ? 'Paid' : 'To pay') + '</span></div></div>'
      + '<div class="perf spread"><div>' + (b.code ? '<button class="code" data-act="copy" data-text="' + esc(b.code) + '" title="Copy code">' + esc(b.code) + '</button>' : '<span class="muted small">No confirmation code</span>') + '</div><div class="row"><button class="btn sm ghost" data-act="bk-paid" data-id="' + esc(b.id) + '">' + (b.paid ? 'Mark unpaid' : 'Mark paid') + '</button>' + (b.cost && !t.expenses.some(x => x.bookingId === b.id) ? '<button class="btn sm ghost" data-act="bk-split" data-id="' + esc(b.id) + '">Split cost</button>' : '') + '<button class="btn sm ghost" data-act="bk-edit" data-id="' + esc(b.id) + '">' + ic('edit') + 'Edit</button><button class="btn sm ghost danger" data-act="bk-del" data-id="' + esc(b.id) + '" aria-label="Delete booking">' + ic('trash') + '</button></div></div></article>';
  }).join('');
  return h;
}

/* ---------- budget and split ---------- */
function donut(items, centre, sub) {
  const tot = sum(items, i => i.v), R = 56, C = 2 * Math.PI * R; let off = 0;
  const seg = tot > 0 ? items.filter(i => i.v > 0).map(i => { const len = i.v / tot * C; const s = '<circle r="' + R + '" cx="75" cy="75" fill="none" stroke="' + i.c + '" stroke-width="20" stroke-dasharray="' + len + ' ' + (C - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 75 75)"/>'; off += len; return s; }).join('') : '';
  return '<svg class="donut" viewBox="0 0 150 150" role="img" aria-label="' + esc(sub + ' ' + centre) + '"><circle r="' + R + '" cx="75" cy="75" fill="none" stroke="var(--line)" stroke-width="20"/>' + seg + '<text x="75" y="73" text-anchor="middle" style="font:600 15px var(--mono);fill:var(--ink)">' + esc(centre) + '</text><text x="75" y="91" text-anchor="middle" style="font:11px var(--body);fill:var(--muted)">' + esc(sub) + '</text></svg>';
}
function legend(items, c) { const tot = sum(items, i => i.v); return '<div class="legend">' + items.filter(i => i.v > 0).map(i => '<div><span><i style="background:' + i.c + '"></i>' + esc(i.l) + '</span><span class="mono">' + money(i.v, c) + ' · ' + Math.round(i.v / tot * 100) + '%</span></div>').join('') + '</div>'; }
function pMoney(t) {
  const tabs = [['summary', 'Summary'], ['expenses', 'Expenses'], ['settle', 'Settle up']];
  return '<div class="chips" role="group" aria-label="Budget views">' + tabs.map(x => '<button class="chip" data-act="mtab" data-m="' + x[0] + '" aria-pressed="' + (ui.moneyTab === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' + ({ summary: mSummary, expenses: mExpenses, settle: mSettle }[ui.moneyTab])(t);
}
function mSummary(t) {
  const c = t.currency, tot = totals(t), used = Math.max(tot.planned, tot.spent), left = t.budget ? t.budget - used : null;
  const byCat = CATS.map((k, i) => ({ l: k, v: sum(t.expenses.filter(x => (x.cat || 'Other') === k), x => x.amount), c: DAY_COLORS[i % DAY_COLORS.length] }));
  const { paid, owes } = ledger(t); const mx = Math.max(1, ...t.travelers.map(p => Math.max(paid[p.id], owes[p.id])));
  return '<div class="kpis"><div class="kpi"><span>Budget</span><b>' + (t.budget ? money(t.budget, c) : '–') + '</b></div><div class="kpi"><span>Planned</span><b>' + money(tot.planned, c) + '</b></div><div class="kpi"><span>Spent</span><b>' + money(tot.spent, c) + '</b></div><div class="kpi"><span>' + (left !== null && left < 0 ? 'Over budget' : 'Left') + '</span><b class="' + (left === null ? '' : left < 0 ? 'neg' : 'pos') + '">' + (left === null ? '–' : money(Math.abs(left), c)) + '</b></div><div class="kpi"><span>Per person</span><b>' + money(used / Math.max(1, t.travelers.length), c) + '</b></div></div>'
    + (t.budget ? '<div class="bar' + (used > t.budget ? ' over' : '') + '"><i style="width:' + Math.min(100, used / t.budget * 100) + '%"></i></div>' : '<div class="row"><button class="btn sm" data-act="edit-trip">Set a budget</button></div>')
    + '<div class="muted small">Planned is bookings plus the cost of itinerary stops. Spent is the expense log you split with the group.</div>'
    + '<div class="grid"><section class="card"><h3>Planned costs</h3>' + (tot.planned ? '<div class="chart">' + donut([{ l: 'Bookings', v: tot.bookings, c: DAY_COLORS[0] }, { l: 'Itinerary stops', v: tot.activities, c: DAY_COLORS[1] }], money(tot.planned, c), 'planned') + legend([{ l: 'Bookings', v: tot.bookings, c: DAY_COLORS[0] }, { l: 'Itinerary stops', v: tot.activities, c: DAY_COLORS[1] }], c) + '</div>' : '<div class="empty">Add costs to bookings or stops.</div>') + '</section>'
    + '<section class="card"><h3>Spending by category</h3>' + (tot.spent ? '<div class="chart">' + donut(byCat, money(tot.spent, c), 'spent') + legend(byCat, c) + '</div>' : '<div class="empty">No expenses yet.</div>') + '</section></div>'
    + '<section class="card"><h3>Paid versus share</h3>' + (tot.spent ? t.travelers.map(p => '<div class="pbar"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(p.name) + '</span><div style="display:grid;gap:3px"><div class="track"><i style="width:' + (paid[p.id] / mx * 100) + '%;background:' + whoColor(t, p.id) + '"></i></div><div class="track"><i style="width:' + (owes[p.id] / mx * 100) + '%;background:var(--muted);opacity:.5"></i></div></div><span class="mono small">' + money(paid[p.id], c) + ' / ' + money(owes[p.id], c) + '</span></div>').join('') + '<div class="muted small">Top bar: what they paid. Bottom bar: their share.</div>' : '<div class="empty">Add an expense to see who paid what.</div>') + '</section>'
    + '<section class="card"><div class="spread"><h3>Currency converter</h3><span class="muted small" id="fxNote"></span></div><div class="f2"><label class="f">Amount<input type="number" id="fxAmt" value="100" min="0" step="any" inputmode="decimal"></label><label class="f">From' + sel('fxFrom', CURS.includes(c) ? CURS : CURS.concat([c]), c).replace('name="fxFrom" id="f-fxFrom"', 'id="fxFrom"') + '</label></div><div id="fxOut" class="mono" style="font-size:15px">Loading rates…</div></section>';
}
async function loadFx(t) {
  const out = $('#fxOut'); if (!out) return;
  const draw = async () => {
    const from = $('#fxFrom').value, amt = +$('#fxAmt').value || 0;
    try {
      const r = await rates(from), targets = Array.from(new Set([t.currency, 'USD', 'SGD', 'EUR', 'INR', 'AED', 'VND'].filter(x => x !== from && r.rates[x])));
      if (!$('#fxOut')) return;
      $('#fxOut').innerHTML = targets.map(x => '<div class="line"><span>' + esc(x) + '</span><b>' + money(amt * r.rates[x], x) + '</b></div>').join('');
      $('#fxNote').textContent = 'Rates from open.er-api.com · ' + (r.updated || '').slice(5, 16);
    } catch (e) { if ($('#fxOut')) $('#fxOut').textContent = 'Could not load exchange rates. Check your connection.'; }
  };
  $('#fxAmt').addEventListener('input', draw); $('#fxFrom').addEventListener('change', draw); draw();
}
function mExpenses(t) {
  const c = t.currency, list = t.expenses.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return '<div class="row"><button class="btn primary" data-act="ex-add">' + ic('plus') + 'Add expense</button></div>' + (list.length ? '<section class="card"><div class="lines">' + list.map(x => '<div class="line"><div class="l"><b>' + esc(x.title) + '</b><span>' + esc(x.cat || 'Other') + ' · ' + esc(who(t, x.paidBy)) + ' paid' + (x.date ? ' · ' + esc(fdate(x.date, { weekday: undefined })) : '') + ' · ' + ({ equal: 'split equally', exact: 'exact amounts', shares: 'by shares' }[x.split] || 'split') + '</span><div class="row" style="margin-top:4px"><button class="btn sm ghost" data-act="ex-edit" data-id="' + esc(x.id) + '">' + ic('edit') + 'Edit</button><button class="btn sm ghost danger" data-act="ex-del" data-id="' + esc(x.id) + '" aria-label="Delete expense">' + ic('trash') + '</button></div></div><b class="mono">' + money(x.amount, c) + '</b></div>').join('') + '</div></section>' : '<div class="empty">Log shared costs like meals, taxis and tickets. Choose who paid and how to split it.</div>');
}
function mSettle(t) {
  const c = t.currency, s = settleUp(t), { bal } = ledger(t);
  return '<section class="card"><h3>Balances</h3><div class="lines">' + t.travelers.map(p => { const v = Math.round(bal[p.id] * 100) / 100; return '<div class="line"><div class="l"><b><span style="color:' + whoColor(t, p.id) + '">●</span> ' + esc(p.name) + '</b></div><span class="mono ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : 'muted') + '">' + (v > 0 ? 'gets back ' + money(v, c) : v < 0 ? 'owes ' + money(-v, c) : 'settled') + '</span></div>'; }).join('') + '</div></section>'
    + '<section class="card"><h3>Fewest payments to settle</h3>' + (s.length ? '<div class="lines">' + s.map((x, k) => '<div class="line"><div class="l"><b>' + esc(who(t, x.from)) + ' pays ' + esc(who(t, x.to)) + '</b></div><div class="row"><b class="mono">' + money(x.amount, c) + '</b><button class="btn sm" data-act="st-do" data-i="' + k + '">Record payment</button></div></div>').join('') + '</div>' : '<div class="empty">Everyone is square.</div>') + '</section>'
    + (t.settlements.length ? '<section class="card"><h3>Recorded payments</h3><div class="lines">' + t.settlements.map(x => '<div class="line"><div class="l"><b>' + esc(who(t, x.from)) + ' paid ' + esc(who(t, x.to)) + '</b><span>' + esc(fdate(x.date, { weekday: undefined })) + '</span></div><div class="row"><span class="mono">' + money(x.amount, c) + '</span><button class="btn sm ghost danger" data-act="st-del" data-id="' + esc(x.id) + '" aria-label="Delete payment">' + ic('trash') + '</button></div></div>').join('') + '</div></section>' : '');
}

/* ---------- packing ---------- */
function pPacking(t) {
  const tot = t.packing.length, done = t.packing.filter(p => p.done).length, groups = {};
  t.packing.forEach(p => { (groups[p.group || 'Other'] = groups[p.group || 'Other'] || []).push(p); });
  return '<section class="card"><div class="spread"><h2>Packing list</h2><span class="mono">' + done + ' / ' + tot + '</span></div><div class="bar"><i style="width:' + (tot ? done / tot * 100 : 0) + '%"></i></div><form id="packQuick" class="row" style="flex-wrap:nowrap"><input name="text" placeholder="Add an item" aria-label="New packing item" style="flex:1;border:1px solid var(--line);background:var(--surface2);border-radius:10px;padding:10px 12px;font-size:16px;min-width:0"><button class="btn primary">Add</button></form><div class="muted small">Add a ready-made set:</div><div class="row">' + Object.keys(PACK_SETS).map(k => '<button class="btn sm" data-act="pk-set" data-k="' + esc(k) + '">' + esc(k) + '</button>').join('') + (done ? '<button class="btn sm ghost" data-act="pk-reset">Untick all</button>' : '') + '</div></section>'
    + (tot ? '<div class="grid">' + Object.keys(groups).sort().map(g => '<section class="card"><div class="spread"><h3>' + esc(g) + '</h3><span class="muted small mono">' + groups[g].filter(p => p.done).length + '/' + groups[g].length + '</span></div><div>' + groups[g].map(p => '<div class="check' + (p.done ? ' on' : '') + '"><input type="checkbox" id="pk-' + esc(p.id) + '" data-act="pk-toggle" data-id="' + esc(p.id) + '"' + (p.done ? ' checked' : '') + '><label for="pk-' + esc(p.id) + '">' + esc(p.text) + '</label><button class="btn sm ghost" data-act="pk-edit" data-id="' + esc(p.id) + '" aria-label="Edit item">' + ic('edit') + '</button><button class="btn sm ghost danger" data-act="pk-del" data-id="' + esc(p.id) + '" aria-label="Delete item">' + ic('trash') + '</button></div>').join('') + '</div></section>').join('') + '</div>' : '<div class="empty">Start with Essentials, then add sets that match the trip.</div>');
}

/* ---------- journal and recap ---------- */
function recap(t) {
  const days = tripDays(t), stops = t.items.filter(i => i.day && days.includes(i.day)), tot = totals(t);
  let dist = 0; days.forEach(d => { dist += routeKm(dayItems(t, d)); });
  const byCat = {}; t.expenses.forEach(x => { byCat[x.cat || 'Other'] = (byCat[x.cat || 'Other'] || 0) + (+x.amount); });
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const best = t.journal.filter(j => j.mood === 'Great').map(j => fdate(j.date));
  return { days: days.length, stops: stops.length, done: stops.filter(i => i.done).length, dist, spent: Math.max(tot.spent, tot.planned), top, best };
}
function pJournal(t) {
  const days = tripDays(t), s = status(t), r = recap(t), c = t.currency;
  let h = '';
  if (s.past || s.live) h += '<section class="card"><div class="spread"><h2>' + (s.past ? 'Trip recap' : 'So far') + '</h2><button class="btn sm" data-act="copy-recap">' + ic('copy') + 'Copy recap</button></div><div class="kpis"><div class="kpi"><span>Days</span><b>' + r.days + '</b></div><div class="kpi"><span>Stops visited</span><b>' + r.done + ' / ' + r.stops + '</b></div><div class="kpi"><span>Distance between stops</span><b>' + r.dist.toFixed(0) + ' km</b></div><div class="kpi"><span>Total cost</span><b>' + money(r.spent, c) + '</b></div><div class="kpi"><span>Per person</span><b>' + money(r.spent / Math.max(1, t.travelers.length), c) + '</b></div></div>' + (r.top ? '<div class="small muted">Biggest spend: ' + esc(r.top[0]) + ' (' + money(r.top[1], c) + ')' + (r.best.length ? '. Best days: ' + esc(r.best.join(', ')) : '') + '.</div>' : '') + '</section>';
  else h += '<div class="muted small">Write a few lines each day while it is fresh. After the trip you get a recap with distances, stops and costs.</div>';
  h += days.map((d, n) => {
    const j = t.journal.find(x => x.date === d) || {}, stops = dayItems(t, d);
    return '<section class="card entry"><div class="spread"><h3>Day ' + (n + 1) + ' · ' + esc(fdate(d)) + '</h3><div class="moods" role="group" aria-label="How was the day">' + MOODS.map(m => '<button class="mood" data-act="mood" data-day="' + d + '" data-m="' + m + '" aria-pressed="' + (j.mood === m) + '">' + m + '</button>').join('') + '</div></div>' + (stops.length ? '<div class="small muted">' + stops.map(i => esc(i.title)).join(' · ') + '</div>' : '') + '<textarea data-journal="' + d + '" placeholder="What happened, what you ate, what to remember…" aria-label="Journal for ' + esc(fdate(d)) + '">' + esc(j.text || '') + '</textarea></section>';
  }).join('');
  return h;
}

/* ---------------- sheets: trip ---------------- */
function tripSheet(t) {
  const isNew = !t, v = t || { currency: 'SGD', travelers: [{ id: 'me', name: 'Me' }] };
  let picked = t && hasLL(t.dest) ? clone(t.dest) : null;
  const curs = CURS.includes(v.currency) ? CURS : CURS.concat([v.currency]);
  openSheet({
    title: isNew ? 'Plan a trip' : 'Edit trip',
    body: '<form novalidate>' + fld('Where are you going?', inp('destq', t ? t.dest.label || t.dest.name || '' : '', 'placeholder="City or country, e.g. Dubai" autocomplete="off"')) + '<div id="destRes"></div><div id="destPicked"></div>'
      + fld('Trip name', inp('name', v.name || '', 'placeholder="Filled in from the destination"'))
      + '<div class="f2">' + fld('Start', inp('start', v.start || '', 'type="date"')) + fld('End', inp('end', v.end || '', 'type="date"')) + '</div>'
      + '<div class="f2">' + fld('Currency', sel('currency', curs, v.currency)) + fld('Budget for the group', inp('budget', v.budget || '', 'type="number" min="0" step="any" inputmode="decimal" placeholder="Optional"')) + '</div>'
      + (isNew ? fld('Who is going? (comma separated)', inp('people', 'Me', 'placeholder="Me, Alex, Sam"')) : '')
      + formEnd(isNew ? 'Create trip' : 'Save changes') + '</form>',
    mount: body => {
      const q = $('#f-destq', body), res = $('#destRes', body), pk = $('#destPicked', body), nm = $('#f-name', body);
      const showPicked = () => { pk.innerHTML = picked ? '<div class="picked">' + ic('pin').replace('<svg', '<svg width="16" height="16" style="fill:none;stroke:currentColor;stroke-width:2"') + '<span>' + esc(picked.label || picked.name) + '</span></div>' : ''; };
      showPicked();
      let tm, seq = 0;
      q.addEventListener('input', () => {
        clearTimeout(tm); picked = null; showPicked(); const val = q.value.trim();
        if (val.length < 2) { res.innerHTML = ''; return; }
        tm = setTimeout(async () => {
          const my = ++seq; res.innerHTML = '<div class="muted small">Searching…</div>';
          try {
            const r = await geocode(val); if (my !== seq) return;
            res.innerHTML = r.length ? '<div class="results">' + r.map((x, k) => '<button type="button" data-k="' + k + '">' + esc(x.name) + '<small>' + esc(x.label) + '</small></button>').join('') + '</div>' : '<div class="muted small">No match. Try a different spelling.</div>';
            $$('button', res).forEach(b => b.onclick = () => { picked = r[+b.dataset.k]; q.value = picked.name; res.innerHTML = ''; showPicked(); if (!nm.value.trim() || nm.dataset.auto) { nm.value = picked.name; nm.dataset.auto = '1'; } });
          } catch (e) { if (my === seq) res.innerHTML = '<div class="muted small">Search is unavailable offline. You can still type a name.</div>'; }
        }, 450);
      });
      nm.addEventListener('input', () => { delete nm.dataset.auto; });
    },
    submit: (fd) => {
      const destq = String(fd.get('destq') || '').trim(), name = String(fd.get('name') || '').trim() || (picked && picked.name) || destq, start = fd.get('start'), end = fd.get('end');
      if (!destq && !picked) return sheetErr('Enter a destination.');
      if (!start || !end) return sheetErr('Pick a start and end date.');
      if (end < start) return sheetErr('The end date is before the start date.');
      if (dayDiff(start, end) > 89) return sheetErr('Trips can be up to 90 days.');
      const dest = picked ? { name: picked.name, label: picked.label, lat: picked.lat, lon: picked.lon, country: picked.country, cc: picked.cc } : (t && t.dest && t.dest.name === destq ? t.dest : { name: destq, label: destq });
      const common = { name, start, end, currency: fd.get('currency'), budget: +fd.get('budget') || 0, dest };
      if (isNew) {
        const people = String(fd.get('people') || 'Me').split(',').map(s => s.trim()).filter(Boolean);
        const nt = normalize(Object.assign({ id: uid(), created: Date.now(), travelers: (people.length ? people : ['Me']).map((p, k) => ({ id: k ? uid() : 'me', name: p })) }, common));
        state.trips.push(nt); save(); closeSheet(); go('#/trip/' + nt.id + '/overview');
        fetchCover(nt.id, true);
        if (!hasLL(dest)) toast('Trip created. Pick the destination from the search list to get a map, weather and photo.');
      } else {
        const destChanged = dest.name !== (t.dest || {}).name || dest.lat !== (t.dest || {}).lat;
        change(x => Object.assign(x, common)); closeSheet();
        if (destChanged && (!t.cover || t.cover.auto)) fetchCover(t.id, true);
      }
    }
  });
}
async function fetchCover(id, quiet) {
  const t = state.trips.find(x => x.id === id); if (!t || !t.dest.name) return;
  if (!quiet) toast('Finding a photo of ' + t.dest.name + '…');
  try {
    const c = await autoCover(t.dest);
    const tr = state.trips.find(x => x.id === id); if (!tr) return;
    if (c) { tr.cover = Object.assign({ auto: true }, c); save(); render(); }
    else if (!quiet) toast('No photo found. Tap Cover to search or upload one.');
  } catch (e) { if (!quiet) toast('Could not reach Wikimedia. Try again when online.'); }
}
function coverSheet(t) {
  openSheet({
    title: 'Cover photo', wide: true, noFocus: true,
    body: '<div style="display:grid;gap:12px"><form id="coverQ" class="row" style="flex-wrap:nowrap"><input name="q" value="' + esc(t.dest.name || t.name) + '" aria-label="Search photos" style="flex:1;border:1px solid var(--line);background:var(--surface2);border-radius:10px;padding:10px 12px;font-size:16px;min-width:0"><button class="btn primary">Search</button></form><div class="row"><button class="btn sm" type="button" data-sheet="upload">' + ic('image') + 'Upload my own</button>' + (t.cover ? '<button class="btn sm ghost danger" type="button" data-sheet="nocover">Remove cover</button>' : '') + '</div><div class="muted small">Free-licence photos from Wikimedia Commons. The photographer is credited on the cover.</div><div id="covers" class="covers"><div class="loading">Searching photos…</div></div></div>',
    mount: body => {
      const run = async q => {
        const box = $('#covers', body); box.innerHTML = '<div class="loading">Searching photos…</div>';
        try {
          const list = q === (t.dest.name || t.name) ? await coverChoices(t.dest.name ? t.dest : { name: q }) : await coverChoices({ name: q });
          sheetCtx.covers = list;
          box.innerHTML = list.length ? list.map((c, k) => '<button type="button" class="cover-opt" data-sheet="pickcover" data-k="' + k + '" style="background-image:url(\'' + esc(c.url).replace(/'/g, '%27') + '\')" aria-label="Use this photo"><span>' + esc(c.credit) + '</span></button>').join('') : '<div class="empty">No wide photos found. Try another search, such as a landmark name.</div>';
        } catch (e) { box.innerHTML = '<div class="empty">Could not reach Wikimedia Commons. Check your connection.</div>'; }
      };
      $('#coverQ', body).addEventListener('submit', e => { e.preventDefault(); const q = new FormData(e.target).get('q').trim(); if (q) run(q); });
      run(t.dest.name || t.name);
    }
  });
}
function uploadCover() {
  const fi = $('#fileIn'); fi.accept = 'image/*'; fi.value = '';
  fi.onchange = () => {
    const f = fi.files[0]; if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const w = Math.min(1600, img.width), h = Math.round(img.height * w / img.width), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
      const data = cv.toDataURL('image/jpeg', 0.72);
      change(t => { t.cover = { url: data, credit: '', auto: false }; }); closeSheet(); toast('Cover updated.');
    };
    img.onerror = () => toast('That file is not an image this browser can read.');
    img.src = url;
  };
  fi.click();
}

/* ---------------- sheets: stop ---------------- */
function placePicker(body, t, initial) {
  let picked = initial && (initial.name || hasLL(initial)) ? clone(initial) : null;
  const q = $('#f-placeq', body), res = $('#placeRes', body), pk = $('#placePicked', body);
  const show = () => { pk.innerHTML = picked ? '<div class="picked">' + ic('pin').replace('<svg', '<svg width="16" height="16" style="fill:none;stroke:currentColor;stroke-width:2"') + '<span style="flex:1">' + esc(picked.label || picked.name) + (hasLL(picked) ? '' : ' (not mapped)') + '</span><button type="button" class="btn sm ghost" id="clearPlace">Clear</button></div>' : ''; const c = $('#clearPlace', body); if (c) c.onclick = () => { picked = null; q.value = ''; show(); }; };
  show();
  const search = async () => {
    const val = q.value.trim(); if (val.length < 2) return;
    res.innerHTML = '<div class="muted small">Searching…</div>';
    try {
      const r = await geocode(val + (t.dest.name && !val.toLowerCase().includes(t.dest.name.toLowerCase()) ? ', ' + t.dest.name : ''), t.dest);
      const r2 = r.length ? r : await geocode(val, t.dest);
      res.innerHTML = r2.length ? '<div class="results">' + r2.map((x, k) => '<button type="button" data-k="' + k + '">' + esc(x.name) + '<small>' + esc(x.label) + '</small></button>').join('') + '</div>' : '<div class="muted small">No match on the map. The name is kept without a pin.</div>';
      $$('button', res).forEach(b => b.onclick = () => { const x = r2[+b.dataset.k]; picked = { name: x.name, label: x.label, lat: x.lat, lon: x.lon }; q.value = x.name; res.innerHTML = ''; show(); const ti = $('#f-title', body); if (ti && !ti.value.trim()) ti.value = x.name; });
    } catch (e) { res.innerHTML = '<div class="muted small">Map search is unavailable offline. The name is kept without a pin.</div>'; }
  };
  $('#placeGo', body).onclick = search;
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
  return () => { const val = q.value.trim(); if (picked && (val === picked.name || !val)) return picked; return val ? { name: val } : null; };
}
function placeFields(p) { return fld('Place', '<div class="row" style="flex-wrap:nowrap"><input name="placeq" id="f-placeq" value="' + esc(p && p.name || '') + '" placeholder="Search the map, e.g. Dubai Frame" autocomplete="off" style="flex:1"><button type="button" class="btn" id="placeGo">Find</button></div>') + '<div id="placeRes"></div><div id="placePicked"></div>'; }
function stopSheet(t, day, id, preset) {
  const ex = id ? t.items.find(i => i.id === id) : null, v = ex || Object.assign({ day: day, kind: 'Sight' }, preset || {});
  const days = tripDays(t), dayOpts = [{ v: '', l: 'Ideas (no day yet)' }].concat(days.map((d, n) => ({ v: d, l: 'Day ' + (n + 1) + ' · ' + fdate(d) })));
  let getPlace;
  openSheet({
    title: ex ? 'Edit stop' : (v.day ? 'Add stop' : 'Add idea'),
    body: '<form novalidate>' + fld('What', inp('title', v.title, 'placeholder="Sunset at the Marina" autocomplete="off"')) + placeFields(v.place)
      + '<div class="f2">' + fld('Day', sel('day', dayOpts, v.day || '')) + fld('Time', inp('time', v.time, 'type="time"')) + '</div>'
      + '<div class="f2">' + fld('Type', sel('kind', KINDS, v.kind)) + fld('Cost for the group (' + t.currency + ')', inp('cost', v.cost || '', 'type="number" min="0" step="any" inputmode="decimal"')) + '</div>'
      + fld('Notes', '<textarea name="notes" rows="2" placeholder="Tickets, opening hours, what to order">' + esc(v.notes || '') + '</textarea>')
      + formEnd(ex ? 'Save' : 'Add', ex ? '<button type="button" class="btn danger" data-sheet="del-stop">Delete</button>' : '') + '</form>',
    mount: body => { getPlace = placePicker(body, t, v.place); },
    submit: fd => {
      const title = String(fd.get('title') || '').trim(), place = getPlace();
      const finalTitle = title || (place && place.name) || '';
      if (!finalTitle) return sheetErr('Give the stop a name or pick a place.');
      const d = fd.get('day');
      const o = { title: finalTitle, place, day: d, time: fd.get('time') || '', kind: fd.get('kind'), cost: +fd.get('cost') || 0, notes: String(fd.get('notes') || '').trim() };
      change(x => {
        if (ex) { const it = x.items.find(i => i.id === id); if (it.day !== d) it.order = dayItems(x, d).length; Object.assign(it, o); }
        else x.items.push(Object.assign({ id: uid(), done: false, order: dayItems(x, d).length + (d ? 0 : 1000) }, o));
      });
      closeSheet();
    },
    delStop: () => change(x => { x.items = x.items.filter(i => i.id !== id); }, 'Stop deleted.')
  });
}

/* ---------------- sheets: booking ---------------- */
function bookingSheet(t, id) {
  const ex = id ? t.bookings.find(b => b.id === id) : null, v = ex || { type: 'Flight', paid: false };
  let getPlace;
  openSheet({
    title: ex ? 'Edit booking' : 'Add booking',
    body: '<form novalidate><div class="f2">' + fld('Type', sel('type', BK_TYPES, v.type)) + fld('Company', inp('provider', v.provider, 'placeholder="Airline, hotel, operator"')) + '</div>'
      + fld('Name', inp('title', v.title, 'placeholder="SQ 494 to Dubai, or hotel name"'))
      + '<div class="f2" id="routeRow">' + fld('From', inp('from', v.from, 'placeholder="SIN"')) + fld('To', inp('to', v.to, 'placeholder="DXB"')) + '</div>'
      + '<div class="f2">' + fld('Date (check-in)', inp('start', v.start, 'type="date"')) + fld('Time', inp('time', v.time, 'type="time"')) + '</div>'
      + fld('End date (check-out)', inp('end', v.end, 'type="date"'))
      + fld('Confirmation code', inp('code', v.code, 'placeholder="ABC123" autocapitalize="characters" autocomplete="off"'))
      + placeFields(v.place)
      + '<div class="f2">' + fld('Cost (' + t.currency + ')', inp('cost', v.cost || '', 'type="number" min="0" step="any" inputmode="decimal"')) + '<label class="f" style="justify-content:flex-end"><span><input type="checkbox" name="paid"' + (v.paid ? ' checked' : '') + ' style="width:auto;margin-right:6px">Already paid</span></label></div>'
      + fld('Notes', '<textarea name="notes" rows="2" placeholder="Baggage, seat, cancellation terms">' + esc(v.notes || '') + '</textarea>')
      + formEnd(ex ? 'Save' : 'Add booking', ex ? '<button type="button" class="btn danger" data-sheet="del-bk">Delete</button>' : '') + '</form>',
    mount: body => {
      getPlace = placePicker(body, t, v.place);
      const ty = $('#f-type', body), rr = $('#routeRow', body), sync = () => { rr.hidden = !['Flight', 'Train or bus'].includes(ty.value); }; ty.onchange = sync; sync();
    },
    submit: fd => {
      const title = String(fd.get('title') || '').trim(); if (!title) return sheetErr('Give the booking a name.');
      const s = fd.get('start'), e = fd.get('end'); if (s && e && e < s) return sheetErr('The end date is before the start date.');
      const o = { type: fd.get('type'), provider: String(fd.get('provider') || '').trim(), title, from: String(fd.get('from') || '').trim().toUpperCase(), to: String(fd.get('to') || '').trim().toUpperCase(), start: s, time: fd.get('time') || '', end: e, code: String(fd.get('code') || '').trim().toUpperCase(), place: getPlace(), cost: +fd.get('cost') || 0, paid: !!fd.get('paid'), notes: String(fd.get('notes') || '').trim() };
      change(x => { if (ex) Object.assign(x.bookings.find(b => b.id === id), o); else x.bookings.push(Object.assign({ id: uid() }, o)); }); closeSheet();
    },
    delBk: () => change(x => { x.bookings = x.bookings.filter(b => b.id !== id); }, 'Booking deleted.')
  });
}

/* ---------------- sheets: expense ---------------- */
function expenseSheet(t, id, preset) {
  const ex = id ? t.expenses.find(x => x.id === id) : null;
  const v = ex || Object.assign({ split: 'equal', paidBy: t.travelers[0].id, cat: 'Food', date: today(), shares: {} }, preset || {});
  openSheet({
    title: ex ? 'Edit expense' : 'Add expense',
    body: '<form novalidate>' + fld('What for', inp('title', v.title, 'placeholder="Dinner at the souk"')) + '<div class="f2">' + fld('Amount (' + t.currency + ')', inp('amount', v.amount || '', 'type="number" min="0" step="any" inputmode="decimal"')) + fld('Date', inp('date', v.date, 'type="date"')) + '</div>'
      + '<div class="f2">' + fld('Paid by', sel('paidBy', t.travelers.map(p => ({ v: p.id, l: p.name })), v.paidBy)) + fld('Category', sel('cat', CATS, v.cat)) + '</div>'
      + fld('Split', sel('split', [{ v: 'equal', l: 'Equally' }, { v: 'exact', l: 'Exact amounts' }, { v: 'shares', l: 'By shares (e.g. 2 for a couple)' }], v.split)) + '<div id="splitBox"></div><div class="small muted" id="splitSum"></div>'
      + formEnd(ex ? 'Save' : 'Add expense', ex ? '<button type="button" class="btn danger" data-sheet="del-ex">Delete</button>' : '') + '</form>',
    mount: body => {
      const box = $('#splitBox', body), mode = $('#f-split', body), amt = $('#f-amount', body), sumEl = $('#splitSum', body);
      const draw = () => {
        const m = mode.value, same = v.split === m && ex;
        box.innerHTML = t.travelers.map(p => { const on = same ? +v.shares[p.id] > 0 : (preset && preset.shares ? +preset.shares[p.id] > 0 : true); const val = same ? v.shares[p.id] || '' : (m === 'shares' ? 1 : ''); return '<label class="split-row"><input type="checkbox" data-p="' + esc(p.id) + '"' + (on ? ' checked' : '') + ' style="width:20px;height:20px;accent-color:var(--accent)"><span>' + esc(p.name) + '</span>' + (m === 'equal' ? '<span class="mono small muted" data-each></span>' : '<input type="number" min="0" step="any" inputmode="decimal" data-v="' + esc(p.id) + '" value="' + esc(val) + '" placeholder="' + (m === 'shares' ? 'shares' : t.currency) + '">') + '</label>'; }).join('');
        upd();
      };
      const upd = () => {
        const m = mode.value, rows = $$('.split-row', box), on = rows.filter(r => $('[data-p]', r).checked), a = +amt.value || 0;
        if (m === 'equal') { rows.forEach(r => { const e = $('[data-each]', r); if (e) e.textContent = $('[data-p]', r).checked && on.length ? money(a / on.length, t.currency) : ''; }); sumEl.textContent = ''; }
        else if (m === 'exact') { const s = sum(on, r => $('[data-v]', r).value); sumEl.textContent = 'Entered ' + money(s, t.currency) + ' of ' + money(a, t.currency) + (Math.abs(s - a) > 0.01 ? ' · ' + money(a - s, t.currency) + ' left' : ' ✓'); }
        else sumEl.textContent = 'Total ' + sum(on, r => $('[data-v]', r).value) + ' shares';
      };
      mode.onchange = draw; box.addEventListener('input', upd); box.addEventListener('change', upd); amt.addEventListener('input', upd); draw();
    },
    submit: fd => {
      const title = String(fd.get('title') || '').trim(), amount = +fd.get('amount'), m = fd.get('split');
      if (!title) return sheetErr('Say what the expense was for.'); if (!(amount > 0)) return sheetErr('Enter an amount above zero.');
      const rows = $$('#splitBox .split-row').filter(r => $('[data-p]', r).checked); if (!rows.length) return sheetErr('Pick at least one person to split with.');
      const shares = {}; rows.forEach(r => { const pid = $('[data-p]', r).dataset.p; shares[pid] = m === 'equal' ? 1 : +$('[data-v]', r).value || 0; });
      if (m === 'exact' && Math.abs(sum(Object.values(shares), x => x) - amount) > 0.01) return sheetErr('The exact amounts must add up to ' + money(amount, t.currency) + '.');
      if (m === 'shares' && !Object.values(shares).some(x => x > 0)) return sheetErr('Give at least one person a share above zero.');
      const o = { title, amount, date: fd.get('date'), paidBy: fd.get('paidBy'), cat: fd.get('cat'), split: m, shares };
      change(x => { if (ex) Object.assign(x.expenses.find(e => e.id === id), o); else x.expenses.push(Object.assign({ id: uid(), bookingId: preset && preset.bookingId || undefined }, o)); }); closeSheet();
    },
    delEx: () => change(x => { x.expenses = x.expenses.filter(e => e.id !== id); }, 'Expense deleted.')
  });
}
function nameSheet(title, value, onSave, label) {
  openSheet({ title, body: '<form novalidate>' + fld(label || 'Name', inp('name', value || '', 'autocomplete="off"')) + formEnd('Save') + '</form>', submit: fd => { const n = String(fd.get('name') || '').trim(); if (!n) return sheetErr('Enter a name.'); onSave(n); closeSheet(); } });
}
function confirmSheet(title, msg, cta, onYes) {
  openSheet({ title, noFocus: true, body: '<p style="margin:0 0 14px">' + msg + '</p><div class="row"><button class="btn danger" type="button" data-sheet="yes">' + esc(cta) + '</button><button class="btn" type="button" data-sheet="close">Cancel</button></div>', yes: onYes });
}

/* ---------------- export, import, calendar ---------------- */
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
const slug = s => String(s || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip';
function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m); }
function ics(t) {
  const L2 = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wayfarer//Trip planner//EN', 'CALSCALE:GREGORIAN'], stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const d8 = s => s.replace(/-/g, ''), next = s => iso(pd(s) + 864e5);
  const ev = (uidv, title, day, time, loc, desc, endDay) => {
    L2.push('BEGIN:VEVENT', 'UID:' + uidv + '@wayfarer', 'DTSTAMP:' + stamp);
    if (time) { const [h, m] = time.split(':').map(Number), eh = Math.min(23, h + 1); L2.push('DTSTART:' + d8(day) + 'T' + String(h).padStart(2, '0') + String(m).padStart(2, '0') + '00', 'DTEND:' + d8(day) + 'T' + String(eh).padStart(2, '0') + String(eh === h ? 59 : m).padStart(2, '0') + '00'); }
    else L2.push('DTSTART;VALUE=DATE:' + d8(day), 'DTEND;VALUE=DATE:' + d8(endDay ? endDay : next(day)));
    L2.push('SUMMARY:' + icsEsc(title)); if (loc) L2.push('LOCATION:' + icsEsc(loc)); if (desc) L2.push('DESCRIPTION:' + icsEsc(desc)); L2.push('END:VEVENT');
  };
  if (t.start) ev('trip-' + t.id, t.name, t.start, '', t.dest.name, 'Trip', next(t.end));
  t.items.filter(i => i.day).forEach(i => ev(i.id, i.title, i.day, i.time, i.place && i.place.name, i.notes));
  t.bookings.filter(b => b.start).forEach(b => ev(b.id, b.title + (b.code ? ' (' + b.code + ')' : ''), b.start, b.type === 'Stay' ? '' : b.time, b.place && b.place.name, [b.provider, b.from && b.to ? b.from + ' to ' + b.to : '', b.notes].filter(Boolean).join('\n'), b.type === 'Stay' && b.end ? b.end : ''));
  L2.push('END:VCALENDAR');
  return L2.join('\r\n');
}
function importFile() {
  const fi = $('#fileIn'); fi.accept = 'application/json,.json'; fi.value = '';
  fi.onchange = () => {
    const f = fi.files[0]; if (!f) return; const rd = new FileReader();
    rd.onload = () => {
      try {
        const j = JSON.parse(rd.result), incoming = Array.isArray(j.trips) ? j.trips : (j.id && j.name ? [j] : null);
        if (!incoming) throw new Error('shape');
        let added = 0, replaced = 0;
        incoming.forEach(tr => { if (!tr || !tr.id) return; normalize(tr); const i = state.trips.findIndex(x => x.id === tr.id); if (i >= 0) { state.trips[i] = tr; replaced++; } else { state.trips.push(tr); added++; } });
        save(); closeSheet(); route(); toast('Imported ' + added + ' new trip' + (added === 1 ? '' : 's') + (replaced ? ', updated ' + replaced : '') + '.');
      } catch (e) { toast('That file is not a Wayfarer backup.'); }
    };
    rd.readAsText(f);
  };
  fi.click();
}
function menuSheet() {
  const bytes = new Blob([localStorage.getItem(KEY) || '']).size;
  openSheet({
    title: 'Backup and settings', noFocus: true,
    body: '<div style="display:grid;gap:14px"><p class="muted" style="margin:0">Your trips are stored only in this browser (' + (bytes / 1024).toFixed(0) + ' KB used). Export a backup to move them to another device or keep them safe.</p><div class="row"><button class="btn primary" type="button" data-sheet="export">Export all trips</button><button class="btn" type="button" data-sheet="import">Import a backup</button></div><div class="muted small">Install on your phone: open this page in Safari or Chrome and choose Add to Home Screen. It then opens full screen and works offline.</div><div class="muted small">Map data © OpenStreetMap contributors, tiles © CARTO. Places and photos from Wikipedia and Wikimedia Commons. Weather by Open-Meteo. Exchange rates from ExchangeRate-API.</div></div>'
  });
}

/* ---------------- theme ---------------- */
function applyTheme() {
  const th = state.theme || 'auto';
  if (th === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = th;
  $('#themeBtn').innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20">' + I[th === 'dark' ? 'moon' : th === 'light' ? 'sun' : 'auto'] + '</svg>';
  $('#themeBtn').title = 'Theme: ' + th;
  const dark = th === 'dark' || (th === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name=theme-color]').content = dark ? '#0a111e' : '#1f5eff';
}

/* ---------------- actions ---------------- */
const A = {
  theme: () => { state.theme = { auto: 'light', light: 'dark', dark: 'auto' }[state.theme || 'auto']; save(); applyTheme(); if (map) render(); toast('Theme: ' + state.theme + (state.theme === 'auto' ? ' (follows your device)' : '')); },
  menu: menuSheet,
  'new-trip': () => tripSheet(null),
  'edit-trip': () => tripSheet(trip()),
  cover: () => coverSheet(trip()),
  tab: d => go('#/trip/' + view.id + '/' + d.tab),
  'trav-add': () => nameSheet('Add traveller', '', n => change(t => { t.travelers.push({ id: uid(), name: n }); })),
  'trav-edit': d => { const t = trip(), p = t.travelers.find(x => x.id === d.id); nameSheet('Rename traveller', p.name, n => change(tt => { tt.travelers.find(x => x.id === d.id).name = n; })); },
  'trav-del': d => { const t = trip(); if (t.expenses.some(x => x.paidBy === d.id || (x.shares && +x.shares[d.id] > 0)) || t.settlements.some(s => s.from === d.id || s.to === d.id)) { toast('This person is in expenses. Edit or delete those first.'); return; } change(tt => { tt.travelers = tt.travelers.filter(x => x.id !== d.id); }, 'Traveller removed.'); },
  'del-trip': () => { const t = trip(); confirmSheet('Delete trip', 'Delete <b>' + esc(t.name) + '</b> with all its stops, bookings and expenses? Export it first if you might want it back.', 'Delete trip', () => { state.trips = state.trips.filter(x => x.id !== t.id); save(); go('#/'); toast('Trip deleted.'); }); },
  ics: () => { const t = trip(); download(slug(t.name) + '.ics', ics(t), 'text/calendar'); toast('Calendar file downloaded. Open it to add the events.'); },
  'export-trip': () => { const t = trip(); download('wayfarer-' + slug(t.name) + '.json', JSON.stringify({ app: 'wayfarer', version: 1, trips: [t] }, null, 1), 'application/json'); },
  'it-add': d => stopSheet(trip(), d.day || '', null),
  'it-edit': d => stopSheet(trip(), null, d.id),
  'it-del': d => change(t => { t.items = t.items.filter(i => i.id !== d.id); }, 'Stop deleted.'),
  'it-done': d => change(t => { const i = t.items.find(x => x.id === d.id); i.done = !i.done; }),
  optimize: d => { const t = trip(), before = routeKm(dayItems(t, d.day)); change(tt => optimizeDay(tt, d.day)); const after = routeKm(dayItems(trip(), d.day)); toast(after < before - 0.05 ? 'Route shortened from ' + before.toFixed(1) + ' km to ' + after.toFixed(1) + ' km.' : 'This order is already the shortest found.'); },
  'sort-time': d => change(t => { dayItems(t, d.day).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99')).forEach((x, k) => { x.order = k; }); }),
  mapday: d => { ui.mapDay = d.day; render(); },
  'disc-save': d => { const p = discSource(d)[+d.i]; if (!p) return; change(t => { t.items.push({ id: uid(), title: p.title, day: '', order: 1000 + t.items.length, kind: 'Sight', place: { name: p.title, lat: p.lat, lon: p.lon }, cost: 0, notes: p.desc || '', done: false }); }); toast(p.title + ' saved to Ideas.'); },
  'disc-day': d => { const p = discSource(d)[+d.i]; if (!p) return; const t = trip(); stopSheet(t, tripDays(t)[0] || '', null, { title: p.title, place: { name: p.title, lat: p.lat, lon: p.lon }, notes: p.desc || '' }); },
  'bk-add': () => bookingSheet(trip(), null), 'bk-edit': d => bookingSheet(trip(), d.id),
  'bk-del': d => change(t => { t.bookings = t.bookings.filter(b => b.id !== d.id); }, 'Booking deleted.'),
  'bk-paid': d => change(t => { const b = t.bookings.find(x => x.id === d.id); b.paid = !b.paid; }),
  'bk-split': d => { const t = trip(), b = t.bookings.find(x => x.id === d.id); const sh = {}; t.travelers.forEach(p => { sh[p.id] = 1; }); expenseSheet(t, null, { title: b.title, amount: b.cost, cat: { 'Stay': 'Stay', 'Tour or ticket': 'Activities' }[b.type] || 'Transport', date: b.start || today(), shares: sh, bookingId: b.id }); },
  copy: d => { navigator.clipboard && navigator.clipboard.writeText(d.text).then(() => toast('Copied ' + d.text), () => toast(d.text)); },
  mtab: d => { ui.moneyTab = d.m; render(); },
  'ex-add': () => expenseSheet(trip(), null), 'ex-edit': d => expenseSheet(trip(), d.id),
  'ex-del': d => change(t => { t.expenses = t.expenses.filter(x => x.id !== d.id); }, 'Expense deleted.'),
  'st-do': d => { const t = trip(), s = settleUp(t)[+d.i]; if (!s) return; change(tt => { tt.settlements.push({ id: uid(), from: s.from, to: s.to, amount: s.amount, date: today() }); }); toast('Payment recorded.'); },
  'st-del': d => change(t => { t.settlements = t.settlements.filter(s => s.id !== d.id); }, 'Payment deleted.'),
  'pk-set': d => change(t => { let n = 0; PACK_SETS[d.k].forEach(([g, x]) => { if (!t.packing.some(p => p.text.toLowerCase() === x.toLowerCase())) { t.packing.push({ id: uid(), group: g, text: x, done: false }); n++; } }); setTimeout(() => toast(n ? n + ' items added.' : 'Those items are already on the list.'), 0); }),
  'pk-reset': () => change(t => { t.packing.forEach(p => { p.done = false; }); }),
  'pk-toggle': d => change(t => { const p = t.packing.find(x => x.id === d.id); p.done = !p.done; }),
  'pk-edit': d => { const t = trip(), p = t.packing.find(x => x.id === d.id); const groups = Array.from(new Set(t.packing.map(x => x.group).concat(['Documents', 'Clothing', 'Tech', 'Toiletries', 'Health', 'Accessories', 'Money', 'Other']))).filter(Boolean); openSheet({ title: 'Edit item', body: '<form novalidate>' + fld('Item', inp('text', p.text)) + fld('Group', sel('group', groups, p.group)) + formEnd('Save') + '</form>', submit: fd => { const x = String(fd.get('text') || '').trim(); if (!x) return sheetErr('Enter the item.'); change(tt => { const q = tt.packing.find(y => y.id === d.id); q.text = x; q.group = fd.get('group'); }); closeSheet(); } }); },
  'pk-del': d => change(t => { t.packing = t.packing.filter(p => p.id !== d.id); }, 'Item deleted.'),
  mood: d => change(t => { let j = t.journal.find(x => x.date === d.day); if (!j) { j = { date: d.day, text: '' }; t.journal.push(j); } j.mood = j.mood === d.m ? '' : d.m; }),
  'copy-recap': () => { const t = trip(), r = recap(t); const txt = t.name + ' (' + frange(t) + ')\n' + r.days + ' days, ' + r.done + ' of ' + r.stops + ' stops visited, ' + r.dist.toFixed(0) + ' km between stops, ' + money(r.spent, t.currency) + ' total (' + money(r.spent / Math.max(1, t.travelers.length), t.currency) + ' each).\n\n' + tripDays(t).map((d, n) => { const j = t.journal.find(x => x.date === d); const st = dayItems(t, d).map(i => i.title).join(', '); return 'Day ' + (n + 1) + ' · ' + fdate(d) + (j && j.mood ? ' · ' + j.mood : '') + (st ? '\n' + st : '') + (j && j.text ? '\n' + j.text : ''); }).join('\n\n'); navigator.clipboard ? navigator.clipboard.writeText(txt).then(() => toast('Recap copied.'), () => toast('Copy was blocked by the browser.')) : toast('Copy is not supported here.'); }
};
function discSource(d) { return d.src === 'search' ? (ui.search || []) : (ui.discover || []); }

document.addEventListener('click', e => {
  const s = e.target.closest('[data-sheet]');
  if (s) {
    const k = s.dataset.sheet, c = sheetCtx;
    if (k === 'close') closeSheet();
    else if (k === 'yes' && c && c.yes) { closeSheet(); c.yes(); }
    else if (k === 'del-stop' && c) { closeSheet(); c.delStop(); }
    else if (k === 'del-bk' && c) { closeSheet(); c.delBk(); }
    else if (k === 'del-ex' && c) { closeSheet(); c.delEx(); }
    else if (k === 'upload') uploadCover();
    else if (k === 'nocover') { change(t => { t.cover = null; }); closeSheet(); }
    else if (k === 'pickcover' && c && c.covers) { const cv = c.covers[+s.dataset.k]; change(t => { t.cover = Object.assign({ auto: false }, cv); }); closeSheet(); toast('Cover updated.'); }
    else if (k === 'export') { download('wayfarer-backup-' + today() + '.json', JSON.stringify({ app: 'wayfarer', version: 1, exported: new Date().toISOString(), trips: state.trips }, null, 1), 'application/json'); }
    else if (k === 'import') importFile();
    return;
  }
  if (e.target.id === 'sheet') { closeSheet(); return; }
  const b = e.target.closest('[data-act]');
  if (b && A[b.dataset.act] && b.tagName !== 'INPUT') { e.preventDefault(); A[b.dataset.act](b.dataset); }
});
document.addEventListener('change', e => { const b = e.target.closest('input[data-act]'); if (b && A[b.dataset.act]) A[b.dataset.act](b.dataset); });
document.addEventListener('submit', e => {
  if (e.target.id === 'packQuick') {
    e.preventDefault(); const x = String(new FormData(e.target).get('text') || '').trim(); if (!x) return;
    change(t => { t.packing.push({ id: uid(), group: 'Other', text: x, done: false }); }); setTimeout(() => { const i = $('#packQuick input'); if (i) i.focus(); }, 0);
  }
  if (e.target.id === 'placeSearch') {
    e.preventDefault(); const t = trip(), q = String(new FormData(e.target).get('q') || '').trim(), out = $('#searchOut'); if (!q) return;
    out.innerHTML = '<div class="loading">Searching…</div>';
    geocode(q + (t.dest.name ? ', ' + t.dest.name : ''), t.dest).then(r => {
      ui.search = r.map(x => ({ title: x.name, desc: x.label, lat: x.lat, lon: x.lon, dist: hasLL(t.dest) ? km(t.dest, x) : null }));
      out.innerHTML = ui.search.length ? '<div class="places" style="margin-top:12px">' + ui.search.map((p, k) => placeCard(t, p, k, 'search')).join('') + '</div>' : '<div class="empty" style="margin-top:12px">No results. Try a shorter name.</div>';
    }).catch(() => { out.innerHTML = '<div class="empty" style="margin-top:12px">Search is unavailable. Check your connection.</div>'; });
  }
});
let jTimer;
document.addEventListener('input', e => {
  const ta = e.target.closest('[data-journal]'); if (!ta) return;
  clearTimeout(jTimer); const d = ta.dataset.journal, val = ta.value;
  jTimer = setTimeout(() => { const t = trip(); if (!t) return; let j = t.journal.find(x => x.date === d); if (!j) { j = { date: d }; t.journal.push(j); } j.text = val; save(); }, 400);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetCtx) closeSheet(); });
window.addEventListener('hashchange', route);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); if (map) render(); });
window.addEventListener('storage', e => { if (e.key === KEY) { load(); render(); } });

/* ---------------- start ---------------- */
load(); applyTheme(); route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ });
