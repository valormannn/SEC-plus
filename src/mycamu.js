/* SEC+ on MyCamu. When you are signed in, SEC+ fetches your final results the same way MyCamu's
 * Final result page does, and saves an academic summary for My Subjects. It reads only three IDs and
 * your department from MyCamu's own storage, never passwords, tokens or contact details, and sends
 * nothing anywhere except MyCamu itself. */
(() => {
  'use strict';
  const S = globalThis.SecPlus;
  const P = globalThis.SecPlusMyCamu;
  if (!S || !P) return;
  const { h } = S;

  let toastEl = null;
  function toast(text, linkText) {
    toastEl && toastEl.remove();
    toastEl = h('div', { class: 'spx spx-toast', role: 'status' },
      h('span', { class: 'spx-toast-mark', text: 'S+' }), h('span', { text }),
      linkText ? h('a', { class: 'spx-textbtn', href: 'https://learner.saveetha.in/academics/studentsubjects/#my-subjects', target: '_blank', rel: 'noopener noreferrer' }, linkText) : null,
      h('button', { type: 'button', class: 'spx-iconbtn', 'aria-label': 'Dismiss', onclick: () => { toastEl.remove(); toastEl = null; } }, '×'));
    document.body.append(toastEl);
    setTimeout(() => { if (toastEl) { toastEl.remove(); toastEl = null; } }, 7000);
  }

  function readIds() {
    try { return P.pickIds(JSON.parse(localStorage.getItem('ngStorage-progressionData') || 'null')); } catch { return null; }
  }

  async function sync({ quiet } = {}) {
    const found = readIds();
    if (!found) return false;                    // not signed in yet
    const post = await P.postFrom('', 'same-origin');
    const summary = await P.syncAll(post, found);
    await P.rememberEnrollments(S.store, summary);
    await S.store.set({ mycamu: summary, mycamuIds: found.ids, mycamuStatus: { ok: true, at: Date.now() } });
    if (!quiet) toast(`SEC+ synced ${summary.semesters.length} semesters of results from MyCamu.`, 'Open My Subjects');
    return true;
  }

  S.safe('mycamu', async () => {
    const s = await S.getSettings();
    if (!s.enabled || s.mycamuAutoSync === false) return;
    const { mycamu } = await S.store.get('mycamu');
    const fresh = mycamu && Date.now() - mycamu.at < 30 * 60 * 1000;
    // Try now; if the page is still signing in, try again when MyCamu stores your session.
    let done = false;
    const attempt = async () => { if (done) return; try { done = await sync({ quiet: fresh }); } catch (e) { console.warn('[SEC+] MyCamu sync', e); } };
    await attempt();
    if (!done) {
      const t = setInterval(async () => { await attempt(); if (done) clearInterval(t); }, 3000);
      setTimeout(() => clearInterval(t), 5 * 60 * 1000);
    }
  })();
})();
