(() => {
  'use strict';
  const client = 'Iv23lip0I61tWc8mobRq';
  const relay = 'https://play-game-archive-login-f0ca64.netlify.app/.netlify/functions/github-login';
  const callbackPath = '/__access/github-callback.html';
  const callback = location.origin + callbackPath;
  const stateKey = 'play-game-archive:oauth-state';
  const status = document.querySelector('[role=status]');
  const button = document.querySelector('button[data-github-login]');

  function random() {
    return base64url(crypto.getRandomValues(new Uint8Array(32)));
  }

  function base64url(bytes) {
    return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  }

  function returnTo(address) {
    try {
      const url = new URL(address, location.href);
      return url.origin === location.origin && !url.pathname.startsWith('/__access/') ? url.href : location.origin + '/';
    } catch { return location.origin + '/'; }
  }

  async function activate() {
    if (!navigator.serviceWorker || !crypto.subtle) throw new Error('请在普通浏览窗口中打开资料馆。');
    const worker = new URL('/vault-worker.js?auth=github-1', location.origin);
    const controlled = () => navigator.serviceWorker.controller?.scriptURL === worker.href;
    await navigator.serviceWorker.register(worker, { scope: '/' });
    if (controlled()) return;
    await new Promise((resolve, reject) => {
      const abort = new AbortController();
      const end = () => {
        if (controlled()) {
          clearTimeout(timer);
          abort.abort();
          resolve();
        }
      };
      const timer = setTimeout(() => { abort.abort(); reject(new Error('访问服务启动超时，请刷新。')); }, 10000);
      navigator.serviceWorker.addEventListener('controllerchange', end, { signal: abort.signal });
      end();
    });
  }

  function destination() {
    return returnTo(new URL(location.href).searchParams.get('return') || '/');
  }
  async function begin() {
    const verifier = random(), state = random();
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    sessionStorage.setItem(stateKey, JSON.stringify({ state, verifier, date: Date.now(), returnTo: destination() }));
    const url = new URL('https://github.com/login/oauth/authorize');
    url.search = new URLSearchParams({ client_id: client, redirect_uri: callback, state,
      code_challenge: base64url(new Uint8Array(bytes)), code_challenge_method: 'S256',
      login: 'Play-Game-Archive', allow_signup: 'false' });
    location.assign(url);
  }

  async function redeem() {
    const query = new URLSearchParams(location.search);
    history.replaceState(null, '', callbackPath);
    const pending = JSON.parse(sessionStorage.getItem(stateKey) || 'null');
    sessionStorage.removeItem(stateKey);
    if (query.has('error')) throw new Error('GitHub 登入已取消。');
    if (!pending || query.get('state') !== pending.state || !query.get('code') ||
        Date.now() - pending.date > 30 * 60000) throw new Error('本次登入已失效，请重新登入。');
    status.textContent = '正在核对 GitHub 授权…';
    const res = await fetch(relay, { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: query.get('code'), verifier: pending.verifier }),
      signal: AbortSignal.timeout(25000) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '登入暂时失败。');
    await activate();
    await window.PlayGameMember.login(data.token, data.expiresIn, data.unlock);
    try{sessionStorage.removeItem('play-game-archive:github-session');}catch{}
    location.replace(returnTo(pending.returnTo));
  }

  const whenReady = location.pathname === callbackPath && location.search ? redeem() :
    activate().then(() => window.PlayGameMember.session()).then(session => {
      if (session) {
        const target = destination();
        if (target === location.href) location.reload();
        else location.replace(target);
      } else {
        if(!location.pathname.startsWith('/__access/')){location.reload();return;}
        status.textContent = '';
        button.disabled = false;
      }
    });
  whenReady.catch(error => {
    status.textContent = error.message || '暂时无法完成登入。';
    button.disabled = false;
  });
  const personal=document.querySelector('[data-personal-login]');
  personal?.addEventListener('submit',async event=>{
    event.preventDefault();const feedback=personal.querySelector('[data-personal-status]'),submit=personal.querySelector('button[type=submit]'),username=personal.elements.username.value.trim(),token=personal.elements.token.value.trim();submit.disabled=true;
    const get=async path=>{const res=await fetch('https://api.github.com/'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},credentials:'omit',cache:'no-store',redirect:'error'});if(!res.ok)throw Error(res.status===401?'访问令牌无效或已过期。':'请检查个人私库与访问令牌的仓库权限。');return res.json();};
    try{
      if(!/^[A-Za-z0-9-]{1,39}$/.test(username)||!/^github_pat_[A-Za-z0-9_]{40,255}$/.test(token))throw Error('请填写 GitHub 用户名及细粒度访问令牌。');
      feedback.textContent='正在核对个人私库…';const profile=await get('user');if(typeof profile.login!=='string'||profile.login.toLowerCase()!==username.toLowerCase()||!Number.isSafeInteger(profile.id))throw Error('用户名和令牌所属账户不一致。');
      const repo=await get('repos/'+encodeURIComponent(profile.login)+'/play-game-archive-notes');if(!repo.private||repo.owner?.id!==profile.id||repo.archived||repo.disabled)throw Error('个人笔记仓库必须是归当前账户所有的可写私库。');
      sessionStorage.setItem('play-game-archive:github-session',JSON.stringify({username:profile.login,token}));
      location.replace(destination());
    }catch(error){feedback.textContent=error.message||'暂无法登入。';}finally{personal.elements.token.value='';submit.disabled=false;}
  });
  button.addEventListener('click', () => {
    button.disabled = true;
    status.textContent = '正在打开 GitHub…';
    begin().catch(error => {
      status.textContent = error.message || '暂时无法打开 GitHub。';
      button.disabled = false;
    });
  });
})();
