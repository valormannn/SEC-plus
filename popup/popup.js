(() => {
  'use strict';
  const KEYS = ['enabled', 'scheduleView', 'showHidden', 'bookingsEnhance'];
  const DEF = { enabled: true, scheduleView: true, showHidden: false, bookingsEnhance: true };
  chrome.storage.local.get('settings').then(({ settings }) => {
    const s = Object.assign({}, DEF, settings || {});
    KEYS.forEach(k => {
      const el = document.getElementById(k);
      el.checked = !!s[k];
      el.addEventListener('change', async () => {
        const cur = (await chrome.storage.local.get('settings')).settings || {};
        await chrome.storage.local.set({ settings: Object.assign({}, cur, { [k]: el.checked }) });
      });
    });
  });
})();
