/* SEC+ shared helpers. Loaded first on every page the extension runs on.
 * Security rules used everywhere in this extension:
 *  - Page data is only ever inserted with textContent (never innerHTML).
 *  - Network requests go only to the same site the page is on (same-origin),
 *    and POSTs only to the two known attendance/feedback endpoints.
 *  - Nothing is sent to any third-party server. Data lives in chrome.storage.local.
 */
(() => {
  'use strict';
  if (globalThis.SecPlus) return;

  const DEFAULTS = Object.freeze({
    enabled: true,
    // Schedule
    scheduleView: true,
    showHidden: false,
    hideProjectTasks: true,
    hiddenItems: {},            // key -> { label, at }
    feedbackRating: 5,
    feedbackComment: 'Good',
    feedbackAuto: false,         // submit the default feedback by itself when it opens
    countMedicalLeave: false,    // show a second % that counts ML/OD as present
    attendanceTarget: 80,        // the college's requirement; fixed, not a setting
    mycamuAutoSync: true,
    folds: {},
    markedCourses: {},           // courses planned for the next enrollment                   // which My Subjects sections are open        // copy course tables from MyCamu pages you open
    // Bookings
    bookingsEnhance: true,
    bookingsHideClosed: true,
    bookingsFilter: 'all',
    bookingsType: 'all',
    bookingsSort: 'date',
    bookingsGroup: 'day',
    // General
    defaultPage: '',
    // Credits
    creditReq: { HS: 13, BS: 25, ES: 25, PC: 56, PE: 16, OE: 12, EEC: 16, MC: 4 },
    creditTotal: 167,
    dept: 'auto',                // 'auto' reads it from the register number
    lateralEntry: false,
    creditReqCustom: false,
    gradePoints: { O: 10, 'A+': 9, A: 8, 'B+': 7, B: 6, C: 5, U: 0, SA: 0, WD: 0, RA: 0, AB: 0, P: 0 }
  });

  // ---------- storage (chrome.storage.local, with in-memory fallback) ----------
  const mem = {};
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  const store = {
    async get(keys) {
      if (hasChrome) return chrome.storage.local.get(keys);
      const out = {};
      (Array.isArray(keys) ? keys : [keys]).forEach(k => { if (k in mem) out[k] = mem[k]; });
      return out;
    },
    async set(obj) {
      if (hasChrome) return chrome.storage.local.set(obj);
      Object.assign(mem, obj);
    }
  };

  let settingsCache = null;
  const listeners = new Set();

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  async function getSettings() {
    if (settingsCache) return settingsCache;
    const { settings } = await store.get('settings');
    settingsCache = Object.assign(clone(DEFAULTS), settings || {});
    // merge nested objects so new keys keep defaults
    settingsCache.creditReq = Object.assign(clone(DEFAULTS.creditReq), (settings || {}).creditReq || {});
    settingsCache.gradePoints = Object.assign(clone(DEFAULTS.gradePoints), (settings || {}).gradePoints || {});
    settingsCache.attendanceTarget = DEFAULTS.attendanceTarget;   // 80%, whatever an older version saved (it used to be 75)
    return settingsCache;
  }

  function notify(s) {
    if (!s) return;
    listeners.forEach(fn => { try { fn(s); } catch (e) { console.warn('[SEC+]', e); } });
  }

  // Keep the saved object in a local: chrome.storage.onChanged fires while store.set is still
  // pending and clears settingsCache, so reading settingsCache after the await can give null.
  async function saveSettings(patch) {
    const cur = await getSettings();
    const next = Object.assign({}, cur, patch);
    settingsCache = next;
    await store.set({ settings: next });
    notify(next);
    return next;
  }

  function onSettings(fn) { listeners.add(fn); }

  if (hasChrome && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.settings) return;
      settingsCache = null;
      getSettings().then(notify);
    });
  }

  // ---------- safe DOM builder ----------
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = String(v);
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'href') el.setAttribute('href', safeHref(v));
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  // Only allow same-origin relative links or https links to the two portals.
  function safeHref(v) {
    try {
      const u = new URL(String(v), location.href);
      if (u.protocol !== 'https:') return '#';
      if (u.origin === location.origin) return u.pathname + u.search + u.hash;
      if (u.hostname === 'learner.saveetha.in' || u.hostname === 'www.mycamu.co.in') return u.href;
      return '#';
    } catch { return '#'; }
  }

  function icon(name) { return h('i', { class: 'bi bi-' + name, 'aria-hidden': 'true' }); }

  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

  // ---------- same-origin fetch helpers ----------
  function sameOriginPath(path) {
    const u = new URL(path, location.origin);
    if (u.origin !== location.origin) throw new Error('Blocked cross-origin request');
    return u.pathname + u.search;
  }

  async function fetchDoc(path) {
    const res = await fetch(sameOriginPath(path), { credentials: 'same-origin', cache: 'no-store' });
    const finalUrl = new URL(res.url);
    if (finalUrl.hostname !== location.hostname) throw new Error('signed-out');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    return { doc: new DOMParser().parseFromString(html, 'text/html'), html };
  }

  function readCookie(name) {
    const m = document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
    return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
  }

  async function csrfToken(fromDoc) {
    const hidden = fromDoc && fromDoc.querySelector('input[name="csrfmiddlewaretoken"]');
    if (hidden && hidden.value) return hidden.value;
    const live = document.querySelector('input[name="csrfmiddlewaretoken"]');
    if (live && live.value) return live.value;
    let c = readCookie('csrftoken');
    if (c) return c;
    try { await fetch('/attendance/csrf-seed/', { credentials: 'same-origin' }); } catch { /* ignore */ }
    return readCookie('csrftoken');
  }

  // POST JSON only to an allow-listed same-origin endpoint.
  const POST_ALLOW = [
    /^\/attendance\/poststudentsOTP\/$/,
    /^\/academics\/student\/feedback\/\d+\/$/,
    /^\/academicevents\/event-otp\/submit\/$/,
    /^\/academicevents\/event-feedback\/\d+\/$/
  ];
  async function postJSON(path, body, fromDoc) {
    const p = sameOriginPath(path);
    if (!POST_ALLOW.some(rx => rx.test(new URL(p, location.origin).pathname))) {
      throw new Error('Blocked: endpoint not allowed');
    }
    const token = await csrfToken(fromDoc);
    const res = await fetch(p, {
      method: 'POST',
      credentials: 'same-origin',
      headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { 'X-CSRFToken': token } : {}),
      body: JSON.stringify(body)
    });
    const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const data = ct === 'application/json' ? await res.json() : null;
    return { ok: res.ok, status: res.status, data };
  }

  // ---------- small utils ----------
  function parseTime12(s) {
    const m = /(\d{1,2}):(\d{2})\s*([AP])\.?\s*M/i.exec(s || '');
    if (!m) return null;
    let hh = +m[1] % 12; if (m[3].toUpperCase() === 'P') hh += 12;
    return hh * 60 + +m[2];
  }

  function pctColor(p, target) {
    if (p === null || p === undefined || isNaN(p)) return 'muted';
    if (p >= target + 5) return 'good';
    if (p >= target) return 'warn';
    return 'bad';
  }

  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  function safe(name, fn) {
    return async (...args) => {
      try { return await fn(...args); } catch (e) { console.warn('[SEC+] ' + name + ' failed; leaving the page as it was.', e); }
    };
  }

  globalThis.SecPlus = {
    DEFAULTS, store, getSettings, saveSettings, onSettings,
    h, icon, txt, safeHref, fetchDoc, postJSON, csrfToken,
    parseTime12, pctColor, debounce, safe, clone
  };
})();
