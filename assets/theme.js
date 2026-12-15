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

  // Unified Log-style modal confirmations, layered Esc handling, and bulletproof
  // wheel/touch scroll-chaining containment across every popup, dialog, drawer, and popover.
  const OVERLAY_SELECTOR = [
    'dialog[open]',
    '.lib-drawer:not([hidden])',
    '.lib-drawer-backdrop:not([hidden])',
    '.notes-panel:not([hidden])',
    '.lib-scope-popover:not([hidden])',
    '.lib-provider-menu:not([hidden])',
    '.lib-thread-actions',
    '.graph-settings[open] .graph-settings-panel',
    '.reading-toc.is-open .toc-list'
  ].join(',');

  let activeConfirm = null;
  let confirmSeq = 0;
  let lastTouchX = 0;
  let lastTouchY = 0;

  const openDialogs = () => [...document.querySelectorAll('dialog[open]')];
  const topModalOverlay = () => {
    if (activeConfirm?.dialog?.open) return activeConfirm.dialog;
    const dialogs = openDialogs();
    if (dialogs.length) return dialogs[dialogs.length - 1];
    return document.querySelector('.lib-drawer:not([hidden])');
  };

  function syncScrollLock() {
    const locked = Boolean(topModalOverlay());
    document.documentElement.classList.toggle('pga-scroll-locked', locked);
  }

  function canScrollWithin(startEl, container, dx, dy) {
    const vertical = Math.abs(dy) >= Math.abs(dx);
    let el = startEl instanceof Element ? startEl : null;
    while (el && (el === container || container.contains(el))) {
      const cs = getComputedStyle(el);
      if (vertical && dy !== 0) {
        if (/(?:auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
          const atTop = el.scrollTop <= 0;
          const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
          if ((dy < 0 && !atTop) || (dy > 0 && !atBottom)) return true;
        }
      } else if (!vertical && dx !== 0) {
        if (/(?:auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) {
          const atLeft = el.scrollLeft <= 0;
          const atRight = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
          if ((dx < 0 && !atLeft) || (dx > 0 && !atRight)) return true;
        }
      }
      if (el === container) break;
      el = el.parentElement;
    }
    return false;
  }

  window.addEventListener('wheel', (ev) => {
    if (ev.ctrlKey) return;
    const target = ev.target instanceof Element ? ev.target : null;
    const overlay = target?.closest?.(OVERLAY_SELECTOR) || null;
    const modal = topModalOverlay();
    if (!overlay && !modal) return;
    if (modal && (!overlay || (modal.tagName === 'DIALOG' && overlay !== modal && !modal.contains(overlay)))) {
      ev.preventDefault();
      return;
    }
    const container = overlay || modal;
    if (!canScrollWithin(target, container, ev.deltaX, ev.deltaY)) {
      ev.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('touchstart', (ev) => {
    if (ev.touches.length === 1) {
      lastTouchX = ev.touches[0].clientX;
      lastTouchY = ev.touches[0].clientY;
    }
  }, { passive: true });

  window.addEventListener('touchmove', (ev) => {
    if (ev.touches.length !== 1) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (target?.closest?.('input[type="range"]')) return;
    const overlay = target?.closest?.(OVERLAY_SELECTOR) || null;
    const modal = topModalOverlay();
    const dx = lastTouchX - ev.touches[0].clientX;
    const dy = lastTouchY - ev.touches[0].clientY;
    lastTouchX = ev.touches[0].clientX;
    lastTouchY = ev.touches[0].clientY;
    if (!overlay && !modal) return;
    if (modal && (!overlay || (modal.tagName === 'DIALOG' && overlay !== modal && !modal.contains(overlay)))) {
      ev.preventDefault();
      return;
    }
    const container = overlay || modal;
    if (!canScrollWithin(target, container, dx, dy)) {
      ev.preventDefault();
    }
  }, { passive: false });

  document.addEventListener('close', syncScrollLock, true);

  // Capturing Esc handler guarantees top-most confirmation modal closes ONLY itself
  // and never dismisses an underlying parent dialog/drawer/panel.
  window.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (activeConfirm?.dialog?.open) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      activeConfirm.close(false);
    }
  }, true);

  function openConfirmDialog({ title = '请确认', message = '', confirmLabel = '确认', cancelLabel = '取消', danger = true, alertOnly = false } = {}) {
    if (activeConfirm) activeConfirm.close(false);
    return new Promise((resolve) => {
      if (!document.body) { resolve(false); return; }
      const id = ++confirmSeq;
      const dialog = document.createElement('dialog');
      dialog.className = 'pga-confirm-dialog';
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'pga-confirm-title-' + id);
      if (message) dialog.setAttribute('aria-describedby', 'pga-confirm-desc-' + id);

      const box = document.createElement('div');
      box.className = 'pga-confirm-body';

      const heading = document.createElement('h2');
      heading.className = 'pga-confirm-title';
      heading.id = 'pga-confirm-title-' + id;
      heading.textContent = title;
      box.append(heading);

      if (message) {
        const para = document.createElement('p');
        para.className = 'pga-confirm-message';
        para.id = 'pga-confirm-desc-' + id;
        para.textContent = message;
        box.append(para);
      }

      const actions = document.createElement('div');
      actions.className = 'pga-confirm-actions';

      let cancelBtn = null;
      if (!alertOnly) {
        cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'pga-confirm-cancel';
        cancelBtn.textContent = cancelLabel;
        actions.append(cancelBtn);
      }

      const submitBtn = document.createElement('button');
      submitBtn.type = 'button';
      submitBtn.className = 'pga-confirm-submit' + (danger && !alertOnly ? ' is-danger' : '');
      submitBtn.textContent = confirmLabel;
      actions.append(submitBtn);

      box.append(actions);
      dialog.append(box);
      document.body.append(dialog);

      const previousFocus = document.activeElement;
      let settled = false;
      const close = (result) => {
        if (settled) return;
        settled = true;
        if (cancelBtn) cancelBtn.disabled = true;
        submitBtn.disabled = true;
        if (activeConfirm?.dialog === dialog) activeConfirm = null;
        try { if (dialog.open) dialog.close(); } catch {}
        dialog.remove();
        syncScrollLock();
        if (previousFocus?.isConnected && typeof previousFocus.focus === 'function') {
          try { previousFocus.focus({ preventScroll: true }); } catch {}
        }
        resolve(alertOnly ? undefined : Boolean(result));
      };

      activeConfirm = { dialog, close };
      if (cancelBtn) cancelBtn.addEventListener('click', () => close(false));
      submitBtn.addEventListener('click', () => close(true));
      dialog.addEventListener('cancel', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        close(false);
      });
      dialog.addEventListener('click', (ev) => {
        if (ev.target !== dialog) return;
        const b = dialog.getBoundingClientRect();
        if (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) close(false);
      });

      dialog.showModal();
      syncScrollLock();
      const defaultFocus = cancelBtn || submitBtn;
      defaultFocus.focus({ preventScroll: true });
      requestAnimationFrame(() => {
        if (!settled && dialog.open) defaultFocus.focus({ preventScroll: true });
      });
    });
  }

  window.LibraryModal = {
    confirm: (opts) => openConfirmDialog({ ...opts, alertOnly: false }),
    alert: ({ title = '提示', message = '', okLabel = '知道了' } = {}) => openConfirmDialog({ title, message, confirmLabel: okLabel, danger: false, alertOnly: true }),
    hasOpenDialog: () => openDialogs().length > 0,
    syncScrollLock
  };
})();
