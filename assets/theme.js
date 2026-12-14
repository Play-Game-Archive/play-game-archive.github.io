(() => {
  const KEY = 'markdown-library:theme';
  const DARK_META = '#1b1b19';
  const LIGHT_META = '#f2f0e8';
  const read = () => {
    try {
      return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  };
  const syncButtons = (theme) => {
    const isDark = theme === 'dark';
    const label = isDark ? '切换日间模式' : '切换夜间模式';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    });
  };
  const apply = (theme, notify = false) => {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? DARK_META : LIGHT_META);
    syncButtons(next);
    if (notify) {
      try {
        window.dispatchEvent(new CustomEvent('archive-theme-change', { detail: { theme: next } }));
      } catch {}
    }
    return next;
  };

  // Apply synchronously before first paint to prevent any theme flash.
  apply(read(), false);

  const toggle = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(KEY, next);
    } catch {}
    apply(next, true);
  };

  document.addEventListener('DOMContentLoaded', () => syncButtons(document.documentElement.dataset.theme || read()));
  document.addEventListener('click', (event) => {
    const btn = event.target?.closest?.('[data-theme-toggle]');
    if (!btn) return;
    event.preventDefault();
    toggle();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === KEY) apply(event.newValue === 'dark' ? 'dark' : 'light', true);
  });
  window.archiveTheme = { get: () => document.documentElement.dataset.theme || 'light', set: (t) => { try { localStorage.setItem(KEY, t === 'dark' ? 'dark' : 'light'); } catch {} return apply(t, true); }, toggle };
})();
