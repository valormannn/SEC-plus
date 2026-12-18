/* SEC+ settings drawer, profile-menu entries, sidebar "My Subjects" link, start page. */
(() => {
  'use strict';
  const S = globalThis.SecPlus;
  const { h, icon } = S;

  const PAGES = [
    ['', 'Portal home'],
    ['/academics/people_schedule/', 'Schedule'],
    ['/academics/studentsubjects/#my-subjects', 'My Subjects'],
    ['/academicevents/event-booking/', 'Bookings'],
    ['/rewards/my-reward-points/', 'Reward points'],
    ['/academics/workflow-requests/', 'Workflow requests']
  ];

  function redirectStartPage(s) {
    if (!s.enabled || !s.defaultPage || location.pathname !== '/') return;
    if (sessionStorage.getItem('secplus-landed')) return;
    sessionStorage.setItem('secplus-landed', '1');
    if (PAGES.some(p => p[0] === s.defaultPage)) location.replace(s.defaultPage);
  }

  // ---- sidebar: "My Subjects" under Schedule
  function injectSidebar(s) {
    if (!s.enabled) return;
    const nav = document.querySelector('#layoutSidenav_nav .sb-sidenav-menu .nav');
    if (!nav || nav.querySelector('.spx-nav')) return;
    const schedule = nav.querySelector('a.nav-link[href="/academics/people_schedule/"]');
    const here = location.pathname === '/academics/studentsubjects/' && location.hash === '#my-subjects';
    const link = h('a', { class: 'nav-link spx-nav' + (here ? ' active' : ''), href: '/academics/studentsubjects/#my-subjects' },
      h('div', { class: 'sb-nav-link-icon' }, icon('mortarboard')), 'My Subjects');
    if (here) nav.querySelectorAll('a.nav-link.active').forEach(a => a !== link && a.classList.remove('active'));
    if (schedule) schedule.after(link); else nav.prepend(link);
  }

  // ---- profile menu
  function injectMenu(s) {
    const menu = [...document.querySelectorAll('ul.dropdown-menu')].find(m => /Logout/.test(m.textContent));
    if (!menu || menu.querySelector('.spx-menu-li')) return;
    menu.prepend(
      h('li', { class: 'spx-menu-li' }, h('a', { class: 'dropdown-item', href: '#', onclick: e => { e.preventDefault(); openPanel(); } }, 'SEC+ settings')),
      h('li', { class: 'spx-menu-li' }, h('a', { class: 'dropdown-item', href: '#', onclick: async e => {
        e.preventDefault(); await S.saveSettings({ enabled: !(await S.getSettings()).enabled }); location.reload();
      } }, s.enabled ? 'Turn SEC+ off' : 'Turn SEC+ on')),
      h('li', { class: 'spx-menu-li' }, h('hr', { class: 'dropdown-divider' })));
  }

  // ---- drawer
  let panel = null, lastFocus = null;
  async function openPanel() {
    const s = await S.getSettings();
    if (panel) panel.remove();
    lastFocus = document.activeElement;

    const row = (title, desc, control, id) => h('div', { class: 'spx-set-row' },
      h('div', { class: 'spx-set-text' }, h('label', { class: 'spx-set-title', for: id, text: title }), desc ? h('p', { class: 'spx-set-desc', text: desc }) : null),
      h('div', { class: 'spx-set-control' }, control));

    let n = 0;
    const toggle = (key, title, desc) => {
      const id = 'spx-set-' + (++n);
      const input = h('input', { type: 'checkbox', class: 'spx-switch', id, role: 'switch' });
      input.checked = !!s[key];
      input.addEventListener('change', () => S.saveSettings({ [key]: input.checked }));
      return row(title, desc, input, id);
    };
    const select = (key, title, desc, opts, cast = v => v) => {
      const id = 'spx-set-' + (++n);
      const sel = h('select', { class: 'spx-input spx-select', id }, opts.map(([v, l]) => { const o = h('option', { value: String(v), text: l }); if (String(v) === String(s[key])) o.selected = true; return o; }));
      sel.addEventListener('change', () => { if (key === 'defaultPage') sessionStorage.removeItem('secplus-landed'); S.saveSettings({ [key]: cast(sel.value) }); });
      return row(title, desc, sel, id);
    };
    const text = (key, title, desc, max) => {
      const id = 'spx-set-' + (++n);
      const inp = h('input', { class: 'spx-input', id, maxlength: String(max), value: s[key] || '' });
      inp.addEventListener('change', () => S.saveSettings({ [key]: inp.value.trim().slice(0, max) }));
      return row(title, desc, inp, id);
    };
    const number = (key, title, desc, min, max) => {
      const id = 'spx-set-' + (++n);
      const inp = h('input', { class: 'spx-input spx-num', id, type: 'number', min: String(min), max: String(max), value: String(s[key]) });
      inp.addEventListener('change', () => S.saveSettings({ [key]: Math.min(max, Math.max(min, +inp.value || min)) }));
      return row(title, desc, h('span', { class: 'spx-suffix' }, inp, h('span', { text: '%' })), id);
    };

    const hidden = Object.entries(s.hiddenItems || {});
    const hiddenList = hidden.length
      ? h('ul', { class: 'spx-set-list' }, hidden.map(([k, v]) => h('li', null, h('span', { text: v.label || k }),
        h('button', { type: 'button', class: 'spx-textbtn', onclick: async ev => {
          const cur = await S.getSettings(); const next = Object.assign({}, cur.hiddenItems); delete next[k];
          await S.saveSettings({ hiddenItems: next }); ev.target.closest('li').remove();
        } }, 'Show again'))))
      : h('p', { class: 'spx-set-desc', text: 'Nothing hidden. Use the ⋯ menu on a schedule row to hide a subject you never attend.' });

    const close = () => { panel.classList.remove('is-open'); setTimeout(() => { panel && panel.remove(); panel = null; }, 180); document.removeEventListener('keydown', onKey); lastFocus && lastFocus.focus && lastFocus.focus(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);

    const sheet = h('aside', { class: 'spx-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'spx-sheet-title' },
      h('header', { class: 'spx-sheet-head' },
        h('h2', { id: 'spx-sheet-title', text: 'SEC+ settings' }),
        h('button', { type: 'button', class: 'spx-iconbtn', 'aria-label': 'Close settings', onclick: close }, icon('x-lg'))),
      h('div', { class: 'spx-sheet-body' },
        h('section', null, h('h3', { text: 'General' }),
          toggle('enabled', 'Use SEC+', 'Turn every SEC+ change on or off.'),
          select('defaultPage', 'Start page', 'Where to land after signing in.', PAGES)),
        h('section', null, h('h3', { text: 'Schedule' }),
          toggle('scheduleView', 'Agenda view', 'Replace the college\'s cards with the agenda.'),
          toggle('showHidden', 'Show hidden items', 'Hidden subjects appear faded so you can bring them back.'),
          number('attendanceTarget', 'Attendance target', 'Used for colours and the "you can miss" figure.', 50, 100),
          toggle('countMedicalLeave', 'Also show % with medical leave', 'Adds a second figure that counts medical leave and on duty as present.')),
        h('section', null, h('h3', { text: 'Feedback' }),
          select('feedbackRating', 'Default rating', null, [[5, '5 stars'], [4, '4 stars'], [3, '3 stars'], [2, '2 stars'], [1, '1 star']], v => +v),
          text('feedbackComment', 'Default comment', null, 200),
          toggle('feedbackAuto', 'Send feedback automatically', 'When a class opens feedback, send your default rating and comment without asking. Off means you press Send yourself.')),
        h('section', null, h('h3', { text: 'MyCamu' }),
          toggle('mycamuAutoSync', 'Sync results from MyCamu', 'When you are signed in to MyCamu, SEC+ fetches your transcript in the background for My Subjects. Nothing leaves this browser.')),
        h('section', null, h('h3', { text: 'Bookings' }),
          toggle('bookingsEnhance', 'New bookings page', 'Your bookings first, grouped by status, with search.')),
        h('section', null, h('h3', { text: 'Hidden from schedule' }), hiddenList)),
      h('footer', { class: 'spx-sheet-foot' },
        h('p', { class: 'spx-set-desc', text: 'Changes apply right away. Your data stays in this browser.' })));

    panel = h('div', { class: 'spx spx-scrim', onclick: e => { if (e.target === panel) close(); } }, sheet);
    document.body.append(panel);
    requestAnimationFrame(() => { panel.classList.add('is-open'); sheet.querySelector('.spx-sheet-body input, .spx-sheet-body select').focus(); });
  }
  S.openSettings = openPanel;

  S.safe('settings', async () => {
    const s = await S.getSettings();
    document.documentElement.classList.toggle('sp-on', !!s.enabled);
    redirectStartPage(s);
    injectMenu(s);
    injectSidebar(s);
    window.addEventListener('hashchange', () => { document.querySelector('.spx-nav')?.remove(); injectSidebar(s); });
  })();
})();
