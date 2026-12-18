/* SEC+ background worker: refreshes MyCamu results when My Subjects asks, using your existing
 * MyCamu sign-in. It talks only to MyCamu's result endpoints and answers only SEC+'s own pages. */
importScripts('mycamu-parse.js');
const P = self.SecPlusMyCamu;
const ID = /^[0-9a-f]{24}$/;

async function refresh() {
  const { mycamuIds, mycamu } = await chrome.storage.local.get(['mycamuIds', 'mycamu']);
  if (!mycamuIds || ![mycamuIds.InId, mycamuIds.StuID, mycamuIds.CrsPlan].every(x => ID.test(String(x)))) return { state: 'not-connected' };
  try {
    const post = await P.postFrom(P.BASE, 'include');
    const summary = await P.syncAll(post, { ids: mycamuIds, profile: mycamu && mycamu.profile });
    await P.rememberEnrollments(chrome.storage.local, summary);
    await chrome.storage.local.set({ mycamu: summary, mycamuStatus: { ok: true, at: Date.now() } });
    return { state: 'ok' };
  } catch (e) {
    if (e && e.message === 'signed-out') { await chrome.storage.local.set({ mycamuStatus: { ok: false, reason: 'signed-out', at: Date.now() } }); return { state: 'signed-out' }; }
    return { state: 'error' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg || msg.type !== 'mycamu-refresh') return false;
  refresh().then(reply, () => reply({ state: 'error' }));
  return true;
});
