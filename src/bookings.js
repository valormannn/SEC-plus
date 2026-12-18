/* SEC+ bookings — a custom page. The portal's filter box, heading and card grid are hidden.
 * Sessions are listed by day; your bookings are pinned on top. The portal's own Book / Cancel forms
 * are moved into the new rows, so they submit exactly as before with the portal's security token. */
(() => {
  'use strict';
  if (!/^\/academicevents\/event-booking\/?$/.test(location.pathname)) return;
  const S = globalThis.SecPlus;
  const { h, icon, txt } = S;
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const tidy = s => String(s || '').replace(/\ba\.m\./g, 'AM').replace(/\bp\.m\./g, 'PM').replace(/\bnoon\b/i, '12 PM').replace(/\bmidnight\b/i, '12 AM').replace(/\s*-\s*/, ' – ');

  // Session types, worked out from the title. Order matters: the first match wins.
  const TYPES = [
    ['viva', 'Viva', /viva/i], ['module', 'Module assessment', /module/i], ['cia', 'CIA', /\bcia\b|continuous internal/i],
    ['exam', 'Exams and tests', /exam|test|assessment|quiz/i], ['lab', 'Lab', /\blab\b|practical/i],
    ['placement', 'Placement', /placement|aptitude|interview|mock|drive|recruit/i], ['mentor', 'Mentor hour', /mentor/i],
    ['training', 'Training', /training|workshop|bootcamp|class|session|skill/i], ['event', 'Events', /hackathon|event|fest|seminar|talk|webinar|symposium|briefing/i]
  ];
  const typeOf = title => (TYPES.find(([, , rx]) => rx.test(title)) || ['other', 'Other'])[0];
  const typeName = k => (TYPES.find(t => t[0] === k) || [k, 'Other'])[1];
  const GROUPS = [['day', 'Group by day'], ['type', 'Group by type'], ['none', 'No grouping']];
  const SORTS = [['date', 'Soonest first'], ['date-desc', 'Latest first'], ['seats', 'Most seats left'], ['name', 'Name, A to Z']];

  async function myBookingIds() {
    const { myBookings } = await S.store.get('myBookings');
    if (myBookings && Date.now() - myBookings.at < 5 * 60 * 1000) return new Set(myBookings.ids);
    const { doc } = await S.fetchDoc('/academicevents/event-participating/');
    const ids = [...doc.querySelectorAll('main a[href*="/academicevents/event-participating/"]')].map(a => (/event-participating\/(\d+)\//.exec(a.getAttribute('href')) || [])[1]).filter(Boolean);
    await S.store.set({ myBookings: { at: Date.now(), ids } });
    return new Set(ids);
  }

  const field = (card, label) => { const el = [...card.querySelectorAll('.small, .text-muted')].find(e => new RegExp('^\\s*' + label + '\\s*:', 'i').test(e.textContent)); return el ? txt(el).replace(/^[^:]*:\s*/, '') : ''; };

  function parse(col, i) {
    const card = col.querySelector('.card');
    const whenText = txt([...card.querySelectorAll('.small')].find(e => /·/.test(e.textContent)) || null);
    const dm = /([A-Z][a-z]{2})\w*\.?\s+(\d{1,2}),\s*(\d{4})/.exec(whenText);
    const footer = card.querySelector('.mt-auto');
    const form = footer && footer.querySelector('form');
    const cap = /(\d+)\s*\/\s*(\d+)/.exec(field(card, 'Capacity'));
    const wait = /(\d+)\s*\/\s*(\d+)/.exec(field(card, 'Waitlist'));
    const reward = ([...card.querySelectorAll('.badge')].map(txt).find(b => /Reward Points/i.test(b)) || '').replace(/.*:\s*/, '');
    return {
      i, title: txt(card.querySelector('h5')), date: dm ? new Date(+dm[3], MONTHS[dm[1].toLowerCase()], +dm[2]) : null,
      time: tidy((whenText.split('·')[1] || '').trim()), status: txt(card.querySelector('.text-end .badge')),
      form, action: form ? ((form.querySelector('input[name="action"]') || {}).value || '').toLowerCase() : '',
      sid: ((form || card).querySelector('input[name="session_id"]') || {}).value || '',
      btnText: txt(footer && footer.querySelector('button')),
      venue: field(card, 'Venue'), window: field(card, 'Booking Window'), cancelEnds: field(card, 'Cancellation Ends'),
      cap: cap ? [+cap[1], +cap[2]] : null, wait: wait ? [+wait[1], +wait[2]] : null, reward: reward && reward !== '0' ? reward : '',
      search: txt(card).toLowerCase(), type: typeOf(txt(card.querySelector('h5')))
    };
  }

  function state(e, mine) {
    if ((e.sid && mine.has(e.sid)) || /cancel|withdraw|leave/i.test(e.action + ' ' + e.btnText) || /\b(Booked|Waitlisted|Confirmed)\b/i.test(e.status)) return 'mine';
    if (e.action === 'book' || /Book Now|Join Waitlist/i.test(e.btnText)) return /waitlist/i.test(e.btnText) ? 'waitlist' : 'open';
    if (/Opening Soon/i.test(e.status)) return 'soon';
    if (/Full/i.test(e.status)) return 'full';
    return 'closed';
  }

  S.safe('bookings', async () => {
    const s0 = await S.getSettings();
    if (!s0.enabled || !s0.bookingsEnhance) return;
    const main = document.querySelector('main');
    const firstCard = main && main.querySelector('.row.g-3 > [class*="col-"] > .card.h-100');
    const filterForm = main && main.querySelector('form.card[method="get"], form[method="get"]');
    const container = (firstCard || filterForm || {}).closest ? (firstCard || filterForm).closest('.container, .container-fluid') || main : main;
    if (!container) return;

    // Read the portal's current filter values (term list, date range) before hiding it.
    const q = new URLSearchParams(location.search);
    const termSel = filterForm && filterForm.querySelector('select[name="event_term"]');
    const terms = termSel ? [...termSel.options].map(o => [o.value, txt(o)]) : [];
    const fromVal = (filterForm && (filterForm.querySelector('input[name="date_from"]') || {}).value) || q.get('date_from') || '';
    const toVal = (filterForm && (filterForm.querySelector('input[name="date_to"]') || {}).value) || q.get('date_to') || '';
    const termVal = q.get('event_term') || '';

    const grid = firstCard ? firstCard.parentElement.parentElement : null;
    const entries = grid ? [...grid.children].filter(c => c.querySelector('.card.h-100')).map(parse) : [];
    [...container.children].forEach(el => el.classList.add('sp-orig-hidden'));

    let tab = ['all', 'mine', 'open'].includes(s0.bookingsFilter) ? s0.bookingsFilter : 'all';
    let query = '';
    let typeF = s0.bookingsType || 'all';
    let groupBy = GROUPS.some(x => x[0] === s0.bookingsGroup) ? s0.bookingsGroup : 'day';
    let sortBy = SORTS.some(x => x[0] === s0.bookingsSort) ? s0.bookingsSort : 'date';
    let hideUnavailable = s0.bookingsHideClosed !== false;
    let mine = new Set();
    const root = h('section', { class: 'spx spx-bk2 spx-page-host', 'aria-label': 'Bookings' });
    container.prepend(root);
    // Hide everything else in the content area, including the portal's "Event Session Booking" heading and the footer.
    document.documentElement.classList.add('spx-page-on');

    const go = params => {
      const u = new URL(location.href);
      Object.entries(params).forEach(([k, v]) => { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); });
      location.assign(u.pathname + u.search);
    };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const span = days => { const t = new Date(today); t.setDate(t.getDate() + days); return { date_from: iso(today), date_to: iso(t) }; };
    const RANGES = [['7', 'Next 7 days', 7], ['14', 'Next 14 days', 14], ['30', 'Next 30 days', 30]];
    const days = fromVal && toVal ? Math.round((new Date(toVal) - new Date(fromVal)) / 864e5) : null;
    const activeRange = fromVal === iso(today) ? (RANGES.find(r => r[2] === days) || [null])[0] : null;

    // controls (built once so typing is never interrupted)
    const search = h('input', { class: 'spx-input spx-search', type: 'search', placeholder: 'Search sessions or venues', 'aria-label': 'Search sessions' });
    search.addEventListener('input', S.debounce(() => { query = search.value.trim().toLowerCase(); draw(); }, 120));
    const termPick = h('select', { class: 'spx-input spx-select', 'aria-label': 'Event term' },
      [['', 'All terms'], ...terms.filter(([v]) => v)].map(([v, l]) => { const o = h('option', { value: v, text: l }); if (v === termVal) o.selected = true; return o; }));
    termPick.addEventListener('change', () => go({ event_term: termPick.value, date_from: fromVal, date_to: toVal }));
    const fromIn = h('input', { class: 'spx-input', type: 'date', value: fromVal, 'aria-label': 'From date' });
    const toIn = h('input', { class: 'spx-input', type: 'date', value: toVal, 'aria-label': 'To date' });
    const custom = h('form', { class: 'spx-bk-custom', hidden: !!activeRange, onsubmit: e => { e.preventDefault(); go({ event_term: termVal, date_from: fromIn.value, date_to: toIn.value }); } },
      fromIn, h('span', { class: 'spx-sub', text: 'to' }), toIn, h('button', { type: 'submit', class: 'spx-btn spx-btn-quiet' }, 'Show'));
    const rangeSeg = h('div', { class: 'spx-seg', role: 'group', 'aria-label': 'Date range' },
      RANGES.map(([k, l, n]) => h('button', { type: 'button', class: activeRange === k ? 'is-on' : '', 'aria-pressed': String(activeRange === k), onclick: () => go(Object.assign({ event_term: termVal }, span(n))) }, l)),
      h('button', { type: 'button', class: !activeRange ? 'is-on' : '', 'aria-pressed': String(!activeRange), onclick: () => { custom.hidden = !custom.hidden; } }, 'Custom'));
    const fmtD = v => v ? new Date(v + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
    const hideBox = h('input', { type: 'checkbox', class: 'spx-switch', id: 'spx-bk-hide' });
    hideBox.checked = hideUnavailable;
    hideBox.addEventListener('change', () => { hideUnavailable = hideBox.checked; S.saveSettings({ bookingsHideClosed: hideUnavailable }); draw(); });
    const typeCounts = {}; entries.forEach(e => { typeCounts[e.type] = (typeCounts[e.type] || 0) + 1; });
    const typeSel = h('select', { class: 'spx-input spx-select', 'aria-label': 'Session type' },
      [['all', `All types (${entries.length})`], ...[...TYPES.map(t => t[0]), 'other'].filter(k => typeCounts[k]).map(k => [k, `${typeName(k)} (${typeCounts[k]})`])]
        .map(([v, l]) => { const o = h('option', { value: v, text: l }); if (v === typeF) o.selected = true; return o; }));
    if (typeF !== 'all' && !typeCounts[typeF]) typeF = 'all';
    typeSel.addEventListener('change', () => { typeF = typeSel.value; S.saveSettings({ bookingsType: typeF }); draw(); });
    const sortSel = h('select', { class: 'spx-input spx-select', 'aria-label': 'Sort sessions' },
      SORTS.map(([v, l]) => { const o = h('option', { value: v, text: `Sort: ${l}` }); if (v === sortBy) o.selected = true; return o; }));
    sortSel.addEventListener('change', () => { sortBy = sortSel.value; S.saveSettings({ bookingsSort: sortBy }); draw(); });
    const groupSel = h('select', { class: 'spx-input spx-select', 'aria-label': 'Group sessions' },
      GROUPS.map(([v, l]) => { const o = h('option', { value: v, text: l }); if (v === groupBy) o.selected = true; return o; }));
    groupSel.addEventListener('change', () => { groupBy = groupSel.value; S.saveSettings({ bookingsGroup: groupBy }); draw(); });
    const listHost = h('div', { class: 'spx-bk2-body' });
    const tabsHost = h('div');
    const subLine = h('p', { class: 'spx-sub' });

    root.append(
      h('header', { class: 'spx-dayhead' },
        h('div', { class: 'spx-dayhead-text' }, h('h2', { class: 'spx-day', text: 'Bookings' }), subLine),
        h('div', { class: 'spx-dayhead-tools' }, termPick)),
      h('div', { class: 'spx-bk2-controls' },
        h('div', { class: 'spx-bk2-row' }, h('div', null, rangeSeg, custom), h('div', { class: 'spx-bk2-filters' }, typeSel, groupSel, sortSel)),
        h('div', { class: 'spx-bk2-row' }, tabsHost, search)),
      listHost);

    function row(e) {
      if (e.row) return e.row;
      const st = e.st;
      const action = h('div', { class: 'spx-bk2-action' });
      const drawer = h('div', { class: 'spx-bk-drawer', hidden: true });
      if (e.form) {
        e.form.classList.add('spx-bk-form');
        e.form.querySelectorAll('input:not([type=hidden]), select, textarea').forEach(x => x.classList.add('spx-input'));
        e.form.querySelectorAll('label').forEach(x => x.classList.add('spx-bk-label'));
        const submit = e.form.querySelector('button[type=submit], button');
        const needsInput = !!e.form.querySelector('input:not([type=hidden]), textarea, select');
        const isCancel = /cancel|withdraw|leave/i.test(e.btnText + e.action);
        if (submit) { submit.className = 'spx-btn ' + (isCancel ? 'spx-btn-danger' : 'spx-btn-primary'); if (isCancel) submit.textContent = 'Cancel booking'; }
        if (e.action === 'book' && needsInput) {
          const label = st === 'waitlist' ? 'Join waitlist' : 'Book';
          if (submit) submit.textContent = st === 'waitlist' ? 'Join waitlist' : 'Confirm booking';
          drawer.append(e.form);
          const toggle = h('button', { type: 'button', class: 'spx-btn spx-btn-primary', 'aria-expanded': 'false', onclick: () => {
            const open = drawer.hidden; drawer.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
            toggle.textContent = open ? 'Close' : label; toggle.className = 'spx-btn ' + (open ? 'spx-btn-quiet' : 'spx-btn-primary');
            if (open) { const f = drawer.querySelector('input:not([type=hidden])'); f && f.focus(); }
          } }, label);
          action.append(toggle);
        } else action.append(e.form);
      }
      const statusText = { mine: 'Booked', open: '', waitlist: 'Full, waitlist open', soon: e.window ? `Opens ${tidy(e.window.split('→')[0].trim().replace(/, \d{4}/, ''))}` : 'Opening soon', full: 'Full', closed: 'Booking closed' }[st];
      const facts = [e.venue ? ['Venue', e.venue] : null, e.reward ? ['Reward', `${e.reward} points`] : null,
        st === 'mine' && e.cancelEnds ? ['Cancel by', tidy(e.cancelEnds.replace(/, \d{4}/, ''))] : null,
        (st === 'open' || st === 'waitlist') && e.window ? ['Book by', tidy((e.window.split('→')[1] || '').trim().replace(/, \d{4}/, ''))] : null].filter(Boolean);
      e.row = h('li', { class: `spx-bk2-row-item is-${st}` },
        h('div', { class: 'spx-bk2-time' },
          e.date ? h('small', { class: 'spx-bk2-date', text: e.date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) }) : null,
          e.time.split(' – ')[0] || '—'),
        h('div', { class: 'spx-bk2-main' },
          h('h3', { class: 'spx-title' }, st === 'mine' ? h('span', { class: 'spx-flag spx-flag-ok', text: 'Booked' }) : null, h('span', { text: e.title })),
          h('p', { class: 'spx-bk-time', text: e.time }),
          facts.length ? h('dl', { class: 'spx-meta' }, facts.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', { text: v })))) : null,
          drawer),
        h('div', { class: 'spx-bk2-side' },
          e.cap ? h('div', { class: 'spx-cap', title: `${e.cap[0]} of ${e.cap[1]} seats taken` },
            h('div', { class: 'spx-cap-bar' }, h('span', { style: { width: Math.min(100, (e.cap[0] / Math.max(1, e.cap[1])) * 100) + '%' } })),
            h('span', { class: 'spx-cap-text', text: `${e.cap[1] - e.cap[0] > 0 ? e.cap[1] - e.cap[0] + ' seats left' : 'No seats left'}` })) : null,
          statusText && st !== 'mine' ? h('span', { class: `spx-bk-status is-${st}`, text: statusText }) : null,
          action));
      return e.row;
    }

    function draw() {
      root.dataset.group = groupBy;
      entries.forEach(e => { e.st = state(e, mine); });
      const counts = { all: entries.length, mine: 0, open: 0 };
      entries.forEach(e => { if (e.st === 'mine') counts.mine++; if (e.st === 'open' || e.st === 'waitlist') counts.open++; });
      subLine.textContent = `${fmtD(fromVal)} to ${fmtD(toVal)}. ${counts.mine ? `You have ${counts.mine} booking${counts.mine === 1 ? '' : 's'}.` : 'You have no bookings in these dates.'}`;
      tabsHost.replaceChildren(h('div', { class: 'spx-seg', role: 'tablist', 'aria-label': 'Show' },
        [['all', 'All sessions'], ['mine', 'Your bookings'], ['open', 'Can book']].map(([k, l]) =>
          h('button', { type: 'button', role: 'tab', class: tab === k ? 'is-on' : '', 'aria-selected': String(tab === k), onclick: () => { tab = k; S.saveSettings({ bookingsFilter: k }); draw(); } }, l, h('span', { class: 'spx-count', text: String(counts[k]) })))),
        h('label', { class: 'spx-inline-switch', for: 'spx-bk-hide' }, hideBox, h('span', { text: 'Hide full and closed' })));

      const show = entries.filter(e => {
        if (query && !e.search.includes(query)) return false;
        if (typeF !== 'all' && e.type !== typeF) return false;
        if (tab === 'mine') return e.st === 'mine';
        if (tab === 'open') return e.st === 'open' || e.st === 'waitlist';
        if (hideUnavailable && (e.st === 'full' || e.st === 'closed')) return false;
        return true;
      });
      const nodes = [];
      const pinned = tab === 'all' ? show.filter(e => e.st === 'mine') : [];
      if (pinned.length) nodes.push(h('section', { class: 'spx-bk2-group is-mine' }, h('h3', { class: 'spx-bk2-day' }, 'Your bookings'), h('ol', { class: 'spx-bk2-list' }, pinned.map(row))));
      const seatsLeft = e => (e.cap ? e.cap[1] - e.cap[0] : -1);
      const mins = e => { const t = S.parseTime12(e.time); return t == null ? 9999 : t; };
      const cmp = {
        date: (a, b) => (a.date || 0) - (b.date || 0) || mins(a) - mins(b) || a.i - b.i,
        'date-desc': (a, b) => (b.date || 0) - (a.date || 0) || mins(b) - mins(a) || a.i - b.i,
        seats: (a, b) => seatsLeft(b) - seatsLeft(a) || (a.date || 0) - (b.date || 0),
        name: (a, b) => a.title.localeCompare(b.title) || (a.date || 0) - (b.date || 0)
      }[sortBy];
      const rest = show.filter(e => !pinned.includes(e)).sort(cmp);
      const groupSection = (label, list, strong) => nodes.push(h('section', { class: 'spx-bk2-group' },
        h('h3', { class: 'spx-bk2-day' }, strong ? h('strong', { text: strong }) : null, label, h('span', { class: 'spx-count', text: String(list.length) })),
        h('ol', { class: 'spx-bk2-list' }, list.map(row))));
      if (groupBy === 'type') {
        const order = [...TYPES.map(t => t[0]), 'other'];
        order.forEach(k => { const list = rest.filter(e => e.type === k); if (list.length) groupSection(typeName(k), list); });
      } else if (groupBy === 'none') {
        if (rest.length) groupSection(SORTS.find(x => x[0] === sortBy)[1], rest);
      } else {
        const byDay = new Map();
        rest.forEach(e => { const k = e.date ? iso(e.date) : 'none'; if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); });
        byDay.forEach((list, k) => {
          const d = k === 'none' ? null : new Date(k + 'T00:00');
          const label = d ? d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date not given';
          const rel = d ? (+d === +today ? 'Today, ' : (+d - +today === 864e5 ? 'Tomorrow, ' : '')) : '';
          groupSection(label, list, rel);
        });
      }
      const hiddenN = hideUnavailable && tab === 'all' ? entries.filter(e => (e.st === 'full' || e.st === 'closed') && (!query || e.search.includes(query))).length : 0;
      if (!nodes.length) nodes.push(h('div', { class: 'spx-empty' },
        h('p', { class: 'spx-empty-title', text: query ? 'No sessions match your search' : tab === 'mine' ? 'No bookings in these dates' : 'Nothing to book in these dates' }),
        h('p', { class: 'spx-sub', text: hiddenN ? `${hiddenN} full or closed sessions are hidden.` : 'Try a longer date range.' })));
      if (hiddenN && nodes.length) nodes.push(h('p', { class: 'spx-sub spx-bk2-foot' }, `${hiddenN} full or closed session${hiddenN === 1 ? ' is' : 's are'} hidden. `,
        h('button', { type: 'button', class: 'spx-textbtn', onclick: () => { hideBox.checked = false; hideBox.dispatchEvent(new Event('change')); } }, 'Show them')));
      listHost.replaceChildren(...nodes);
    }

    draw();
    try { mine = await myBookingIds(); draw(); } catch (e) { console.warn('[SEC+] bookings', e); }
    S.onSettings(s => { if (!s.enabled || !s.bookingsEnhance) location.reload(); });
  })();
})();
