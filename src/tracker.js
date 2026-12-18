/* SEC+ "My Subjects" — credits, CGPA, enrolled courses, curriculum and results, all from MyCamu.
 * Opens from the sidebar (/academics/studentsubjects/#my-subjects). Stored only in this browser. */
(() => {
  'use strict';
  if (!/^\/academics\/studentsubjects\/?$/.test(location.pathname)) return;
  const S = globalThis.SecPlus;
  const P = globalThis.SecPlusMyCamu;
  if (!S || !P) return;
  const { h, icon, txt } = S;

  const CATS = ['HS', 'BS', 'ES', 'PC', 'PE', 'OE', 'EEC', 'MC', 'Other'];
  const CAT_NAMES = {
    HS: 'Humanities and social sciences', BS: 'Basic sciences', ES: 'Engineering sciences', PC: 'Professional core',
    PE: 'Professional electives', OE: 'Open electives', EEC: 'Employability enhancement', MC: 'Mandatory courses', Other: 'Other courses'
  };
  const DATA_VERSION = 4;              // shape of the saved MyCamu summary (see mycamu-parse.js)
  const DAY = 864e5;

  // Titles as matching keys: "&" and "and" alike, notes in brackets and Lab / Theory / Practical parts ignored,
  // so "Cloud Computing Lab" or "Data Structures & Algorithms (Integrated)" still find their course.
  const norm = t => String(t || '').toLowerCase().replace(/&/g, ' and ').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(lab|laboratory|theory|practical|integrated)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const fmt = n => (n == null || isNaN(n) ? '—' : (Math.round(n * 10) / 10).toString());
  const titleCase = t => String(t).toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, b, c) => b + c.toUpperCase());
  const tag = (text, tone) => h('span', { class: 'spx-tag' + (tone ? ' is-' + tone : ''), text });
  const isWithdrawn = c => !c.passed && (c.withdrawn === true || c.grade === 'WD' || /withdr/i.test(c.status || ''));
  const shortDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  // ---------------------------------------------------------------- department & curriculum
  function registerFromSidebar() {
    const t = txt(document.querySelector('#layoutSidenav_nav') || document.body);
    const m = /Ref\d?\s*:\s*(\d{12})\b/.exec(t) || /\b(2122\d{8})\b/.exec(t);
    return m ? m[1] : '';
  }
  // Which bundled curriculum is yours. MyCamu's department code decides when MyCamu is connected; the
  // register number is used only without it. A department that is not bundled gets no curriculum at all,
  // never another department's (an ECE number could otherwise match CSE's digits by chance).
  // The department: MyCamu's department code or name when MyCamu is connected, otherwise the two-digit
  // department code in the register number (2122 YY DD ...). Keys of S.CURRICULUM.depts are those codes.
  const squash = t => String(t || '').toUpperCase().replace(/^B\.?\s*(E|TECH)\.?\s+/, '').replace(/[^A-Z0-9&]/g, '');
  function deptKey(mc) {
    const C = S.CURRICULUM, p = (mc && mc.profile) || {};
    const code = squash(p.deptCode), name = squash(p.deptName);
    const keys = Object.keys(C.depts);
    const hit = (code && keys.find(k => (C.depts[k].aliases || [C.depts[k].short]).some(a => squash(a) === code)))
      || (name && keys.find(k => squash(C.depts[k].name) === name));
    if (hit) return hit;
    const reg = p.reg || registerFromSidebar();
    return reg && /^\d{12}$/.test(reg) ? reg.slice(6, 8) : '';
  }
  // Lateral entry students join in the second year, so their first published exam is about a year after their
  // batch's first one. Batch 24 (register 2122 24 ...): regular students first sit exams in Dec 2024 / Jan 2025;
  // lateral entry students not before Aug 2025. With no results yet there is nothing to go on, so: regular.
  function entryOf(mc, s) {
    const choice = s && s.entryType;
    if (choice === 'regular' || choice === 'lateral') return { le: choice === 'lateral', how: 'set by you' };
    const reg = (mc && mc.profile && mc.profile.reg) || registerFromSidebar();
    const first = mc && mc.semesters && mc.semesters.length ? String(mc.semesters[0].examMonth || '') : '';
    if (!/^\d{12}$/.test(reg) || !/^\d{4}-\d{2}/.test(first)) return { le: false, how: 'no results yet' };
    const batch = 2000 + +reg.slice(4, 6);
    const le = first.slice(0, 7) >= `${batch + 1}-08`;
    return { le, how: `first exams ${mc.semesters[0].exam || first.slice(0, 7)}, batch ${batch}` };
  }

  function curriculum(mc, s) {
    const C = S.CURRICULUM; if (!C) return null;
    const key = deptKey(mc);
    if (!key || !C.depts[key]) return null;
    const reg = (mc && mc.profile && mc.profile.reg) || registerFromSidebar();
    if (reg && +reg.slice(4, 6) < 24) return null;          // earlier regulations are not bundled
    const dept = C.depts[key];
    const entry = entryOf(mc, s);
    const le = !!(entry.le && dept.reqLE && dept.totalLE);
    const exempt = new Set(le ? dept.leExempt || [] : []);
    const electives = dept.electives || {};
    const courses = dept.courses.filter(c => !exempt.has(c[1]));   // what is left to take; exempt courses still keep their category
    const byTitle = new Map(), byCode = new Map();
    dept.courses.forEach(([cat, code, title, credits, cgpa]) => { const v = { cat, code, title, credits, cgpa }; byTitle.set(norm(title), v); byCode.set(code, v); });
    Object.entries(electives).forEach(([code, [title, credits]]) => { if (!byCode.has(code)) { const v = { cat: 'PE', code, title, credits, cgpa: true }; byCode.set(code, v); if (!byTitle.has(norm(title))) byTitle.set(norm(title), v); } });
    // The college-wide open electives (Theatre Art, Prompt Engineering, ...): OE unless your own curriculum lists the course.
    // Kept in their own maps and checked last, so a course your curriculum lists (Cloud Computing is PC for IT) never
    // turns into an open elective just because MyCamu shows its R2019 code.
    const oeByCode = new Map(), oeByTitle = new Map();
    (C.openElectives || []).forEach(([code, old, title, credits]) => {
      const v = { cat: 'OE', code: code || old, title, credits, cgpa: true };
      [code, old].forEach(k => { if (k && !oeByCode.has(k)) oeByCode.set(k, v); });
      if (!oeByTitle.has(norm(title))) oeByTitle.set(norm(title), v);
    });
    // MyCamu's credits-to-graduate is what the college checks. When it differs from the published curriculum by a
    // credit or two, the difference goes to Mandatory courses: that is the line the college's own revisions changed
    // (IT, CSE, AI & DS and AI & ML went from MC 4 to MC 3 in Nov 2026 while MyCamu kept the old total).
    let req = Object.assign({}, le ? dept.reqLE : dept.req), total = le ? dept.totalLE : dept.total, adjusted = 0;
    const camu = mc && mc.totals && +mc.totals.required;
    if (camu && camu !== total && Math.abs(camu - total) <= 2 && (req.MC || 0) + camu - total >= 0) {
      adjusted = camu - total; req.MC = (req.MC || 0) + adjusted; total = camu;
    }
    return Object.assign({}, dept, { key, byTitle, byCode, oeByCode, oeByTitle, electives, courses, le, entryHow: entry.how, req, total, published: le ? dept.totalLE : dept.total, adjusted });
  }
  // Name of a department whose curriculum the college has not published, for the note on the page.
  function unpublished(mc) {
    const C = S.CURRICULUM, key = C ? deptKey(mc) : '';
    return key && C.notPublished && C.notPublished[key] ? C.notPublished[key].name : '';
  }
  // Your curriculum first: by code (R2024, or the R2019 code MyCamu may still show), then by title.
  // Only then the college-wide open-electives list, the same way.
  const lookup = (cur, c) => {
    if (!cur) return null;
    const code = String(c.code || '').toUpperCase(), alias = (S.CURRICULUM.codeAlias || {})[code], t = norm(c.title);
    return cur.byCode.get(code) || (alias && cur.byCode.get(alias)) || cur.byTitle.get(t)
      || cur.oeByCode.get(code) || (alias && cur.oeByCode.get(alias)) || cur.oeByTitle.get(t) || null;
  };
  const courseKey = (cur, c) => (lookup(cur, c) || {}).code || c.code;   // one name per course, whatever code a source uses
  // A course from MyCamu's timetable or enrollment history, matched to the curriculum for its credits and category.
  const asCourse = (cur, e) => { const k = lookup(cur, e); return { code: k ? k.code : e.code, title: k ? k.title : e.title, cat: k ? k.cat : '', credits: k ? k.credits : null, staff: e.staff || '', first: e.first || '', last: e.last || '' }; };

  // Summaries saved by SEC+ 1.5 numbered every published result as its own semester. Regroup them.
  function normalize(mc) {
    if (!mc || !Array.isArray(mc.semesters)) return null;
    if (mc.v >= 2) return mc;
    const results = mc.semesters.map(s => Object.assign({}, s, { key: P.halfKey(s.name, s.examMonth), courses: s.courses || [] }));
    return Object.assign({}, mc, { semesters: P.groupSemesters(results) });
  }

  // Subjects from earlier MyCamu enrollments whose results are not published yet, by MyCamu semester.
  // A course counts as resulted when it appears in that semester's results, or in any result published after you enrolled.
  // Once a later semester's results are out, a subject that never got a result stops being listed.
  function awaitingFrom(history, mc) {
    const sems = mc ? mc.semesters : [];
    const curId = mc && mc.enrolledSem && mc.enrolledSem.id;
    const newest = sems.length ? Date.parse(sems[sems.length - 1].examMonth) : NaN;
    const out = new Map();
    Object.values(history || {}).forEach(e => {
      if (!e || !e.semId || e.semId === curId) return;
      if (newest > e.seen + 240 * DAY) return;
      const since = new Date(e.seen - 45 * DAY).toISOString().slice(0, 7);
      const resulted = sems.some(s => ((s.semIds || []).includes(e.semId) || String(s.examMonth).slice(0, 7) >= since) &&
        s.courses.some(c => c.code === e.code || norm(c.title) === norm(e.title)));
      if (resulted) return;
      if (!out.has(e.semId)) out.set(e.semId, { semId: e.semId, name: e.semName, year: e.acYear, seen: e.seen, courses: [] });
      const g = out.get(e.semId);
      g.seen = Math.min(g.seen, e.seen);
      g.courses.push(e);
    });
    return [...out.values()].sort((a, b) => a.seen - b.seen);
  }

  // ---------------------------------------------------------------- model
  function model(s, mc, history) {
    const cur = curriculum(mc, s);
    const sems = mc ? mc.semesters : [];
    const courses = [];
    sems.forEach(sem => sem.courses.forEach(c => courses.push(Object.assign({ source: 'mycamu', semLabel: `${sem.name} ${sem.year}` }, c, { sem: sem.n }))));
    courses.forEach(c => {
      const m = lookup(cur, c);
      if ((!c.category || c.category === 'Other') && m) c.category = m.cat;
      if (m && m.cgpa === false) c.inGpa = false;
      // Not in your curriculum and MyCamu gives no category, but it has credits and a grade: an open elective,
      // counted with MyCamu's credits. Only when your curriculum is known; otherwise every course would qualify.
      if (cur && !m && (!c.category || c.category === 'Other') && +c.credits > 0 && (c.grade || c.passed)) { c.category = 'OE'; c.inferredOE = true; }
      if (!CATS.includes(c.category)) c.category = 'Other';
    });

    // Each course counts once for credits, its best attempt.
    const best = new Map();
    courses.forEach(c => { const k = c.code + '|' + norm(c.title); const p = best.get(k); if (!p || (c.passed && !p.passed)) best.set(k, c); });
    const byCat = {}; CATS.forEach(k => { byCat[k] = 0; });
    let earnedCalc = 0;
    // Passed counts with or without a letter grade (pass/fail courses such as Theatre Art may have none).
    best.forEach(c => { if (c.passed) { byCat[c.category] += +c.credits || 0; earnedCalc += +c.credits || 0; } });

    // Requirements: your curriculum's, or the numbers you typed in settings. Never IT's defaults for another department.
    const useCur = cur && !s.creditReqCustom;
    const req = useCur ? cur.req : s.creditReqCustom ? s.creditReq : {};
    const total = (mc && mc.totals.required) || (useCur ? cur.total : s.creditReqCustom ? (+s.creditTotal || 0) : 0);
    const earned = mc && mc.totals.earned != null ? mc.totals.earned : earnedCalc;
    let cgpa = mc && mc.cgpa != null ? mc.cgpa : null;
    if (cgpa == null) {
      let qp = 0, qc = 0;
      best.forEach(c => { const gp = s.gradePoints[c.grade]; if (c.passed && gp > 0 && c.inGpa !== false) { qp += gp * c.credits; qc += +c.credits; } });
      cgpa = qc ? qp / qc : null;
    }

    // Course states across everything: passed, enrolled now, waiting for a result, failed and not cleared.
    const passed = new Map();
    courses.forEach(c => { if (c.passed) { const k = courseKey(cur, c); if (!passed.has(k)) passed.set(k, c); } });
    const enrolled = [];
    ((mc && mc.enrolled) || []).forEach(e => {
      const row = asCourse(cur, e);
      if (passed.has(row.code) || enrolled.some(x => x.code === row.code || norm(x.title) === norm(row.title))) return;
      enrolled.push(row);
    });
    const enrolledCodes = new Set(enrolled.map(e => e.code));
    const arrears = new Map();
    courses.forEach(c => { if (c.passed || isWithdrawn(c)) return; const k = courseKey(cur, c); if (passed.has(k)) return; const p = arrears.get(k); if (!p || c.sem > p.sem) arrears.set(k, c); });

    // Semesters: published results, plus finished MyCamu semesters still waiting for them.
    const semList = sems.map(x => ({ n: x.n, result: x, waiting: [] }));
    awaitingFrom(history, mc).forEach(g => {
      const rows = g.courses.map(e => asCourse(cur, e)).filter(e => !passed.has(e.code));
      if (!rows.length) return;
      const same = semList.find(x => x.result && (x.result.semIds || []).includes(g.semId));
      if (same) same.waiting.push(...rows);
      else semList.push({ n: semList.length + 1, result: null, waiting: rows, name: g.name, year: g.year });
    });
    const awaitingCodes = new Set();
    semList.forEach(x => x.waiting.forEach(e => { e.sem = x.n; awaitingCodes.add(e.code); }));

    return { mc, cur, useCur, req, total, earned, cgpa, enrolledNow: mc ? mc.totals.enrolledNow : null, byCat, courses, passed, enrolled, enrolledCodes, arrears, semList, awaitingCodes };
  }

  // ---------------------------------------------------------------- pieces
  const section = (id, title, meta, open, ...body) => {
    const d = h('details', { class: 'spx-fold', open: open || null, dataset: { fold: id } },
      h('summary', null, h('span', { class: 'spx-fold-title', text: title }), meta ? h('span', { class: 'spx-fold-meta', text: meta }) : null, icon('chevron-down')),
      h('div', { class: 'spx-fold-body' }, body));
    d.addEventListener('toggle', async () => { const cur = await S.getSettings(); S.saveSettings({ folds: Object.assign({}, cur.folds, { [id]: d.open }) }); });
    return d;
  };

  function categoryChart(m) {
    const cats = CATS.filter(k => k !== 'Other' && k !== 'MC' && ((+m.req[k] || 0) > 0 || m.byCat[k]));
    if (m.byCat.Other) cats.push('Other');
    return h('div', { class: 'spx-hbars', role: 'img', 'aria-label': 'Credits completed against credits required, by category' },
      cats.map(k => {
        const r = +m.req[k] || 0, e = m.byCat[k] || 0;
        const base = Math.max(r, e, 1), pe = Math.min(100, (e / base) * 100);
        return h('div', { class: 'spx-hbar' },
          h('div', { class: 'spx-hbar-label' }, h('strong', { text: k === 'Other' ? '—' : k }), h('span', { text: CAT_NAMES[k] })),
          h('div', { class: 'spx-hbar-track', title: `${fmt(e)} of ${r} credits completed` }, h('span', { class: 'spx-hbar-earned', style: { width: pe + '%' } })),
          h('div', { class: 'spx-hbar-val' }, h('span', { class: r && e >= r ? 'spx-tone-good' : '', text: fmt(e) }), h('span', { class: 'spx-tone-muted', text: r ? ` of ${r}` : '' }),
            h('span', { class: 'spx-hbar-pct', text: r ? (e >= r ? 'Done' : Math.round((e / r) * 100) + '%') : '' })));
      }));
  }

  function categoryTable(m) {
    const rows = CATS.filter(k => (+m.req[k] || 0) || m.byCat[k]).map(k => {
      const r = +m.req[k] || 0, e = m.byCat[k] || 0, left = Math.max(0, r - e);
      return h('tr', null, h('td', null, h('span', { class: 'spx-cat-code', text: k === 'Other' ? '—' : k }), h('span', { text: CAT_NAMES[k] })),
        h('td', { class: 'is-num', text: r ? String(r) : '—' }), h('td', { class: 'is-num', text: fmt(e) }),
        h('td', { class: 'is-num' }, r ? (left ? fmt(left) : h('span', { class: 'spx-tone-good', text: 'Done' })) : '—'));
    });
    return h('table', { class: 'spx-table' },
      h('thead', null, h('tr', null, h('th', { text: 'Category' }), h('th', { class: 'is-num', text: 'Required' }), h('th', { class: 'is-num', text: 'Completed' }), h('th', { class: 'is-num', text: 'Remaining' }))),
      h('tbody', null, rows),
      h('tfoot', null, h('tr', null, h('td', { text: 'Degree total' }), h('td', { class: 'is-num', text: m.total ? String(m.total) : '—' }), h('td', { class: 'is-num', text: fmt(m.earned) }), h('td', { class: 'is-num', text: m.total ? fmt(Math.max(0, m.total - m.earned)) : '—' }))));
  }

  // ---------------------------------------------------------------- enrolled this semester (MyCamu timetable)
  function enrolledBlock(m) {
    if (!m.enrolled.length) return h('p', { class: 'spx-sub', text: m.mc ? 'Your MyCamu timetable has no classes for this semester yet. Press "Sync now" after it is published.' : 'Connect MyCamu to see the courses you are taking now.' });
    const today = new Date().toISOString().slice(0, 10);
    const dated = m.enrolled.some(e => e.last);
    const classes = e => !e.last ? '—' : e.last < today ? `Ended ${shortDate(e.last)}` : `Until ${shortDate(e.last)}`;
    const rows = [...m.enrolled].sort((a, b) => (a.last || '9').localeCompare(b.last || '9') || a.title.localeCompare(b.title));
    return h('table', { class: 'spx-table' },
      h('thead', null, h('tr', null, h('th', { text: 'Code' }), h('th', { text: 'Course' }), h('th', { text: 'Category' }), h('th', { class: 'is-num', text: 'Credits' }), h('th', { text: 'Faculty' }), dated ? h('th', { text: 'Classes' }) : null)),
      h('tbody', null, rows.map(e => h('tr', { class: e.last && e.last < today ? 'is-withdrawn' : '' },
        h('td', { class: 'is-code', text: e.code || '—' }), h('td', { text: e.title }), h('td', { class: 'is-quiet', text: e.cat || '—' }),
        h('td', { class: 'is-num', text: e.credits != null ? fmt(e.credits) : '—' }), h('td', { class: 'is-quiet', text: e.staff || '—' }),
        dated ? h('td', { class: 'is-quiet', text: classes(e) }) : null))));
  }

  // ---------------------------------------------------------------- curriculum: every course, completed → enrolled → pending
  function curriculumBlock(m, s, render) {
    const marked = s.markedCourses || {};
    const ORDER = { done: 0, now: 1, wait: 2, arrear: 3, todo: 4 };
    const stateOf = code => m.passed.has(code) ? 'done' : m.enrolledCodes.has(code) ? 'now' : m.awaitingCodes.has(code) ? 'wait' : m.arrears.has(code) ? 'arrear' : 'todo';
    const byCat = {}, seen = new Set();
    const add = (cat, code, title, cr, elective) => {
      if (!code || seen.has(code)) return;
      seen.add(code);
      const k = CATS.includes(cat) ? cat : 'Other';
      (byCat[k] = byCat[k] || []).push({ cat: k, code, title, cr, state: stateOf(code), elective: !!elective });
    };
    if (m.cur) m.cur.courses.forEach(([cat, code, title, cr]) => { if (cat === 'MC' && cr === 0 && stateOf(code) === 'todo') return; add(cat, code, title, cr); });
    // anything you have taken that the curriculum list does not name (open electives, renamed codes)
    m.passed.forEach((c, k) => add(c.category, k, c.title, c.credits));
    m.arrears.forEach((c, k) => add(c.category, k, c.title, c.credits));
    m.enrolled.forEach(e => add(e.cat, e.code, e.title, e.credits));
    m.semList.forEach(x => x.waiting.forEach(e => add(e.cat, e.code, e.title, e.credits)));
    // electives you could still choose
    if (m.cur) Object.entries(m.cur.electives || {}).forEach(([code, [title, cr]]) => add('PE', code, title, cr, true));
    Object.values(byCat).forEach(list => list.sort((a, b) => ORDER[a.state] - ORDER[b.state]));

    const toggleMark = async row => {
      const cur = await S.getSettings(); const next = Object.assign({}, cur.markedCourses);
      if (next[row.code]) delete next[row.code]; else next[row.code] = { title: row.title, cat: row.cat, credits: row.cr, at: Date.now() };
      await S.saveSettings({ markedCourses: next }); render();
    };
    const stateCell = r => {
      if (r.state === 'done') return h('span', { class: 'spx-curr-state' }, h('span', { class: 'spx-grade', text: m.passed.get(r.code).grade || 'Pass' }));
      if (r.state === 'now') return h('span', { class: 'spx-curr-state', text: 'Enrolled' });
      if (r.state === 'wait') return h('span', { class: 'spx-curr-state', text: 'Result awaited' });
      if (r.state === 'arrear') return h('span', { class: 'spx-curr-state' }, tag('Arrear', 'bad'));
      return h('button', { type: 'button', class: 'spx-mark' + (marked[r.code] ? ' is-on' : ''), 'aria-pressed': String(!!marked[r.code]), onclick: () => toggleMark(r) },
        icon(marked[r.code] ? 'bookmark-check-fill' : 'bookmark'), marked[r.code] ? ' Marked' : ' Mark');
    };
    // completed courses carry the semester they were passed in, next to the name
    const semTag = r => {
      const c = (r.state === 'done' && m.passed.get(r.code)) || (r.state === 'arrear' && m.arrears.get(r.code));
      return c ? [c.sem && r.state === 'done' ? tag(`Sem ${c.sem}`) : null, c.inferredOE ? tag('Not in curriculum, counted as OE') : null] : null;
    };
    const row = (r, more) => h('li', { class: 'is-' + r.state + (marked[r.code] ? ' is-marked' : ''), hidden: more || null, dataset: { q: (r.code + ' ' + r.title).toLowerCase(), more: more ? '1' : '' } },
      h('span', { class: 'spx-curr-code', text: r.code }), h('span', { class: 'spx-curr-title' }, r.title, semTag(r)), h('span', { class: 'spx-curr-cr', text: r.cr != null ? `${r.cr} cr` : '' }), stateCell(r));
    const LIMIT = 10;                    // electives: show 10 (plus any you have taken), the rest behind "View all"

    const totals = { done: 0, now: 0, wait: 0, arrear: 0, todo: 0 };
    const groups = CATS.filter(k => byCat[k] && byCat[k].length).map(k => {
      const list = byCat[k];
      const n = st => list.filter(r => r.state === st).length;
      const choose = list.filter(r => r.state === 'todo' && r.elective).length;
      ['done', 'now', 'wait', 'arrear'].forEach(st => { totals[st] += n(st); });
      totals.todo += n('todo') - choose;
      const r = +m.req[k] || 0, e = m.byCat[k] || 0, left = Math.max(0, r - e);
      const parts = [n('done') && `${n('done')} done`, n('now') && `${n('now')} enrolled`, n('wait') && `${n('wait')} awaiting results`, n('arrear') && `${n('arrear')} to clear`,
        n('todo') - choose && `${n('todo') - choose} pending`, choose && `${choose} electives to choose from`].filter(Boolean);
      const credit = r ? (left ? `${fmt(left)} of ${r} credits still needed` : 'requirement met') : '';
      const busy = n('now') || n('wait') || n('arrear');
      const shown = k === 'PE' ? Math.max(LIMIT, list.length - n('todo')) : list.length;
      const extra = list.length - shown;
      const d = h('details', { class: 'spx-curr', open: busy || (k !== 'PE' && k !== 'Other' && left > 0) ? true : null },
        h('summary', null, h('span', { class: 'spx-cat-code', text: k === 'Other' ? '—' : k }), h('span', { text: k === 'Other' && !m.cur && Object.keys(byCat).length === 1 ? 'All courses' : CAT_NAMES[k] }), h('span', { class: 'spx-curr-count', text: [parts.join(', '), credit].filter(Boolean).join('; ') })),
        h('ul', null, list.map((r, i) => row(r, i >= shown))));
      if (extra > 0) {
        const btn = h('button', { type: 'button', class: 'spx-textbtn spx-curr-more', 'aria-expanded': 'false' });
        const label = () => { btn.replaceChildren(icon(d.dataset.expanded ? 'chevron-up' : 'chevron-down'), d.dataset.expanded ? ' Show fewer' : ` View all ${list.length} courses (${extra} more)`); btn.setAttribute('aria-expanded', String(!!d.dataset.expanded)); };
        btn.addEventListener('click', () => {
          if (d.dataset.expanded) delete d.dataset.expanded; else d.dataset.expanded = '1';
          d.querySelectorAll('li[data-more="1"]').forEach(li => { li.hidden = !d.dataset.expanded; });
          label();
        });
        label(); d.append(btn);
      }
      return d;
    });
    const list = h('div', { class: 'spx-curr-list' }, groups);
    const search = h('input', { class: 'spx-input spx-search', type: 'search', placeholder: 'Search courses', 'aria-label': 'Search courses' });
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      // searching looks through every course, including those behind "View all"
      list.querySelectorAll('li').forEach(li => { li.hidden = q ? !li.dataset.q.includes(q) : (li.dataset.more === '1' && !li.closest('details').dataset.expanded); });
      list.querySelectorAll('.spx-curr-more').forEach(b => { b.hidden = !!q; });
      list.querySelectorAll('details').forEach(d => { if (q) d.open = [...d.querySelectorAll('li')].some(li => !li.hidden); });
    });

    const markedRows = Object.entries(marked);
    const markedCredits = markedRows.reduce((a, [, v]) => a + (+v.credits || 0), 0);
    const markedBox = markedRows.length ? h('div', { class: 'spx-marked' },
      h('div', { class: 'spx-marked-head' }, h('strong', { text: 'Marked for next enrollment' }), h('span', { class: 'spx-sub', text: `${markedRows.length} courses, ${fmt(markedCredits)} credits` }),
        h('button', { type: 'button', class: 'spx-textbtn', onclick: async () => { await S.saveSettings({ markedCourses: {} }); render(); } }, 'Clear')),
      h('ul', null, markedRows.map(([code, v]) => h('li', null, h('span', { class: 'spx-curr-code', text: code }), h('span', { class: 'spx-curr-title', text: v.title }), h('span', { class: 'spx-curr-cr', text: `${v.credits} cr` }),
        h('button', { type: 'button', class: 'spx-mark is-on', 'aria-label': `Unmark ${code}`, onclick: () => toggleMark({ code, title: v.title, cat: v.cat, cr: v.credits }) }, icon('x'), ' Remove'))))) : null;

    const meta = [`${totals.done} completed`, totals.now && `${totals.now} enrolled`, totals.wait && `${totals.wait} awaiting results`, totals.arrear && `${totals.arrear} to clear`, m.cur && `${totals.todo} pending`, markedRows.length && `${markedRows.length} marked`].filter(Boolean).join(', ');
    return {
      meta,
      body: [
        h('p', { class: 'spx-sub spx-note', text: m.cur
          ? 'Each category lists what you have completed first, then what you are enrolled in, then what is still pending. Mark pending courses you plan to take at the next enrollment. Some categories offer choices, so you do not need every course listed.'
          : 'SEC+ could not match your department to a bundled curriculum, so only the courses you have taken are listed.' }),
        markedBox, search, list
      ]
    };
  }

  // ---------------------------------------------------------------- semester results
  function semesterBlocks(m) {
    const clearedIn = new Map();
    m.courses.forEach(c => { if (c.passed) { const k = courseKey(m.cur, c); if (!clearedIn.has(k) || clearedIn.get(k) > c.sem) clearedIn.set(k, c.sem); } });
    const failedNote = c => {
      const k = courseKey(m.cur, c);
      if (clearedIn.has(k)) return tag(`Cleared in semester ${clearedIn.get(k)}`, 'good');
      if (m.awaitingCodes.has(k)) return tag('Written again, result awaited', 'wait');
      if (m.enrolledCodes.has(k)) return tag('Registered again this semester', 'wait');
      return tag('Arrear', 'bad');
    };
    const stat = (label, value) => h('span', null, h('small', { text: label + ' ' }), value);
    return [...m.semList].reverse().map((x, i) => {
      const sem = x.result;
      const waitCredits = x.waiting.reduce((a, e) => a + (+e.credits || 0), 0);
      const earned = sem ? (sem.creditsEarned != null ? sem.creditsEarned : sem.courses.filter(c => c.passed).reduce((a, c) => a + (+c.credits || 0), 0)) : null;
      const name = sem
        ? [titleCase(sem.name), sem.year, sem.exam ? `exams ${sem.exam}` : ''].filter(Boolean).join(', ')
        : [x.name ? titleCase(x.name) : 'Finished semester', x.year].filter(Boolean).join(', ');
      const rows = [];
      (sem ? sem.courses : []).forEach(c => {
        const wd = isWithdrawn(c);
        const cat = m.courses.find(y => y.code === c.code && y.sem === c.sem);
        const notes = [];
        if (c.forSem && norm(c.forSem) !== norm(sem.name)) notes.push(tag(`Re-appear, ${titleCase(c.forSem)}`));
        if (wd) notes.push(tag('Withdrawn'));
        else if (!c.passed) notes.push(failedNote(c));
        rows.push(h('tr', { class: wd ? 'is-withdrawn' : c.passed ? '' : 'is-failed' },
          h('td', { class: 'is-code', text: c.code }), h('td', null, c.title, notes),
          h('td', { class: 'is-quiet', text: cat ? cat.category : (c.category || '—') }), h('td', { class: 'is-num', text: fmt(c.credits) }),
          h('td', { class: 'is-num' }, h('span', { class: 'spx-grade' + (wd ? ' is-muted' : c.passed ? '' : ' is-bad'), text: c.grade || (c.passed ? 'Pass' : c.absent ? 'AB' : '—') }))));
      });
      x.waiting.forEach(e => rows.push(h('tr', { class: 'is-waiting' },
        h('td', { class: 'is-code', text: e.code || '—' }), h('td', { text: e.title }),
        h('td', { class: 'is-quiet', text: e.cat || '—' }), h('td', { class: 'is-num', text: e.credits != null ? fmt(e.credits) : '—' }),
        h('td', { class: 'is-num' }, h('span', { class: 'spx-grade is-wait', text: 'Awaited' })))));

      return h('details', { class: 'spx-sem2', open: i === 0 || null },
        h('summary', null,
          h('span', { class: 'spx-sem2-title', text: `Semester ${x.n}` }), h('span', { class: 'spx-sem2-name', text: name }),
          x.waiting.length ? tag(sem ? `${x.waiting.length} results awaited` : 'Results awaited', 'wait') : null,
          h('span', { class: 'spx-sem2-stats' },
            stat('GPA', sem && sem.gpa != null ? sem.gpa.toFixed(2) : '—'),
            stat('CGPA', sem && sem.cgpa != null ? sem.cgpa.toFixed(2) : '—'),
            sem ? stat('Credits', fmt(earned)) : stat('Registered', waitCredits ? fmt(waitCredits) : '—'))),
        h('table', { class: 'spx-table' },
          h('thead', null, h('tr', null, h('th', { text: 'Code' }), h('th', { text: 'Course' }), h('th', { text: 'Category' }), h('th', { class: 'is-num', text: 'Credits' }), h('th', { class: 'is-num', text: 'Grade' }))),
          h('tbody', null, rows)));
    });
  }

  // Regular or lateral entry: shows how SEC+ decided, and lets you set it yourself.
  function entryControl(cur, s) {
    const choice = s.entryType === 'regular' || s.entryType === 'lateral' ? s.entryType : 'auto';
    const pick = async v => { await S.saveSettings({ entryType: v }); render(); };
    const btn = (v, label) => h('button', { type: 'button', class: choice === v ? 'is-on' : '', 'aria-pressed': String(choice === v), onclick: () => pick(v) }, label);
    return h('div', { class: 'spx-entry' },
      h('span', { class: 'spx-sub' }, h('strong', { text: cur.le ? 'Lateral entry' : 'Regular entry' }), ` (${cur.entryHow}).`),
      h('div', { class: 'spx-seg', role: 'group', 'aria-label': 'Entry type' }, btn('auto', 'Auto'), btn('regular', 'Regular'), btn('lateral', 'Lateral entry')));
  }

  // ---------------------------------------------------------------- render
  let host = null, syncing = false;
  async function render() {
    const s = await S.getSettings();
    const { mycamu, mycamuStatus: st, mycamuEnrollments } = await S.store.get(['mycamu', 'mycamuStatus', 'mycamuEnrollments']);
    const mc = normalize(mycamu);
    const m = model(s, mc, mycamuEnrollments);
    const folds = s.folds || {};
    const isOpen = (id, dflt) => (folds[id] === undefined ? dflt : folds[id]);

    // header: the refresh button is always there, so new MyCamu data shows without reloading the page
    const when = mc ? new Date(mc.at) : null;
    const ago = when ? (Date.now() - when < 60e3 ? 'just now' : when.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) : '';
    const signedOut = st && !st.ok && st.reason === 'signed-out';
    const deptLine = m.cur ? `${m.cur.name}, ${m.cur.reg}.` : (mc && mc.profile && mc.profile.deptName ? mc.profile.deptName + '.' : '');
    const syncBtn = h('button', { type: 'button', class: 'spx-btn spx-btn-quiet', disabled: syncing || null, onclick: () => refresh(true) },
      syncing ? h('span', { class: 'spx-spin', 'aria-hidden': 'true' }) : icon('arrow-repeat'), syncing ? ' Syncing…' : mc ? ' Sync now' : ' Refresh');
    const head = h('header', { class: 'spx-dayhead' },
      h('div', { class: 'spx-dayhead-text' }, h('h2', { class: 'spx-day', text: 'My subjects' }),
        h('p', { class: 'spx-sub' }, deptLine, ' ', mc ? `Synced from MyCamu ${ago === 'just now' ? 'just now' : 'on ' + ago}.` : 'Not connected to MyCamu yet.')),
      h('div', { class: 'spx-dayhead-tools' }, syncBtn,
        h('a', { class: 'spx-btn spx-btn-quiet', href: 'https://www.mycamu.co.in/', target: '_blank', rel: 'noopener noreferrer' }, icon('box-arrow-up-right'), ' Open MyCamu')));

    const connect = (!mc || signedOut) ? h('section', { class: 'spx-callout' },
      h('h3', { text: signedOut ? 'Sign in to MyCamu to refresh' : 'Connect MyCamu' }),
      h('p', { text: signedOut
        ? 'MyCamu signed you out, so SEC+ is showing your last saved results. Sign in once and SEC+ refreshes by itself.'
        : 'Open MyCamu and sign in as you usually do. SEC+ fetches your results in the background. Come back to this tab and it fills in by itself, or press Refresh.' }),
      h('div', { class: 'spx-btnrow' }, h('a', { class: 'spx-btn spx-btn-primary', href: 'https://www.mycamu.co.in/', target: '_blank', rel: 'noopener noreferrer' }, signedOut ? 'Sign in to MyCamu' : 'Open MyCamu'))) : null;

    const published = mc ? mc.semesters.length : 0;
    const waitingSems = m.semList.filter(x => !x.result).length;
    const enrolledCredits = m.enrolled.reduce((a, e) => a + (+e.credits || 0), 0);
    const nowCredits = m.enrolledNow != null ? m.enrolledNow : (enrolledCredits || null);

    // figures
    const pct = m.total ? Math.min(100, (m.earned / m.total) * 100) : 0;
    const figures = h('div', { class: 'spx-figures' },
      h('div', { class: 'spx-figure' },
        h('p', { class: 'spx-figure-label', text: 'Credits completed' }),
        h('p', { class: 'spx-figure-num' }, fmt(m.earned), h('span', { text: m.total ? ` of ${m.total}` : '' })),
        h('div', { class: 'spx-meter', role: 'progressbar', 'aria-valuenow': String(Math.round(pct)), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'Credits completed' }, h('span', { style: { width: pct + '%' } })),
        h('p', { class: 'spx-figure-note', text: m.total ? `${Math.round(pct)}% towards graduation, ${fmt(Math.max(0, m.total - m.earned))} to go` : 'Connect MyCamu to see your total' })),
      h('div', { class: 'spx-figure' },
        h('p', { class: 'spx-figure-label', text: 'CGPA' }),
        h('p', { class: 'spx-figure-num', text: m.cgpa == null ? '—' : m.cgpa.toFixed(2) }),
        h('p', { class: 'spx-figure-note', text: m.cgpa == null ? 'Appears once results are synced' : (published ? `After ${published} semesters, as published on MyCamu${m.arrears.size ? `. ${m.arrears.size} to clear` : ''}` : 'Calculated from your courses') })),
      h('div', { class: 'spx-figure' },
        h('p', { class: 'spx-figure-label', text: 'This semester' }),
        h('p', { class: 'spx-figure-num' }, nowCredits != null ? fmt(nowCredits) : '—', h('span', { text: nowCredits != null ? ' credits' : '' })),
        h('p', { class: 'spx-figure-note', text: nowCredits != null ? 'Enrolled, results not out yet' : 'Connect MyCamu to see this' })));

    const remainingCats = CATS.filter(k => (+m.req[k] || 0) > (m.byCat[k] || 0)).length;
    const curr = curriculumBlock(m, s, render);
    const resultsMeta = mc || waitingSems ? [published ? `${published} published` : '', waitingSems ? `${waitingSems} awaiting results` : ''].filter(Boolean).join(', ') : 'Connect MyCamu';
    const focused = host.contains(document.activeElement) && document.activeElement.matches('input, textarea') ? document.activeElement.className : '';
    host.replaceChildren(h('div', { class: 'spx spx-subjects' },
      head, connect, figures,
      section('categories', 'Credits by category', remainingCats ? `${remainingCats} categories still open` : 'All categories complete', isOpen('categories', true),
        h('div', { class: 'spx-chartbox' }, categoryChart(m)), categoryTable(m),
        h('p', { class: 'spx-sub spx-note', text: m.cur
          ? `Requirements from the ${m.cur.reg} ${m.cur.name} curriculum${m.cur.le ? ', lateral entry' : ''}. Degree total from MyCamu.` +
            (m.cur.adjusted
              ? ` MyCamu asks for ${fmt(m.cur.total)} credits to graduate and the published curriculum for ${fmt(m.cur.published)}; SEC+ goes by MyCamu and counts the difference under Mandatory courses (MC ${m.cur.req.MC}).`
              : mc && mc.totals.required && mc.totals.required !== m.cur.total
                ? ` MyCamu asks for ${fmt(mc.totals.required)} credits to graduate, but the published curriculum adds up to ${fmt(m.cur.total)}; SEC+ goes by MyCamu, since that is what the college checks.`
                : '')
          : `${unpublished(mc) ? `The college has not published the R2024 curriculum for ${unpublished(mc)} yet` : `SEC+ does not have the curriculum for ${mc && mc.profile && mc.profile.deptName ? mc.profile.deptName : 'your department'}`}, so credits required per category are not shown${m.byCat.Other ? ', and courses MyCamu does not label with a category are counted under —' : ''}. Your degree total and completed credits come from MyCamu and are correct.` }),
        m.cur && m.cur.reqLE ? entryControl(m.cur, s) : null),
      section('enrolled', 'Enrolled this semester', m.enrolled.length ? `${m.enrolled.length} courses${enrolledCredits ? `, ${fmt(enrolledCredits)} credits` : ''}, from your MyCamu timetable` : (mc ? 'Nothing on your MyCamu timetable yet' : 'Connect MyCamu'), isOpen('enrolled', true), enrolledBlock(m)),
      section('curriculum', 'Curriculum', curr.meta, isOpen('curriculum', true), ...curr.body),
      section('results', 'Semester results', resultsMeta, isOpen('results', true),
        ...(m.semList.length ? semesterBlocks(m) : [h('p', { class: 'spx-sub', text: 'Results appear here after MyCamu is connected.' })]))));
    if (focused) { const el = host.querySelector('.' + focused.trim().split(/\s+/).join('.')); if (el) el.focus(); }
  }

  async function refresh(force) {
    if (syncing) return;
    const { mycamu } = await S.store.get('mycamu');
    if (!force && mycamu && mycamu.v >= DATA_VERSION && Date.now() - mycamu.at < 2 * 60 * 60 * 1000) return;
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) { if (force) render(); return; }
    syncing = true; if (force && !host.hidden) render();
    try { await chrome.runtime.sendMessage({ type: 'mycamu-refresh' }); } catch (e) { console.warn('[SEC+] refresh', e); }
    syncing = false; if (!host.hidden) render();     // always re-read storage, so data synced from a MyCamu tab shows up
  }

  // While My Subjects is open, hide everything else in the content area: the portal's cards, its
  // "Subjects Learning" heading (wherever the page puts it) and the footer. Navbar and sidebar stay.
  const hidden = new Set();
  const NAV = '#layoutSidenav_nav, .sb-sidenav, .sb-topnav, .navbar, .sidebar, aside';
  const keep = el => el.matches('script, style, link, .spx, [class^="spx-"], ' + NAV) || (el.matches('nav') && !el.querySelector('.breadcrumb')) || !!el.querySelector(NAV);
  function hideRest() {
    const stop = document.getElementById('layoutSidenav') || document.body;
    for (let el = host; el.parentElement && el.parentElement !== stop && el.parentElement !== document.body; el = el.parentElement) {
      [...el.parentElement.children].forEach(sib => {
        if (sib === el || keep(sib) || sib.classList.contains('sp-orig-hidden')) return;
        sib.classList.add('sp-orig-hidden'); hidden.add(sib);
      });
    }
    document.querySelectorAll('footer').forEach(f => {
      if (f.closest('.spx, nav, #layoutSidenav_nav') || f.classList.contains('sp-orig-hidden')) return;
      f.classList.add('sp-orig-hidden'); hidden.add(f);
    });
    hidePageHeading();
  }
  // The portal's "Subjects Learning / View the subjects you are enrolled in." heading can sit outside the area
  // walked above (for example straight under <body>), so find it by its text and hide its whole block:
  // the largest wrapper that holds neither My Subjects nor the navbar or sidebar.
  const HEADING = /^(subjects learning|view the subjects you are enrolled in\.?)$/i;
  function hidePageHeading() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (HEADING.test(n.nodeValue.replace(/\s+/g, ' ').trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      let el = n.parentElement;
      if (!el || host.contains(el) || el.closest('.spx, #layoutSidenav_nav, .sb-sidenav, .navbar')) continue;
      while (el.parentElement && el.parentElement !== document.body && !el.parentElement.contains(host) && !keep(el.parentElement)) el = el.parentElement;
      if (el.contains(host) || keep(el) || el.classList.contains('sp-orig-hidden')) continue;
      el.classList.add('sp-orig-hidden'); hidden.add(el);
    }
  }
  function showRest() { hidden.forEach(el => el.classList.remove('sp-orig-hidden')); hidden.clear(); }

  S.safe('my-subjects', async () => {
    const s = await S.getSettings();
    if (!s.enabled) return;
    const main = document.querySelector('main');
    const container = main && (main.querySelector('.container-fluid, .container') || main);
    if (!container) return;
    host = h('div', { class: 'spx-subjects-host spx-page-host' });
    container.prepend(host);
    // SEC+ 1.6.0 kept a history read from the portal's cards; enrollments now come from MyCamu only.
    try { if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local.remove) chrome.storage.local.remove('enrollments'); } catch { /* ignore */ }
    const isOn = () => location.hash === '#my-subjects' || location.hash === '#secplus-credits';
    const apply = () => {
      const on = isOn();
      host.hidden = !on;
      document.documentElement.classList.toggle('spx-page-on', on);
      if (on) { hideRest(); render(); refresh(false); } else showRest();
    };
    apply();
    window.addEventListener('hashchange', apply);
    // The portal can add its heading after SEC+ has run; hide anything new as it appears.
    // Also when it fills in text later or rewrites an element's class (which would drop sp-orig-hidden).
    new MutationObserver(recs => { if (isOn() && recs.some(r => !host.contains(r.target))) hideRest(); })
      .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    // New MyCamu data (synced from a MyCamu tab or the background) shows straight away, no page reload.
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.mycamu || ch.mycamuStatus || ch.mycamuEnrollments) && !host.hidden) render(); });
    }
    // Coming back from the MyCamu tab: read storage again in case the change event was missed.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !host.hidden && !syncing) render(); });
  })();
})();
