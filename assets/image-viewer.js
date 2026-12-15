(()=>{'use strict';
const selector='.reading-main img,.notebook-page .note-context img';
let active=null;
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function openImage(source){
 if(active||!source.complete||!source.naturalWidth)return;
 const dialog=document.createElement('dialog');dialog.className='image-viewer';dialog.setAttribute('aria-label',source.alt||'图片');
 const scrim=document.createElement('div');scrim.className='image-viewer-scrim';scrim.setAttribute('aria-hidden','true');
 const image=document.createElement('img');image.className='image-viewer-image';const entry=document.querySelector('[data-entry].reading-shell')?.dataset.entry;
 const record=source.closest('.entry-media')&&window.Library?.data.find(row=>row.id===entry);
 image.src=record?.cover?new URL(record.cover,new URL(document.querySelector('meta[name=site-root]').content,location.href)).href:source.currentSrc||source.src;image.alt=source.alt;image.draggable=false;
 dialog.append(scrim,image);document.body.append(dialog);
 const root=document.documentElement,overflow=root.style.overflow,gutter=root.style.scrollbarGutter;
 const focused=document.activeElement,origin=source.getBoundingClientRect();
 const originals=[...document.querySelectorAll(selector)].filter(img=>(img.currentSrc||img.src)===(source.currentSrc||source.src));
 originals.forEach(img=>img.classList.add('image-viewer-origin'));document.body.classList.add('has-image-viewer');
 root.style.scrollbarGutter='stable';root.style.overflow='hidden';
 let closing=false,animation=null,shade=null;
 function place(){
  const pad=innerWidth<600?14:32,w=dialog.clientWidth-pad*2,h=dialog.clientHeight-pad*2;
  const scale=Math.min(w/source.naturalWidth,h/source.naturalHeight,1);
  const width=source.naturalWidth*scale,height=source.naturalHeight*scale;
  const rect={left:(dialog.clientWidth-width)/2,top:(dialog.clientHeight-height)/2,width,height};
  Object.assign(image.style,{left:rect.left+'px',top:rect.top+'px',width:width+'px',height:height+'px'});return rect;
 }
 const transform=(a,b)=>`translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width},${a.height/b.height})`;
 const tween=(node,frames,duration)=>node.animate?.(frames,{duration:reduced()?0:duration,easing:'cubic-bezier(.2,.75,.2,1)',fill:'both'});
 function finish(){
  removeEventListener('resize',resize);window.visualViewport?.removeEventListener('resize',resize);
  document.body.classList.remove('has-image-viewer');dialog.close();dialog.remove();originals.forEach(img=>img.classList.remove('image-viewer-origin'));root.style.overflow=overflow;root.style.scrollbarGutter=gutter;active=null;
  const target=focused?.isConnected?focused:source;target?.focus?.({preventScroll:true});
 }
 function close(){
  if(closing)return;closing=true;dialog.classList.add('is-closing');animation?.cancel();shade?.cancel();
  const current=image.getBoundingClientRect(),back=source.getBoundingClientRect();
  const visible=back.width>0&&back.height>0&&back.bottom>0&&back.top<innerHeight;
  animation=tween(image,[{transform:'none',opacity:1},{transform:visible?transform(back,current):'scale(.97)',opacity:visible?1:0}],280);
  shade=tween(scrim,[{opacity:1},{opacity:0}],280);
  if(animation)animation.finished.catch(()=>{}).then(finish);else finish();
 }
 function resize(){if(closing)return;animation?.cancel();place();}
 dialog.addEventListener('cancel',event=>{event.preventDefault();event.stopPropagation();if(!document.querySelector('.pga-confirm-dialog[open]'))close();});
 dialog.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector('.pga-confirm-dialog[open]')){event.preventDefault();event.stopPropagation();close();}});
 dialog.addEventListener('click',event=>{if(event.target!==image)close();});
 dialog.addEventListener('wheel',event=>event.preventDefault(),{passive:false});
 dialog.addEventListener('touchmove',event=>{if(event.target!==image)event.preventDefault();},{passive:false});
 active={close};dialog.showModal();const rect=place();
 animation=tween(image,[{transform:transform(origin,rect),opacity:1},{transform:'none',opacity:1}],360);
 shade=tween(scrim,[{opacity:0},{opacity:1}],360);
 addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);
}
document.addEventListener('click',event=>{
 const image=event.target.closest?.(selector)||event.target.closest?.('a.original-image-link')?.querySelector('img');if(!image||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();openImage(image);
});
document.addEventListener('keydown',event=>{
 if(!['Enter',' '].includes(event.key)||active)return;
 const image=event.target.matches?.(selector)?event.target:event.target.closest?.('a.original-image-link')?.querySelector('img');
 if(image){event.preventDefault();openImage(image);}
});
function enhance(){document.querySelectorAll(selector).forEach(image=>{if(!image.closest('a')){image.tabIndex=0;image.setAttribute('role','button');image.setAttribute('aria-label',(image.alt||'图片')+'，放大查看');}});}
enhance();
if(typeof MutationObserver!=='undefined')new MutationObserver(enhance).observe(document.body,{childList:true,subtree:true});
})();
