(() => {
  'use strict';
  const button = document.querySelector('[data-archive-account]');
  if (!button) return;
  const member = document.querySelector('meta[name="archive-notes"]')?.content === 'github-member';
  const api = 'https://api.github.com/';
  const repository = 'play-game-archive-notes';
  const key = 'play-game-archive:github-session';
  const fineGrained = /^github_pat_[A-Za-z0-9_]{40,255}$/;
  const listeners = new Set();
  let session = null, generation = 0;
  const OWNER_ID=358516810,channel=typeof BroadcastChannel==='function'?new BroadcastChannel('play-game-archive-personal-account-v1'):null;

  const dialog = document.createElement('dialog');
  dialog.className = 'archive-account-dialog';
  dialog.innerHTML = `<form class="archive-account-form">
    <header><h2>登入</h2><button type="button" data-account-close aria-label="关闭">×</button></header>
    <p class="account-intent" hidden></p>
    <label>GitHub 用户名<input name="username" autocomplete="username" required maxlength="39" spellcheck="false"></label>
    <label>个人 GitHub 访问令牌<input name="token" type="password" autocomplete="current-password" required maxlength="266"></label>
    <p class="account-hint"><a href="https://github.com/settings/personal-access-tokens/new?name=Play%2FGame%20Archive%20Notes&amp;contents=write" target="_blank" rel="noopener noreferrer">创建个人 GitHub 令牌 ↗</a> · 仅选自己的私有仓库 play-game-archive-notes，授予 Contents 读写权限。 <a href="https://github.com/new?name=play-game-archive-notes&amp;visibility=private" target="_blank" rel="noopener noreferrer">创建个人私库 ↗</a>。研究、记忆、笔记与播放进度只同步到你自己的仓库。</p>
    <button class="account-submit" type="submit">登入</button>
    <p class="account-status" role="status"></p>
  </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const status = form.querySelector('.account-status');
  const intent = form.querySelector('.account-intent');
  const submit = form.querySelector('.account-submit');

  function failure(status, message) {
    return Object.assign(new Error(message), { status });
  }

  async function github(path, token, data, signal) {
    const headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token };
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL(path, api), {
      method: data === undefined ? 'GET' : 'PUT', credentials: 'omit', cache: 'no-store',
      redirect: 'error', headers, signal, body: data === undefined ? undefined : JSON.stringify(data)
    });
    if (response.status === 401) throw failure(401, '访问令牌已失效。');
    if (response.status === 403) throw failure(403, '请检查笔记仓库的 Contents 读写权限。');
    if (response.status === 404) throw failure(404, '找不到私有笔记仓库或笔记文件，请检查令牌的仓库范围。');
    if (!response.ok) throw failure(response.status, 'GitHub 暂时无法保存此操作。');
    return response.json();
  }

  async function verify(username, token) {
    if (!fineGrained.test(token)) throw new Error('请输入 GitHub 的细粒度访问令牌。');
    if (!/^[A-Za-z0-9-]{1,39}$/.test(username)) throw new Error('请输入 GitHub 用户名。');
    const user = await github('user', token);
    if (user.login.toLowerCase() !== username.toLowerCase()) throw new Error('访问令牌属于另一个 GitHub 用户。');
    const path = 'repos/' + encodeURIComponent(user.login) + '/' + repository;
    const repo = await github(path, token);
    if (!repo.private || repo.owner.id !== user.id || repo.archived || repo.disabled) {
      throw new Error('请使用当前账号下可读写的私有笔记仓库。');
    }
    const active = { account: { id:'github-'+user.id,githubId:String(user.id),username:user.login,role:'member',canReadPrivate:false }, userId:user.id, token, path, oauth:false };
    await readNotebook(active);
    return active;
  }

  function change(next) {
    const previous=session?.account||null;
    session?.controller?.abort();
    if(next)next.controller=new AbortController();
    session = next;
    generation++;
    try {
      if (next&&!next.oauth) sessionStorage.setItem(key, JSON.stringify({username:next.account.username,token:next.token}));
      else sessionStorage.removeItem(key);
    } catch {}
    button.textContent = next ? '登出' : '登入';
    button.classList.toggle('is-signed-in', !!next);
    button.title = next?.account.username || '';
    for (const action of listeners) action(next?.account || null);
    window.dispatchEvent(new CustomEvent('archive-account-change',{detail:{account:next?.account||null,previous}}));
  }

  function open(message = '') {
    if(member&&window.LibraryAccess){window.LibraryAccess.login({message});return;}
    form.elements.token.value = '';
    status.textContent = '';
    intent.textContent = message;
    intent.hidden = !message;
    if (!dialog.open) dialog.showModal();
  }

  function encode(value) {
    const bytes = new TextEncoder().encode(value), chunks = [];
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
    }
    return btoa(chunks.join(''));
  }

  async function readNotebook(active) {
    let file;try{file=await github(active.path+'/contents/notes.json',active.token,undefined,active.controller?.signal);}catch(e){if(e.status===404)return {notes:[],sha:null};throw e;}
    if (file.type !== 'file' || file.encoding !== 'base64' || !file.sha) throw new Error('笔记文件格式无法读取。');
    const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), char => char.charCodeAt(0));
    const notebook = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (notebook.format !== 1 || !Array.isArray(notebook.notes) ||
        notebook.notes.some(note => !note || !/^[\w-]{1,100}$/.test(note.id || '') ||
          !/^[0-9a-f]{14}$/.test(note.entryId || '') || !Number.isSafeInteger(note.version) ||
          typeof note.quote !== 'string' || typeof note.createdAt !== 'string' ||
          !Number.isFinite(Date.parse(note.createdAt))) ||
        new Set(notebook.notes.map(note => note.id)).size !== notebook.notes.length) {
      throw new Error('笔记文件校验失败，原文件已保留。');
    }
    return { notes: notebook.notes, sha: file.sha };
  }

  async function saveNotebook(active, { note, expectedVersion }) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const repo = await github(active.path, active.token, undefined,active.controller?.signal);
      if (!repo.private || repo.owner.id !== active.userId) throw new Error('请确认笔记仓库仍为私有。');
      const { notes, sha } = await readNotebook(active);
      const index = notes.findIndex(existing => existing.id === note.id);
      const previous = notes[index];
      if ((previous?.version || 0) !== (expectedVersion || 0)) {
        throw failure(409, '此笔记已在另一处编辑。');
      }
      if (session !== active) throw failure(401, '请重新登入。');
      const { conflict, dirty, ...clean } = note;
      safe(clean);
      const now = new Date().toISOString();
      const saved = { ...clean, author:active.userId===OWNER_ID?'Ivan':active.account.username, createdAt: previous?.createdAt || note.createdAt || now,
        updatedAt: now, version: (previous?.version || 0) + 1 };
      if (index === -1) notes.push(saved);
      else notes[index] = saved;
      const content = encode(JSON.stringify({ format: 1, notes }, null, 2) + '\n');
      if (content.length > 1_300_000) throw new Error('笔记仓库接近容量上限。本机草稿已保留。');
      try {
        await github(active.path + '/contents/notes.json', active.token, { message:'更新阅读笔记',content,...(sha?{sha}:{}) },active.controller?.signal);
        ensure(active);return saved;
      } catch (error) {
        if(![409,422].includes(error.status)||attempt===2)throw error;
      }
    }
  }

  async function request(path, data) {
    const active = session;
    if (!active || path !== 'api/notes') throw failure(401, '请先登入。');
    try {
      await checkRepo(active);const result=data===undefined?(await readNotebook(active)).notes:await saveNotebook(active,data);ensure(active);return result;
    } catch (error) {
      if (error.status === 401 && session === active) {
        change(null);
        if(active.oauth&&window.PlayGameMember)await window.PlayGameMember.logout();
      }
      throw error;
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    status.textContent = '正在连接 GitHub…';
    const before = generation;
    try {
      const verified = await verify(form.elements.username.value.trim(), form.elements.token.value.trim());
      if (generation !== before || !dialog.open) return;
      change(verified);
      dialog.close();
    } catch (error) {
      status.textContent = error.message || 'GitHub 暂时无法连接，请重试。';
    } finally {
      submit.disabled = false;
    }
  });
  form.querySelector('[data-account-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { form.elements.token.value = ''; generation++; });
  button.addEventListener('click', async () => {
    if(member)await window.LibraryAccount.ready.catch(()=>{});
    if (member && !session) { open(); return; }
    if(session){const active=session;window.LibraryReader?.persist?.();change(null);channel?.postMessage({type:'logout',id:String(active.userId)});if(active.oauth&&window.PlayGameMember){button.disabled=true;await window.PlayGameMember.logout().catch(()=>{});button.disabled=false;}}
    else open();
  });

  async function restore() {
    if(member&&window.PlayGameMember){
      const before=generation,profile=await window.PlayGameMember.account().catch(()=>null);
      if(before!==generation)return;
      if(profile){change({account:{id:'github-'+profile.id,githubId:String(profile.id),username:profile.username,role:'member',canReadPrivate:true},userId:profile.id,token:profile.token,path:'repos/'+encodeURIComponent(profile.username)+'/'+repository,oauth:true});return;}
    }
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (!stored) return;
      const before = generation;
      const verified = await verify(stored.username, stored.token);
      if (generation === before && !dialog.open) change(verified);
    } catch (error) {
      if (error.status === 401) change(null);
    }
  }

  // Each GitHub account writes only its own verified private repository. Current values
  // use Contents SHA compare-and-swap; immutable delta records preserve actual revisions.
  const recordId=/^[A-Za-z0-9_-]{1,100}$/;
  const domains=new Set(['research','memory','playback','notes']);
  const bytes=v=>new TextEncoder().encode(JSON.stringify(v));
  const canon=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const sha256=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canon(v)))),n=>n.toString(16).padStart(2,'0')).join('');
  const safe=(v,depth=0)=>{
    if(depth>20)throw failure(400,'记录层级过深。');
    if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number')return v;
    if(Array.isArray(v))return v.map(x=>safe(x,depth+1));
    if(typeof v!=='object')throw failure(400,'记录格式有误。');
    const out={};for(const [k,x] of Object.entries(v)){
      if(['constructor','prototype','__proto__'].includes(k)||/^(api[_-]?key|password|token|authorization|secret|credential)$/i.test(k))throw failure(400,'不可把密钥或登入凭据保存到研究记录。');
      if(!depth&&['accountId','role','version','createdAt','updatedAt','deleted','author'].includes(k))continue;
      out[k]=safe(x,depth+1);
    }return out;
  };
  const eq=(a,b)=>canon(a)===canon(b);
  const delta=(a,b)=>{
    if(eq(a,b))return ['same'];
    if(typeof a==='string'&&typeof b==='string'&&b.startsWith(a))return ['text',b.slice(a.length)];
    if(Array.isArray(a)&&Array.isArray(b)&&b.length>=a.length&&a.every((x,i)=>eq(x,b[i])))return ['append',b.slice(a.length)];
    if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){
      const changed={};for(const k of Object.keys(b))if(!eq(a[k],b[k]))changed[k]=Object.hasOwn(a,k)?delta(a[k],b[k]):['set',b[k]];
      return ['object',changed,Object.keys(a).filter(k=>!Object.hasOwn(b,k))];
    }return ['set',b];
  };
  function apply(a,d){
    if(d[0]==='same')return a;if(d[0]==='set')return d[1];if(d[0]==='text'&&typeof a==='string')return a+d[1];if(d[0]==='append'&&Array.isArray(a))return [...a,...d[1]];
    if(d[0]==='object'&&a&&typeof a==='object'&&!Array.isArray(a)){const out={...a};for(const k of [...Object.keys(d[1]),...d[2]])if(['__proto__','constructor','prototype'].includes(k))throw failure(400,'记录格式不安全。');for(const k of d[2])delete out[k];for(const [k,v]of Object.entries(d[1]))out[k]=apply(out[k],v);return out;}
    throw failure(409,'研究记录的版本历史无法核对。');
  }
  function ensure(active){if(session!==active||active.controller?.signal.aborted)throw failure(409,'页面的登入账号已变化，请重新登入。');}
  async function checkRepo(active){ensure(active);const repo=await github(active.path,active.token,undefined,active.controller.signal);ensure(active);if(!repo.private||repo.owner?.id!==active.userId||repo.archived||repo.disabled)throw failure(403,'个人笔记仓库必须保持私有、归当前账号所有且可写。');}
  function address(active,domain,id,leaf){
    if(!domains.has(domain)||!recordId.test(id||'')||(leaf&&!/^[a-f0-9]{64}$/.test(leaf)))throw failure(400,'记录标识无效。');
    return active.path+'/contents/librarian/'+(leaf?'history/'+domain+'/'+id+'/'+leaf+'.json':'records/'+domain+'/'+id+'.json');
  }
  async function getJSON(active,path){
    ensure(active);let item;try{item=await github(path,active.token,undefined,active.controller.signal);}catch(e){if(e.status===404)return {value:null,sha:null};throw e;}
    ensure(active);if(item.type!=='file'||item.encoding!=='base64'||typeof item.sha!=='string')throw failure(503,'私有研究记录格式有误，原文件未改动。');
    try{return {value:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(item.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))),sha:item.sha};}catch{throw failure(503,'私有研究记录无法读取，原文件未改动。');}
  }
  async function putJSON(active,path,value,prior){
    ensure(active);if(bytes(value).length>750000)throw failure(413,'单项记录过长，请分成多个研究线程；云端旧版已保留。');
    await github(path,active.token,{message:'同步个人资料馆记录',content:encode(JSON.stringify(value)),...(prior?{sha:prior}:{})},active.controller.signal);ensure(active);
  }
  function verifyRecord(value,id,domain){
    if(value===null)return null;
    if(value.format!==1||value.domain!==domain||value.id!==id||value.current?.id!==id||!Number.isSafeInteger(value.current.version)||!Array.isArray(value.versions)||value.current.version!==value.versions.length||value.versions.some(x=>!/^[a-f0-9]{64}$/.test(x)))throw failure(503,'研究记录版本格式有误。');
    return value;
  }
  async function storeSave(active,domain,payload,deleted=false){
    const input=deleted?{id:payload.id}:payload.record,id=input?.id,expected=payload.expectedVersion;
    if(!recordId.test(id||'')||!Number.isSafeInteger(expected)||expected<0)throw failure(400,'记录或版本无效。');
    const loc=address(active,domain,id),old=await getJSON(active,loc),prior=verifyRecord(old.value,id,domain),cur=prior?.current;
    if((cur?.version||0)!==expected)throw failure(409,'记录已在其他设备更新；请刷新后合并。');
    if(deleted&&!cur)throw failure(404,'找不到此记录。');
    const now=new Date().toISOString(),saved={...(deleted?safe(cur):safe(input)),id,version:expected+1,createdAt:cur?.createdAt||now,updatedAt:now,deleted};
    if(bytes(saved).length>550000)throw failure(413,'单项记录过长；云端旧版已保留。');
    const change={format:1,id,domain,version:saved.version,patch:(saved.version-1)%40===0?['set',saved]:delta(cur||null,saved),digest:await sha256(saved)},digest=await sha256(change),tail=address(active,domain,id,digest);
    await checkRepo(active);
    // Compare-and-create immutable version first, then advance the current pointer by SHA.
    try{await putJSON(active,tail,change,null);}catch(e){if(![409,422].includes(e.status))throw e;const existing=await getJSON(active,tail);if(!existing.value||await sha256(existing.value)!==digest)throw failure(409,'记录版本发生冲突。');}
    const next={format:1,id,domain,current:saved,versions:[...(prior?.versions||[]),digest]};
    try{await putJSON(active,loc,next,old.sha);}catch(e){if([409,422].includes(e.status))throw failure(409,'记录已在其他设备更新；本机内容仍可重试。');throw e;}
    return saved;
  }
  async function storeList(active,domain,payload){
    let files;try{files=await github(active.path+'/contents/librarian/records/'+domain,active.token,undefined,active.controller.signal);}catch(e){if(e.status===404)return {records:[],nextCursor:null};throw e;}
    if(!Array.isArray(files)||files.length>=1000)throw failure(507,'此分类的记录已达目录上限。');
    const ids=files.filter(f=>f.type==='file'&&f.name.endsWith('.json')&&recordId.test(f.name.slice(0,-5))).map(f=>f.name.slice(0,-5)).sort();
    const after=typeof payload.after==='string'?payload.after:'',limit=Math.max(1,Math.min(50,Number.isSafeInteger(payload.limit)?payload.limit:30)),selected=ids.filter(x=>x>after).slice(0,limit),records=[];
    for(const id of selected){const row=verifyRecord((await getJSON(active,address(active,domain,id))).value,id,domain);if(row&&(payload.includeDeleted||!row.current.deleted))records.push(row.current);}
    ensure(active);return {records,nextCursor:selected.length&&ids.some(x=>x>selected.at(-1))?selected.at(-1):null};
  }
  async function storeHistory(active,domain,payload){
    const id=payload.id,row=verifyRecord((await getJSON(active,address(active,domain,id))).value,id,domain);if(!row)throw failure(404,'找不到此记录。');
    const after=Number.isSafeInteger(payload.afterVersion)?Math.max(0,payload.afterVersion):0,limit=Math.max(1,Math.min(50,Number.isSafeInteger(payload.limit)?payload.limit:25));
    let v=null,history=[];const start=Math.max(0,Math.min(Math.floor(after/40)*40,Math.floor((row.versions.length-1)/40)*40));for(let i=start;i<row.versions.length;i++){
      const digest=row.versions[i],change=(await getJSON(active,address(active,domain,id,digest))).value;
      if(!change||change.format!==1||change.id!==id||change.domain!==domain||change.version!==i+1||await sha256(change)!==digest)throw failure(503,'研究记录的历史校验失败。');
      v=apply(v,change.patch);if(v?.id!==id||v.version!==i+1||await sha256(v)!==change.digest)throw failure(503,'研究历史不能完整重建。');
      if(i+1>after){history.push(v);if(history.length>=limit)break;}
    }
    const last=history.at(-1)?.version||after;return {record:row.current,history,nextVersion:last<row.current.version?last:null};
  }
  async function libraryRequest(action,payload={}){
    await window.LibraryAccount.ready;const active=session;
    if(action==='session.get')return active?{id:String(active.userId),username:active.account.username,role:'member',canReadPrivate:!!active.account.canReadPrivate,disclosure:'研究、记忆、播放进度和笔记同步到个人 GitHub 私有仓库；资料馆和其他账号不可读取。'}:null;
    if(!active)throw failure(401,'请先登入 GitHub。');
    const [domain,method,extra]=String(action).split('.');if(extra||!domains.has(domain)||!['list','history','save','delete'].includes(method))throw failure(404,'当前账户没有此接口。');
    if(payload.accountId!==undefined&&String(payload.accountId)!==String(active.userId))throw failure(403,'只能读取本人私有记录。');
    await checkRepo(active);let result;
    if(domain==='notes'){
      if(method==='list'){const {notes}=await readNotebook(active),after=payload.after||'',limit=Math.max(1,Math.min(50,payload.limit||30)),selected=notes.filter(n=>n.id>after&&(payload.includeDeleted||!n.deleted)).sort((a,b)=>a.id.localeCompare(b.id));result={records:selected.slice(0,limit),nextCursor:selected.length>limit?selected[limit-1].id:null};}
      else if(method==='history'){const note=(await readNotebook(active)).notes.find(n=>n.id===payload.id);if(!note)throw failure(404,'找不到此笔记。');result={record:note,history:[],nextVersion:null,coverage:'legacy-current-only'};}
      else if(method==='delete'){const note=(await readNotebook(active)).notes.find(n=>n.id===payload.id);if(!note)throw failure(404,'找不到此笔记。');result=await saveNotebook(active,{note:{...note,deleted:true},expectedVersion:payload.expectedVersion});}
      else result=await saveNotebook(active,{note:payload.record,expectedVersion:payload.expectedVersion});
    }else if(method==='list')result=await storeList(active,domain,payload);
    else if(method==='history')result=await storeHistory(active,domain,payload);
    else result=await storeSave(active,domain,payload,method==='delete');
    ensure(active);return result;
  }

  channel?.addEventListener('message',event=>{if(event.data?.type==='logout'&&String(session?.userId)===event.data.id)change(null);});
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='private-logout'&&session?.oauth)change(null);});
  window.addEventListener('pagehide',()=>session?.controller?.abort());
  window.addEventListener('pageshow',e=>{if(e.persisted&&session){session.controller=new AbortController();restore().catch(()=>change(null));}});
  window.LibraryAccount = {
    get current() { return session?.account || null; },
    open,
    require(message) { if (session) return true; open(message); return false; },
    onChange(action) { listeners.add(action); },
    request,
    ready: restore()
  };
  window.LibraryLibrarianStore={ready:window.LibraryAccount.ready,request:async(action,payload={})=>{const active=session;try{return await libraryRequest(action,payload);}catch(error){if(error.status===401&&session===active&&active){change(null);if(active.oauth)await window.PlayGameMember?.logout().catch(()=>{});}throw error;}},login:(message="请登入 GitHub 后同步个人记录。")=>open(message)};
})();
