(() => {
 'use strict';
 const key='play-game-archive:return-to-reading:v1',retryKey='play-game-archive:private-reading-retry';
 const edition=document.querySelector('meta[name="archive-reading"]')?.content;
 const valid=value=>{try{const u=new URL(value,location.origin);return u.origin===location.origin&&!u.pathname.startsWith('/__access/')?u:null;}catch{return null;}};
 function login({action='',anchor='',message=''}={}){
  const url=valid(location.href);if(!url)return;
  const state={version:1,url:url.href,y:scrollY,place:window.LibraryReader?.capture?.()||null,action,anchor,date:Date.now()};
  try{sessionStorage.setItem(key,JSON.stringify(state));}catch{}
  const next=new URL('/__access/login.html',location.origin);next.searchParams.set('return',url.pathname+url.search+url.hash);
  location.assign(next);
 }
 const preview=!!document.querySelector('[data-reading-gate]');
 document.addEventListener('click',event=>{
  const trigger=event.target.closest?.('[data-login-reading],[data-open-notes],[data-export],a[data-toc]');
  if(!trigger)return;
  const active=window.LibraryAccount?.current;
  const needsFull=preview&&(trigger.matches('[data-login-reading]')||(trigger.matches('a[data-toc]')&&!document.getElementById(trigger.dataset.toc)));
  if(active){if(needsFull){event.preventDefault();event.stopImmediatePropagation();if(active.canReadPrivate){try{sessionStorage.removeItem(retryKey);}catch{}location.reload();}else login({anchor:trigger.dataset.toc||trigger.closest('[data-reading-gate]')?.dataset.loginAnchor||''});}return;}
  let action='',anchor=trigger.matches('[data-login-reading]')?trigger.closest('[data-reading-gate]')?.dataset.loginAnchor||'':'';
  if(trigger.matches('a[data-toc]')){if(!preview||document.getElementById(trigger.dataset.toc))return;anchor=trigger.dataset.toc;}
  else if(trigger.matches('[data-open-notes]'))action=trigger.hasAttribute('data-note-global')?'notes-global':'notes';
  else if(trigger.matches('[data-export]'))action=trigger.hasAttribute('data-export-global')?'export-global':'export';
  event.preventDefault();event.stopImmediatePropagation();
  Promise.resolve(window.LibraryAccount?.ready).then(()=>{
   if(window.LibraryAccount?.current){if(action==='notes')window.LibraryNotes?.open();else if(action==='notes-global')location.assign('/notes/');else if(action.startsWith('export'))window.LibraryExport?.open(trigger);else if(anchor&&window.LibraryAccount.current.canReadPrivate){try{sessionStorage.setItem(key,JSON.stringify({version:1,url:location.href,anchor,date:Date.now()}));}catch{}location.reload();}else if(anchor)login({anchor});return;}
   login({action,anchor});
  });
 },true);
 async function resume(){
  await window.LibraryAccount?.ready;
  let saved;try{saved=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
  const active=!!window.LibraryAccount?.current;
  if(edition==='member'&&active)try{sessionStorage.removeItem(retryKey);}catch{}
  if(edition==='preview'&&active&&!window.LibraryAccount.current.canReadPrivate&&preview){const gate=document.querySelector('[data-reading-gate]');if(gate){const p=gate.querySelector('p'),button=gate.querySelector('[data-login-reading]');if(p)p.textContent='个人 GitHub 私库已登入；此全文需要既有馆藏授权。';if(button)button.textContent='已有馆藏授权？GitHub 登入';}}
  if(edition==='preview'&&active&&window.LibraryAccount.current.canReadPrivate){
   let prior;try{prior=JSON.parse(sessionStorage.getItem(retryKey)||'null');}catch{}
   if(prior?.url===location.href&&Date.now()-prior.date<15000){
    const gate=document.querySelector('[data-reading-gate]');
    if(gate){gate.querySelector('p').textContent='已登入，完整内容暂时未能读取，请重试。';gate.querySelector('[data-login-reading]').textContent='重新加载全文';}
    return;
   }
   try{sessionStorage.setItem(retryKey,JSON.stringify({url:location.href,date:Date.now()}));}catch{}
   if(!saved&&scrollY>100)try{sessionStorage.setItem(key,JSON.stringify({version:1,url:location.href,y:scrollY,place:window.LibraryReader?.capture?.()||null,date:Date.now()}));}catch{}
   location.reload();return;
  }
  if(!active){if(location.pathname==='/notes/')login({action:'notes-global'});return;}
  if(!saved||saved.version!==1||!valid(saved.url)||Date.now()-saved.date>24*60*60*1000)return;
  const before=valid(saved.url),here=new URL(location.href);
  if(before.pathname!==here.pathname||before.search!==here.search)return;
  try{sessionStorage.removeItem(key);}catch{}
  await(document.fonts?.ready||Promise.resolve());
  let cancelled=false;
  const cancel=()=>{cancelled=true;};
  ['wheel','touchstart','pointerdown','keydown'].forEach(type=>addEventListener(type,cancel,{once:true,passive:true}));
  const restore=()=>{
   if(cancelled)return;
   if(saved.anchor&&document.getElementById(saved.anchor)){window.LibraryReader?.resumeAnchor?.(saved.anchor);return;}
   if(saved.place&&window.LibraryReader?.restore){if(!window.LibraryReader.restore(saved.place))scrollTo({top:Math.max(0,Number(saved.y)||0),behavior:'instant'});}
   else scrollTo({top:Math.max(0,Number(saved.y)||0),behavior:'instant'});
  };
  restore();window.LibraryReader?.persist?.();setTimeout(()=>window.LibraryReader?.persist?.(),650);if(!saved.anchor)[80,220,500,1000].forEach(ms=>setTimeout(restore,ms));
  if(saved.action==='notes')setTimeout(()=>window.LibraryNotes?.open(),100);
  else if(saved.action==='notes-global'){if(location.pathname!=='/notes/')setTimeout(()=>{window.LibraryReader?.persist?.();location.assign('/notes/');},150);}
  else if(saved.action?.startsWith('export'))setTimeout(()=>window.LibraryExport?.open(document.querySelector(saved.action==='export-global'?'[data-export-global]':'[data-export-entry]')),100);
 }
 window.LibraryAccess={login};
 addEventListener('DOMContentLoaded',()=>resume().catch(()=>{}),{once:true});
})();
