/* SEC+ MyCamu reader. Shared by the MyCamu page script and the background worker.
 * Results come from MyCamu's "Final result" history (every published semester, current course codes).
 * The Transcript is used only for two totals it alone has: credits needed to graduate and credits enrolled now.
 * Output is academic-only. No contact or personal details are kept. */
(() => {
  'use strict';
  const root = typeof globalThis !== 'undefined' ? globalThis : self;
  const ID = /^[0-9a-f]{24}$/;
  const BASE = 'https://www.mycamu.co.in';
  const str = (v, max = 120) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };

  function pickIds(progression) {
    const p = Array.isArray(progression) ? progression[0] : progression;
    if (!p) return null;
    const ids = { InId: p.InId, StuID: p.StuID, CrsPlan: p.CrsPlan, isFE: p.isFE === true };
    if (![ids.InId, ids.StuID, ids.CrsPlan].every(x => ID.test(String(x)))) return null;
    // Timetable needs the current programme, course, year, department and semester IDs.
    const tt = { PrID: p.PrID, CrID: p.CrID, AcYr: p.AcYr, DeptID: p.DeptID, SemID: p.SemID };
    if (Object.values(tt).every(x => ID.test(String(x)))) ids.tt = tt;
    return { ids, profile: { deptCode: str(p.DeptCode, 12), deptName: str(p.DepName, 80), reg: /^\d{12}$/.test(String(p.AplnNum)) ? String(p.AplnNum) : '', semName: str(p.SemName, 20), acYear: str(p.AcYrNm, 12) } };
  }

  // "2025-12-01" → { label: "Dec 2025", year: "2025-2026" }
  function examMonth(iso) {
    const m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
    if (!m) return { label: '', year: '' };
    const y = +m[1], mo = +m[2];
    const label = new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    return { label, year: mo >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}` };
  }

  // Which half of an academic year a result or a portal term belongs to, as a sortable key:
  // the odd semester of 2025-26 (Jul–Dec 2025) is "2025-1", the even one (Jan–Jun 2026) is "2025-2".
  // A label such as "2025-26 ODD-T1" or "24-25 EVEN" decides it; otherwise the exam month does.
  function halfKey(label, iso) {
    const t = String(label || '');
    const half = /\bODD\b/i.test(t) ? 1 : /\bEVEN\b/i.test(t) ? 2 : 0;
    const yr = /(\d{2,4})\s*[-/]\s*(\d{2,4})/.exec(t);
    const start = yr ? (yr[1].length === 2 ? 2000 + +yr[1] : +yr[1]) : 0;
    if (half && start >= 2000 && start < 2100) return `${start}-${half}`;
    const m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
    if (!m) return '';
    const y = +m[1], mo = +m[2];
    if (half === 1) return `${mo >= 7 ? y : y - 1}-1`;
    if (half === 2) return `${y - 1}-2`;
    return mo >= 10 ? `${y}-1` : mo <= 2 ? `${y - 1}-1` : `${y - 1}-2`;   // Oct–Feb exams: odd semester; Mar–Sep: even
  }
  // "2025-1" → "Odd semester 2025-26"
  function halfName(key) {
    const m = /^(\d{4})-([12])$/.exec(String(key || ''));
    return m ? `${m[2] === '1' ? 'Odd' : 'Even'} semester ${m[1]}-${String(+m[1] + 1).slice(2)}` : '';
  }
  // "2025-26 ODD-T2" → 2 (the enrollment inside a semester); 0 when the label has none
  function termPart(label) { const m = /\bT(?:ERM)?\s*-?\s*(\d)\b/i.exec(String(label || '')); return m ? +m[1] : 0; }

  // A course's category, if MyCamu's result row names one. Only fields whose name suggests a category or type are
  // read, and only values that clearly name a category count, so a title like "Professional Ethics" never matches.
  const CAT_RULES = [
    [/^(hs|hsmc|hss)$|humanit/i, 'HS'], [/^(bs|bsc)$|basic\s*science/i, 'BS'], [/^(es|esc)$|engineering\s*science/i, 'ES'],
    [/^(pc|pcc)$|(professional|programme|program)\s*core/i, 'PC'], [/^(pe|pec)$|(professional|programme|program)\s*elective/i, 'PE'],
    [/^(oe|oec)$|open\s*elective/i, 'OE'], [/^eec$|employability/i, 'EEC'], [/^(mc|ac)$|mandatory|audit/i, 'MC']
  ];
  function categoryOf(e) {
    for (const [k, v] of Object.entries(e || {})) {
      if (typeof v !== 'string' || !/cat|ctg|categ|grp|group|typ|type/i.test(k) || v.length > 60) continue;
      const t = v.trim(), hit = CAT_RULES.find(([rx]) => rx.test(t));
      if (hit) return hit[1];
    }
    return '';
  }

  function parseResult(hdr, detail) {
    const d = detail || {};
    const when = examMonth(hdr.ExMnth || d.ExMnth);
    const seen = new Map();
    (d.exmLst || []).forEach(e => {
      const code = str(e.exmCd || e.MGPCD, 16).toUpperCase();
      if (!code) return;
      const status = str(e.status, 16), grade = str(e.grd, 4).toUpperCase();
      const passed = /^pass/i.test(status);
      const prev = seen.get(code);
      if (prev && (prev.passed || !passed)) return;          // one row per course, the passing attempt wins
      seen.set(code, {
        code, title: str(e.exmNm), credits: num(e.crdt) || 0, grade,
        points: num(e.grdPnt), passed, absent: e.IsAbs === true, status,
        withdrawn: !passed && (grade === 'WD' || /withdr/i.test(status)),
        category: categoryOf(e),
        attempt: str(e.attmptNm, 20), forSem: str(e.refSemNm, 20)
      });
    });
    const name = str(hdr.semNm || d.semSort, 30);
    return {
      key: halfKey(name, hdr.ExMnth || d.ExMnth), semId: ID.test(String(hdr.SemID)) ? String(hdr.SemID) : '',
      name, exam: when.label, year: when.year, examMonth: str(hdr.ExMnth, 10),
      gpa: num(d.GPA), cgpa: num(d.CGPA), creditsEarned: num(d.crdtErn), creditsRegistered: num(d.crdtReg),
      courses: [...seen.values()]
    };
  }

  // Results published at different times for the same semester (both terms, a supplementary exam)
  // are one semester, not several. Later attempts replace earlier ones unless the earlier one passed.
  function groupSemesters(results) {
    const groups = new Map();
    [...results].sort((a, b) => String(a.examMonth || '').localeCompare(String(b.examMonth || ''))).forEach(r => {
      const k = r.key || r.examMonth || '';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    return [...groups.keys()].sort().map((key, i) => {
      const rs = groups.get(key), n = i + 1;
      const byCode = new Map();
      rs.forEach(r => r.courses.forEach(c => { const p = byCode.get(c.code); if (!p || c.passed || !p.passed) byCode.set(c.code, Object.assign({}, c, { exam: r.exam })); }));
      const courses = [...byCode.values()].map(c => Object.assign(c, { sem: n }));
      const pick = f => { for (let j = rs.length - 1; j >= 0; j--) if (rs[j][f] != null) return rs[j][f]; return null; };
      return {
        n, key, semIds: [...new Set(rs.map(r => r.semId).filter(Boolean))], name: rs[0].name, year: rs[0].year, examMonth: rs[rs.length - 1].examMonth,
        exam: [...new Set(rs.map(r => r.exam).filter(Boolean))].join(', '), exams: rs.length,
        gpa: pick('gpa'), cgpa: pick('cgpa'),
        creditsEarned: rs.length === 1 ? rs[0].creditsEarned : courses.filter(c => c.passed).reduce((a, c) => a + c.credits, 0),
        courses
      };
    });
  }

  // post(path, body) → parsed JSON. Works from the MyCamu page or the background worker.
  async function syncAll(post, found) {
    const { ids } = found;
    const base = { isFE: ids.isFE, studId: ids.StuID, InId: ids.InId, planID: ids.CrsPlan };
    const hdr = await post('/api/ExamResult/get-final-result-by-student', Object.assign({ lastReslt: false, vwStus: 'shwHdr' }, base));
    const list = (hdr && hdr.output && hdr.output.data && hdr.output.data.aFinalData) || null;
    if (!Array.isArray(list)) throw new Error('signed-out');
    const results = [];
    for (const h of list.slice(0, 20)) {
      if (!ID.test(String(h.SemID)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(h.ExMnth))) continue;
      const v = await post('/api/ExamResult/get-final-result-by-student', Object.assign({ lastReslt: false, vwStus: 'vw', semId: h.SemID, exmMonth: h.ExMnth }, base));
      const d = v && v.output && v.output.data && (v.output.data.aFinalData || [])[0];
      if (d) results.push(parseResult(h, d));
    }
    const semesters = groupSemesters(results);

    // This semester's courses, from the MyCamu timetable (best effort).
    let enrolled = [];
    if (ids.tt && Object.values(ids.tt).every(x => ID.test(String(x)))) {
      try {
        const day = n => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
        const t = await post('/api/Timetable/get', Object.assign({}, ids.tt, { start: day(-150), end: day(150), schdlTyp: 'slctdSchdl', isShowCancelledPeriod: true, isFromTt: true }));
        const periods = (t && t.output && t.output.data && t.output.data[0] && t.output.data[0].Periods) || [];
        const bySub = new Map();
        const isoDay = v => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '')); return m ? m[1] : ''; };
        periods.slice(0, 2000).forEach(x => {
          const raw = str(x.SubNa, 160);
          const m = /^(.*?)\s*\(\s*([A-Za-z0-9]{4,12})\s*\)\s*$/.exec(raw);
          const title = m ? m[1].trim() : raw, code = m ? m[2].toUpperCase() : '';
          if (!title) return;
          const k = code || title.toLowerCase();
          const prev = bySub.get(k) || { code, title, staff: str(x.StaffNm, 60), sessions: 0, first: '', last: '' };
          prev.sessions++;
          // First and last class, when the period carries a date (a course from the first enrollment ends earlier).
          const d = isoDay(x.start) || isoDay(x.Start) || isoDay(x.StDt) || isoDay(x.PrdDt) || isoDay(x.Date) || isoDay(x.date);
          if (d) { if (!prev.first || d < prev.first) prev.first = d; if (!prev.last || d > prev.last) prev.last = d; }
          bySub.set(k, prev);
        });
        enrolled = [...bySub.values()].sort((a, b) => a.title.localeCompare(b.title));
      } catch { /* optional */ }
    }

    // Totals only the Transcript has (best effort).
    let required = null, enrolledNow = null;
    try {
      const t = await post('/api/transcript/getTranscriptData', { InId: ids.InId, StuID: ids.StuID, CrsPlan: ids.CrsPlan, isFE: ids.isFE });
      const d = t && t.output && t.output.data;
      if (d) { required = num(d.GrdCredit); enrolledNow = num(d.currEnrlCrsCredits); }
    } catch { /* optional */ }

    // Credits earned: each course once, if passed in any semester.
    const passedCodes = new Map();
    semesters.forEach(s => s.courses.forEach(c => { if (c.passed && !passedCodes.has(c.code)) passedCodes.set(c.code, c.credits); }));
    const earned = [...passedCodes.values()].reduce((a, b) => a + b, 0);
    const last = semesters[semesters.length - 1];
    const profile = found.profile || {};
    return {
      v: 4, at: Date.now(), source: 'final-results', profile: found.profile,
      totals: { required, earned, enrolledNow },
      cgpa: last ? last.cgpa : null,
      enrolled,
      enrolledSem: ids.tt ? { id: ids.tt.SemID, name: str(profile.semName, 20), year: str(profile.acYear, 12) } : null,
      semesters
    };
  }

  // Keep each semester's MyCamu enrollment. When the next semester starts, MyCamu's timetable moves on,
  // but the finished semester's subjects should stay listed until their results are published.
  function mergeEnrollments(prev, summary) {
    const all = Object.assign({}, prev && typeof prev === 'object' && !Array.isArray(prev) ? prev : {});
    const sem = summary && summary.enrolledSem;
    if (!sem || !ID.test(String(sem.id)) || !Array.isArray(summary.enrolled) || !summary.enrolled.length) return all;
    const now = Date.now(), here = new Set();
    summary.enrolled.forEach(e => {
      const id = sem.id + '|' + (e.code || String(e.title).toLowerCase());
      const p = all[id];
      here.add(id);
      all[id] = { semId: sem.id, semName: sem.name, acYear: sem.year, code: e.code, title: str(e.title), staff: e.staff || '', last: e.last || (p && p.last) || '', seen: p ? p.seen : now };
    });
    // Dropped in the first weeks (add/drop): gone from this semester's timetable soon after it appeared.
    Object.keys(all).forEach(id => { const e = all[id]; if (e.semId === sem.id && !here.has(id) && now - e.seen < 21 * 864e5) delete all[id]; });
    const ids = Object.keys(all);
    if (ids.length > 400) ids.sort((a, b) => all[a].seen - all[b].seen).slice(0, ids.length - 400).forEach(id => { delete all[id]; });
    return all;
  }
  async function rememberEnrollments(storage, summary) {
    const got = await storage.get('mycamuEnrollments');
    await storage.set({ mycamuEnrollments: mergeEnrollments(got && got.mycamuEnrollments, summary) });
  }

  async function postFrom(baseUrl, credentials) {
    return async (path, body) => {
      const res = await fetch(baseUrl + path, {
        method: 'POST', credentials,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*', clientTzOfst: '330' },
        body: JSON.stringify(body)
      });
      if (res.status === 401 || res.status === 403) throw new Error('signed-out');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    };
  }

  root.SecPlusMyCamu = { pickIds, parseResult, categoryOf, groupSemesters, syncAll, mergeEnrollments, rememberEnrollments, postFrom, examMonth, halfKey, halfName, termPart, BASE };
})();
