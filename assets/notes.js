(()=>{'use strict';
const ROOT=new URL(document.querySelector('meta[name=site-root]')?.content||'./',location.href),ROWS=window.LIBRARY_DATA||[],BY=new Map(ROWS.map(r=>[r.id,r]));
const body=document.querySelector('#reading-body'),entryId=document.querySelector('[data-entry].reading-shell')?.dataset.entry||null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const timestamp=s=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(s));
function fold(value){
 value=String(value);let capacity=value.length+16,starts=new Uint32Array(capacity),ends=new Uint32Array(capacity),used=0,chunk='',chunks=[];
 const add=(part,start)=>{const f=part.normalize('NFKC').toLowerCase().replace(/\s/g,'');if(used+f.length>capacity){capacity=Math.max(capacity*2,used+f.length);const x=new Uint32Array(capacity),y=new Uint32Array(capacity);x.set(starts);y.set(ends);starts=x;ends=y;}chunk+=f;if(chunk.length>=4096){chunks.push(chunk);chunk='';}for(let i=0;i<f.length;i++){starts[used]=start;ends[used++]=start+part.length;}};
 if(typeof Intl.Segmenter==='function'){for(const {segment,index} of new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value))add(segment,index);}else{let i=0;for(const ch of value){add(ch,i);i+=ch.length;}}
 chunks.push(chunk);return{text:chunks.join(''),starts:starts.subarray(0,used),ends:ends.subarray(0,used)};
}
function locate(note,text,anchorRange=null,prepared=null){
 const a=prepared||fold(text),q=fold(note.quote||'').text;if(!q)return{mode:'unresolved'};const matches=[];let at=0;const pre=fold(note.prefix||'').text.slice(-64),post=fold(note.suffix||'').text.slice(0,64);
 while((at=a.text.indexOf(q,at))>=0){let start=a.starts[at],end=a.ends[at+q.length-1];const lead=(note.quote||'').match(/^\s*/)[0],tail=(note.quote||'').match(/\s*$/)[0];if(lead&&text.slice(Math.max(0,start-lead.length),start)===lead)start-=lead.length;if(tail&&text.slice(end,end+tail.length)===tail)end+=tail.length;let score=0;const before=a.text.slice(Math.max(0,at-64),at),after=a.text.slice(at+q.length,at+q.length+64);for(let n=1;n<=pre.length;n++)if(before.endsWith(pre.slice(-n)))score++;for(let n=1;n<=post.length;n++)if(after.startsWith(post.slice(0,n)))score++;if(anchorRange&&start>=anchorRange.start&&end<=anchorRange.end)score+=200;score-=Math.abs(start-(note.start||0))/Math.max(1000,text.length);matches.push({start,end,score,mode:text.slice(start,end)===note.quote?'exact':'normalized'});at+=Math.max(1,q.length);}
 if(matches.length){matches.sort((x,y)=>y.score-x.score);if(matches.length>1&&matches[0].score-matches[1].score<2)return anchorRange?{...anchorRange,mode:'paragraph'}:{mode:'unresolved'};if(anchorRange&&!(matches[0].start>=anchorRange.start&&matches[0].end<=anchorRange.end)&&matches[0].score<8)return{...anchorRange,mode:'paragraph'};return matches[0];}
 if(anchorRange)return{...anchorRange,mode:'paragraph'};
 return{mode:'unresolved'};
}
function noteAnchor(doc,id,language){let node=id?doc.getElementById(id):null;if(node?.classList.contains('anchor-alias'))node=node.parentElement;if(language==='zh'&&node?.classList.contains('source-continuation')&&!node.id.endsWith('--zh'))node=doc.getElementById(node.id+'--zh')||node;return node;}
function anchorTextScope(root,anchor,wholeSection=false){
 if(!anchor||!root.contains(anchor))return()=>false;
 if(!wholeSection)return node=>anchor.contains(node);
 const depth=node=>Number(node.getAttribute('aria-level')||node.tagName.match(/^H([1-6])$/)?.[1]||2),level=depth(anchor);
 const next=[...root.querySelectorAll('[data-heading]')].find(node=>node!==anchor&&!anchor.contains(node)&&(anchor.compareDocumentPosition(node)&4)&&depth(node)<=level);
 const range=root.ownerDocument.createRange();range.setStartBefore(anchor);if(next)range.setEndBefore(next);else range.setEnd(root,root.childNodes.length);
 const contains=node=>range.intersectsNode(node);contains.range=range;return contains;
}
const account=window.LibraryAccount;
const localEdition=document.querySelector('meta[name="archive-reading"]')?.content==='local';
let noteStore=null;
function makeStore(userId=''){
 const suffix=userId?':account:'+userId:'',backupKey='markdang-note-backup'+suffix,memory=new Map();
 try{for(const n of JSON.parse(localStorage.getItem(backupKey)||'[]'))memory.set(n.id,n);}catch{}
 const dbPromise=new Promise(resolve=>{try{const r=indexedDB.open('markdang-library-notes'+suffix,1);r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains('notes')){const store=db.createObjectStore('notes',{keyPath:'id'});store.createIndex('entryId','entryId');}};r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);r.onblocked=()=>resolve(null);}catch{resolve(null);}});
 return {memory,dbPromise,backupKey};
}
if(!account||localEdition)noteStore=makeStore();
async function dbRead(store=noteStore){
 if(!store)return [];
 const {memory,dbPromise}=store,db=await dbPromise;
 if(db)try{
  const rows=await new Promise((resolve,reject)=>{const r=db.transaction('notes').objectStore('notes').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  for(const n of rows){const own=memory.get(n.id);if(!own||(!own.dirty&&(n.version||0)>=(own.version||0)))memory.set(n.id,n);}
 }catch{}
 return [...memory.values()];
}
async function dbPut(note,store=noteStore){
 if(!store)return false;
 const {memory,dbPromise,backupKey}=store;memory.set(note.id,note);
 const db=await dbPromise;let durable=false;
 if(db)try{await new Promise((resolve,reject)=>{const tx=db.transaction('notes','readwrite');tx.objectStore('notes').put(note);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});durable=true;}catch{}
 try{localStorage.setItem(backupKey,JSON.stringify([...memory.values()]));durable=true;}catch{}
 return durable;
}
const requireAccount=()=>localEdition||!account||account.require('登入后即可保存和查看自己的笔记。');
let notes=[],placements=new Map(),selection=null,editing=null,relink=null,scope=entryId?'page':'all',syncText='';
const panel=document.createElement('aside');panel.className='notes-panel';panel.hidden=true;panel.setAttribute('aria-label','本页笔记');panel.innerHTML='<div class="notes-panel-head"><h2>高亮批注</h2><button data-note-close aria-label="关闭笔记">×</button></div><div class="notes-editor" hidden><blockquote></blockquote><textarea aria-label="批注内容" placeholder="补充批注（可留空）…"></textarea><div class="note-color-choices"><button data-note-color="yellow" aria-label="黄色高亮"></button><button data-note-color="blue" aria-label="蓝色高亮"></button><button data-note-color="rose" aria-label="粉色高亮"></button></div><div class="note-editor-actions"><button data-note-save>保存</button><button data-note-cancel>取消</button></div></div><div class="notes-list"></div><output class="notes-sync" aria-live="polite"></output>';document.body.append(panel);
const editor=panel.querySelector('.notes-editor'),input=editor.querySelector('textarea'),list=panel.querySelector('.notes-list'),status=panel.querySelector('output');let color='yellow';
const toolbar=document.createElement('div');toolbar.className='selection-notes-tools';toolbar.hidden=true;toolbar.innerHTML='<button data-note-annotate>高亮批注</button><button data-note-link hidden>关联到此处</button>';document.body.append(toolbar);toolbar.addEventListener('pointerdown',e=>e.preventDefault());
function panelLayout(change){if(window.LibraryReader?.preserveLayout)window.LibraryReader.preserveLayout(change);else change();}
function openPanel(){if(!requireAccount())return;if(!entryId&&!editing){location.href=new URL('notes/',ROOT).href;return;}if(panel.hidden)panelLayout(()=>{panel.hidden=false;document.body.classList.add('notes-open');});renderList();}
function clearRelink(){relink=null;toolbar.querySelector('[data-note-link]').hidden=true;}
function closePanel(){if(!panel.hidden)panelLayout(()=>{panel.hidden=true;document.body.classList.remove('notes-open');});clearRelink();}
function renderList(){if(relink&&!notes.some(n=>n.id===relink&&!n.deleted&&n.entryId===entryId))clearRelink();const shown=notes.filter(n=>!n.deleted&&n.entryId===(entryId||editing?.entryId));list.innerHTML=shown.length?shown.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(n=>{const p=placements.get(n.id);return `<article class="note-card" data-note-card="${esc(n.id)}"><button class="note-entry-link" data-note-jump="${esc(n.id)}">${esc(BY.get(n.entryId)?.chinese||BY.get(n.entryId)?.original||n.entryTitle||'原条目笔记')}</button><button class="note-quote note-unified-passage" data-note-jump="${esc(n.id)}" aria-label="跳转到高亮位置">${esc(n.quote)}</button>${n.body?.trim()?`<strong>${esc(n.author||account?.current?.username||"我")}:</strong><p>${esc(n.body).replace(/\n/g,'<br>')}</p>`:''}<time>${esc(timestamp(n.createdAt))}</time>${n.entryId===entryId&&p?.mode==='unresolved'?'<span class="note-position-state">原文位置待重新关联 · 笔记已保留</span>':n.entryId===entryId&&p?.mode==='paragraph'?'<span class="note-position-state">已定位到原段落 · 摘录文字有变化</span>':n.entryId===entryId&&p?.mode==='section'?'<span class="note-position-state">已定位到相应章节 · 原摘录已保留</span>':''}<div class="note-actions">${n.deleted?`<button data-note-restore="${esc(n.id)}">还原</button>`:`<button data-note-edit="${esc(n.id)}">编辑</button><button data-note-relink="${esc(n.id)}">重新关联</button><button data-note-delete="${esc(n.id)}">移到废纸篓</button>`}${n.conflict?`<button data-note-copy="${esc(n.id)}">另存副本</button>`:''}</div></article>`;}).join(''):'<p class="notes-empty">暂无笔记</p>';status.textContent=syncText;panel.querySelectorAll('[data-note-scope]').forEach(b=>{b.hidden=b.dataset.noteScope==='page'&&!entryId;b.setAttribute('aria-pressed',String(scope===b.dataset.noteScope));});}

const allNotesPage=document.querySelector('.all-notes-page'),allNotesResults=document.querySelector('#all-notes-results');
let globalNoteScope='all',globalNoteFilter='',globalRender=0;
const contextCache=new Map();
function noteActions(n){return `<div class="note-actions">${n.deleted?`<button data-note-restore="${esc(n.id)}">还原</button>`:`<button data-note-edit="${esc(n.id)}">编辑</button><button data-note-jump="${esc(n.id)}">查看原文</button><button data-note-delete="${esc(n.id)}">移到废纸篓</button>`}${n.conflict?`<button data-note-copy="${esc(n.id)}">另存副本</button>`:''}</div>`;}
function quoteHTML(n,context=null){
 const text=(typeof context==='object'?context?.text:context)||String(n.prefix||'')+n.quote+String(n.suffix||''),found=locate(n,text);
 if(!['exact','normalized'].includes(found.mode))return `<mark class="note-${esc(n.color||'yellow')}">${esc(n.quote)}</mark>`;
 const start=context?.paragraph?0:Math.max(0,found.start-100),end=context?.paragraph?text.length:Math.min(text.length,found.end+150);
 return (start?'…':'')+esc(text.slice(start,found.start))+`<mark class="note-${esc(n.color||'yellow')}">${esc(text.slice(found.start,found.end))}</mark>`+esc(text.slice(found.end,end))+(end<text.length?'…':'');
}
async function originalContext(n){
 const row=BY.get(n.entryId);if(!row?.url)return null;
 if(!contextCache.has(n.entryId))contextCache.set(n.entryId,fetch(new URL(row.url,ROOT)).then(r=>{if(!r.ok)throw Error('source');return r.text();}).then(html=>new DOMParser().parseFromString(html,'text/html')).catch(()=>null));
 const doc=await contextCache.get(n.entryId);if(!doc)return null;
 const anchor=noteAnchor(doc,n.anchorId,n.language),root=doc.querySelector('#reading-body');if(!root)return null;
 const scope=anchorTextScope(root,anchor,doc.getElementById(n.anchorId)?.dataset.aliasScope==='section');
 let clone;
 if(scope.range){clone=doc.createElement('div');clone.append(scope.range.cloneContents());}else clone=(anchor||root).cloneNode(true);
 clone.querySelectorAll('script,style,button,.katex-html').forEach(x=>x.remove());
 if(n.language==='zh')clone.querySelectorAll('.original,.heading-original').forEach(x=>x.remove());
 if(n.language==='original')clone.querySelectorAll('.translation,.heading-chinese').forEach(x=>x.remove());
 let text='',parts=[],node;const walk=doc.createTreeWalker(clone,NodeFilter.SHOW_TEXT);
 while(node=walk.nextNode()){parts.push({node,start:text.length,end:text.length+node.length});text+=node.nodeValue;}
 const found=locate(n,text,anchor?{start:0,end:text.length}:null);
 if(!['exact','normalized'].includes(found.mode))return {text:String(n.prefix||'')+n.quote+String(n.suffix||''),paragraph:false};
 const start=parts.find(p=>p.start<=found.start&&p.end>found.start),end=parts.find(p=>p.start<found.end&&p.end>=found.end),paragraph=start?.node.parentElement.closest('p,li,blockquote,figcaption,td,th,pre');
 return paragraph&&end&&paragraph.contains(end.node)?{text:paragraph.textContent.trim(),paragraph:true}:{text,paragraph:false};
}
function renderGlobal(){
 if(!allNotesResults)return;
 const token=++globalRender,opened=new Map([...allNotesResults.querySelectorAll('details')].map(d=>[d.dataset.noteEntry,d.open]));
 const q=globalNoteFilter.trim().toLocaleLowerCase(),shown=notes.filter(n=>(globalNoteScope==='trash'?n.deleted:!n.deleted)&&(!q||[n.quote,n.body,n.entryTitle,BY.get(n.entryId)?.original,BY.get(n.entryId)?.chinese].join(' ').toLocaleLowerCase().includes(q)));
 const groups=new Map();for(const n of shown.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))){if(!groups.has(n.entryId))groups.set(n.entryId,[]);groups.get(n.entryId).push(n);}
 allNotesPage.querySelector('[data-all-notes-count]').textContent=shown.length+'条';
 allNotesResults.innerHTML=[...groups].map(([id,items])=>{const row=BY.get(id),name=row?([row.original,row.chinese].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(' ')||row.title):items[0].entryTitle||'原条目笔记';return `<details class="search-result-group notebook-group" data-note-entry="${esc(id)}" ${opened.get(id)===false?'':'open'}><summary><span class="search-disclosure" aria-hidden="true">▸</span>${row?.cover?`<img class="search-result-image" src="${new URL(row.displayCover||row.cover,ROOT).href}" alt="" loading="lazy" width="88" height="88">`:''}<span class="search-result-heading"><span class="search-result-title">${esc(name)}</span></span><span class="search-match-count">${items.length}条</span></summary><div class="notebook-notes">${items.map(n=>`<article class="notebook-note" data-global-note="${esc(n.id)}"><button class="notebook-passage" data-note-jump="${esc(n.id)}">${quoteHTML(n)}</button>${n.body?.trim()?`<div class="notebook-comment"><strong>${esc(n.author||account?.current?.username||"我")}:</strong><p>${esc(n.body).replace(/\n/g,'<br>')}</p></div>`:''}<time>${esc(timestamp(n.createdAt))}</time>${noteActions(n)}</article>`).join('')}</div></details>`;}).join('')||'<p class="notes-empty">'+(q?'没有找到笔记':globalNoteScope==='trash'?'废纸篓为空':'暂无笔记')+'</p>';
 allNotesPage.querySelector('.notes-global-sync').textContent=syncText;
 for(const n of shown)originalContext(n).then(text=>{if(token!==globalRender||!text)return;const button=allNotesResults.querySelector(`[data-global-note="${CSS.escape(n.id)}"] .notebook-passage`);if(button)button.innerHTML=quoteHTML(n,text);});
}
allNotesPage?.querySelector('[data-notes-filter]')?.addEventListener('input',e=>{globalNoteFilter=e.target.value;renderGlobal();});
allNotesPage?.querySelectorAll('[data-all-note-scope]').forEach(b=>b.addEventListener('click',()=>{globalNoteScope=b.dataset.allNoteScope;allNotesPage.querySelectorAll('[data-all-note-scope]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderGlobal();}));
async function refresh(store=noteStore){
 const items=await dbRead(store);if(store!==noteStore)return;
 notes=items;applyNotes();renderList();renderGlobal();
}
async function noteRequest(value){
 if(account&&(!localEdition||account.current))return account.request('api/notes',value);
 const response=await fetch(new URL('api/notes',ROOT),value===undefined?undefined:{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)
 });
 if(!response.ok)throw Object.assign(new Error('本机笔记服务暂时不可用。'),{status:response.status});
 return response.json();
}
const syncQueues=new WeakMap();
function sync(note,store=noteStore){
 if(!store||store!==noteStore)return Promise.resolve(false);
 let queue=syncQueues.get(store);if(!queue)syncQueues.set(store,queue=new Map());
 const task=(queue.get(note.id)||Promise.resolve()).catch(()=>{}).then(()=>syncLatest(note.id,store));queue.set(note.id,task);
 return task.finally(()=>{if(queue.get(note.id)===task)queue.delete(note.id);});
}
async function syncLatest(id,store){
 if(store!==noteStore)return false;const note=store.memory.get(id);if(!note)return false;if(!note.dirty)return true;
 try{
  const value=await noteRequest({note,expectedVersion:note.version||null,delete:!!note.deleted}),current=store.memory.get(id);
  if(current===note)await dbPut({...value,dirty:false},store);
  else if(current?.dirty)await dbPut({...current,version:Math.max(current.version||0,value.version||0),createdAt:value.createdAt||current.createdAt},store);
  if(store===noteStore){syncText=account?.current?'已保存到当前账户':'已保存在本机';await refresh(store);}return true;
 }catch(error){
  if(error.status===409){const latest=store.memory.get(id)||note;await dbPut({...latest,conflict:true},store);if(store===noteStore){syncText='此笔记有另一版本，当前草稿已保留，可另存副本。';await refresh(store);}}
  else if(store===noteStore){syncText=account?'同步暂时中断，重新连接后重试。':'本机同步暂时中断。';renderList();}return false;
 }
}
async function save(value){
 if(!requireAccount())return false;
 if(value.deleted&&value.id===relink)clearRelink();
 const store=noteStore,previous=store?.memory.get(value.id),note={...value,version:previous?.version??value.version??0,createdAt:previous?.createdAt||value.createdAt,author:account?.current?.canReadPrivate?'Ivan':account?.current?.username||'Ivan',updatedAt:new Date().toISOString(),dirty:true};
 const local=await dbPut(note,store);await refresh(store);
 const server=await sync(note,store);
 if(!local&&!server&&store===noteStore){
  openPanel();status.textContent='保存未成功，编辑内容仍保留在此页。';return false;
 }
 return true;
}
async function pull(store=noteStore){
 if(!store||store!==noteStore)return;
 try{
  const remote=await noteRequest(),local=await dbRead(store),by=new Map(local.map(n=>[n.id,n]));
  if(store!==noteStore)return;
  for(const n of remote){const own=by.get(n.id);if(!own?.dirty&&(!own||(n.version||0)>(own.version||0)))await dbPut({...n,dirty:false},store);}
  for(const draft of local.filter(n=>n.dirty&&!n.conflict))await sync(draft,store);
  await refresh(store);
 }catch{}
}
function textIndex(language='both',root=body,accept=null){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),parts=[];let node,text='';while(node=walker.nextNode()){const parent=node.parentElement;if(parent.closest('script,style,button,.katex-html'))continue;if(language==='zh'&&parent.closest('.original,.heading-original')&&!parent.closest('pre'))continue;if(language==='original'&&parent.closest('.translation,.heading-chinese'))continue;if(accept&&!accept(node))continue;parts.push({node,start:text.length,end:text.length+node.nodeValue.length});text+=node.nodeValue;}return{text,parts};}
function applyNotes(){
 if(!body)return;const old=[...body.querySelectorAll('mark[data-user-note]')],parents=new Set(old.map(m=>m.parentNode));old.forEach(m=>m.replaceWith(...m.childNodes));parents.forEach(p=>p?.normalize());placements.clear();
 const ownNotes=notes.filter(n=>!n.deleted&&n.entryId===entryId);if(!ownNotes.length)return;
 const local=new WeakMap(),global=new Map(),ranges=new Map();
 const localIndex=(root,lang)=>{let map=local.get(root);if(!map)local.set(root,map=new Map());if(!map.has(lang))map.set(lang,textIndex(lang,root));return map.get(lang);};
 const globalIndex=lang=>{if(!global.has(lang))global.set(lang,textIndex(lang));return global.get(lang);};
 for(const note of ownNotes){
  const lang=note.language||'both',anchor=noteAnchor(document,note.anchorId,lang);let index,found;
  if(anchor&&body.contains(anchor)&&anchor!==body&&document.getElementById(note.anchorId)?.dataset.aliasScope!=='section'&&(!note.endAnchorId||note.endAnchorId===note.anchorId)){
   index=localIndex(anchor,lang);found=locate({...note,start:note.anchorStart||0},index.text,{start:0,end:index.text.length});
  }
  const endAnchor=note.endAnchorId&&note.endAnchorId!==note.anchorId?noteAnchor(document,note.endAnchorId,lang):null;
  if(!found&&anchor&&endAnchor&&body.contains(anchor)&&body.contains(endAnchor)&&(anchor.compareDocumentPosition(endAnchor)&4)){
   const span=document.createRange();span.setStartBefore(anchor);span.setEndAfter(endAnchor);index=textIndex(lang,body,node=>span.intersectsNode(node));found=locate({...note,start:note.anchorStart||0},index.text,{start:0,end:index.text.length});
  }
  if(!found||(!['exact','normalized'].includes(found.mode)&&(note.endAnchorId&&note.endAnchorId!==note.anchorId||note.quote.length>(index?.text.length||0)))){
   index=globalIndex(lang);const inScope=anchorTextScope(body,anchor,document.getElementById(note.anchorId)?.dataset.aliasScope==='section'),parts=index.parts.filter(p=>inScope(p.node));
   const span=parts.length?{start:parts[0].start,end:parts.at(-1).end}:null;index.folded||=fold(index.text);found=locate(note,index.text,span,index.folded);
  }
  if(found.mode==='paragraph'&&document.getElementById(note.anchorId)?.dataset.aliasScope==='section')found={...found,mode:'section'};placements.set(note.id,found);
  if(!['exact','normalized'].includes(found.mode))continue;
  for(const part of index.parts){if(part.start>=found.end||part.end<=found.start)continue;if(!ranges.has(part.node))ranges.set(part.node,[]);ranges.get(part.node).push({start:Math.max(0,found.start-part.start),end:Math.min(part.end-part.start,found.end-part.start),note});}
 }
 for(const [node,hits] of ranges){const value=node.nodeValue,points=new Set([0,value.length]);for(const h of hits){points.add(h.start);points.add(h.end);}const cuts=[...points].sort((a,b)=>a-b),fragment=document.createDocumentFragment();for(let j=0;j<cuts.length-1;j++){const a=cuts[j],b=cuts[j+1],cover=hits.filter(h=>h.start<b&&h.end>a);if(cover.length){const mark=document.createElement('mark');mark.dataset.userNote=cover.map(x=>x.note.id).join(',');mark.className='user-note-highlight note-'+(cover[0].note.color||'yellow');mark.textContent=value.slice(a,b);fragment.append(mark);}else fragment.append(document.createTextNode(value.slice(a,b)));}node.replaceWith(fragment);}
}
function capture(){
 if(!body)return;const sel=getSelection();if(!sel||sel.isCollapsed||!sel.rangeCount){selection=null;toolbar.hidden=true;return;}const range=sel.getRangeAt(0);if(!body.contains(range.commonAncestorContainer)){toolbar.hidden=true;return;}
 const nearest=node=>{let el=node.nodeType===1?node:node.parentElement;return el?.closest('[id]')||body;};
 const anchor=nearest(range.startContainer),endAnchor=nearest(range.endContainer),startLayer=range.startContainer.parentElement.closest('.translation,.heading-chinese,.original,.heading-original'),endLayer=range.endContainer.parentElement.closest('.translation,.heading-chinese,.original,.heading-original');
 const langOf=e=>e?.matches('.translation,.heading-chinese')?'zh':e?'original':null;const language=langOf(startLayer)&&langOf(startLayer)===langOf(endLayer)?langOf(startLayer):(document.documentElement.dataset.language||'both');
 const index=textIndex(language,anchor),selected=[];for(const p of index.parts){if(!range.intersectsNode(p.node))continue;const a=p.node===range.startContainer?range.startOffset:0,b=p.node===range.endContainer?range.endOffset:p.node.length;if(b>a)selected.push({part:p,a,b});}if(!selected.length){toolbar.hidden=true;return;}
 const start=selected[0].part.start+selected[0].a,localEnd=selected.at(-1).part.start+selected.at(-1).b,endIndex=endAnchor===anchor?index:textIndex(language,endAnchor);
 let end=localEnd;if(endAnchor!==anchor){const p=endIndex.parts.find(p=>p.node===range.endContainer);if(p)end=p.start+range.endOffset;}
 let quote;if(endAnchor===anchor)quote=index.text.slice(start,localEnd);else{const excerpt=document.createElement('div');excerpt.append(range.cloneContents());quote=textIndex(language,excerpt).text;}if(!quote.trim()){toolbar.hidden=true;return;}
 selection={quote,start,end,anchorStart:start,anchorEnd:end,positionBasis:'anchor-v1',endAnchorId:endAnchor.id,prefix:index.text.slice(Math.max(0,start-80),start),suffix:endIndex.text.slice(end,end+80),anchorId:anchor.id,language,sourceHash:BY.get(entryId)?.contentHash||'',entryId,entryTitle:BY.get(entryId)?.title||document.title};
 if(relink&&!notes.some(n=>n.id===relink&&!n.deleted&&n.entryId===entryId))clearRelink();toolbar.querySelector('[data-note-link]').hidden=!relink;
 const rect=range.getBoundingClientRect();toolbar.hidden=false;const width=toolbar.getBoundingClientRect().width||170;toolbar.style.left=Math.max(10,Math.min(innerWidth-width-10,rect.left))+'px';toolbar.style.top=Math.max(10,rect.top-45)+'px';
}
function newNote(){const now=new Date().toISOString();return{...selection,id:crypto.randomUUID(),author:account?.current?.canReadPrivate?'Ivan':account?.current?.username||'Ivan',body:'',color,createdAt:now,updatedAt:now,version:0,deleted:false};}
function edit(note){if(!requireAccount())return;clearRelink();editing=note;openPanel();editor.hidden=false;editor.querySelector('blockquote').textContent=note.quote;input.value=note.body||'';color=note.color||'yellow';input.focus({preventScroll:true});}
toolbar.querySelector('[data-note-annotate]').addEventListener('click',async()=>{
 if(!selection||!requireAccount())return;
 const note=newNote();selection=null;toolbar.hidden=true;getSelection()?.removeAllRanges();
 // One identity represents the highlighted passage and its optional comment.
 // Keep the highlight immediately, including when the comment editor is closed.
 notes.push(note);applyNotes();edit(note);await save(note);
});
toolbar.querySelector('[data-note-link]').addEventListener('click',()=>{const old=notes.find(n=>n.id===relink&&!n.deleted);if(old&&selection){const next={...old,...selection,userRelink:true};clearRelink();selection=null;toolbar.hidden=true;getSelection()?.removeAllRanges();save(next);}else clearRelink();});
panel.querySelector('[data-note-save]').addEventListener('click',async()=>{if(editing){const ok=await save({...editing,body:input.value,color});if(ok){editing=null;editor.hidden=true;}}});panel.querySelector('[data-note-cancel]').addEventListener('click',()=>{editing=null;editor.hidden=true;clearRelink();});
panel.querySelector('[data-note-close]').addEventListener('click',closePanel);panel.querySelectorAll('[data-note-color]').forEach(b=>b.addEventListener('click',()=>{color=b.dataset.noteColor;panel.querySelectorAll('[data-note-color]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));}));panel.querySelectorAll('[data-note-scope]').forEach(b=>b.addEventListener('click',()=>{scope=b.dataset.noteScope;renderList();}));
document.querySelector('[data-note-backup]')?.addEventListener('click',async()=>{if(!requireAccount())return;const blob=new Blob([JSON.stringify({format:'markdang-notes-v1',exportedAt:new Date().toISOString(),notes:await dbRead()},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='玩／游戏资料馆-笔记备份.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);});
const importFile=document.querySelector('[data-note-file]');
document.querySelector('[data-note-import]')?.addEventListener('click',()=>{if(requireAccount())importFile.click();});
importFile?.addEventListener('change',async()=>{
 const file=importFile.files?.[0];importFile.value='';
 if(!file||!requireAccount())return;
 const store=noteStore;
 try{
  if(file.size>16_000_000)throw new Error('这份备份文件过大。');
  const value=JSON.parse(await file.text());
  if(value.format!=='markdang-notes-v1'||!Array.isArray(value.notes))throw new Error('请选择资料馆的笔记备份。');
  if(store!==noteStore)return;
  const ids=new Set((await dbRead(store)).map(n=>n.id));let added=0;
  for(const n of value.notes){
   if(store!==noteStore)return;
   if(!n||typeof n.quote!=='string'||!n.quote.trim()||!/^\w[\w-]{0,99}$/.test(n.id||'')||!/^[0-9a-f]{14}$/.test(n.entryId||'')||ids.has(n.id))continue;
   if(typeof n.body!=='string'||n.body.length>40000||n.quote.length>24000)continue;
   const created=typeof n.createdAt==='string'&&Number.isFinite(Date.parse(n.createdAt))?new Date(n.createdAt).toISOString():new Date().toISOString();
   if(await save({...n,createdAt:created,version:0,conflict:false})){ids.add(n.id);added++;}
  }
  if(store===noteStore){syncText='已导入 '+added+' 条笔记，现有版本已保留。';renderList();}
 }catch(error){if(store===noteStore)status.textContent=error.message;}
});
function noteAction(e){const b=e.target.closest('[data-note-edit],[data-note-delete],[data-note-jump],[data-note-relink],[data-note-copy],[data-note-restore]');if(!b)return;const id=b.dataset.noteEdit||b.dataset.noteDelete||b.dataset.noteJump||b.dataset.noteRelink||b.dataset.noteCopy||b.dataset.noteRestore,n=notes.find(n=>n.id===id);if(!n)return;if(b.dataset.noteCopy){save({...n,id:crypto.randomUUID(),version:0,conflict:false});}else if(b.dataset.noteEdit)edit(n);else if(b.dataset.noteDelete)save({...n,deleted:true});else if(b.dataset.noteRestore)save({...n,deleted:false});else if(b.dataset.noteRelink){if(!entryId){status.textContent='打开要关联的条目后，在全部笔记中选择“重新关联”。';return;}relink=n.id;selection=null;toolbar.hidden=true;getSelection()?.removeAllRanges();status.textContent='请在正文中选择新位置，再点“关联到此处”。';}else jump(n);}
panel.addEventListener('click',noteAction);
document.querySelector('#all-notes-results')?.addEventListener('click',noteAction);
function jump(n){
 if(n.entryId!==entryId){const row=BY.get(n.entryId);if(row)location.href=new URL(row.url+'?note='+encodeURIComponent(n.id),ROOT).href;return;}
 if(n.deleted)return;clearRelink();openPanel();
 requestAnimationFrame(()=>requestAnimationFrame(()=>{let marks=[...body.querySelectorAll('mark[data-user-note]')].filter(m=>m.dataset.userNote.split(',').includes(n.id));if(!marks.length){applyNotes();marks=[...body.querySelectorAll('mark[data-user-note]')].filter(m=>m.dataset.userNote.split(',').includes(n.id));}
  const visible=marks.find(m=>m.getClientRects().length);let target=visible||marks[0]||noteAnchor(document,n.anchorId,n.language);if(!target)return;
  if(!visible&&marks.length){document.querySelectorAll('.language-switch button[data-lang-layer][aria-checked="false"]').forEach(btn=>btn.click());}
  const reveal=()=>{if(window.LibraryReader?.reveal)window.LibraryReader.reveal(target);else{for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;target.scrollIntoView({behavior:'smooth',block:'center'});}};requestAnimationFrame(reveal);
  panel.querySelectorAll('.note-card').forEach(card=>card.classList.toggle('is-current',card.dataset.noteCard===n.id));
 }));
}
document.addEventListener('click',e=>{const trigger=e.target.closest('[data-open-notes]');if(trigger){if(trigger.hasAttribute('data-note-global')){if(requireAccount())location.href=new URL('notes/',ROOT).href;}else openPanel();}const mark=e.target.closest('mark[data-user-note]');if(mark){e.preventDefault();const n=notes.find(n=>!n.deleted&&n.id===mark.dataset.userNote.split(',')[0]);if(n)jump(n);}});
let captureFrame=0;function scheduleCapture(){if(captureFrame)return;captureFrame=requestAnimationFrame(()=>{captureFrame=0;capture();});}document.addEventListener('pointerup',e=>{if(!e.target.closest('.notes-panel,.selection-notes-tools,button,input,textarea'))capture();});document.addEventListener('keyup',scheduleCapture);document.addEventListener('selectionchange',scheduleCapture);document.addEventListener('keydown',e=>{if(e.key!=='Escape'||e.defaultPrevented)return;if(document.querySelector('dialog[open]'))return;if(!toolbar.hidden||relink){e.preventDefault();clearRelink();toolbar.hidden=true;return;}if(!editor.hidden){e.preventDefault();editing=null;editor.hidden=true;clearRelink();return;}if(!panel.hidden){e.preventDefault();closePanel();}});addEventListener('scroll',()=>{toolbar.hidden=true;},{passive:true});addEventListener('online',()=>pull());document.addEventListener('visibilitychange',()=>{if(account?.current&&!document.hidden)pull();});
window.LibraryNotes={locate,fold,all:async()=>{await ready;await accountLoad;return(await dbRead()).filter(n=>!n.deleted);},open:openPanel,placements:()=>placements};
function switchAccount(user){
 noteStore=user?makeStore(user.id):localEdition?makeStore():null;notes=[];editing=null;selection=null;relink=null;syncText='';
 input.value='';editor.hidden=true;toolbar.hidden=true;closePanel();applyNotes();renderList();renderGlobal();
 if(noteStore){const store=noteStore;return refresh(store).then(()=>pull(store));}
 return Promise.resolve();
}
let accountLoad=Promise.resolve();
if(account){
 account.onChange(user=>{accountLoad=switchAccount(user);});
 if(account.current)accountLoad=switchAccount(account.current);
}
const ready=(account?account.ready.then(()=>localEdition&&!account.current?switchAccount(null):accountLoad):refresh().then(()=>pull())).then(()=>{
 const target=new URLSearchParams(location.search).get('note');
 if(target){const n=notes.find(n=>n.id===target);if(n)setTimeout(()=>jump(n),250);}
}).catch(()=>{status.textContent='浏览器笔记存储暂时不可用。';});
})();
