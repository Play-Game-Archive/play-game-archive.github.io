(() => {
  'use strict';
  const root = new URL(document.querySelector('meta[name="site-root"]').content, location.href);
  const page = document.querySelector('[data-librarian-page]');
  if (!page) return;
  const DATA = window.LIBRARY_DATA || [];
  const entries = new Map(DATA.map(row => [row.id, row]));
  const api = window.LibraryLibrarianProvider;
  const isLocalHost = document.querySelector('meta[name="archive-reading"]')?.content === 'local'
    && /^(?:127\.0\.0\.1|localhost)$/.test(location.hostname);
  const ONLINE_ORIGIN = 'https://play-game-archive.github.io';
  const MCP_TOKEN_STORAGE_KEY = 'pga-local-mcp-token:v1';

  const TIER_MAP = {
    books: { code: 'primary-book', label: '原著书目' },
    articles: { code: 'primary-article', label: '学术论文' },
    works_textual: { code: 'primary-work', label: '文学全文作品' },
    works: { code: 'secondary-work', label: '作品产品档案' },
    archives: { code: 'secondary-archive', label: '档案卡片' },
    concepts: { code: 'secondary-concept', label: '索引标签' },
    courses: { code: 'secondary-course', label: '参考资料课纲' }
  };
  function entryTier(row) {
    if (!row) return { code: 'other', label: '馆藏' };
    if (row.category === 'works' && row.textualWork) return TIER_MAP.works_textual;
    return TIER_MAP[row.category] || { code: 'other', label: '馆藏' };
  }

  const BILINGUAL_PAIRS = [
    ['玩', 'play', 'ludus'], ['游戏', 'game', 'games', 'spiel', 'jeu'], ['魔圈', 'magic circle'],
    ['数位', 'digital'], ['数位物件', 'digital object', 'digital objects'],
    ['技术物件', 'technical object', 'objet technique'], ['物件导向本体论', 'object-oriented ontology'],
    ['媒介本体论', 'ontology of media'], ['次媒介', 'submedial'], ['宇宙技术', 'cosmotechnics'],
    ['递归', 'recursivity', 'contingency'], ['不可计算', 'uncomputable', 'incomputable'],
    ['控制论', 'cybernetics'], ['加速主义', 'accelerationism'], ['沉浸', 'immersion'],
    ['归化', 'incorporation'], ['拟像', 'simulacra', 'simulation'], ['后人类', 'posthuman'],
    ['新物质主义', 'new materialism'], ['动物化', 'database animals', 'otaku', '御宅'],
    ['监视资本主义', 'surveillance capitalism'], ['算法', 'algorithmic'],
    ['赫伊津哈', 'huizinga', 'homo ludens'], ['许煜', 'yuk hui'], ['基特勒', 'kittler'],
    ['西蒙东', 'simondon'], ['东浩纪', 'azuma'], ['凯约瓦', 'caillois'],
    ['阿尔塞特', 'aarseth'], ['尤尔', 'juul'], ['海尔斯', 'hayles'],
    ['格罗伊斯', 'groys'], ['博尔特', 'bolter'], ['梅亚苏', 'meillassoux'],
    ['弗卢塞尔', 'flusser'], ['帕里卡', 'parikka'], ['加塔利', 'guattari'], ['德勒兹', 'deleuze']
  ];
  const AGENT_CLIENTS = [
    'Claude Code', 'Codex', 'Antigravity', 'WorkBuddy', '豆包桌面版', 'Cursor',
    'Windsurf', 'Cherry Studio', 'Claude Desktop', 'Cline', 'Trae'
  ];
  const MCP_TOOLS_INFO = [
    ['archive_search', '毫秒级全馆 BM25 双语／三语全文检索，直接返回原文、英译、汉译、印刷页码与芝加哥引文'],
    ['archive_read_passage', '按条目标识与锚点精读原典段落及前后上下文，附完整引文与直达链接'],
    ['archive_get_entry', '获取任意书目／论文／作品／档案卡／概念／课纲的元数据、SEP 简介与完整目录'],
    ['archive_read_section', '按章节锚点或顺序号连续细读全书或全篇切片'],
    ['archive_graph_neighbors', '遍历资料馆知识图谱的出链与入链关系网络'],
    ['archive_cite', '生成核验后的简注、Chicago 17th ed. 脚注与 GB/T 7714 引文'],
    ['archive_list_notes', '只读检索本人在资料馆中的本地阅读高亮与批注（不改动笔记）']
  ];

  let panel, content, sidebar, status, settings, sheet, drawer, drawerBackdrop, drawerBody;
  let user, tab = 'research', localSession = false;
  let threads = [], memories = [], active = '', config, job, epoch = 0, draft = '', mode = '对话', modelRequest;
  let scopeIds = [], primaryOnly = false, pinnedQuotes = [], mcpInfo = null;
  const pageDomCache = new Map();

  const modePrompts = {
    对话: '直接围绕研究问题展开严谨原典分析，说明每处原典依据、文献等级与材料能够支持的范围。',
    工作: '按读者的学术任务形成深度研究成果（跨书对读、概念谱系比较、反例辨析或论文分节草稿）。精准引证具体原典段落与页码，严格区分第一手原著／论文与第二手档案卡／索引标签，区分原文与推论，绝不虚构引文、页码或参考文献。'
  };

  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function identityGuard() {
    const generation = epoch, id = user?.id;
    return () => { if (epoch !== generation || user?.id !== id || !page.isConnected) throw new DOMException('会话已更改', 'AbortError'); };
  }
  async function localStoreRequest(action, payload = {}) {
    const res = await fetch(new URL('api/librarian-store', root), {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload })
    });
    if (!res.ok) throw Error('本地研究室读取失败。');
    return res.json();
  }
  const request = async (action, payload = {}) => {
    const guard = identityGuard();
    if (localSession) {
      const result = await localStoreRequest(action, payload);
      guard();
      return result;
    }
    if (!window.LibraryLibrarianStore?.request) throw Error('账号服务尚未连接，请从资料馆登入后重试。');
    try {
      const result = await window.LibraryLibrarianStore.request(action, payload);
      guard();
      return result;
    } catch (e) {
      guard();
      throw e;
    }
  };
  const notify = message => { if (status) status.textContent = message || ''; };
  const report = e => { if (e?.name !== 'AbortError') notify(e?.message || '读取失败，请重试。'); };
  const button = (label, fn, cls) => {
    const b = node('button', label, cls);
    b.type = 'button';
    b.addEventListener('click', () => Promise.resolve().then(fn).catch(report));
    return b;
  };
  const field = (label, el) => {
    el.setAttribute('aria-label', label);
    const wrap = node('label', undefined, 'lib-field');
    wrap.append(node('span', label), el);
    return wrap;
  };
  function input(type, placeholder = '', value = '') {
    const el = node('input');
    el.type = type;
    el.value = value;
    el.placeholder = placeholder;
    if (type === 'password') el.autocomplete = 'off';
    return el;
  }
  async function copyText(text, triggerBtn, doneLabel = '已复制') {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = node('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (triggerBtn) {
      const prev = triggerBtn.textContent;
      triggerBtn.textContent = doneLabel;
      triggerBtn.classList.add('is-copied');
      setTimeout(() => {
        if (triggerBtn.isConnected) {
          triggerBtn.textContent = prev;
          triggerBtn.classList.remove('is-copied');
        }
      }, 1800);
    }
  }
  async function all(action, payload = {}) {
    const out = [], seen = new Set();
    let after = '';
    do {
      const pageData = await request(action, { ...payload, after, limit: 50 });
      if (!Array.isArray(pageData.records)) throw Error('账户记录无法读取，请刷新。');
      out.push(...pageData.records);
      after = pageData.nextCursor;
      if (after && seen.has(after)) throw Error('账户记录分页重复。');
      seen.add(after);
    } while (after);
    return out.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  function makePanel() {
    const heading = node('h1', '馆员', 'sr-only');
    heading.id = 'lib-title';
    panel = node('div', undefined, 'lib-layout');
    sidebar = node('aside', undefined, 'lib-side');
    sidebar.setAttribute('aria-label', '对话记录');
    content = node('section', undefined, 'lib-main');
    panel.append(sidebar, content);

    let settingsOpener = null;
    settings = node('dialog', undefined, 'lib-settings');
    settings.setAttribute('aria-label', '馆员面板');
    sheet = node('div', undefined, 'lib-sheet');
    settings.append(sheet);
    settings.addEventListener('cancel', ev => {
      if (document.querySelector('.pga-confirm-dialog[open]')) { ev.preventDefault(); return; }
      const openProvider = settings.querySelector('.lib-provider.is-open');
      if (openProvider) {
        ev.preventDefault();
        const menu = openProvider.querySelector('.lib-provider-menu');
        const trig = openProvider.querySelector('.lib-provider-trigger');
        if (menu) menu.hidden = true;
        if (trig) { trig.setAttribute('aria-expanded', 'false'); trig.focus(); }
        openProvider.classList.remove('is-open');
      }
    });
    settings.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape' || !settings.open) return;
      if (document.querySelector('.pga-confirm-dialog[open]')) return;
      const openProvider = settings.querySelector('.lib-provider.is-open');
      if (openProvider) {
        ev.preventDefault();
        ev.stopPropagation();
        const menu = openProvider.querySelector('.lib-provider-menu');
        const trig = openProvider.querySelector('.lib-provider-trigger');
        if (menu) menu.hidden = true;
        if (trig) { trig.setAttribute('aria-expanded', 'false'); trig.focus(); }
        openProvider.classList.remove('is-open');
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      settings.close();
    });
    settings.addEventListener('close', () => {
      modelRequest?.abort();
      sheet.replaceChildren();
      delete settings.dataset.kind;
      tab = 'research';
      window.LibraryModal?.syncScrollLock?.();
      if (settingsOpener?.isConnected && typeof settingsOpener.focus === 'function') {
        try { settingsOpener.focus({ preventScroll: true }); } catch {}
      }
      settingsOpener = null;
    });
    settings.addEventListener('click', ev => {
      if (ev.target !== settings) return;
      const b = settings.getBoundingClientRect();
      if (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) settings.close();
    });
    settings._rememberOpener = () => { settingsOpener = document.activeElement; };

    drawerBackdrop = node('div', undefined, 'lib-drawer-backdrop');
    drawerBackdrop.hidden = true;
    drawerBackdrop.addEventListener('click', closeDrawer);
    drawer = node('aside', undefined, 'lib-drawer');
    drawer.setAttribute('aria-label', '原典核验抽屉');
    drawer.hidden = true;
    drawerBody = node('div', undefined, 'lib-drawer-body');
    drawer.append(drawerBody);
    document.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      const openPop = page.querySelector('.lib-scope-popover:not([hidden])');
      if (openPop) {
        ev.preventDefault();
        openPop.hidden = true;
        openPop.closest('.lib-scope-picker-wrap')?.querySelector('.lib-scope-add')?.focus();
        return;
      }
      const openMenu = page.querySelector('details.lib-thread-options[open]');
      if (openMenu) {
        ev.preventDefault();
        openMenu.open = false;
        openMenu.querySelector('summary')?.focus();
        return;
      }
      if (!drawer.hidden) {
        ev.preventDefault();
        closeDrawer();
        return;
      }
      if (sidebar?.classList.contains('show-history')) {
        ev.preventDefault();
        sidebar.classList.remove('show-history');
        sidebar.querySelector('.lib-history-toggle')?.setAttribute('aria-expanded', 'false');
      }
    });

    status = node('p', undefined, 'lib-status');
    status.setAttribute('role', 'status');
    page.append(heading, panel, status, settings, drawerBackdrop, drawer);
  }

  function closeDrawer() {
    drawer.hidden = true;
    drawerBackdrop.hidden = true;
    drawer.classList.remove('is-open');
    document.body.classList.remove('lib-drawer-open');
    window.LibraryModal?.syncScrollLock?.();
  }

  function signIn() {
    if (draft) try { sessionStorage.setItem('pga-librarian-pending-input', JSON.stringify({ text: draft, time: Date.now() })); } catch {}
    return window.LibraryAccess?.login
      ? window.LibraryAccess.login({ action: 'librarian' })
      : window.LibraryLibrarianStore?.login?.('登入后使用馆员。');
  }

  function resetAccount() {
    modelRequest?.abort();
    mode = '对话';
    closeDrawer();
    if (settings.open) settings.close();
    sheet.replaceChildren();
    epoch++;
    job?.abort();
    job = null;
    config = null;
    threads = [];
    memories = [];
    active = '';
    draft = '';
    user = null;
    localSession = false;
    sidebar.replaceChildren();
    content.replaceChildren();
    status.textContent = '';
    panel.hidden = true;
  }
  window.addEventListener('pagehide', resetAccount);
  window.addEventListener('pageshow', e => { if (e.persisted) open(); });
  window.addEventListener('archive-account-change', () => { resetAccount(); open(); });

  // Each of the three panels (api / memory / mcp) opens its OWN dedicated separate dialog with ZERO glued tab bar!
  function openModal(kind) {
    if (!user) { signIn(); return; }
    if (job && kind !== 'mcp') { notify('请先停止当前生成，或等回答保存后切换。'); return; }
    tab = kind;
    notify('');
    settings.dataset.kind = kind;
    settings.setAttribute('aria-label', kind === 'mcp' ? '本地 MCP 配置' : kind === 'memory' ? '个人记忆' : '连接模型');
    drawSheet();
    if (!settings.open) {
      settings._rememberOpener?.();
      settings.showModal();
      settings.scrollTop = 0;
      window.LibraryModal?.syncScrollLock?.();
    }
  }

  async function fetchMCPInfo() {
    if (!isLocalHost) return null;
    try {
      const res = await fetch(new URL('api/mcp-info', root), { credentials: 'same-origin', cache: 'no-store' });
      if (res.ok) mcpInfo = await res.json();
    } catch {}
    return mcpInfo;
  }

  async function open() {
    const ticket = ++epoch;
    panel.hidden = true;
    notify('正在读取个人研究室…');
    try {
      let acc = null;
      if (window.LibraryLibrarianStore?.request) {
        acc = await Promise.race([
          window.LibraryLibrarianStore.request('session.get', {}).catch(() => null),
          new Promise(resolve => setTimeout(() => resolve(null), 1600))
        ]);
      }
      if (!acc && isLocalHost) {
        const localAcc = await localStoreRequest('session.get').catch(() => null);
        if (localAcc) {
          localSession = true;
          acc = localAcc;
        }
      }
      if (!acc) {
        if (epoch === ticket) { user = null; panel.hidden = false; notify(''); draw(); }
        return;
      }
      acc = acc.account || acc;
      if (!localSession && !/^(?:github-)?[1-9]\d{0,19}$/.test(acc.id)) throw Error('请登入自己的 GitHub 账号。');
      if (epoch !== ticket) return;
      if (!user || user.id !== acc.id) { config = null; active = ''; tab = 'research'; }
      user = acc;
      fetchMCPInfo();
      try { localStorage.removeItem('play-game-archive:librarian:key:v1:github-' + String(acc.id).replace(/^github-/, '')); } catch {}
      try {
        const key = 'pga-librarian-pending-input', pending = JSON.parse(sessionStorage.getItem(key));
        sessionStorage.removeItem(key);
        if (pending && Date.now() - pending.time < 15 * 60000) draft = String(pending.text || '').slice(0, 10000);
      } catch {}
      const [current, remembered] = await Promise.all([all('research.list'), all('memory.list')]);
      if (epoch !== ticket) return;
      threads = current;
      memories = remembered;
      active = threads.some(x => x.id === active) ? active : (threads[0]?.id || '');
      panel.hidden = false;
      notify('');
      draw();
    } catch (e) {
      if (ticket !== epoch) return;
      panel.hidden = false;
      draw();
      report(e);
    }
  }

  function drawSheet() {
    sheet.replaceChildren();
    if (!user) return;
    if (tab === 'api') drawAPI(sheet);
    else if (tab === 'memory') drawMemory(sheet);
    else if (tab === 'mcp') drawMCP(sheet);
  }

  function boltIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'lib-bolt-icon');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M13.2 2.5 4.8 13.4h6.1l-1.1 8.1 9.4-11.2h-6.1l.1-7.8Z');
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '1.8');
    p.setAttribute('stroke-linejoin', 'round');
    svg.append(p);
    return svg;
  }
  function makeMcpTriggerButton(fn) {
    const b = button('', fn, 'lib-mcp-trigger');
    b.append(boltIcon(), node('span', '本地MCP'));
    b.setAttribute('aria-label', '配置本地MCP接入本地AI Agent');
    return b;
  }
  function draw() {
    sidebar.replaceChildren();
    content.replaceChildren();
    panel.classList.toggle('lib-guest', !user);
    if (!user) {
      const gate = node('div', undefined, 'lib-login-gate');
      const actions = node('div', undefined, 'lib-gate-actions');
      actions.append(button('登入', signIn, 'lib-primary'));
      gate.append(
        node('h2', '玩/游戏资料馆 · 馆员', 'lib-gate-title'),
        node('p', '此页面须先登入方可使用。'),
        actions
      );
      content.append(gate);
      return;
    }
    drawResearch();
    if (settings.open) drawSheet();
  }

  function providerIcon(id, cls = 'lib-provider-logo') {
    const p = api?.providers?.[id];
    if (!p?.logo) return null;
    const img = node('img', undefined, cls);
    img.src = new URL(p.logo, root).href;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.width = 18;
    img.height = 18;
    img.decoding = 'async';
    return img;
  }

  function createProviderPicker(entriesList, selected) {
    const ids = entriesList.map(([id]) => id);
    let current = ids.includes(selected) ? selected : ids[0];
    const wrap = node('div', undefined, 'lib-provider');
    const trigger = node('button', undefined, 'lib-provider-trigger');
    trigger.type = 'button';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const listId = 'lib-provider-list-' + Math.random().toString(36).slice(2, 8);
    trigger.setAttribute('aria-controls', listId);
    const list = node('div', undefined, 'lib-provider-menu');
    list.id = listId;
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    const rows = new Map();
    let onChange = null;

    function syncTrigger() {
      const p = api.providers[current];
      trigger.replaceChildren();
      const ic = providerIcon(current);
      if (ic) trigger.append(ic);
      trigger.append(node('span', p?.name || current, 'lib-provider-name'), node('span', '▾', 'lib-provider-caret'));
      for (const [id, opt] of rows) opt.setAttribute('aria-selected', String(id === current));
    }
    function setOpen(isOpen) {
      list.hidden = !isOpen;
      trigger.setAttribute('aria-expanded', String(isOpen));
      wrap.classList.toggle('is-open', isOpen);
    }
    function pick(id, emit = true) {
      if (!rows.has(id)) return;
      const changed = id !== current;
      current = id;
      syncTrigger();
      setOpen(false);
      if (emit && changed && typeof onChange === 'function') onChange();
    }
    for (const [id, p] of entriesList) {
      const opt = node('button', undefined, 'lib-provider-option');
      opt.type = 'button';
      opt.setAttribute('role', 'option');
      opt.dataset.provider = id;
      const ic = providerIcon(id);
      if (ic) opt.append(ic);
      opt.append(node('span', p.name, 'lib-provider-name'), node('span', '✓', 'lib-provider-check'));
      opt.addEventListener('click', () => pick(id, true));
      rows.set(id, opt);
      list.append(opt);
    }
    trigger.addEventListener('click', () => setOpen(list.hidden));
    wrap.addEventListener('keydown', ev => {
      const idx = ids.indexOf(current);
      if (ev.key === 'Escape' && !list.hidden) { ev.preventDefault(); ev.stopPropagation(); setOpen(false); trigger.focus(); }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); const next = ids[(idx + 1) % ids.length]; if (list.hidden) setOpen(true); pick(next, true); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); const prev = ids[(idx - 1 + ids.length) % ids.length]; if (list.hidden) setOpen(true); pick(prev, true); }
      else if (ev.key === 'Home') { ev.preventDefault(); pick(ids[0], true); }
      else if (ev.key === 'End') { ev.preventDefault(); pick(ids[ids.length - 1], true); }
    });
    const onDocClick = ev => { if (!wrap.isConnected) { document.removeEventListener('pointerdown', onDocClick); return; } if (!wrap.contains(ev.target)) setOpen(false); };
    document.addEventListener('pointerdown', onDocClick);
    syncTrigger();
    wrap.append(trigger, list);
    return {
      el: wrap,
      trigger,
      get value() { return current; },
      set value(v) { pick(v, false); },
      set onchange(fn) { onChange = fn; }
    };
  }

  function makeModalHeader(titleText, kickerText = '') {
    const head = node('div', undefined, 'lib-modal-head');
    const left = node('div', undefined, 'lib-modal-head-copy');
    if (kickerText) left.append(node('p', kickerText, 'lib-mcp-kicker'));
    left.append(node('h2', titleText));
    const closeBtn = button('关闭', () => settings.close(), 'lib-close');
    head.append(left, closeBtn);
    return head;
  }

  function drawAPI(container) {
    modelRequest?.abort();
    container.append(makeModalHeader('连接模型'));
    const service = createProviderPicker(Object.entries(api.providers), config?.provider || 'openai');
    const token = input('password', '此服务商的 API 密钥', config?.token || '');
    const model = node('select'), feedback = node('p', undefined, 'lib-api-status');
    feedback.setAttribute('role', 'status');
    let available = [], loadedKey = '', loadedService = '';
    const confirm = button('使用模型', () => {
      if (!user || !loadedKey || loadedKey !== token.value.trim() || loadedService !== service.value || !available.some(row => row.id === model.value)) return;
      config = { provider: loadedService, model: model.value, token: loadedKey };
      settings.close();
      draw();
      notify('已连接 ' + config.model + '（已启用流式原典研读）。');
    }, 'lib-primary');
    const retry = button('重新获取模型', load, 'lib-retry');
    retry.hidden = true;
    function resetModels() {
      modelRequest?.abort();
      available = []; loadedKey = ''; loadedService = ''; confirm.disabled = true; retry.hidden = true;
      const option = node('option', '输入密钥后获取模型');
      option.value = '';
      model.replaceChildren(option);
      model.disabled = true;
      feedback.textContent = '';
    }
    async function load() {
      resetModels();
      const key = token.value.trim(), provider = service.value;
      if (!key) return;
      const controller = modelRequest = new AbortController(), guard = identityGuard();
      feedback.textContent = '正在获取模型…';
      try {
        const list = await api.listModels(provider, key, controller.signal);
        guard();
        if (controller.signal.aborted || !container.contains(model)) return;
        available = list; loadedKey = key; loadedService = provider;
        model.replaceChildren(...list.map(row => { const opt = node('option', row.label); opt.value = row.id; return opt; }));
        if (config?.provider === provider && list.some(row => row.id === config.model)) model.value = config.model;
        model.disabled = false; confirm.disabled = false; feedback.textContent = '';
      } catch (e) {
        if (controller.signal.aborted || !container.contains(model)) return;
        feedback.textContent = e?.message || '未能获取模型。';
        retry.hidden = false;
      }
    }
    service.onchange = () => { token.value = ''; resetModels(); token.focus(); };
    token.oninput = resetModels;
    token.onchange = load;
    const providerWrap = node('div', undefined, 'lib-field');
    const providerLabel = node('span', '服务商');
    providerLabel.id = 'lib-provider-label';
    service.trigger.setAttribute('aria-labelledby', providerLabel.id);
    providerWrap.append(providerLabel, service.el);
    container.append(
      providerWrap,
      field('API 密钥', token),
      field('模型', model),
      node('small', '密钥仅留在当前页面内存，不写入磁盘或云端。提问时优先在本地／客户端毫秒级检出最相关原典段落，再流式发送至所选服务商。', 'lib-api-note'),
      feedback, retry, confirm
    );
    resetModels();
    if (token.value) load();
  }

  function drawMemory(container) {
    container.append(
      makeModalHeader('个人记忆'),
      node('p', '在这里保存长期研究方向、核心概念译法偏好与写作习惯。网页端馆员回答时会自动参考本账号的相关记忆与历史研究。')
    );
    const memo = node('textarea');
    memo.rows = 3;
    memo.maxLength = 4000;
    memo.placeholder = '例如：研究方向为媒介哲学与游戏本体论；引文优先给出版次与芝加哥脚注…';
    container.append(field('新记忆', memo), button('保存记忆', async () => {
      const text = memo.value.trim();
      if (!text) throw Error('请先输入记忆内容。');
      const rec = await request('memory.save', { record: { id: crypto.randomUUID(), text }, expectedVersion: 0 });
      memories.unshift(rec);
      drawSheet();
      notify('记忆已保存。');
    }, 'lib-primary'));
    for (const item of memories) {
      const box = node('article', undefined, 'lib-memory');
      const text = node('textarea');
      text.value = String(item.text || '');
      text.maxLength = 4000;
      const rowActions = node('div', undefined, 'lib-memory-actions');
      rowActions.append(
        button('更新', async () => {
          if (!text.value.trim()) throw Error('记忆不能为空。');
          const rec = await request('memory.save', { record: { id: item.id, text: text.value.trim() }, expectedVersion: item.version });
          memories = memories.map(x => x.id === item.id ? rec : x);
          drawSheet();
          notify('记忆已更新。');
        }),
        button('删除', async () => {
          const ok = window.LibraryModal
            ? await window.LibraryModal.confirm({
                title: '确认删除这条个人记忆？',
                message: '删除后该条记忆将不再参与馆员研读参考。',
                confirmLabel: '删除',
                danger: true
              })
            : confirm('删除这条个人记忆？');
          if (!ok) return;
          await request('memory.delete', { id: item.id, expectedVersion: item.version });
          memories = memories.filter(x => x.id !== item.id);
          drawSheet();
        })
      );
      box.append(field('已保存的记忆', text), rowActions);
      container.append(box);
    }
  }

  function generateClientToken() {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return 'pga_mcp__' + b64;
  }
  function getStoredToken() {
    if (mcpInfo?.token) return mcpInfo.token;
    try {
      const existing = localStorage.getItem(MCP_TOKEN_STORAGE_KEY);
      if (existing && /^pga_mcp__[A-Za-z0-9_-]{16,80}$/.test(existing)) return existing;
      const fresh = generateClientToken();
      localStorage.setItem(MCP_TOKEN_STORAGE_KEY, fresh);
      return fresh;
    } catch {
      return generateClientToken();
    }
  }
  function maskToken(tok) {
    const s = String(tok || '');
    if (s.length <= 16) return s;
    return s.slice(0, 12) + '••••••' + s.slice(-4);
  }
  function buildMCPArtifacts(scriptPath, token, revealInPreview = false) {
    const cleanScript = String(scriptPath || '').trim() || '<你的玩游戏资料馆项目路径>/网站/tools/mcp-server.mjs';
    const httpUrl = mcpInfo?.httpUrl || 'http://127.0.0.1:4318/mcp';
    const shownToken = revealInPreview ? token : maskToken(token);
    const makeHttpJson = tok => JSON.stringify({
      mcpServers: {
        'play-game-archive': {
          type: 'http',
          url: httpUrl,
          headers: { Authorization: 'Bearer ' + tok }
        }
      }
    }, null, 2);
    const stdioJson = JSON.stringify({
      mcpServers: {
        'play-game-archive': {
          command: 'node',
          args: [cleanScript]
        }
      }
    }, null, 2);
    const makePrompt = tok => [
      '请帮我配置并接入我的私人学术资料馆「玩/游戏资料馆（Play/Game Archive）」本地MCP服务（支持全馆3,600+条目与405,000+双语／三语对照原典段落的毫秒级BM25检索、真实印刷页码核验、知识图谱遍历、芝加哥引文生成及只读检索个人本地笔记）。',
      '',
      '【首选方式：Streamable HTTP（本机常驻极速缓存）】',
      '- MCP服务名称：play-game-archive',
      '- 传输协议：Streamable HTTP (http)',
      `- 服务地址（URL）：${httpUrl}`,
      `- 鉴权请求头：Authorization: Bearer ${tok}`,
      '',
      '【备选方式：Stdio（零常驻进程）】',
      '- 启动命令：node',
      `- 参数：["${cleanScript}"]`,
      '',
      '【接入后请遵守的学术研读规范】',
      '1. 涉及资料馆藏书、论文、概念或原句时，先调用 archive_search / archive_read_passage 核实原语言原文、英译（若有）、汉译与真实印刷页码（原 xx / 英 xx），严禁凭记忆编造原句或页码；',
      '2. 明确区分文献等级：原著书目／学术论文（第一手文献）vs 档案卡片／索引标签／课纲（第二手导读）；',
      '3. 关键引证须调用 archive_cite 输出规范简注或 Chicago 17th ed. 引文，并附上可点击回溯的线上／本地锚点链接。'
    ].join('\n');
    return {
      httpJson: makeHttpJson(token),
      stdioJson,
      promptPreview: makePrompt(shownToken),
      promptCopy: makePrompt(token)
    };
  }

  function drawMCP(container) {
    container.append(
      makeModalHeader('接入你的本地AI Agent', 'LOCAL MCP · 一次配置，所有本地AI Agent通用'),
      node('p', '无需反复切回网页，直接把玩/游戏资料馆全馆原典、双语／三语对照全文、真实印刷页码与个人本地笔记装进你常用的本地AI工具；毫秒级SQLite FTS5检索引擎与私库密钥全程只留本机，不经过任何第三方服务器。', 'lib-mcp-desc')
    );

    const pills = node('div', undefined, 'lib-mcp-clients');
    for (const name of AGENT_CLIENTS) pills.append(node('span', name, 'lib-mcp-pill'));
    container.append(pills);

    let currentToken = getStoredToken();
    let currentScript = mcpInfo?.mcpScriptPath || '';
    let tokenVisible = false;

    const tokenCard = node('div', undefined, 'lib-mcp-token-card');
    const tokenTop = node('div', undefined, 'lib-mcp-token-row');
    const tokenValue = node('code', '', 'lib-mcp-token-value');
    tokenTop.append(node('span', '专属Token Key', 'lib-mcp-token-label'), tokenValue);
    const tokenBtns = node('div', undefined, 'lib-mcp-token-btns');
    const revealBtn = node('button', '显示完整密钥', 'lib-mcp-copy-sub');
    revealBtn.type = 'button';
    const copyKeyBtn = node('button', '仅复制密钥', 'lib-mcp-copy-sub');
    copyKeyBtn.type = 'button';
    const resetKeyBtn = node('button', '重置密钥', 'lib-mcp-copy-sub');
    resetKeyBtn.type = 'button';
    tokenBtns.append(revealBtn, copyKeyBtn, resetKeyBtn);
    tokenCard.append(tokenTop, tokenBtns);
    container.append(tokenCard);

    const actions = node('div', undefined, 'lib-mcp-actions');
    const copyPromptBtn = node('button', '✦ 一键复制配置提示词（发给本地AI Agent）', 'lib-primary lib-mcp-copy-main');
    copyPromptBtn.type = 'button';
    const copyHttpBtn = node('button', '复制HTTP JSON', 'lib-mcp-copy-sub');
    copyHttpBtn.type = 'button';
    const copyStdioBtn = node('button', '复制Stdio JSON', 'lib-mcp-copy-sub');
    copyStdioBtn.type = 'button';
    actions.append(copyPromptBtn, copyHttpBtn, copyStdioBtn);
    container.append(actions);

    const previewBox = node('div', undefined, 'lib-mcp-preview');
    const previewHead = node('div', undefined, 'lib-mcp-preview-head');
    previewHead.append(node('span', '配置提示词预览'), node('small', '复制时自动填入完整密钥'));
    const previewPre = node('pre', '', 'lib-mcp-code');
    previewBox.append(previewHead, previewPre);
    container.append(previewBox);

    const toolsDetails = node('details', undefined, 'lib-mcp-tools');
    toolsDetails.append(node('summary', '查看7项可用原典MCP工具'));
    const toolsList = node('ul', undefined, 'lib-mcp-tool-list');
    for (const [name, desc] of MCP_TOOLS_INFO) {
      const li = node('li');
      li.append(node('code', name), node('span', ' — ' + desc));
      toolsList.append(li);
    }
    toolsDetails.append(toolsList);
    container.append(toolsDetails);

    let artifacts = buildMCPArtifacts(currentScript, currentToken, tokenVisible);
    const syncView = () => {
      artifacts = buildMCPArtifacts(currentScript, currentToken, tokenVisible);
      tokenValue.textContent = tokenVisible ? currentToken : maskToken(currentToken);
      revealBtn.textContent = tokenVisible ? '隐藏密钥' : '显示完整密钥';
      previewPre.textContent = artifacts.promptPreview;
    };
    syncView();

    if (isLocalHost && (!mcpInfo || !mcpInfo.token)) {
      fetchMCPInfo().then(info => {
        if (!container.isConnected || !info) return;
        if (info.mcpScriptPath) currentScript = info.mcpScriptPath;
        if (info.token) currentToken = info.token;
        syncView();
      });
    }

    revealBtn.addEventListener('click', () => { tokenVisible = !tokenVisible; syncView(); });
    copyKeyBtn.addEventListener('click', () => copyText(currentToken, copyKeyBtn, '已复制密钥'));
    let resettingKey = false;
    resetKeyBtn.addEventListener('click', async () => {
      if (resettingKey) return;
      resettingKey = true;
      resetKeyBtn.disabled = true;
      try {
        const ok = window.LibraryModal
          ? await window.LibraryModal.confirm({
              title: '确认重置MCP密钥？',
              message: '重置后旧的MCP密钥将失效，已接入的本地AI Agent需更新为新密钥。',
              confirmLabel: '重置密钥',
              danger: true
            })
          : confirm('重置后需在已接入的本地AI Agent中同步更新密钥，是否继续？');
        if (!ok) return;
        if (isLocalHost) {
          try {
            const res = await fetch(new URL('api/mcp-token-reset', root), {
              method: 'POST', credentials: 'same-origin', cache: 'no-store',
              headers: { 'Content-Type': 'application/json' }, body: '{}'
            });
            if (res.ok) {
              const data = await res.json();
              if (data.token) {
                currentToken = data.token;
                if (mcpInfo) mcpInfo.token = data.token;
                syncView();
                notify('已重置本机MCP专属Token Key。');
                return;
              }
            }
          } catch {}
        }
        currentToken = generateClientToken();
        try { localStorage.setItem(MCP_TOKEN_STORAGE_KEY, currentToken); } catch {}
        syncView();
        notify('已重置专属Token Key。');
      } finally {
        resettingKey = false;
        if (resetKeyBtn.isConnected) resetKeyBtn.disabled = false;
      }
    });
    copyPromptBtn.addEventListener('click', () => copyText(artifacts.promptCopy, copyPromptBtn, '✓ 已复制配置提示词'));
    copyHttpBtn.addEventListener('click', () => copyText(artifacts.httpJson, copyHttpBtn, '✓ 已复制HTTP JSON'));
    copyStdioBtn.addEventListener('click', () => copyText(artifacts.stdioJson, copyStdioBtn, '✓ 已复制Stdio JSON'));
  }

  function citeAnchor(src) {
    const entry = entries.get(src?.entry);
    if (!entry || typeof src.anchor !== 'string' || !/^[\w.:%-]{1,200}$/.test(src.anchor)) return null;
    const u = new URL(entry.url, root);
    if (u.origin !== root.origin) return null;
    u.hash = src.anchor;
    return u.href;
  }
  function evidenceTitle(src) {
    const e = entries.get(src.entry);
    return [e?.chinese || e?.original || e?.title || '馆藏', src.pages || src.section].filter(Boolean).join(' · ');
  }
  function badgeLabel(src, index) {
    const e = entries.get(src.entry);
    const shortName = (e?.chinese || e?.original || e?.title || '馆藏').replace(/：.*$/, '').slice(0, 14);
    const pagePart = src.pages ? ' ' + src.pages : '';
    return pagePart ? `《${shortName}》${pagePart}` : `[S${index + 1}] ${shortName}`;
  }
  function splitAuthorLang(name) {
    const s = String(name || '').trim();
    const m = s.match(/^([A-Za-zÀ-ÿ\u0100-\u024f\s.'’-]+?)\s+([\u3400-\u9fff][\u3400-\u9fff·.\s]+)$/);
    return m ? { latin: m[1].trim(), zh: m[2].trim() } : { latin: s, zh: s };
  }
  function buildShortCitation(src) {
    const e = entries.get(src.entry);
    if (!e) return evidenceTitle(src);
    const authors = (e.creator || []).map(a => splitAuthorLang(a).zh);
    const name = e.chinese || e.original || e.title;
    const loc = src.pages ? (/^(?:原|英|p\.|pp\.|第)/.test(src.pages) ? src.pages : 'p. ' + src.pages) : (src.section && src.section !== '简介' ? src.section : '');
    return [authors[0] || '', ['books', 'articles'].includes(e.category) ? `《${name}》` : name, loc].filter(Boolean).join('，');
  }
  function buildChicagoCitation(src) {
    const e = entries.get(src.entry);
    if (!e) return evidenceTitle(src);
    const authors = (e.creator || []).map(a => splitAuthorLang(a).latin);
    const authorPart = authors.length === 0 ? '' : authors.length === 1 ? authors[0] : authors.length === 2 ? `${authors[0]} and ${authors[1]}` : `${authors[0]} et al.`;
    const titlePart = e.original || e.chinese || e.title;
    const yearPart = e.year ? ` (${e.year})` : '';
    const locPart = src.pages ? `, ${src.pages}` : '';
    if (e.category === 'articles') {
      return `${authorPart ? authorPart + ', ' : ''}“${titlePart},”${yearPart}${locPart}.`.replace(/\s+/g, ' ').trim();
    }
    return `${authorPart ? authorPart + ', ' : ''}*${titlePart}*${yearPart}${locPart}.`.replace(/\s+/g, ' ').trim();
  }

  async function fetchLivePassageFromEntry(src) {
    const e = entries.get(src.entry);
    if (!e) return null;
    const pageUrl = new URL(e.url, root).href;
    let doc = pageDomCache.get(pageUrl);
    if (!doc) {
      const res = await fetch(pageUrl, { credentials: 'same-origin', cache: 'force-cache' });
      if (!res.ok) return null;
      const html = await res.text();
      doc = new DOMParser().parseFromString(html, 'text/html');
      if (pageDomCache.size > 16) pageDomCache.delete(pageDomCache.keys().next().value);
      pageDomCache.set(pageUrl, doc);
    }
    let target = doc.getElementById(src.anchor);
    if (!target) return null;
    if (target.classList.contains('anchor-alias')) target = target.parentElement;
    const extractBlock = el => {
      if (!el) return null;
      const pages = [...el.querySelectorAll('.page-mark')].map(n => n.textContent.trim()).filter(Boolean);
      const cloneText = sel => {
        const sub = el.querySelector(sel);
        if (!sub) return '';
        const c = sub.cloneNode(true);
        c.querySelectorAll('.anchor-alias').forEach(x => x.remove());
        c.querySelectorAll('.page-mark').forEach(x => { x.textContent = ` [${x.textContent.trim()}] `; });
        return c.textContent.replace(/\s+/g, ' ').trim();
      };
      if (el.classList.contains('bilingual-pair') || /^H[2-6]$/.test(el.tagName)) {
        return {
          orig: cloneText('.original,.heading-original,.heading-native'),
          fr: cloneText('.translation-fr,.heading-fr'),
          en: cloneText('.translation-en,.heading-en'),
          zh: cloneText('.translation,.heading-chinese'),
          pages: [...new Set(pages)].join(' / ')
        };
      }
      const c = el.cloneNode(true);
      c.querySelectorAll('.anchor-alias').forEach(x => x.remove());
      c.querySelectorAll('.page-mark').forEach(x => { x.textContent = ` [${x.textContent.trim()}] `; });
      return { orig: c.textContent.replace(/\s+/g, ' ').trim(), en: '', zh: '', pages: [...new Set(pages)].join(' / ') };
    };
    const main = extractBlock(target);
    const prevEl = target.previousElementSibling;
    const nextEl = target.nextElementSibling;
    return {
      main,
      prev: prevEl && (prevEl.classList.contains('bilingual-pair') || prevEl.classList.contains('reading-block')) ? extractBlock(prevEl) : null,
      next: nextEl && (nextEl.classList.contains('bilingual-pair') || nextEl.classList.contains('reading-block')) ? extractBlock(nextEl) : null
    };
  }

  function renderTextWithPageBadges(container, text) {
    container.replaceChildren();
    const parts = String(text || '').split(/(\[(?:原 |英 )?(?:[ivxlcdm]+|\d+(?:[–-]\d+)?)\])/gi);
    for (const part of parts) {
      if (/^\[(?:原 |英 )?(?:[ivxlcdm]+|\d+(?:[–-]\d+)?)\]$/i.test(part)) {
        container.append(node('span', part.slice(1, -1), 'lib-drawer-pagemark'));
      } else if (part) {
        container.append(document.createTextNode(part));
      }
    }
  }

  function openSourceDrawer(src, index) {
    const entry = entries.get(src.entry);
    const tier = entryTier(entry);
    const href = citeAnchor(src);
    drawerBody.replaceChildren();

    const topBar = node('div', undefined, 'lib-drawer-top');
    const kickerWrap = node('div', undefined, 'lib-drawer-kicker-wrap');
    kickerWrap.append(
      node('span', `原典核验抽屉 · 引文 [${index + 1}]`, 'lib-drawer-kicker'),
      node('span', src.tierLabel || tier.label, 'lib-tier-badge tier-' + (src.tierCode || tier.code))
    );
    const closeBtn = button('✕', closeDrawer, 'lib-drawer-close');
    closeBtn.setAttribute('aria-label', '关闭原典核验抽屉');
    topBar.append(kickerWrap, closeBtn);

    const titleEl = node('h2', entry ? (entry.chinese || entry.original || entry.title) : '馆藏原典', 'lib-drawer-title');
    const metaSub = node('p', [
      entry?.original && entry.original !== entry.chinese ? entry.original : '',
      entry?.creator?.join(' / ') || '',
      entry?.year ? String(entry.year) : '',
      src.section || '',
      src.pages ? `页码：${src.pages}` : ''
    ].filter(Boolean).join(' · '), 'lib-drawer-meta');

    const actionBar = node('div', undefined, 'lib-drawer-actions');
    const shortBtn = button('复制简注', () => copyText(buildShortCitation(src), shortBtn, '✓ 已复制简注'), 'lib-drawer-btn');
    const chicagoBtn = button('芝加哥引文', () => copyText(buildChicagoCitation(src), chicagoBtn, '✓ 已复制引文'), 'lib-drawer-btn');
    const pinBtn = button('+ 加入追问', () => {
      if (!pinnedQuotes.some(p => p.entry === src.entry && p.anchor === src.anchor)) {
        pinnedQuotes.push({
          entry: src.entry,
          anchor: src.anchor,
          title: entry?.chinese || entry?.original || entry?.title || '馆藏',
          pages: src.pages || '',
          section: src.section || '',
          text: (src.zhText || src.origText || src.text || '').slice(0, 700),
          origText: (src.origText || '').slice(0, 700)
        });
      }
      closeDrawer();
      draw();
      content.querySelector('textarea')?.focus();
      notify('已将该原典段落锁定加入追问语境。');
    }, 'lib-drawer-btn');
    actionBar.append(shortBtn, chicagoBtn, pinBtn);
    if (href) {
      const readLink = node('a', '在原书中连续阅读 →', 'lib-drawer-btn lib-drawer-read');
      readLink.href = href;
      readLink.target = '_blank';
      readLink.rel = 'noopener';
      actionBar.append(readLink);
    }

    const blocksWrap = node('div', undefined, 'lib-drawer-passages');
    const renderLayers = (origT, enT, zhT) => {
      blocksWrap.replaceChildren();
      if (origT) {
        const card = node('section', undefined, 'lib-drawer-layer');
        card.append(node('h3', entry?.language === 'zh' ? '中文原典' : '原语言原文'));
        const p = node('p', undefined, 'lib-drawer-text');
        renderTextWithPageBadges(p, origT);
        card.append(p);
        blocksWrap.append(card);
      }
      if (enT && enT !== origT) {
        const card = node('section', undefined, 'lib-drawer-layer');
        card.append(node('h3', '英译层'));
        const p = node('p', undefined, 'lib-drawer-text');
        renderTextWithPageBadges(p, enT);
        card.append(p);
        blocksWrap.append(card);
      }
      if (zhT && zhT !== origT) {
        const card = node('section', undefined, 'lib-drawer-layer lib-drawer-zh');
        card.append(node('h3', '汉译对照'));
        const p = node('p', undefined, 'lib-drawer-text');
        renderTextWithPageBadges(p, zhT);
        card.append(p);
        blocksWrap.append(card);
      }
      if (!origT && !enT && !zhT && src.text) {
        const card = node('section', undefined, 'lib-drawer-layer');
        card.append(node('h3', '检出原段'));
        const p = node('p', undefined, 'lib-drawer-text');
        renderTextWithPageBadges(p, src.text);
        card.append(p);
        blocksWrap.append(card);
      }
    };
    renderLayers(src.origText || '', src.enText || '', src.zhText || (src.origText ? '' : src.text || ''));

    const contextWrap = node('div', undefined, 'lib-drawer-context');
    drawerBody.append(topBar, titleEl, metaSub, actionBar, blocksWrap, contextWrap);
    drawer.hidden = false;
    drawerBackdrop.hidden = false;
    requestAnimationFrame(() => drawer.classList.add('is-open'));
    document.body.classList.add('lib-drawer-open');
    window.LibraryModal?.syncScrollLock?.();

    // Hydrate full unclipped passage + adjacent paragraphs from the real built entry HTML!
    fetchLivePassageFromEntry(src).then(live => {
      if (!live || drawer.hidden || !drawerBody.contains(blocksWrap)) return;
      if (live.main) {
        if (live.main.pages && !src.pages) {
          src.pages = live.main.pages;
          metaSub.textContent = [
            entry?.original && entry.original !== entry.chinese ? entry.original : '',
            entry?.creator?.join(' / ') || '',
            entry?.year ? String(entry.year) : '',
            src.section || '',
            `页码：${src.pages}`
          ].filter(Boolean).join(' · ');
        }
        renderLayers(live.main.orig || src.origText, live.main.en || src.enText, live.main.zh || src.zhText);
      }
      if (live.prev || live.next) {
        const det = node('details', undefined, 'lib-drawer-neighbors');
        det.append(node('summary', '查看前后紧邻原典段落'));
        if (live.prev) {
          const prevBox = node('div', undefined, 'lib-drawer-neighbor');
          prevBox.append(node('small', '上一段'));
          const p = node('p');
          renderTextWithPageBadges(p, live.prev.zh || live.prev.orig);
          prevBox.append(p);
          det.append(prevBox);
        }
        if (live.next) {
          const nextBox = node('div', undefined, 'lib-drawer-neighbor');
          nextBox.append(node('small', '下一段'));
          const p = node('p');
          renderTextWithPageBadges(p, live.next.zh || live.next.orig);
          nextBox.append(p);
          det.append(nextBox);
        }
        contextWrap.replaceChildren(det);
      }
    }).catch(() => {});
  }

  function appendInlineWithCitations(target, text, refs) {
    // Parse inline [S1], **bold**, *italic* safely via pure DOM nodes!
    const tokenRe = /(\[S\d+\]|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
    let last = 0, m;
    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > last) target.append(document.createTextNode(text.slice(last, m.index)));
      const tok = m[0];
      if (tok.startsWith('[S')) {
        const idx = Number(tok.slice(2, -1)) - 1;
        const src = refs[idx];
        if (src && citeAnchor(src)) {
          const b = node('button', badgeLabel(src, idx), 'lib-cite-badge');
          b.type = 'button';
          b.title = '点击打开原典核验抽屉：' + evidenceTitle(src);
          b.addEventListener('click', () => openSourceDrawer(src, idx));
          target.append(b);
        } else {
          target.append(document.createTextNode('〔引文待核〕'));
        }
      } else if (tok.startsWith('**')) {
        const st = node('strong');
        appendInlineWithCitations(st, tok.slice(2, -2), refs);
        target.append(st);
      } else if (tok.startsWith('*')) {
        const em = node('em');
        appendInlineWithCitations(em, tok.slice(1, -1), refs);
        target.append(em);
      }
      last = tokenRe.lastIndex;
    }
    if (last < text.length) target.append(document.createTextNode(text.slice(last)));
  }

  function renderRichProse(container, rawText, refs) {
    container.replaceChildren();
    const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      const hMatch = /^(#{1,4})\s+(.+)$/.exec(line);
      if (hMatch) {
        const tag = hMatch[1].length <= 2 ? 'h3' : 'h4';
        const h = node(tag, undefined, 'lib-prose-heading');
        appendInlineWithCitations(h, hMatch[2].trim(), refs);
        container.append(h);
        i++;
        continue;
      }
      if (/^>\s?/.test(line)) {
        const bq = node('blockquote', undefined, 'lib-quote');
        const qLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^>\s?/, ''));
          i++;
        }
        const p = node('p');
        appendInlineWithCitations(p, qLines.join('\n').trim(), refs);
        bq.append(p);
        container.append(bq);
        continue;
      }
      if (/^[-*•]\s+/.test(line)) {
        const ul = node('ul', undefined, 'lib-list');
        while (i < lines.length && /^[-*•]\s+/.test(lines[i])) {
          const li = node('li');
          appendInlineWithCitations(li, lines[i].replace(/^[-*•]\s+/, ''), refs);
          ul.append(li);
          i++;
        }
        container.append(ul);
        continue;
      }
      const pLines = [line];
      i++;
      while (i < lines.length && lines[i].trim() && !/^(?:#{1,4}\s+|>\s?|[-*•]\s+)/.test(lines[i])) {
        pLines.push(lines[i]);
        i++;
      }
      const p = node('p');
      appendInlineWithCitations(p, pLines.join('\n'), refs);
      container.append(p);
    }
  }

  function renderMessage(m) {
    const isUser = m.role === 'user';
    const box = node('article', undefined, 'lib-message ' + (isUser ? 'lib-question' : 'lib-answer'));
    box.append(node('h4', isUser ? '我' : '馆员'));
    const refs = Array.isArray(m.sources) ? m.sources : [];

    if (!isUser && (m.coverage || refs.length)) {
      const c = m.coverage || {};
      const trace = node('details', undefined, 'lib-trace');
      const msLabel = Number.isFinite(c.elapsedMs) ? ` · ${c.elapsedMs}ms` : '';
      const sum = node('summary', `● 已完成 ${refs.length || c.evidencePassages || 0} 处原典查证，点击展开考据轨迹${msLabel}`);
      trace.append(sum);
      const traceBody = node('div', undefined, 'lib-trace-body');
      const statsParts = [];
      if (c.entries) statsParts.push(`馆藏范围 ${c.entries} 条`);
      if (c.matchedEntries) statsParts.push(`命中 ${c.matchedEntries} 条`);
      if (c.phrases?.length) statsParts.push(`检索词：${c.phrases.join('、')}`);
      if (c.method === 'local-sqlite-fts5-bm25') statsParts.push('本地 SQLite FTS5 BM25 引擎');
      else if (c.method === 'ranked-topk-chunks') statsParts.push(`高优分块预排引擎（${c.scannedChunks || 0} 块）`);
      if (statsParts.length) traceBody.append(node('p', statsParts.join(' · '), 'lib-trace-meta'));
      if (refs.length) {
        const list = node('div', undefined, 'lib-trace-refs');
        refs.forEach((src, i) => {
          const rowBtn = node('button', undefined, 'lib-trace-ref');
          rowBtn.type = 'button';
          const e = entries.get(src.entry);
          const tier = entryTier(e);
          rowBtn.append(
            node('span', `[S${i + 1}]`, 'lib-trace-num'),
            node('span', src.tierLabel || tier.label, 'lib-tier-badge tier-' + (src.tierCode || tier.code)),
            node('span', evidenceTitle(src), 'lib-trace-title')
          );
          rowBtn.addEventListener('click', () => openSourceDrawer(src, i));
          list.append(rowBtn);
        });
        traceBody.append(list);
      }
      trace.append(traceBody);
      box.append(trace);
    }

    const body = node('div', undefined, 'lib-prose');
    if (isUser) body.textContent = String(m.text || '');
    else renderRichProse(body, m.text || '', refs);
    box.append(body);
    return box;
  }

  function createScopePicker() {
    const wrap = node('div', undefined, 'lib-scope-bar');
    const pickerWrap = node('div', undefined, 'lib-scope-picker-wrap');
    const addBtn = node('button', '+ 限定范围', 'lib-scope-add');
    addBtn.type = 'button';
    addBtn.disabled = !!job;
    const pop = node('div', undefined, 'lib-scope-popover');
    pop.hidden = true;
    const searchBox = input('search', '筛选书目、文章或作者…');
    searchBox.className = 'lib-scope-search';
    const list = node('div', undefined, 'lib-scope-list');
    pop.append(searchBox, list);

    function renderCandidates() {
      list.replaceChildren();
      const q = searchBox.value.trim().toLowerCase();
      const pool = DATA.filter(r => ['books', 'articles', 'works', 'concepts', 'archives'].includes(r.category))
        .filter(r => !q || `${r.chinese} ${r.original} ${r.title} ${(r.creator || []).join(' ')}`.toLowerCase().includes(q))
        .sort((a, b) => {
          const ap = ['books', 'articles'].includes(a.category) ? 0 : 1;
          const bp = ['books', 'articles'].includes(b.category) ? 0 : 1;
          return ap - bp;
        })
        .slice(0, 24);
      if (!pool.length) { list.append(node('p', '没有匹配条目', 'lib-scope-empty')); return; }
      for (const r of pool) {
        const picked = scopeIds.includes(r.id);
        const btn = node('button', undefined, 'lib-scope-option' + (picked ? ' is-selected' : ''));
        btn.type = 'button';
        btn.append(
          node('span', r.chinese || r.original || r.title, 'lib-scope-opt-title'),
          node('span', entryTier(r).label + (r.year ? ' · ' + r.year : ''), 'lib-scope-opt-meta')
        );
        btn.addEventListener('click', () => {
          if (scopeIds.includes(r.id)) scopeIds = scopeIds.filter(x => x !== r.id);
          else if (scopeIds.length < 8) scopeIds.push(r.id);
          pop.hidden = true;
          draw();
        });
        list.append(btn);
      }
    }

    addBtn.addEventListener('click', () => {
      pop.hidden = !pop.hidden;
      if (!pop.hidden) { renderCandidates(); searchBox.focus(); }
    });
    searchBox.addEventListener('input', renderCandidates);
    const onOutside = ev => {
      if (!pickerWrap.isConnected) { document.removeEventListener('pointerdown', onOutside); return; }
      if (!pickerWrap.contains(ev.target)) pop.hidden = true;
    };
    document.addEventListener('pointerdown', onOutside);
    pickerWrap.append(addBtn, pop);
    wrap.append(pickerWrap);

    const primaryBtn = node('button', primaryOnly ? '✓ 仅查原典' : '仅查原典', 'lib-scope-toggle' + (primaryOnly ? ' is-active' : ''));
    primaryBtn.type = 'button';
    primaryBtn.disabled = !!job;
    primaryBtn.title = '开启后仅检索原著书目、学术论文与文学全文，不混入二手档案卡或概念标签';
    primaryBtn.addEventListener('click', () => { primaryOnly = !primaryOnly; draw(); });
    wrap.append(primaryBtn);

    for (const id of scopeIds) {
      const r = entries.get(id);
      if (!r) continue;
      const chip = node('span', undefined, 'lib-scope-chip');
      const shortTitle = (r.chinese || r.original || r.title).replace(/：.*$/, '').slice(0, 16);
      chip.append(node('span', `《${shortTitle}》`));
      const rm = node('button', '×', 'lib-chip-x');
      rm.type = 'button';
      rm.setAttribute('aria-label', '移除范围 ' + shortTitle);
      rm.addEventListener('click', () => { scopeIds = scopeIds.filter(x => x !== id); draw(); });
      chip.append(rm);
      wrap.append(chip);
    }
    for (const pq of pinnedQuotes) {
      const chip = node('span', undefined, 'lib-scope-chip lib-pin-chip');
      const shortTitle = pq.title.replace(/：.*$/, '').slice(0, 14);
      chip.append(node('span', `追问原典：《${shortTitle}》${pq.pages ? ' ' + pq.pages : ''}`));
      const rm = node('button', '×', 'lib-chip-x');
      rm.type = 'button';
      rm.setAttribute('aria-label', '移除锁定引文');
      rm.addEventListener('click', () => { pinnedQuotes = pinnedQuotes.filter(x => !(x.entry === pq.entry && x.anchor === pq.anchor)); draw(); });
      chip.append(rm);
      wrap.append(chip);
    }
    return wrap;
  }

  function drawResearch() {
    const newChat = button('＋ 新对话', () => { if (job) return; active = ''; draft = ''; draw(); content.querySelector('textarea')?.focus(); }, 'lib-new');
    const list = node('div', undefined, 'lib-thread-list');
    list.id = 'lib-thread-list';
    const toggle = button('对话记录', () => {
      const show = !sidebar.classList.contains('show-history');
      sidebar.classList.toggle('show-history', show);
      toggle.setAttribute('aria-expanded', String(show));
    }, 'lib-history-toggle');
    toggle.setAttribute('aria-controls', list.id);
    toggle.setAttribute('aria-expanded', String(sidebar.classList.contains('show-history')));
    sidebar.append(newChat, toggle, list);
    for (const t of threads) {
      const pick = button(t.title || '未命名对话', () => { if (job) return; active = t.id; draft = ''; sidebar.classList.remove('show-history'); draw(); });
      pick.title = t.title || '未命名对话';
      pick.setAttribute('aria-current', String(t.id === active));
      list.append(pick);
    }
    if (!threads.length) list.append(node('p', user ? '暂无历史对话' : '登入后查看历史对话', 'lib-empty-history'));

    const thread = threads.find(x => x.id === active);
    const history = node('div', undefined, 'lib-history');
    const heading = node('div', undefined, 'lib-thread-head');
    if (thread) heading.append(node('h2', thread.title));
    content.append(heading);

    const modes = node('div', undefined, 'lib-modes');
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', '馆员模式');
    for (const choice of Object.keys(modePrompts)) {
      const option = button(choice, () => { mode = choice; for (const b of modes.children) b.setAttribute('aria-pressed', String(b === option)); });
      option.setAttribute('aria-pressed', String(mode === choice));
      option.disabled = !!job;
      modes.append(option);
    }
    if (!thread) {
      const welcome = node('div', undefined, 'lib-welcome');
      welcome.append(
        node('h2', '想查什么馆藏？', 'lib-empty'),
        node('p', '毫秒级全馆原典查证与流式学术对读；或点击左下角“本地MCP”接入你的本地AI Agent。', 'lib-welcome-sub'),
        modes
      );
      history.append(welcome);
    } else {
      heading.append(modes);
    }
    (thread?.messages || []).forEach(m => history.append(renderMessage(m)));
    content.append(history);

    const form = node('form', undefined, 'lib-compose');
    const scopeBar = createScopePicker();
    const q = node('textarea');
    q.rows = 2;
    q.maxLength = 10000;
    q.placeholder = '向馆员提问，或点击上方「+ 限定范围」选定著作（Enter 发送，Shift+Enter 换行）…';
    q.setAttribute('aria-label', '研究问题');
    q.value = draft;
    q.oninput = () => { draft = q.value; };

    const tools = node('div', undefined, 'lib-compose-tools');
    const mcpBtn = makeMcpTriggerButton(() => openModal('mcp'));
    const memoryBtn = button('个人记忆', () => openModal('memory'), 'lib-personal-memory');
    memoryBtn.disabled = !!job;
    const modelBtn = button('', () => openModal('api'), 'lib-model');
    modelBtn.setAttribute('aria-label', '选择模型与 API');
    modelBtn.disabled = !!job;
    if (config) {
      const ic = providerIcon(config.provider, 'lib-provider-logo lib-provider-logo-sm');
      if (ic) modelBtn.append(ic);
      modelBtn.append(node('span', config.model + ' ⌄', 'lib-model-label'));
    } else {
      modelBtn.textContent = '选择模型 ⌄';
    }

    if (thread) {
      const menu = node('details', undefined, 'lib-thread-options');
      const summary = node('summary', '⋯');
      summary.setAttribute('aria-label', '管理此对话');
      menu.append(summary);
      const actions = node('div', undefined, 'lib-thread-actions');
      actions.append(
        button('导出研究稿', () => { menu.open = false; exportThread(thread); }),
        button('删除对话', async () => {
          if (job) return;
          menu.open = false;
          const ok = window.LibraryModal
            ? await window.LibraryModal.confirm({
                title: '确认删除这段对话？',
                message: '删除后这段研究对话将从个人历史列表中移除。',
                confirmLabel: '删除',
                danger: true
              })
            : confirm('从个人历史中删除这段对话？');
          if (!ok || job) return;
          await request('research.delete', { id: thread.id, expectedVersion: thread.version });
          threads = threads.filter(x => x.id !== thread.id);
          active = '';
          draw();
        })
      );
      menu.append(actions);
      heading.append(menu);
    }

    const send = node('button', user ? '发送' : '登入', 'lib-primary');
    send.type = 'submit';
    send.disabled = !!job;
    send.setAttribute('aria-label', user ? '发送' : '用 GitHub 登入');
    tools.append(mcpBtn, memoryBtn, modelBtn);
    if (job) tools.append(button('停止', () => job?.abort()));
    else tools.append(send);

    form.append(scopeBar, q, tools);
    form.onsubmit = ev => { ev.preventDefault(); if (!user) { signIn(); return; } run(q.value.trim()).catch(report); };
    q.onkeydown = ev => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229 && matchMedia('(hover:hover) and (pointer:fine)').matches) {
        ev.preventDefault();
        if (!job) form.requestSubmit();
      }
    };
    content.append(form);
    if (thread?.messages?.length) history.scrollTop = history.scrollHeight;
  }

  function exportThread(thread) {
    const lines = ['# ' + thread.title, ''];
    for (const m of thread.messages || []) {
      lines.push('## ' + (m.role === 'user' ? '提问' : '馆员'), '', m.text, '');
      for (const [i, s] of (m.sources || []).entries()) {
        const href = citeAnchor(s);
        if (href) lines.push(`[S${i + 1}] ${buildShortCitation(s)} — ${buildChicagoCitation(s)} (${href})`);
      }
      lines.push('');
    }
    const a = node('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }));
    a.download = String(thread.title || '研究记录').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 64) + '.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function extractInstantPhrases(question, prevMessages) {
    const out = [];
    const add = s => {
      const clean = String(s || '').trim();
      if (clean.length >= 2 && clean.length <= 80 && !out.some(x => x.toLowerCase() === clean.toLowerCase())) out.push(clean);
    };
    // 1. Explicit quoted terms and book titles 《...》 / "..."
    for (const m of question.matchAll(/[《“"]([^》”"]{2,50})[》”"]/g)) add(m[1]);
    // 2. Match known entries/authors from catalog
    const lowerQ = question.normalize('NFKC').toLowerCase();
    for (const e of DATA) {
      for (const cand of [e.chinese, e.original]) {
        if (cand && cand.length >= 3 && lowerQ.includes(cand.normalize('NFKC').toLowerCase())) {
          add(cand);
          if (e.original && e.original !== cand) add(e.original);
          if (e.chinese && e.chinese !== cand) add(e.chinese);
        }
      }
    }
    // 3. Bilingual scholarly synonym bridge
    for (const group of BILINGUAL_PAIRS) {
      if (group.some(term => term.length >= 2 && lowerQ.includes(term.toLowerCase()))) {
        for (const term of group.slice(0, 3)) add(term);
      }
    }
    // 4. Meaningful CJK & Latin tokens from question (filtering stop-words)
    const STOP = new Set(['什么', '如何', '为什么', '怎样', '怎么', '是否', '可以', '应该', '认为', '讨论', '分析', '一下', '里面', '其中', '关于', '以及', '或者', '但是', '因为', '所以', '我们', '他们', '这本书', '这篇', '文章', '著作']);
    const rawTokens = question.match(/[\p{Script=Han}]{2,8}|[A-Za-z][A-Za-z0-9'-]{2,}/gu) || [];
    for (const tok of rawTokens) {
      if (!STOP.has(tok) && !/^(?:the|and|for|with|that|this|from|what|how|why|does|about|into)$/i.test(tok)) add(tok);
    }
    // 5. Carry over phrases from previous turn if this is a short follow-up
    if (out.length < 2 && prevMessages?.length) {
      const lastPrev = prevMessages.slice(-2).map(m => m.text || '').join(' ');
      for (const tok of (lastPrev.match(/[\p{Script=Han}]{2,6}|[A-Za-z]{4,}/gu) || []).slice(0, 4)) {
        if (!STOP.has(tok)) add(tok);
      }
    }
    return out.slice(0, 8);
  }

  function preferredEntries(phrases, q) {
    const terms = [q, ...phrases].join(' ').toLowerCase(), scored = [];
    for (const e of entries.values()) {
      const names = [e.chinese, e.original, e.title].filter(s => s && s.length >= 3);
      const n = names.reduce((v, s) => terms.includes(s.toLowerCase()) ? Math.max(v, s.length) : v, 0);
      if (n) scored.push([n, e.id]);
    }
    const here = new URLSearchParams(location.search).get('entry');
    return [...new Set([...scopeIds, ...scored.sort((a, b) => b[0] - a[0]).map(x => x[1]), ...(here ? [here] : [])])].slice(0, 8);
  }

  async function findEvidence(phrases, preferred, signal, deep) {
    signal.throwIfAborted();
    // Ultra-fast local SQLite FTS5 path (< 25ms) when running locally!
    if (isLocalHost) {
      try {
        const res = await fetch(new URL('api/librarian-search', root), {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phrases, preferred, scopeEntries: scopeIds, deep, primaryOnly })
        });
        if (res.ok) return await res.json();
      } catch (e) {
        if (signal.aborted) throw e;
      }
    }
    // Fast pre-ranked browser worker path (< 350ms on GitHub Pages encrypted vault!)
    const entryMeta = {};
    for (const r of DATA) entryMeta[r.id] = { category: r.category, textualWork: !!r.textualWork };
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const worker = new Worker(new URL('assets/librarian-search.js?v=20261215b', root));
      const finish = (fn, value) => { worker.terminate(); signal.removeEventListener('abort', cancel); fn(value); };
      const cancel = () => finish(reject, new DOMException('停止', 'AbortError'));
      signal.addEventListener('abort', cancel, { once: true });
      worker.onmessage = e => {
        if (e.data.progress) { notify(`正在精排查证原典（${e.data.progress.done} / ${e.data.progress.total} 组）…`); return; }
        if (e.data.error) finish(reject, Error(e.data.error));
        else finish(resolve, e.data);
      };
      worker.onerror = () => finish(reject, Error('无法读取此版本的馆藏检索索引。'));
      worker.postMessage({ requestId: crypto.randomUUID(), phrases, preferred, scopeEntries: scopeIds, deep, primaryOnly, entryMeta });
    });
  }

  function relevantHistory(question, terms, current) {
    const keys = [...new Set([...terms, ...(question.toLowerCase().match(/[a-z]{3,}|[\p{Script=Han}]{2,6}/gu) || [])].map(s => s.toLowerCase()))];
    const scored = threads.filter(t => t.id !== current).flatMap(t => (t.messages || []).map(m => {
      const text = (t.title + ' ' + m.text).toLowerCase();
      return { score: keys.filter(k => text.includes(k)).length, title: t.title, text: m.text };
    })).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
    return scored.slice(0, 4).map(x => [x.title, String(x.text).slice(0, 650)]);
  }

  const limitCitations = (text, allowed) => text.replace(/\[(S\d+)\]/g, (match, id) => allowed.has(id) ? match : '〔引文待核〕');

  async function saveThread(thread) {
    const generation = epoch, id = user?.id;
    const saved = await request('research.save', { record: { id: thread.id, title: thread.title, messages: thread.messages }, expectedVersion: thread.version || 0 });
    if (generation !== epoch || user?.id !== id) throw new DOMException('会话已更改', 'AbortError');
    threads = [saved, ...threads.filter(x => x.id !== saved.id)];
    active = saved.id;
    return saved;
  }

  async function run(question) {
    if (job || !question) return;
    if (!user) { signIn(); return; }
    if (!config) { openModal('api'); notify('连接个人 API 后即可发送，刚才的问题已保留；也可点击「⚡ 本地MCP」使用本地 AI Agent。'); return; }
    const guard = identityGuard(), startConfig = config;
    const session = await request('session.get'), acc = session?.account || session;
    guard();
    if (config !== startConfig) return;
    if (!user || !acc || acc.id !== user.id) { resetAccount(); return; }
    if (job || !page.isConnected) return;

    const controller = job = new AbortController(), signal = controller.signal, ticket = epoch, profile = { ...config }, jobMode = mode;
    const still = () => { signal.throwIfAborted(); if (epoch !== ticket || !page.isConnected) throw new DOMException('停止', 'AbortError'); };
    let thread = threads.find(x => x.id === active) || { id: crypto.randomUUID(), version: 0, title: question.slice(0, 48), messages: [] };
    try {
      const previous = thread.messages || [], pending = previous.at(-1)?.role === 'user' && previous.at(-1)?.text === question;
      if (!pending) thread = await saveThread({ ...thread, messages: [...previous, { role: 'user', text: question }] });
      still();
      draft = '';
      const activePins = [...pinnedQuotes];
      pinnedQuotes = [];
      draw();

      // Zero-wait retrieval starts immediately at t = 0ms!
      const phrases = extractInstantPhrases(question, previous);
      const deep = jobMode === '工作';
      notify('正在查证全馆原典…');
      const evidence = await findEvidence(phrases, preferredEntries(phrases, question), signal, deep);
      still();

      // Merge pinned quotes at front + retrieved sources
      const mergedRaw = [
        ...activePins.map(pq => ({
          entry: pq.entry, anchor: pq.anchor, section: pq.section, pages: pq.pages,
          tierCode: entryTier(entries.get(pq.entry)).code, tierLabel: entryTier(entries.get(pq.entry)).label,
          origText: pq.origText || '', enText: '', zhText: pq.text || '', text: pq.text || ''
        })),
        ...(evidence.results || [])
      ];
      const seenKeys = new Set();
      let sources = [];
      for (const h of mergedRaw) {
        const k = h.entry + '#' + h.anchor;
        if (seenKeys.has(k) || !citeAnchor(h)) continue;
        seenKeys.add(k);
        sources.push({
          entry: h.entry, anchor: h.anchor, section: h.section || '', pages: h.pages || '',
          tierCode: h.tierCode || entryTier(entries.get(h.entry)).code,
          tierLabel: h.tierLabel || entryTier(entries.get(h.entry)).label,
          origText: (h.origText || '').slice(0, 1200),
          enText: (h.enText || '').slice(0, 1200),
          zhText: (h.zhText || '').slice(0, 1200),
          text: (h.text || h.zhText || h.origText || '').slice(0, 1150)
        });
      }

      const coverage = evidence.coverage || {};
      const excerpts = sources.map((s, i) => ({
        number: 'S' + (i + 1),
        title: evidenceTitle(s),
        tier: s.tierLabel,
        pages: s.pages || undefined,
        passage: s.text,
        original: s.origText && s.origText !== s.text ? s.origText.slice(0, 600) : undefined
      }));
      let evidenceForModel = excerpts;

      // Parallelize map-reduce in 工作 mode (concurrency 3 instead of serial loop!)
      if (deep && excerpts.length > 18) {
        const groupSize = 10, groupsList = [];
        for (let i = 0; i < excerpts.length; i += groupSize) groupsList.push(excerpts.slice(i, i + groupSize));
        notify(`已完成 ${sources.length} 处原典查证，正在并行跨书综合（${groupsList.length} 组）…`);
        const cards = new Array(groupsList.length);
        let nextIdx = 0;
        await Promise.all(Array.from({ length: Math.min(3, groupsList.length) }, async () => {
          while (nextIdx < groupsList.length) {
            const idx = nextIdx++;
            still();
            const group = groupsList[idx];
            const note = await api.complete(profile, [
              { role: 'system', content: '就读者的问题比较给定的馆藏原典段落。用不超过320字概括共识、分歧、文献等级差异与证据局限。具体判断标注给定的 [S数字]，严禁捏造未提供的引文或页码。' },
              { role: 'user', content: JSON.stringify({ question, excerpts: group }) }
            ], signal);
            cards[idx] = { synthesis: limitCitations(note, new Set(group.map(x => x.number))), sources: group.map(x => x.number) };
          }
        }));
        evidenceForModel = cards.map(c => ({ synthesis: c.synthesis }));
      }

      still();
      const msNote = Number.isFinite(coverage.elapsedMs) ? `（${coverage.elapsedMs}ms）` : '';
      notify(`已完成 ${sources.length} 处原典查证${msNote}，正在流式撰写回答…`);

      // Create live streaming message card in DOM right away!
      const historyEl = content.querySelector('.lib-history');
      const streamBox = node('article', undefined, 'lib-message lib-answer is-streaming');
      streamBox.append(node('h4', '馆员'));
      const streamTrace = node('div', `● 已完成 ${sources.length} 处原典查证${msNote}，正在生成严谨分析…`, 'lib-trace-live');
      const streamProse = node('div', '', 'lib-prose');
      streamBox.append(streamTrace, streamProse);
      historyEl?.querySelector('.lib-welcome')?.remove();
      historyEl?.append(streamBox);
      if (historyEl) historyEl.scrollTop = historyEl.scrollHeight;

      const context = thread.messages.slice(-8).map(m => [m.role, m.text.slice(0, 1200)]);
      let paintQueued = false, latestText = '';
      const rawAnswer = await api.streamComplete(profile, [
        {
          role: 'system',
          content: [
            '你是玩/游戏资料馆（Play/Game Archive）研究馆员。' + modePrompts[jobMode],
            '【核心学术规范】',
            '1. 馆藏证据只来自 excerpts 中的原段或分组研究笔记。用 [S1]、[S2] 这种编号标注出处，关键直接引语用 Markdown 引用块（> 原文或译文 [S1]）呈现，方便读者点击徽章立即打开原典核验抽屉。',
            '2. 明确区分文献等级（excerpts.tier）：原著书目／学术论文（第一手文献）与档案卡片／索引标签／课纲（第二手导读）不得混为一谈。',
            '3. 若 excerpts 提供原语（original）或精确印刷页码（pages，含 原 xx / 英 xx），论证中须保留关键原语术语与页码。',
            '4. 查无结果应如实说明，严禁编造原句、页码或书目；请依读者使用的语言作答。'
          ].join('\n')
        },
        {
          role: 'user',
          content: JSON.stringify({
            question,
            mode: jobMode,
            conversation: context,
            memory: memories.slice(0, 24).map(m => String(m.text || '').slice(0, 600)),
            relatedResearch: relevantHistory(question, phrases, thread.id),
            excerpts: evidenceForModel,
            coverage
          })
        }
      ], signal, (_delta, accumulated) => {
        latestText = accumulated;
        if (!paintQueued) {
          paintQueued = true;
          requestAnimationFrame(() => {
            paintQueued = false;
            if (!streamProse.isConnected) return;
            renderRichProse(streamProse, latestText, sources);
            if (historyEl && historyEl.scrollHeight - historyEl.scrollTop - historyEl.clientHeight < 180) {
              historyEl.scrollTop = historyEl.scrollHeight;
            }
          });
        }
      });

      still();
      const supported = new Set(evidenceForModel.flatMap(x => x.number ? [x.number] : [...x.synthesis.matchAll(/\[(S\d+)\]/g)].map(m => m[1])));
      const checkedAnswer = limitCitations(rawAnswer, supported);
      const cited = [...new Set([...checkedAnswer.matchAll(/\[S(\d+)\]/g)].map(m => Number(m[1]) - 1))];
      const keep = [...new Set([...cited, ...Array.from({ length: Math.min(sources.length, 10) }, (_, i) => i)])];
      const answer = checkedAnswer.replace(/\[S(\d+)\]/g, (_, n) => '[S' + (keep.indexOf(Number(n) - 1) + 1) + ']');
      sources = keep.map(i => sources[i]);
      const result = {
        role: 'assistant',
        text: answer,
        sources,
        mode: jobMode,
        coverage: { ...coverage, evidencePassages: excerpts.length, grouped: deep && excerpts.length > 18 }
      };
      try {
        await saveThread({ ...thread, messages: [...thread.messages, result] });
      } catch (e) {
        if (epoch === ticket) {
          const copy = { ...thread, messages: [...thread.messages, result] };
          job = null;
          draw();
          content.prepend(renderMessage(result), button('下载未同步的研究稿', () => exportThread(copy)));
          notify('回答已生成，保存失败。请先下载本次研究稿。' + (e.message || ''));
        }
        return;
      }
      still();
      notify(sources.length ? '原典研读已保存。点击任意引文徽章即可打开右侧原典核验抽屉。' : '研究已保存。本次未检出直接匹配的馆藏原段。');
    } catch (e) {
      if (signal.aborted || e.name === 'AbortError') {
        if (epoch === ticket) notify('生成已停止，已同步的提问保留在研究室。');
      } else report(e);
    } finally {
      profile.token = '';
      if (job === controller) {
        job = null;
        if (epoch === ticket && page.isConnected) draw();
      }
    }
  }

  makePanel();
  open().catch(report);
})();
