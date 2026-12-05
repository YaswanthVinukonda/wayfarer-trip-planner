'use strict';
/* Wayfarer trip management: delete a trip from its card on the home screen or from the Edit trip form,
   with an Undo straight after. Loaded after app.js. */
(function () {
  const TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const css = document.createElement('style');
  css.textContent = '.card-del{position:absolute;top:8px;right:8px;width:38px;height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.35);background:rgba(10,17,30,.62);color:#fff;display:grid;place-items:center;cursor:pointer;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:2}'
    + '.card-del:hover,.card-del:focus-visible{background:var(--bad);border-color:var(--bad)}'
    + '.card-del svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}';
  document.head.appendChild(css);

  function deleteTrip(id) {
    const i = state.trips.findIndex(t => t.id === id); if (i < 0) return;
    const t = state.trips[i], n = t.items.length + t.bookings.length + t.expenses.length;
    confirmSheet('Delete trip', 'Delete <b>' + esc(t.name) + '</b>' + (n ? ' with its ' + [t.items.length ? t.items.length + ' stop' + (t.items.length > 1 ? 's' : '') : '', t.bookings.length ? t.bookings.length + ' booking' + (t.bookings.length > 1 ? 's' : '') : '', t.expenses.length ? t.expenses.length + ' expense' + (t.expenses.length > 1 ? 's' : '') : ''].filter(Boolean).join(', ') : '') + '? You can undo this for a few seconds.', 'Delete trip', () => {
      const at = state.trips.findIndex(x => x.id === id); if (at < 0) return;
      const removed = state.trips.splice(at, 1)[0]; save();
      if (view.name === 'trip' && view.id === id) go('#/'); else render();
      toast(removed.name + ' deleted.', () => {
        if (state.trips.some(x => x.id === removed.id)) return;
        state.trips.splice(Math.min(at, state.trips.length), 0, removed); save(); go('#/trip/' + removed.id + '/overview');
      });
    });
  }
  // the existing Delete trip button on Overview uses the same flow, with Undo
  A['del-trip'] = () => { if (view.id) deleteTrip(view.id); };

  function decorate() {
    if (view.name !== 'home') return;
    $$('.tripcard').forEach(card => {
      const id = (card.getAttribute('href') || '').split('/')[2], cov = card.querySelector('.cov');
      if (!id || !cov || cov.querySelector('.card-del')) return;
      const name = (card.querySelector('h3') || {}).textContent || 'trip';
      cov.insertAdjacentHTML('beforeend', '<button type="button" class="card-del" data-tripdel="' + esc(id) + '" aria-label="Delete ' + esc(name) + '" title="Delete trip">' + TRASH + '</button>');
    });
  }
  const baseRender = render;
  render = function () { baseRender(); try { decorate(); } catch (e) { console.error(e); } };

  const baseOpen = openSheet;
  openSheet = function (o) {
    baseOpen(o);
    if (o && o.title === 'Edit trip' && view.id) {
      const row = $('#sheetBody form > .row:last-child');
      if (row && !row.querySelector('[data-tripdel]')) row.insertAdjacentHTML('beforeend', '<button type="button" class="btn danger" data-tripdel="' + esc(view.id) + '">' + TRASH.replace('<svg', '<svg width="16" height="16" style="fill:none;stroke:currentColor;stroke-width:2"') + 'Delete trip</button>');
    }
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-tripdel]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    deleteTrip(b.dataset.tripdel);
  }, true);

  decorate();
})();
