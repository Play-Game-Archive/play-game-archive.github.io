(() => {
  'use strict';
  try {
    if (localStorage.getItem('markdown-library:theme') === 'dark') {
      document.documentElement.dataset.theme = 'dark';
      document.documentElement.style.colorScheme = 'dark';
    }
  } catch {}
  const ready = (async () => {
    if (!navigator.serviceWorker || !crypto.subtle) throw new Error('请使用支持安全登录的浏览器。');
    await navigator.serviceWorker.register('/vault-worker.js?auth=github-3', { scope: '/' });
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve,reject) => {
      const timer=setTimeout(()=>reject(new Error('访问服务暂未就绪，请刷新重试。')),10000);
      navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve();},{once:true});
      if(navigator.serviceWorker.controller){clearTimeout(timer);resolve();}
    });
  })();
  ready.catch(()=>{});
  async function call(type, data = {}) {
    await ready;
    const worker = navigator.serviceWorker?.controller;
    if (!worker) return Promise.reject(new Error('资料馆访问服务尚未就绪。'));
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(new Error('请求超时，请重试。'));
      }, 30000);
      channel.port1.onmessage = event => {
        clearTimeout(timer);
        channel.port1.close();
        if (event.data?.ok) resolve(event.data.result);
        else reject(new Error(event.data?.error || '连接失败，请重试。'));
      };
      worker.postMessage({ type, ...data }, [channel.port2]);
    });
  }

  const retryRemovals = () => call('cleanup').catch(() => {});
  window.addEventListener('online', retryRemovals);
  retryRemovals();

  window.PlayGameMember = {
    ready,
    login: (token, expiresIn, unlock, ticket, resume) =>
      call('login', { token, expiresIn, unlock, ticket, resume }),
    resume: (claim = false) => call('resume', { claim }),
    session: () => call('session'),
    account: () => call('account'),
    logout: () => call('logout')
  };
})();
