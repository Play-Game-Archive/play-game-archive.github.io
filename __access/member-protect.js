(() => {
 'use strict';
 const full=document.querySelector('meta[name="archive-reading"]')?.content==='member';
 const closePrivate=()=>{
  if(full)document.body.hidden=true;
  try{sessionStorage.removeItem('play-game-archive:github-session');}catch{}
  location.reload();
 };
 navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='private-logout')closePrivate();});
 if(full){
  addEventListener('pagehide',()=>{document.body.hidden=true;});
  addEventListener('pageshow',async()=>{
   if(await window.PlayGameMember.session().catch(()=>null))document.body.hidden=false;
   else closePrivate();
  });
 }
})();
