/* SEC+ schedule — an agenda for the day.
 * Classes, events and project tasks in one list. Attendance steps, OTP and feedback live on each row.
 * The college's own cards are hidden (never deleted); "Original" brings them back. */
(() => {
  'use strict';
  if (!/^\/academics\/people_schedule\/?$/.test(location.pathname)) return;
  const S = globalThis.SecPlus;
  const { h, icon, txt } = S;
  const POLL_MS = 15000;            // quiet check for OTP / feedback while a session is running

  // ---------------------------------------------------------------- read the page
  function selectedDate() {
    const q = new URLSearchParams(location.search);
    let y = +q.get('year'), m = +q.get('month'), d = +q.get('day');
    if (!(y && m && d)) {
      const act = document.querySelector('.people-schedule-dates a.text-primary');
      if (act) { const p = new URL(act.getAttribute('href'), location.href).searchParams; y = +p.get('year'); m = +p.get('month'); d = +p.get('day'); }
    }
    const now = new Date();
    if (!(y && m && d)) { y = now.getFullYear(); m = now.getMonth() + 1; d = now.getDate(); }
    return new Date(y, m - 1, d);
  }

  const titleCase = s => s.toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase()).replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii)\b/g, w => w.toUpperCase());

  function parseCard(card, index) {
    const left = card.querySelector('.col-md-9') || card;
    const title = txt(left.querySelector('p.fw-semibold, h5, .fw-semibold'));
    const meta = {}; let timeText = '';
    left.querySelectorAll('p.small, .small').forEach(p => {
      const t = txt(p);
      if (/\d{1,2}:\d{2}\s*[AP]M\s*-\s*\d{1,2}:\d{2}\s*[AP]M/i.test(t)) { timeText = t; return; }
      const m = /^([A-Z ][A-Z ]+?)\s*:\s*(.*)$/.exec(t);
      if (m) meta[m[1].trim()] = m[2].trim();
    });
    const badges = [...left.querySelectorAll('.badge')].map(txt).filter(Boolean);
    const main = card.querySelector('a.btn-outline-primary');
    const gear = card.querySelector('a.btn-outline-secondary');
    const href = main ? main.getAttribute('href') : '';
    const url = href ? new URL(href, location.origin) : null;
    const kind = /event_attendance_process/.test(href) ? 'event' : (/attendance_process/.test(href) ? 'class' : 'other');
    const [startT, endT] = timeText.split('-').map(s => S.parseTime12(s));
    const parts = title.split(/\s+[–-]\s+/);
    const code = kind === 'event' ? '' : (parts.length > 1 ? parts[0].trim() : '');
    const rawName = parts.length > 1 ? parts.slice(1).join(' – ').trim() : title;
    const gearHref = gear ? gear.getAttribute('href') : '';
    const slotId = (url && url.searchParams.get('slot_id')) || ((/studentsubjects\/(\d+)\//.exec(gearHref) || [])[1]) || null;
    return {
      index, card, kind, title, code, name: /[a-z]/.test(rawName) ? rawName : titleCase(rawName),
      meta, startT, endT, badges, href, gearHref, slotId,
      key: kind + ':' + (code || rawName).toUpperCase()
    };
  }

  // Project tasks are loaded by the portal into its own section; we read what it renders.
  function parseTasks() {
    const out = [];
    document.querySelectorAll('[data-schedule-tasks] section[data-task-period]').forEach((sec, i) => {
      const head = txt(sec.querySelector('h3, .card-header'));
      const m = /(\d{1,2}(?::\d{2})?)\s*[–-]\s*(\d{1,2}(?::\d{2})?)\s*([AP]M)/i.exec(head);
      let startT = null, endT = null;
      if (m) {
        const fix = (t) => (t.includes(':') ? t : t + ':00') + ' ' + m[3];
        startT = S.parseTime12(fix(m[1])); endT = S.parseTime12(fix(m[2]));
      }
      const rows = [...sec.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')]).filter(tds => tds.length >= 3)
        .map(tds => ({
          work: txt(tds[0]), status: txt(tds[1]), dates: txt(tds[2]),
          link: (tds[3] && tds[3].querySelector('a[href]')) ? tds[3].querySelector('a[href]').getAttribute('href') : (tds[0].querySelector('a[href]') || {}).getAttribute?.('href') || ''
        }));
      if (!rows.length) return;
      const period = sec.dataset.taskPeriod || String(i);
      out.push({
        index: 1000 + i, kind: 'task', key: 'task:' + period.toUpperCase(),
        title: /undated/i.test(head) ? 'Undated project tasks' : 'Project tasks to review',
        name: /undated/i.test(head) ? 'Undated project tasks' : 'Project tasks to review',
        code: '', meta: {}, startT, endT, badges: [], tasks: rows, card: sec,
        href: (document.querySelector('a[href^="/projects/schedule-tasks/"]') || {}).getAttribute?.('href') || '/projects/'
      });
    });
    return out;
  }

  // ---------------------------------------------------------------- attendance figures
  function readAttendance(text) {
    const n = rx => { const m = rx.exec(text); return m ? [+m[1], +m[2]] : null; };
    const pct = /Overall Attendance\s*([\d.]+)\s*%/i.exec(text);
    const present = n(/Present\s*([\d.]+)\s*\/\s*([\d.]+)/i);
    return {
      pct: pct ? +pct[1] : null,
      present: present ? present[0] : null,
      total: present ? present[1] : null,
      absent: (n(/Absent\s*([\d.]+)\s*\/\s*([\d.]+)/i) || [null])[0],
      leave: (n(/Leave\s*([\d.]+)\s*\/\s*([\d.]+)/i) || [null])[0],
      ml: (n(/(?<![A-Za-z])ML\s*([\d.]+)\s*\/\s*([\d.]+)/) || [null])[0],
      od: (n(/(?<![A-Za-z])OD\s*([\d.]+)\s*\/\s*([\d.]+)/) || [null])[0],
      calc: (/Calculated\s*([\d-]+\s[\d:]+)/.exec(text) || [])[1] || ''
    };
  }

  async function loadAttendance(slotIds) {
    const { attCache } = await S.store.get('attCache');
    let map = attCache && Date.now() - attCache.at < 15 * 60 * 1000 ? attCache.map : null;
    if (!map) {
      map = {};
      const { doc } = await S.fetchDoc('/academics/studentsubjects/');
      doc.querySelectorAll('main .card').forEach(c => {
        const a = c.querySelector('a[href^="/academics/studentsubjects/"]');
        const id = a && (/studentsubjects\/(\d+)\//.exec(a.getAttribute('href')) || [])[1];
        if (id) map[id] = readAttendance(txt(c));
      });
    }
    // Detail pages give the full breakdown (Leave, ML) and cover subjects from other terms.
    const need = [...new Set(slotIds.filter(Boolean))].filter(id => !map[id] || !map[id].tried).slice(0, 10);
    for (const id of need) {
      try { const { doc } = await S.fetchDoc(`/academics/studentsubjects/${encodeURIComponent(id)}/`); map[id] = Object.assign(readAttendance(txt(doc.querySelector('main'))), { tried: true }); }
      catch { map[id] = Object.assign(map[id] || { pct: null }, { tried: true }); }
    }
    await S.store.set({ attCache: { at: attCache && attCache.map === map ? attCache.at : Date.now(), map } });
    return map;
  }

  function attPlan(a, target) {
    if (!a || a.present === null || !a.total) return '';
    const T = target / 100, p = a.present, t = a.total;
    if (p / t >= T) { const k = Math.floor(p / T - t); return k > 0 ? `You can miss ${k} more and stay at ${target}%.` : `Exactly at ${target}%. Attend the next session.`; }
    return `Attend the next ${Math.ceil((T * t - p) / (1 - T))} in a row to reach ${target}%.`;
  }

  // ---------------------------------------------------------------- attendance process page
  function parseProcess(doc, html) {
    if (!doc.getElementById('attendance-process-root') && !doc.getElementById('event-attendance-process-root')) return null;
    const forms = {};
    doc.querySelectorAll('form[data-otp-form]').forEach(f => { forms[(f.dataset.otpType || 'in').toLowerCase()] = true; });
    const steps = [...doc.querySelectorAll('.timeline .timeline-item')].map(it => ({
      label: txt(it.querySelector('.fw-semibold')),
      done: !!it.querySelector('.timeline-dot.completed'),
      current: !!it.querySelector('.timeline-dot.current')
    }));
    const one = rx => { const m = rx.exec(html); return m ? m[1] : null; };
    const fb = /feedbackConfig\s*=\s*\{\s*postUrl:\s*"([^"]+)",\s*allowed:\s*(true|false),\s*submitted:\s*(true|false)/.exec(html);
    return {
      forms, steps, doc,
      peopleId: one(/studentPeopleId:\s*Number\("(\d+)"\)/),
      slotsessionId: one(/slotsessionId:\s*Number\("(\d+)"\)/),
      otpUrl: one(/otpConfig\s*=\s*\{\s*postUrl:\s*"([^"]+)"/),
      fbUrl: fb ? fb[1] : null,
      fbAllowed: fb ? fb[2] === 'true' : false,
      fbSubmitted: fb ? fb[3] === 'true' : /Feedback completed/i.test(txt(doc.body)),
      fbForm: !!doc.querySelector('[data-feedback-form]')
    };
  }

  const STEP_NAMES = [
    [/started/i, 'Started'], [/^IN OTP/i, 'In OTP'], [/^IN APPROVAL/i, 'In approved'],
    [/^OUT OTP/i, 'Out OTP'], [/^OUT APPROVAL/i, 'Out approved'], [/feedback/i, 'Feedback'], [/recorded/i, 'Recorded']
  ];
  const stepName = l => (STEP_NAMES.find(([rx]) => rx.test(l)) || [null, l])[1];

  // ---------------------------------------------------------------- state & helpers
  let st = null;

  function clock(mins) {
    if (mins === null || mins === undefined || isNaN(mins)) return { t: '', ap: '' };
    const m = ((mins % 1440) + 1440) % 1440; let hh = Math.floor(m / 60);
    const ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12;
    return { t: `${hh}:${String(m % 60).padStart(2, '0')}`, ap };
  }

  function timing(item) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const cmp = Math.sign(st.date - today);
    if (cmp < 0) return 'past';
    if (cmp > 0) return 'later';
    const now = new Date(); const n = now.getHours() * 60 + now.getMinutes();
    let end = item.endT; if (end !== null && item.startT !== null && end < item.startT) end += 1440;
    if (end !== null && n > end) return 'past';
    if (item.startT !== null && n >= item.startT - 10) return 'live';
    return 'later';
  }

  const startOfToday = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
  const hasAttendance = it => (it.kind === 'class' || it.kind === 'event') && !!it.href;

  // ---------------------------------------------------------------- menu (⋯)
  let openMenu = null;
  function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; document.removeEventListener('click', outside, true); document.removeEventListener('keydown', escMenu); } }
  function outside(e) { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }
  function escMenu(e) { if (e.key === 'Escape') { const b = openMenu && openMenu._btn; closeMenu(); b && b.focus(); } }
  function showMenu(btn, entries) {
    closeMenu();
    const menu = h('div', { class: 'spx-menu', role: 'menu' },
      entries.filter(Boolean).map(e => e.href
        ? h('a', { class: 'spx-menu-item', role: 'menuitem', href: e.href }, icon(e.icon), h('span', { text: e.label }))
        : h('button', { class: 'spx-menu-item', role: 'menuitem', type: 'button', onclick: () => { closeMenu(); e.run(); } }, icon(e.icon), h('span', { text: e.label }))));
    menu._btn = btn;
    btn.parentElement.append(menu);
    openMenu = menu;
    setTimeout(() => { document.addEventListener('click', outside, true); document.addEventListener('keydown', escMenu); }, 0);
    const first = menu.querySelector('.spx-menu-item'); first && first.focus();
  }

  async function toggleHidden(item) {
    const cur = await S.getSettings(); const next = Object.assign({}, cur.hiddenItems);
    if (next[item.key]) delete next[item.key]; else next[item.key] = { label: item.name || item.title, at: Date.now() };
    S.saveSettings({ hiddenItems: next });
  }

  // ---------------------------------------------------------------- render
  function build() {
    const s = st.settings, hidden = s.hiddenItems || {};
    const all = [...st.items, ...st.tasks].sort((a, b) => (a.startT ?? 9999) - (b.startT ?? 9999) || a.index - b.index);
    const visible = all.filter(i => s.showHidden || !hidden[i.key]);
    const hiddenCount = all.filter(i => hidden[i.key]).length;

    let nextMarked = false;
    all.forEach(it => { it.when = timing(it); if (it.when === 'later' && st.isToday && !nextMarked && !hidden[it.key]) { it.when = 'next'; nextMarked = true; } });

    const remaining = all.filter(i => !hidden[i.key] && (i.when === 'later' || i.when === 'next' || i.when === 'live')).length;
    const dateLine = st.date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
    const summary = st.isToday
      ? (visible.length ? `${visible.length} on your schedule, ${remaining} still to go` : 'Nothing on your schedule')
      : `${visible.length} on your schedule`;

    const head = h('header', { class: 'spx-dayhead' },
      h('div', { class: 'spx-dayhead-text' },
        h('h2', { class: 'spx-day', text: st.isToday ? `Today, ${dateLine.replace(/^\w+,?\s*/, '')}` : dateLine }),
        h('p', { class: 'spx-sub' }, summary,
          hiddenCount ? h('button', { type: 'button', class: 'spx-textbtn', onclick: () => S.saveSettings({ showHidden: !s.showHidden }) },
            s.showHidden ? `Hide ${hiddenCount} hidden` : `Show ${hiddenCount} hidden`) : null)),
      h('div', { class: 'spx-dayhead-tools' },
        h('div', { class: 'spx-seg', role: 'group', 'aria-label': 'View' },
          h('button', { type: 'button', class: 'is-on', 'aria-pressed': 'true' }, 'Agenda'),
          h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => S.saveSettings({ scheduleView: false }) }, 'Original')),
        h('button', { type: 'button', class: 'spx-iconbtn', title: 'Check attendance status now', 'aria-label': 'Check attendance status now', onclick: () => refreshAll(true) }, icon('arrow-clockwise')),
        h('button', { type: 'button', class: 'spx-iconbtn', title: 'SEC+ settings', 'aria-label': 'SEC+ settings', onclick: () => S.openSettings && S.openSettings() }, icon('gear'))));

    const list = h('ol', { class: 'spx-agenda', 'aria-label': 'Sessions' });
    if (!visible.length) {
      list.append(h('li', { class: 'spx-empty' },
        h('p', { class: 'spx-empty-title', text: hiddenCount ? 'Everything here is hidden' : 'No sessions this day' }),
        h('p', { class: 'spx-sub', text: hiddenCount ? 'Use "Show hidden" above to see them.' : 'Pick another day from the strip above.' })));
    }
    visible.forEach(it => { list.append(renderRow(it, !!hidden[it.key])); if (it.lastProc !== undefined) renderAttendance(it, it.lastProc); });

    const root = h('section', { class: 'spx spx-schedule', 'aria-label': 'Schedule' }, head, list);
    if (st.root) st.root.replaceWith(root); else st.anchor.before(root);
    st.root = root;
    st.items.forEach(i => i.card.classList.add('sp-orig-hidden'));
    const tasksSection = document.querySelector('main section[data-schedule-tasks]');
    if (tasksSection) tasksSection.classList.add('sp-orig-hidden');
  }

  function renderRow(it, isHidden) {
    const s = st.settings;
    const a = it.slotId && st.att ? st.att[it.slotId] : null;
    const start = clock(it.startT), end = clock(it.endT);

    const metaPairs = [];
    if (it.code) metaPairs.push(['Code', it.code]);
    if (it.meta.SLOT) metaPairs.push(['Slot', it.meta.SLOT]);
    if (it.meta.TYPE) metaPairs.push(['Type', titleCase(it.meta.TYPE)]);
    if (it.meta.VENUE && it.meta.VENUE !== 'Not Available') metaPairs.push(['Room', it.meta.VENUE]);
    if (it.meta.PURPOSE && it.meta.PURPOSE !== '-') metaPairs.push(['Purpose', it.meta.PURPOSE]);

    let figure = null;
    if (a && a.pct !== null) {
      const tone = S.pctColor(a.pct, s.attendanceTarget);
      figure = h('div', { class: `spx-att spx-tone-${tone}`, title: `${a.present} of ${a.total} sessions present` },
        h('span', { class: 'spx-att-num', text: (a.pct % 1 ? a.pct.toFixed(1) : String(a.pct)) + '%' }),
        h('span', { class: 'spx-att-label', text: 'attendance' }));
    }

    const moreBtn = h('button', { type: 'button', class: 'spx-iconbtn spx-more', 'aria-haspopup': 'menu', 'aria-label': 'More actions', title: 'More actions' }, icon('three-dots'));
    moreBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (openMenu && openMenu._btn === moreBtn) { closeMenu(); return; }
      showMenu(moreBtn, [
        it.kind === 'class' && it.href ? { icon: 'clipboard-check', label: 'Open attendance page', href: it.href } : null,
        it.kind === 'event' && it.href ? { icon: 'calendar-event', label: 'Open event page', href: it.href } : null,
        it.kind === 'task' ? { icon: 'kanban', label: 'Open project tasks', href: it.href } : null,
        it.gearHref ? { icon: 'journal-text', label: it.kind === 'event' ? 'Event details' : 'Subject details', href: it.gearHref } : null,
        hasAttendance(it) && st.isToday ? { icon: 'arrow-clockwise', label: 'Check status now', run: () => refreshItem(it, true) } : null,
        { icon: isHidden ? 'eye' : 'eye-slash', label: isHidden ? 'Show on my schedule' : (it.kind === 'class' ? 'Hide this subject' : 'Hide this'), run: () => toggleHidden(it) }
      ]);
    });

    const body = h('div', { class: 'spx-row-body' });
    it.bodyEl = body;
    if (it.kind === 'task') {
      body.append(h('ul', { class: 'spx-tasks' }, it.tasks.map(t => h('li', null,
        h('span', { class: 'spx-task-work', text: t.work }),
        h('span', { class: 'spx-task-status', text: t.status }),
        h('span', { class: 'spx-task-dates', text: t.dates })))));
    } else if (hasAttendance(it) && st.date <= startOfToday() && it.when !== 'later' && it.when !== 'next') {
      body.append(h('p', { class: 'spx-quiet' }, h('span', { class: 'spx-spin', 'aria-hidden': 'true' }), 'Checking attendance…'));
    } else if (hasAttendance(it) && st.isToday) {
      body.append(h('p', { class: 'spx-quiet', text: `Attendance opens when the ${it.kind === 'event' ? 'event' : 'class'} starts.` }));
    }

    if (a && a.pct !== null && it.when !== 'past') {
      const parts = [];
      if (a.present !== null) parts.push(`${a.present} present`);
      if (a.absent) parts.push(`${a.absent} absent`);
      if (a.leave) parts.push(`${a.leave} leave`);
      if (a.ml) parts.push(`${a.ml} medical`);
      if (a.od) parts.push(`${a.od} on duty`);
      const plan = attPlan(a, s.attendanceTarget);
      let withMl = '';
      if (s.countMedicalLeave && (a.ml || a.od) && a.total) withMl = ` Counting medical leave and on duty: ${(((a.present + (a.ml || 0) + (a.od || 0)) / a.total) * 100).toFixed(1)}%.`;
      body.append(h('p', { class: 'spx-attline' }, h('span', { text: parts.join(', ') + (a.total ? ` of ${a.total}.` : '.') }), plan ? ' ' + plan : '', withMl));
    }

    const kindLabel = it.kind === 'event' ? 'Event' : it.kind === 'task' ? 'Project' : '';
    const el = h('li', { class: `spx-row is-${it.when}${isHidden ? ' is-hidden' : ''}`, dataset: { key: it.key } },
      h('div', { class: 'spx-time', 'aria-label': `${start.t} ${start.ap} to ${end.t} ${end.ap}` },
        h('span', { class: 'spx-time-start' }, start.t || '—', h('small', { text: start.ap })),
        end.t ? h('span', { class: 'spx-time-end', text: `${end.t} ${end.ap}` }) : null),
      h('div', { class: 'spx-row-main' },
        h('div', { class: 'spx-row-head' },
          h('div', { class: 'spx-row-titles' },
            h('h3', { class: 'spx-title' },
              it.when === 'live' ? h('span', { class: 'spx-flag spx-flag-now', text: 'Now' }) : null,
              it.when === 'next' ? h('span', { class: 'spx-flag', text: 'Next' }) : null,
              kindLabel ? h('span', { class: 'spx-kind', text: kindLabel }) : null,
              h('span', { text: it.name })),
            metaPairs.length ? h('dl', { class: 'spx-meta' }, metaPairs.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', { text: v })))) : null,
            it.badges.length ? h('p', { class: 'spx-quiet', text: it.badges.join(', ') }) : null),
          h('div', { class: 'spx-row-side' }, figure, h('div', { class: 'spx-menuwrap' }, moreBtn))),
        body));
    it.el = el;
    return el;
  }

  // ---------------------------------------------------------------- attendance block
  function progress(steps, finished) {
    if (!steps || !steps.length) return null;
    const curIdx = steps.findIndex(x => x.current);
    const firstOpen = steps.findIndex(x => !x.done);
    const active = curIdx >= 0 ? curIdx : (finished ? -1 : firstOpen);
    return h('ol', { class: 'spx-steps', 'aria-label': 'Attendance progress' },
      steps.map((x, i) => h('li', {
        class: x.done ? 'is-done' : (i === active ? 'is-active' : ''),
        'aria-current': i === active ? 'step' : null
      }, h('span', { class: 'spx-step-mark', 'aria-hidden': 'true' }, x.done ? icon('check') : null), h('span', { class: 'spx-step-label', text: stepName(x.label) }))));
  }

  function msg(el, text, tone) { el.textContent = text; el.className = 'spx-msg' + (tone ? ' is-' + tone : ''); }

  function otpForm(it, proc, type) {
    const L = type === 'out' ? 'Out' : 'In';
    const input = h('input', { class: 'spx-input spx-otp', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '12', placeholder: 'Enter OTP', 'aria-label': `${L} OTP` });
    const out = h('p', { class: 'spx-msg', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', { class: 'spx-btn spx-btn-primary', type: 'submit' }, `Mark ${L.toLowerCase()}`);
    return h('form', { class: 'spx-action', onsubmit: async e => {
      e.preventDefault();
      const otp = input.value.trim();
      if (!/^[A-Za-z0-9]{3,12}$/.test(otp)) { msg(out, `Enter the ${L.toLowerCase()} OTP your ${it.kind === 'event' ? 'organiser' : 'faculty'} shared.`, 'bad'); input.focus(); return; }
      if (!proc.otpUrl || !proc.peopleId || !proc.slotsessionId) { msg(out, 'This session could not be read. Open the attendance page from the ⋯ menu.', 'bad'); return; }
      btn.disabled = input.disabled = true; msg(out, 'Sending…');
      try {
        const r = await S.postJSON(proc.otpUrl, { slotsessionid: +proc.slotsessionId, peopleid: +proc.peopleId, otp, otp_type: type }, proc.doc);
        if (!r.ok || !r.data || r.data.ok !== true) msg(out, (r.data && typeof r.data.detail === 'string' && r.data.detail) || `${L} OTP was not accepted. Check it and try again.`, 'bad');
        else { msg(out, r.data.already_marked ? `${L} OTP was already marked.` : `${L} OTP sent. Waiting for approval.`, 'good'); input.value = ''; setTimeout(() => refreshItem(it, true), 1200); }
      } catch (err) { msg(out, err.message === 'signed-out' ? 'You are signed out. Reload the page and sign in.' : `${L} OTP could not be sent. Try again.`, 'bad'); }
      finally { btn.disabled = input.disabled = false; }
    } }, h('label', { class: 'spx-action-label', text: `${L} OTP is open` }), h('div', { class: 'spx-action-row' }, input, btn), out);
  }

  async function sendFeedback(proc, rating, comments) {
    const r = await S.postJSON(proc.fbUrl, { rating, comments }, proc.doc);
    if (!r.ok || !r.data || !(r.data.ok || r.data.already_submitted)) throw new Error((r.data && r.data.detail) || 'Feedback was not accepted.');
  }

  function feedbackForm(it, proc) {
    const s = st.settings;
    let rating = Math.min(5, Math.max(1, +s.feedbackRating || 5));
    const stars = h('div', { class: 'spx-stars', role: 'radiogroup', 'aria-label': 'Rating' });
    const paint = () => [...stars.children].forEach((b, i) => { b.classList.toggle('is-on', i < rating); b.setAttribute('aria-checked', String(i + 1 === rating)); });
    for (let i = 1; i <= 5; i++) stars.append(h('button', { type: 'button', class: 'spx-star', role: 'radio', 'aria-label': `${i} of 5`, onclick: () => { rating = i; paint(); } }, icon('star-fill')));
    paint();
    const comment = h('input', { class: 'spx-input', maxlength: '300', value: s.feedbackComment || 'Good', 'aria-label': 'Comment' });
    const out = h('p', { class: 'spx-msg', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', { class: 'spx-btn spx-btn-primary', type: 'submit' }, 'Send feedback');
    return h('form', { class: 'spx-action', onsubmit: async e => {
      e.preventDefault();
      const c = comment.value.trim();
      if (!c) { msg(out, 'Write a short comment first.', 'bad'); comment.focus(); return; }
      btn.disabled = true; msg(out, 'Sending…');
      try { await sendFeedback(proc, rating, c); msg(out, 'Feedback sent.', 'good'); setTimeout(() => refreshItem(it, true), 1000); }
      catch (err) { msg(out, err.message, 'bad'); btn.disabled = false; }
    } }, h('label', { class: 'spx-action-label', text: 'Feedback is open' }), h('div', { class: 'spx-action-row' }, stars, comment, btn), out);
  }

  const autoSent = new Set();
  async function maybeAutoFeedback(it, proc) {
    const s = st.settings;
    if (!s.feedbackAuto || !proc || !proc.fbForm || !proc.fbAllowed || proc.fbSubmitted || !proc.fbUrl) return false;
    const id = proc.fbUrl;
    if (autoSent.has(id)) return true;
    autoSent.add(id);
    try { await sendFeedback(proc, Math.min(5, Math.max(1, +s.feedbackRating || 5)), (s.feedbackComment || 'Good').slice(0, 300)); it.autoNote = 'Feedback sent automatically with your default rating.'; return true; }
    catch (e) { autoSent.delete(id); it.autoNote = 'Automatic feedback failed: ' + e.message; return false; }
  }

  // What happened in a finished session, in one word or two.
  function outcome(proc) {
    const done = new Set(proc.steps.filter(x => x.done).map(x => stepName(x.label)));
    const hasOut = proc.steps.some(x => /^OUT/i.test(x.label));
    if (done.has('Recorded')) return ['present', 'Present'];
    if (done.has('Out approved') || (done.has('In approved') && !hasOut)) return ['present', 'Present, final record pending'];
    if (done.has('In approved')) return ['pending', 'In approved, out not marked'];
    if (done.has('In OTP') || done.has('Out OTP')) return ['pending', 'OTP entered, not approved yet'];
    return ['absent', 'Absent'];
  }

  function renderAttendance(it, proc) {
    const box = it.bodyEl; if (!box) return;
    box.querySelectorAll('.spx-steps, .spx-action, .spx-quiet, .spx-state').forEach(n => n.remove());
    const nodes = [];
    if (!proc) { nodes.push(h('p', { class: 'spx-quiet', text: 'Status is not available here. Use the ⋯ menu to open the attendance page.' })); }
    else if (it.when === 'past') {
      const [tone, text] = outcome(proc);
      nodes.push(h('p', { class: `spx-outcome is-${tone}` }, icon(tone === 'present' ? 'check-circle-fill' : tone === 'absent' ? 'x-circle-fill' : 'clock-fill'), h('span', { text })));
      const fbOpen = proc.fbForm && proc.fbAllowed && !proc.fbSubmitted && proc.fbUrl;
      if (fbOpen && !st.settings.feedbackAuto) nodes.push(feedbackForm(it, proc));
      if (it.autoNote) nodes.push(h('p', { class: 'spx-state', text: it.autoNote }));
    }
    else {
      const p = progress(proc.steps, false); if (p) nodes.push(p);
      if (proc.forms.in) nodes.push(otpForm(it, proc, 'in'));
      if (proc.forms.out) nodes.push(otpForm(it, proc, 'out'));
      const fbOpen = proc.fbForm && proc.fbAllowed && !proc.fbSubmitted && proc.fbUrl;
      if (fbOpen && !st.settings.feedbackAuto) nodes.push(feedbackForm(it, proc));
      if (!proc.forms.in && !proc.forms.out && !fbOpen) {
        const done = proc.steps.filter(x => x.done).map(x => x.label.toUpperCase());
        let line;
        if (done.some(d => /RECORDED/.test(d))) line = 'Attendance recorded.';
        else if (proc.fbSubmitted) line = 'Feedback sent. Waiting for the final record.';
        else if (done.includes('OUT APPROVAL')) line = 'Out approved.';
        else if (done.includes('OUT OTP ENTRY')) line = 'Out OTP sent. Waiting for approval.';
        else if (done.includes('IN APPROVAL')) line = 'In approved. The out OTP will appear here when it opens.';
        else if (done.includes('IN OTP ENTRY')) line = 'In OTP sent. Waiting for approval.';
        else if (it.when === 'past') line = 'No OTP was entered for this session.';
        else line = 'Waiting for the OTP. It appears here as soon as it opens.';
        nodes.push(h('p', { class: 'spx-state', text: line }));
      }
      if (it.autoNote) nodes.push(h('p', { class: 'spx-state', text: it.autoNote }));
    }
    box.prepend(...nodes);
  }

  // ---------------------------------------------------------------- loading
  const inflight = new Map();
  async function loadProcess(it) {
    const k = it.href;
    if (inflight.has(k)) return inflight.get(k);
    const p = S.fetchDoc(it.href).then(({ doc, html }) => parseProcess(doc, html)).finally(() => inflight.delete(k));
    inflight.set(k, p);
    return p;
  }

  async function refreshItem(it, force) {
    if (!hasAttendance(it) || st.date > startOfToday() || !it.bodyEl || !it.el || !it.el.isConnected) return;
    if (!force && (it.when === 'later' || it.when === 'next')) return;
    const a = document.activeElement;
    if (a && it.el.contains(a) && a.tagName === 'INPUT' && a.value) return;   // never wipe what you're typing
    try {
      let proc = await loadProcess(it);
      if (await maybeAutoFeedback(it, proc)) proc = await loadProcess(it);
      const sig = proc ? JSON.stringify([proc.forms, proc.steps, proc.fbAllowed, proc.fbSubmitted, it.autoNote]) : 'none';
      if (sig === it.sig && it.lastProc !== undefined) return;            // nothing changed, don't re-render
      it.sig = sig; it.lastProc = proc; renderAttendance(it, proc);
    } catch (e) {
      it.bodyEl.querySelectorAll('.spx-quiet, .spx-state').forEach(n => n.remove());
      it.bodyEl.prepend(h('p', { class: 'spx-state is-bad', text: e.message === 'signed-out' ? 'You are signed out. Reload the page and sign in.' : 'Status could not be loaded. Try "Check status now" from the ⋯ menu.' }));
    }
  }

  async function refreshAll(force) {
    const queue = [...st.items].filter(it => hasAttendance(it) && (force || it.when === 'live' || it.when === 'past' && it.lastProc === undefined));
    await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await refreshItem(queue.shift(), force); }));
  }

  let poll = null;
  function startPolling() {
    clearInterval(poll);
    if (!st.isToday) return;
    poll = setInterval(() => {
      if (document.hidden || !st.root) return;
      st.items.filter(it => it.when === 'live').forEach(it => refreshItem(it));
    }, POLL_MS);
  }

  // ---------------------------------------------------------------- lifecycle
  function teardown() {
    clearInterval(poll); closeMenu();
    if (st && st.root) { st.root.remove(); st.root = null; }
    document.querySelectorAll('.sp-orig-hidden').forEach(el => el.classList.remove('sp-orig-hidden'));
  }

  function showOriginalBar() {
    if (document.querySelector('.spx-backbar')) return;
    st.anchor.before(h('div', { class: 'spx spx-backbar' },
      h('span', { text: 'You are viewing the college\'s original schedule.' }),
      h('button', { type: 'button', class: 'spx-textbtn', onclick: () => S.saveSettings({ scheduleView: true }) }, 'Switch to agenda')));
  }

  S.safe('schedule', async () => {
    const container = document.querySelector('main .container.mt-3') || document.querySelector('main .container');
    if (!container) return;
    const cards = [...container.querySelectorAll(':scope > .card')].filter(c => c.querySelector('a.btn-outline-primary'));
    const anchor = container.querySelector(':scope > section[data-schedule-tasks]') || container.querySelector(':scope > .card') || container.lastElementChild;
    const date = selectedDate(); const today = new Date(); today.setHours(0, 0, 0, 0);
    st = { container, anchor, date, isToday: +date === +today, settings: await S.getSettings(), items: cards.map(parseCard), tasks: [], root: null, att: null };

    const render = () => {
      document.querySelector('.spx-backbar')?.remove();
      if (!st.settings.enabled) { teardown(); return; }
      if (!st.settings.scheduleView) { teardown(); showOriginalBar(); return; }
      build(); refreshAll(false); startPolling();
    };
    render();

    // Project tasks arrive later from the portal's own script.
    const taskRoot = document.querySelector('[data-schedule-tasks]');
    if (taskRoot) {
      const sync = S.debounce(() => { st.tasks = parseTasks(); if (st.root && !st.root.contains(document.activeElement)) build(); }, 250);
      new MutationObserver(sync).observe(taskRoot, { childList: true, subtree: true });
      sync();
    }

    loadAttendance(st.items.map(i => i.slotId))
      .then(map => { st.att = map; if (st.root && !st.root.contains(document.activeElement)) build(); })
      .catch(e => console.warn('[SEC+] attendance', e));

    S.onSettings(s => { st.settings = s; render(); });
    setInterval(() => { if (st.root && !document.hidden && !st.root.contains(document.activeElement) && !openMenu) build(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && st.root) refreshAll(false); });
  })();
})();
