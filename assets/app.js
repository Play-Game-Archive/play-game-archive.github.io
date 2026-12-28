(()=>{'use strict';
// Shared by the reader and export. A hidden edition may own the only figure or
// code listing. Copy the visual alone, never an ancestor containing prose.
// Keep the existing anchor (and thus notes, page numbers and scroll position).
// A source-only figure may also be a clone shared from a hidden language.
function resetFigureLanguages(root){
 root.querySelectorAll('[data-figure-copy]').forEach(link=>link.remove());
 root.querySelectorAll('img[data-figure-native]').forEach(img=>{
  const link=img.closest('a.original-image-link');
  img.setAttribute('src',img.dataset.figureNative);
  if(link)link.setAttribute('href',img.dataset.figureNative);
  img.alt=img.dataset.nativeAlt||'';
  if(img.hasAttribute('data-native-title')){if(img.dataset.nativeTitle)img.title=img.dataset.nativeTitle;else img.removeAttribute('title');delete img.dataset.nativeTitle;}
  delete img.dataset.figureNative;delete img.dataset.nativeAlt;
 });
}
function applyFigureLanguages(root,active){
 if(!active.zh)return;
 const both=!!(active.original||active.en||active.fr);
 for(const img of root.querySelectorAll('img[data-figure-zh]')){
  const link=img.closest('a.original-image-link');
  if(!link||img.matches('.source-inline-symbol,[data-inline-pictogram]'))continue;
  const pair=img.closest('.bilingual-pair');
  if(pair){
   const lane=img.closest('.original,.translation,.translation-en,.translation-fr');
   if(lane&&!img.closest('.reader-shared-visuals')){
    const lc=lane.classList.contains('original')?'original':lane.classList.contains('translation-en')?'en':lane.classList.contains('translation-fr')?'fr':'zh';
    if(!active[lc]||(active.original&&link.closest('.is-duplicate-source-image')))continue;
   }
  }
  // Distinct engravings of one illustration in parallel editions form
  // one group. Render the Chinese file in its own lane when available.
  const group=img.dataset.figureGroup;
  if(group&&pair&&active.zh&&img.closest('.translation-en,.translation-fr')&&pair.querySelector('.translation img[data-figure-group="'+group+'"]'))continue;
  // Some books have only English and Chinese for a particular figure
  // even though the volume as a whole also has a French original.
  let paired=false;
  if(pair&&both){
   const key=img.dataset.figureZh;
   const zhNode=pair.querySelector('.translation img[data-figure-zh="'+key+'"]');
   const ownLane=zhNode&&!(active.original&&zhNode.closest('.is-duplicate-source-image'));
   const nativeLane=['original','en','fr'].some(k=>active[k]&&pair.querySelector((k==='original'?'.original':'.translation-'+k)+' img[data-figure-zh="'+key+'"]'));
   if(ownLane&&nativeLane){
    if(img!==zhNode)continue;
    paired=true;
   }else paired=group&&img.closest('.translation')&&!active.original;
  }
  const duplicate=both&&!paired;
  const src=img.getAttribute('src')||'',name=img.dataset.figureZh;
  if(!/^[a-f0-9]{20}\.(?:png|webp|jpg)$/.test(name))continue;
  const zh=src.replace(/\/illustrations\/[a-f0-9]{20}\.(?:png|jpe?g|webp|gif|svg)$/i,'/figure-zh/'+name);
  if(src===zh)continue;
  const target=duplicate?link.cloneNode(true):link,variant=target.querySelector('img');
  if(duplicate){
   target.removeAttribute('id');variant.removeAttribute('id');
   target.dataset.figureCopy='zh';target.lang='zh-CN';
   target.style.display='block';target.style.marginTop='1em';
  }else{
   variant.dataset.figureNative=src;
   variant.dataset.nativeAlt=img.alt;
  }
  if(variant.dataset.figureAssisted){
   if(!duplicate)variant.dataset.nativeTitle=variant.getAttribute('title')||'';
   variant.title='图中文字由机器辅助翻译，可勾选原图对照';
  }
  variant.alt='汉译图'+(img.alt?' · '+img.alt:'');
  target.setAttribute('href',zh);variant.setAttribute('src',zh);
  if(duplicate)link.after(target);
 }
}
function shareReadingVisuals(root,active){
 resetFigureLanguages(root);
 shareUnpairedVisuals(root,active);
 applyFigureLanguages(root,active);
}

function shareUnpairedVisuals(root,active){
 root.querySelectorAll('.reader-shared-visuals').forEach(n=>n.remove());
 if(active.original&&active.zh&&active.en&&active.fr!==false)return;
 const pairs=new Set();
 for(const node of root.querySelectorAll('.bilingual-pair img,.source-code-pair pre'))pairs.add(node.closest('.bilingual-pair'));
 for(const pair of pairs){
  const present=new Set(),missing=new Map();
  for(const layer of pair.children){
   const language=layer.classList.contains('original')?'original':layer.classList.contains('translation-fr')?'fr':layer.classList.contains('translation-en')?'en':layer.classList.contains('translation')?'zh':null;
   if(!language)continue;
   for(const node of layer.querySelectorAll('img:not(.source-inline-symbol,[data-inline-pictogram]),pre')){
    const key=node.localName==='img'?'img:'+(node.dataset?.figureGroup||node.getAttribute('src')):'pre:'+node.textContent.trim();
    if(active[language])present.add(key);
    else if(!missing.has(key))missing.set(key,node);
   }
  }
  let container;
  for(const [key,node] of missing){
   if(present.has(key))continue;
   if(!container){container=document.createElement('div');container.className='reader-shared-visuals';pair.prepend(container);}
   const copy=node.cloneNode(true);
   copy.removeAttribute('id');
   copy.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
   const link=node.parentElement;
   if(node.localName==='img'&&link.matches('a.original-image-link')){
    const a=link.cloneNode(false);
    a.removeAttribute('id');a.classList.remove('is-duplicate-source-image');a.append(copy);container.append(a);
   }else container.append(copy);
  }
 }
}
window.shareReadingVisuals=shareReadingVisuals;
const DATA=window.LIBRARY_DATA||[];
const BY_ID=new Map(DATA.map(r=>[r.id,r]));
const CATS={articles:'文章',books:'书目',works:'作品产品',archives:'档案卡片',concepts:'索引标签',courses:'参考资料'};
const ROOT=new URL(document.querySelector('meta[name=site-root]').content,location.href);
const url=p=>new URL(p,ROOT).href;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const regexEscape=s=>String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const collator=new Intl.Collator('zh-Hans-u-co-pinyin',{sensitivity:'base',numeric:true});
const sortTitle=r=>r.original||r.chinese||r.title;
const compare=(a,b,sort='title')=>{if(sort.startsWith('year')){const av=a.year??(sort==='year-asc'?Infinity:-Infinity),bv=b.year??(sort==='year-asc'?Infinity:-Infinity);return(sort==='year-asc'?av-bv:bv-av)||collator.compare(sortTitle(a),sortTitle(b));}return sort==='creator'?collator.compare(a.creator.join(''),b.creator.join(''))||collator.compare(sortTitle(a),sortTitle(b)):collator.compare(sortTitle(a),sortTitle(b));};
function initials(s){s=s.replace(/^[^\p{L}\p{N}]+/u,'');if(/^[A-Za-z]/.test(s))return s[0].toUpperCase();const bounds=[['A','阿'],['B','八'],['C','擦'],['D','搭'],['E','蛾'],['F','发'],['G','噶'],['H','哈'],['J','击'],['K','喀'],['L','拉'],['M','妈'],['N','拿'],['O','哦'],['P','啪'],['Q','期'],['R','然'],['S','撒'],['T','他'],['W','挖'],['X','昔'],['Y','压'],['Z','匝']];for(let i=bounds.length-1;i>=0;i--)if(collator.compare(s[0],bounds[i][1])>=0)return bounds[i][0];return '#';}
function sample(items,count,previous=[]){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}const result=a.slice(0,count);if(result.length>1&&result.map(x=>x.id).join()===previous.join())result.push(result.shift());return result;}
function selectMixed(items,count,previous=[]){if(items.length<=count)return sample(items,count,previous);const selected=[];for(const key of sample(Object.keys(CATS).map(id=>({id})),6).map(x=>x.id)){const group=items.filter(r=>r.category===key);if(group.length&&selected.length<count)selected.push(sample(group,1)[0]);}const used=new Set(selected.map(x=>x.id));return sample([...selected,...sample(items.filter(x=>!used.has(x.id)),Math.max(0,count-selected.length))],count,previous);}
function pack(width,height,count,random=Math.random){if(width<=0||height<=0||count<1)return[];const rects=[{x:0,y:0,w:width,h:height}];const minW=width<600?90:155,minH=height<330?65:105;
 while(rects.length<count){const choices=rects.map((r,i)=>({r,i,score:r.w*r.h*(.8+random()*.4)})).filter(({r})=>r.w>=minW*2||r.h>=minH*2).sort((a,b)=>b.score-a.score);if(!choices.length)break;const{r,i}=choices[0];let vertical=r.w/r.h>1.28?true:r.w/r.h<.85?false:random()>.5;if(r.w<minW*2)vertical=false;if(r.h<minH*2)vertical=true;let ratio=.34+random()*.32;if(vertical){const at=Math.max(minW,Math.min(r.w-minW,r.w*ratio));rects.splice(i,1,{x:r.x,y:r.y,w:at,h:r.h},{x:r.x+at,y:r.y,w:r.w-at,h:r.h});}else{const at=Math.max(minH,Math.min(r.h-minH,r.h*ratio));rects.splice(i,1,{x:r.x,y:r.y,w:r.w,h:at},{x:r.x,y:r.y+at,w:r.w,h:r.h-at});}}
 for(let i=rects.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[rects[i],rects[j]]=[rects[j],rects[i]];}return rects;
}
const names=r=>{const a=r.original||r.title,b=r.original&&r.chinese?.normalize('NFKC')!==a.normalize('NFKC')?r.chinese:'';return`${a?`<span class="title-original${r.titleKind==='journal'&&r.language!=='zh'?' journal-title':''}" lang="${r.language||'en'}">${esc(a)}</span>`:''}${b?`<span class="title-chinese">${esc(b)}</span>`:''}`;};
function galleryCard(r,showCategory=false){return `<a class="gallery-card${['articles','books','works'].includes(r.category)?' has-card-credit':''} kind-${r.kind}${r.surface?' surface-'+r.surface:''}${r.whiteGround?' has-white-ground':''}" href="${url(r.url)}" aria-label="${esc([r.original,r.chinese].filter(Boolean).join(' ')||r.title)}"><div class="media-frame">${r.cover?`<img src="${url(r.displayCover||r.cover)}" alt="${esc(r.caption||r.title)}" loading="lazy">`:''}${showCategory?`<span class="gallery-category">${CATS[r.category]}</span>`:''}</div>${['articles','books','works'].includes(r.category)?`<div class="card-credit"><span title="${esc(r.creator.join(' / '))}">${esc(r.creator.join(' / '))}</span><time>${r.yearLabel||r.year||''}</time></div>`:''}<h2>${names(r)}</h2><p>${esc(r.summary)}</p></a>`;}
const readStorage=(key,fallback=null)=>{try{const value=JSON.parse(localStorage.getItem(key));return value??fallback;}catch{return fallback;}};
const writeStorage=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
const RECENT_VISITS_KEY='markdown-library:recent-visits:v1';
function recentVisits(){const stored=readStorage(RECENT_VISITS_KEY,{}),visits={};for(const[id,value]of Object.entries(stored&&typeof stored==='object'&&!Array.isArray(stored)?stored:{})){if(BY_ID.has(id)&&Number.isFinite(value)&&value>0)visits[id]=value;}
 // Reuse genuine saved reading times where available; do not alter reading positions.
 try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith('markdown-library:reading:'))continue;const id=key.slice('markdown-library:reading:'.length),value=readStorage(key);if(BY_ID.has(id)&&Number.isFinite(value?.updated))visits[id]=Math.max(visits[id]||0,value.updated);}}catch{}
 return visits;}
function recordVisit(id){const visits=recentVisits();visits[id]=Date.now();writeStorage(RECENT_VISITS_KEY,visits);}
const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused=reduced;
function motion(){document.documentElement.dataset.motion=paused?'paused':'running';document.querySelectorAll('[data-motion-toggle]').forEach(b=>{b.textContent=paused?'▷':'Ⅱ';b.setAttribute('aria-label',paused?'恢复流动动画':'暂停流动动画');b.setAttribute('aria-pressed',String(paused));});}
motion();document.querySelectorAll('[data-motion-toggle]').forEach(b=>b.addEventListener('click',()=>{paused=!paused;writeStorage('markdown-library:motion',paused);motion();}));
const header=document.querySelector('.site-header');function headerSize(){if(header)document.documentElement.style.setProperty('--header-h',Math.ceil(header.getBoundingClientRect().height)+'px');}headerSize();const alignBrand=()=>{document.querySelectorAll('.wordmark svg').forEach(svg=>{const text=svg.querySelector('text');if(!text?.getBBox)return;const b=text.getBBox();if(b.width>0){const h=svg.classList.contains('brand-zh')?36:20;svg.setAttribute('viewBox',`${b.x} 0 ${b.width} ${h}`);}});};if(document.fonts?.ready)document.fonts.ready.then(alignBrand);else alignBrand();if(header&&typeof ResizeObserver!=='undefined')new ResizeObserver(headerSize).observe(header);
const headerInput=document.querySelector('#header-query');if(headerInput){const q=new URLSearchParams(location.search).get('q');if(q)headerInput.value=q;headerInput.addEventListener('pointerdown',ev=>{if(document.activeElement!==headerInput&&ev.button===0){ev.preventDefault();headerInput.focus({preventScroll:true});}});document.addEventListener('keydown',ev=>{if((ev.metaKey||ev.ctrlKey)&&ev.key.toLowerCase()==='k'){ev.preventDefault();headerInput.focus({preventScroll:true});headerInput.select();}});}
const board=document.querySelector('#bubble-board');let shuffleBoard=()=>{};
if(board){
 const pool=(board.dataset.pool==='all'?DATA:DATA.filter(r=>r.category===board.dataset.pool)).filter(r=>r.cover);let previous=[],nodes=[],generation=0,lastPointer=0;const mixed=board.dataset.pool==='all';
 function draw(animate=true,keep=false){if(board.hidden)return;const width=board.clientWidth,height=board.clientHeight;if(width<1||height<1)return;let count=Math.max(width<600?3:6,Math.min(12,Math.round(width*height/85000)));if(height<280)count=Math.min(count,width<600?3:6);count=Math.min(count,pool.length);const rects=pack(width,height,count);count=rects.length;const chosen=keep&&previous.length===count?previous.map(id=>pool.find(r=>r.id===id)).filter(Boolean):(mixed?selectMixed(pool,count,previous):sample(pool,count,previous));previous=chosen.map(x=>x.id);const gen=++generation,previousRects=animate?nodes.map(n=>n.getBoundingClientRect()):[];
  while(nodes.length>count)nodes.pop().remove();
  chosen.forEach((r,i)=>{let node=nodes[i];if(node?._morph)node._morph.cancel();const first=!node;if(!node){node=document.createElement('a');node.className='bubble-card';board.append(node);nodes.push(node);}const rect=rects[i],gap=width<600?7:11,w=rect.w-gap,h=rect.h-gap;
   const fill=()=>{if(gen!==generation)return;node.href=url(r.url);node.dataset.entry=r.id;node.className=`bubble-card kind-${r.kind}${r.surface?' surface-'+r.surface:''}${r.whiteGround?' has-white-ground':''}${w/h>1.7?' layout-wide':''}${h/w>1.15?' layout-tall':''}${w*h<61000?' layout-small':''}${animate&&!first?' is-arriving':''}`;node.setAttribute('aria-label',[r.original,r.chinese].filter(Boolean).join(' ')||r.title);node.innerHTML=`${r.cover?`<div class="bubble-visual"><img src="${url(r.displayCover||r.cover)}" alt="${esc(r.caption||r.title)}" draggable="false"></div>`:''}<div class="bubble-copy"><span class="bubble-category">${CATS[r.category]}</span><h2 class="bubble-title">${names(r)}</h2>${r.creator.length?`<span class="bubble-creator">${esc(r.creator.join(' / '))}</span>`:''}</div>`;};
   if(first||!animate){node.style.transition='none';fill();}else{node.classList.remove('is-changing','is-arriving');node.classList.add('is-changing');setTimeout(fill,430);}
   node.style.left=(rect.x+gap/2)+'px';node.style.top=(rect.y+gap/2)+'px';node.style.width=w+'px';node.style.height=h+'px';node.style.setProperty('--radius',Math.min(39,Math.max(18,Math.min(w,h)*.115))+'px');node.style.setProperty('--drift',(11+i%6*1.7)+'s');node.style.setProperty('--delay',(-i*1.4)+'s');if(first||!animate)requestAnimationFrame(()=>{node.style.transition='';});
  });
  if(animate&&previousRects.length){const nextRects=nodes.map(n=>n.getBoundingClientRect());nodes.forEach((node,i)=>{const a=previousRects[i],b=nextRects[i];if(!a||!b||!node.animate)return;node._morph=node.animate([{transform:`translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width},${a.height/b.height})`,transformOrigin:'0 0'},{transform:'none',transformOrigin:'0 0'}],{duration:1400,easing:'cubic-bezier(.22,1,.36,1)'});});}
 }
 shuffleBoard=()=>draw(!reduced);board.addEventListener('pointerdown',()=>{lastPointer=Date.now();});board.addEventListener('focusin',()=>{lastPointer=Date.now();});setInterval(()=>{if(!paused&&!document.hidden&&!board.hidden&&Date.now()-lastPointer>5000&&!board.contains(document.activeElement))draw(!reduced);},18541);
 let resize;const changed=()=>{clearTimeout(resize);resize=setTimeout(()=>draw(false,true),90);};if(typeof ResizeObserver!=='undefined')new ResizeObserver(changed).observe(board);else addEventListener('resize',changed);requestAnimationFrame(()=>draw(false));
}
const catalog=document.querySelector('[data-catalog]');if(catalog){
 const cat=catalog.dataset.category,isHome=cat==='all',items=isHome?DATA:DATA.filter(r=>r.category===cat),grid=document.querySelector('#catalog-items'),letters=document.querySelector('#letter-index'),empty=document.querySelector('#catalog-empty'),params=new URLSearchParams(location.search),selector=document.querySelector('#sort-select'),recentSelector=document.querySelector('#recent-select');
 let view=['all','recent'].includes(params.get('view'))?params.get('view'):'random',sort=params.get('sort')||'title',letter=params.get('letter')||'',recent=['added','updated'].includes(params.get('recent'))?params.get('recent'):'visited';
 if(![...selector.options].some(option=>option.value===sort))sort='title';selector.value=sort;recentSelector.value=recent;
 function draw(update=true){const all=view==='all',recentView=view==='recent',random=view==='random';document.body.classList.toggle('bubble-view',random);board.hidden=!random;grid.hidden=random;letters.hidden=!(all&&sort==='title');document.querySelector('.sort-label').hidden=!all;document.querySelector('.recent-label').hidden=!recentView;document.querySelector('[data-shuffle]').hidden=!random;document.querySelectorAll('[data-view]').forEach(a=>{a.setAttribute('aria-current',String(a.dataset.view===view));});
  let shown=[];
  if(!random){
   if(recentView){const visits=recent==='visited'?recentVisits():null,time=r=>recent==='visited'?(visits[r.id]||0):Date.parse(recent==='added'?r.addedAt:r.updatedAt)||0;shown=items.filter(r=>time(r)>0).sort((a,b)=>time(b)-time(a)||compare(a,b));}
   else{const initialGroups=[...new Set(items.map(r=>initials(sortTitle(r))))].sort();letters.innerHTML=[['','全部'],...initialGroups.map(n=>[n,n])].map(([k,n])=>`<button data-letter="${k}" aria-pressed="${letter===k}">${n}</button>`).join('');shown=items.filter(r=>sort!=='title'||!letter||initials(sortTitle(r))===letter).sort((a,b)=>compare(a,b,sort));}
   grid.innerHTML=shown.map(r=>galleryCard(r,isHome)).join('');
  }
  empty.hidden=random||shown.length>0;empty.textContent=recentView&&recent==='visited'?'还没有浏览记录。打开条目后会显示在这里。':'没有找到相关条目。';
  if(update){const q=new URLSearchParams({view});if(sort!=='title'&&all)q.set('sort',sort);if(letter&&all&&sort==='title')q.set('letter',letter);if(recentView&&recent!=='visited')q.set('recent',recent);history.replaceState(null,'',location.pathname+'?'+q);}
  if(random)requestAnimationFrame(shuffleBoard);
 }
 catalog.addEventListener('click',ev=>{const b=ev.target.closest('[data-view],[data-shuffle],[data-letter]');if(!b)return;ev.preventDefault();if(b.dataset.view){view=b.dataset.view;letter='';draw();}else if(b.hasAttribute('data-shuffle'))shuffleBoard();else{letter=b.dataset.letter;draw();}});selector.addEventListener('change',()=>{sort=selector.value;letter='';draw();});recentSelector.addEventListener('change',()=>{recent=recentSelector.value;draw();});addEventListener('storage',event=>{if(view==='recent'&&recent==='visited'&&(event.key===RECENT_VISITS_KEY||event.key?.startsWith('markdown-library:reading:')))draw(false);});draw(false);
}
function queryTerms(q){return(q.normalize('NFKC').toLowerCase().match(/"[^"]+"|\S+/g)||[]).map(x=>x.replace(/^"|"$/g,'')).filter(Boolean);}
// Keep source-character positions when a query matches fullwidth letters or subscript symbols.
const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
function matchRanges(text,terms){const plain=text.normalize('NFKC'),lower=text.toLowerCase();if(plain===text&&lower.length===text.length){const ranges=[];for(const term of terms){let at=0;while(term.length&&(at=lower.indexOf(term,at))!==-1){ranges.push({start:at,end:at+term.length});at+=term.length;}}ranges.sort((a,b)=>a.start-b.start||a.end-b.end);const merged=[];for(const range of ranges){const last=merged.at(-1);if(last&&range.start<=last.end)last.end=Math.max(last.end,range.end);else merged.push({...range});}return merged;}let folded='',map=[];const segments=graphemes?[...graphemes.segment(text)].map(x=>({text:x.segment,start:x.index})):Array.from(text).map((x,i,a)=>({text:x,start:a.slice(0,i).join('').length}));for(const part of segments){const value=part.text.normalize('NFKC').toLowerCase();folded+=value;for(let i=0;i<value.length;i++)map.push({start:part.start,end:part.start+part.text.length});}const ranges=[];for(const term of terms){let at=0;while((at=folded.indexOf(term,at))!==-1){if(term.length&&map[at]&&map[at+term.length-1])ranges.push({start:map[at].start,end:map[at+term.length-1].end});at+=Math.max(1,term.length);}}ranges.sort((a,b)=>a.start-b.start||a.end-b.end);const merged=[];for(const range of ranges){const last=merged.at(-1);if(last&&range.start<=last.end)last.end=Math.max(last.end,range.end);else merged.push({...range});}return merged;}
function searchLocations(index,q){const terms=queryTerms(q);if(!terms.length)return[];return index.map(block=>{const text=block.text.normalize('NFKC').toLowerCase();if(!terms.every(t=>text.includes(t)))return null;const row=BY_ID.get(block.entry);if(!row)return null;const name=[row.title,row.original,row.chinese].join(' ').toLowerCase();const score=(block.lang==='meta'&&terms.every(t=>name.includes(t))?100:0)+terms.reduce((n,t)=>n+(text.match(new RegExp(regexEscape(t),'g'))||[]).length,0)*5-Math.min(5,text.length/500);return{...block,row,score};}).filter(Boolean).sort((a,b)=>b.score-a.score||compare(a.row,b.row));}
// A phrase may occur in both a joined paragraph and one of its source lines.
function passageKey(hit){return (hit.continuationOf||hit.anchor)+'\n'+hit.lang;}
function groupSearchHits(hits){const groups=new Map();for(const hit of hits){let g=groups.get(hit.entry);if(!g){g={entry:hit.entry,row:hit.row,score:hit.score,hits:[],languages:[],keys:new Set()};groups.set(hit.entry,g);}const key=passageKey(hit);if(!g.keys.has(key)){g.keys.add(key);g.hits.push(hit);}else if(!hit.continuationOf){const at=g.hits.findIndex(h=>h.continuationOf===hit.anchor&&h.lang===hit.lang);if(at>=0)g.hits[at]=hit;}let lang=hit.lang==='meta'?(/[\u3400-\u9fff]/.test(hit.text)?'zh':hit.row.language):hit.lang;if(!g.languages.includes(lang))g.languages.push(lang);}return[...groups.values()].sort((a,b)=>b.score-a.score||compare(a.row,b.row));}
const searchPage=document.querySelector('.search-page');if(searchPage){
 const q=new URLSearchParams(location.search).get('q')?.trim()||'',results=document.querySelector('#search-results'),count=document.querySelector('#result-count'),more=document.querySelector('#more-results');let groups=[],shown=0,worker=null,workerHasMore=false,workerBusy=false,localSearchPaging=null,totalApproxEntries=0,totalApproxHits=0;const terms=queryTerms(q),languageName={zh:'汉语',ja:'日语',en:'英语',nl:'荷兰语',ru:'俄语',es:'西班牙语',mul:'多语',de:'德语',fr:'法语',it:'意大利语',pt:'葡萄牙语',ko:'韩语',el:'希腊语',la:'拉丁语',meta:'简介'};
 function highlight(s){let out='',last=0;for(const range of matchRanges(s,terms)){out+=esc(s.slice(last,range.start))+`<mark class="search-mark">${esc(s.slice(range.start,range.end))}</mark>`;last=range.end;}return out+esc(s.slice(last));}
 function snippet(text){const at=matchRanges(text,terms)[0]?.start||0,start=Math.max(0,at-56),end=Math.min(text.length,start+270);return(start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');}
 function hitHTML(hit){const language=hit.lang==='meta'?(/[\u3400-\u9fff]/.test(q)?'zh':hit.row.language):hit.lang;return `<a class="search-passage" href="${url(hit.row.url)}?q=${encodeURIComponent(q)}&l=${language}&view=both#${encodeURIComponent(hit.anchor)}"><span class="passage-language">${languageName[language]||'原文'}</span><p>${highlight(snippet(hit.text))}</p><span class="passage-arrow" aria-hidden="true">↗</span></a>`;}
 function groupHTML(group,index){const visible=group.hits.slice(0,6),languages=[...new Set(group.hits.map(h=>h.lang==='meta'?(/[\u3400-\u9fff]/.test(q)?'zh':h.row.language):h.lang))];const extraCount=group.totalHits&&group.totalHits>group.hits.length?group.totalHits:group.hits.length;return `<details class="search-result-group" data-result-group="${index}" data-result-entry="${group.entry}" open><summary><span class="search-disclosure" aria-hidden="true">▸</span>${group.row.cover?`<img class="search-result-image${group.row.whiteGround?' has-white-ground':''}" src="${url(group.row.displayCover||group.row.cover)}" alt="" width="88" height="88" loading="lazy">`:''}<span class="search-result-heading"><span class="search-result-title">${names(group.row)}</span><span class="search-match-language">匹配语言：${languages.map(l=>languageName[l]||'原文').join('、')}</span></span><span class="search-match-count">${extraCount}处</span></summary><div class="search-group-hits">${visible.map(hitHTML).join('')}${extraCount>visible.length?`<button class="search-group-more" data-more-group="${index}" data-offset="${visible.length}">展开更多位置 <span>▾</span></button>`:''}</div></details>`;}
 function updateMoreButton(){
  const hasUnshown=shown<groups.length;
  more.hidden=!hasUnshown&&!workerHasMore&&!(localSearchPaging&&localSearchPaging.hasMore);
  more.disabled=workerBusy;
  more.textContent=workerBusy?'正在检索更多条目…':hasUnshown?'更多条目':'继续检索更多条目';
 }
 function draw(){
  if(shown<groups.length){
   const chunk=groups.slice(shown,shown+16);
   results.insertAdjacentHTML('beforeend',chunk.map((g,i)=>groupHTML(g,shown+i)).join(''));
   shown+=chunk.length;
   updateMoreButton();
   return;
  }
  if(worker&&workerHasMore&&!workerBusy){
   workerBusy=true;updateMoreButton();
   worker.postMessage({action:'more'});
   return;
  }
  if(localSearchPaging&&localSearchPaging.hasMore&&!workerBusy){
   localSearchPaging.loadMore();
  }
 }
 more.addEventListener('click',draw);
 results.addEventListener('click',event=>{
  const button=event.target.closest('[data-more-group]');if(!button)return;
  const group=groups[Number(button.dataset.moreGroup)],start=Number(button.dataset.offset),end=Math.min(group.hits.length,start+20);
  if(end>start){
   button.insertAdjacentHTML('beforebegin',group.hits.slice(start,end).map(hitHTML).join(''));
   button.dataset.offset=String(end);
  }
  const hasRemoteMore=(group.totalHits&&end<group.totalHits)||(!group.totalHits&&worker&&workerHasMore&&!group.fullyLoaded);
  if(end>=group.hits.length&&hasRemoteMore&&localSearchPaging?.loadEntry){
   button.disabled=true;button.textContent='加载中…';
   localSearchPaging.loadEntry(group,button);
  }else if(end>=group.hits.length&&worker&&workerHasMore&&!group.fullyLoaded){
   group.fullyLoaded=true;button.disabled=true;button.textContent='检索本条目更多位置…';
   worker.postMessage({action:'entry',entry:group.entry});
  }else if(end>=group.hits.length){
   button.remove();
  }
 });
 if(q){
  const hits=new Map();let renderTimer=null;
  function refresh(done=false,metaInfo=null){
   clearTimeout(renderTimer);renderTimer=null;
   const closed=new Set([...results.querySelectorAll?.('details:not([open])')||[]].map(e=>e.dataset.resultEntry));
   const expanded=new Map([...results.querySelectorAll?.('[data-more-group]')||[]].map(e=>[groups[Number(e.dataset.moreGroup)]?.entry,Number(e.dataset.offset)]));
   const prevTotals=new Map(groups.map(g=>[g.entry,g.totalHits||0]));
   groups=groupSearchHits([...hits.values()].sort((a,b)=>b.score-a.score||compare(a.row,b.row)));
   for(const g of groups)if(prevTotals.get(g.entry))g.totalHits=Math.max(prevTotals.get(g.entry),g.hits.length);
   if(metaInfo?.entryTotals)for(const g of groups)if(metaInfo.entryTotals[g.entry])g.totalHits=metaInfo.entryTotals[g.entry];
   if(metaInfo?.totalEntries)totalApproxEntries=metaInfo.totalEntries;
   if(metaInfo?.totalHits)totalApproxHits=metaInfo.totalHits;
   if(totalApproxEntries>groups.length&&workerHasMore){
    count.textContent=`已优先呈现 ${groups.length} 个最相关条目（全馆约 ${totalApproxEntries} 个条目、${hits.size} 处已载入）`;
   }else if(totalApproxEntries>groups.length&&localSearchPaging?.hasMore){
    count.textContent=`${totalApproxEntries}个条目，${totalApproxHits||hits.size}处`;
   }else{
    count.textContent=`${groups.length}个条目，${totalApproxHits||hits.size}处${done?'':'（检索中…）'}`;
   }
   if(groups.length){
    const wanted=Math.max(16,shown);
    results.innerHTML=groups.slice(0,wanted).map((g,i)=>groupHTML(g,i)).join('');
    shown=Math.min(wanted,groups.length);
    updateMoreButton();
    results.querySelectorAll?.('[data-result-entry]').forEach(e=>{if(closed.has(e.dataset.resultEntry))e.open=false;});
    for(const button of results.querySelectorAll?.('[data-more-group]')||[]){const group=groups[Number(button.dataset.moreGroup)],end=Math.min(group.hits.length,expanded.get(group.entry)||6);if(end>6){button.insertAdjacentHTML('beforebegin',group.hits.slice(6,end).map(hitHTML).join(''));button.dataset.offset=String(end);if(end===group.hits.length&&(!group.totalHits||end>=group.totalHits))button.remove();}}
   }else if(done){results.innerHTML='<p class="empty">没有找到相关内容。</p>';updateMoreButton();}
  }
  function receive(found,done,metaInfo=null){
   for(const hit of found){const row=BY_ID.get(hit.entry);if(row)hits.set(hit.entry+'#'+hit.anchor+':'+hit.lang,{...hit,row});}
   if(done||!results.innerHTML)refresh(done,metaInfo);
   else if(!renderTimer)renderTimer=setTimeout(()=>{renderTimer=null;refresh(false,metaInfo);},120);
  }
  const meta=DATA.map(r=>({entry:r.id,anchor:'entry-title',lang:'meta',text:[r.title,r.original,r.chinese,r.creator.join(' '),r.year,r.translationYear].filter(Boolean).join(' '),section:'简介'}));
  const metaHits=searchLocations(meta,q);
  const startWorker=()=>{
   receive(metaHits,false);
   if(typeof Worker==='function'){
    worker=new Worker(url('assets/search-worker.js?v=20261215b'));
    worker.onmessage=event=>{
     const d=event.data||{};
     workerBusy=false;
     if(d.error){clearTimeout(renderTimer);count.textContent+='（检索未完成，请重试）';worker.terminate();worker=null;updateMoreButton();return;}
     workerHasMore=!!d.hasMore;
     const info=d.paged?{totalEntries:d.totalCandidateEntries||0}:null;
     if(d.action==='more'&&d.hits?.length)shown=Math.max(shown,groups.length);
     receive(d.hits||[],!!d.done,info);
     if(d.done&&!workerHasMore){worker.terminate();worker=null;updateMoreButton();}
    };
    worker.onerror=()=>{clearTimeout(renderTimer);workerBusy=false;count.textContent='搜索暂时无法完成，请重试。';worker?.terminate();worker=null;updateMoreButton();};
    worker.postMessage({q,rows:DATA,mode:'paged'});
    addEventListener('pagehide',()=>worker?.terminate(),{once:true});
   }else fetch(url('assets/search-index.json')).then(r=>{if(!r.ok)throw Error('search');return r.json();}).then(index=>receive(searchLocations(index,q),true)).catch(()=>{results.innerHTML='<p class="empty">搜索索引暂时无法读取。</p>';});
  };
  const isLocalHost=document.querySelector('meta[name=archive-reading]')?.content==='local'&&/^(?:127\.0\.0\.1|localhost)$/.test(location.hostname);
  if(isLocalHost&&typeof fetch==='function'){
   const fetchLocal=(offset=0,entry='')=>fetch(url('api/search?q='+encodeURIComponent(q)+'&offset='+offset+'&limit=24'+(entry?'&entry='+encodeURIComponent(entry):'')),{credentials:'same-origin',cache:'no-store'}).then(r=>{if(!r.ok)throw Error('local-search');return r.json();});
   fetchLocal(0).then(data=>{
    if(!data||!Array.isArray(data.hits))throw Error('invalid');
    let nextOffset=data.nextOffset||0;
    localSearchPaging={
     hasMore:!!data.hasMore,
     loadMore(){
      workerBusy=true;updateMoreButton();
      fetchLocal(nextOffset).then(page=>{
       workerBusy=false;nextOffset=page.nextOffset||nextOffset;localSearchPaging.hasMore=!!page.hasMore;
       shown=Math.max(shown,groups.length);
       receive(page.hits||[],true,{totalEntries:page.totalEntries,totalHits:page.totalHits,entryTotals:page.entryTotals});
      }).catch(()=>{workerBusy=false;localSearchPaging.hasMore=false;updateMoreButton();});
     },
     loadEntry(group,button){
      fetchLocal(0,group.entry).then(page=>{
       const existing=new Set(group.hits.map(passageKey));
       const added=[];
       for(const hit of page.hits||[]){const row=BY_ID.get(hit.entry);if(row&&!existing.has(passageKey(hit))){existing.add(passageKey(hit));const full={...hit,row};group.hits.push(full);hits.set(hit.entry+'#'+hit.anchor+':'+hit.lang,full);added.push(full);}}
       group.totalHits=group.hits.length;
       if(added.length)button.insertAdjacentHTML('beforebegin',added.map(hitHTML).join(''));
       button.remove();
      }).catch(()=>{button.disabled=false;button.textContent='重试展开';});
     }
    };
    receive([...metaHits,...data.hits],true,{totalEntries:data.totalEntries,totalHits:data.totalHits,entryTotals:data.entryTotals});
   }).catch(startWorker);
  }else startWorker();
 }
}
function flash(target){target.classList.remove('jump-flash');void target.offsetWidth;target.classList.add('jump-flash');setTimeout(()=>target.classList.remove('jump-flash'),1500);}
function highlightTarget(target,q){const terms=queryTerms(q);if(!terms.length)return;const walker=document.createTreeWalker(target,4),texts=[];let text,first=null;while(text=walker.nextNode()){if(text.parentElement?.closest('mark.search-mark,script,style,button,.page-mark'))continue;const ranges=matchRanges(text.nodeValue,terms);if(ranges.length)texts.push({text,ranges});}
 for(const {text,ranges}of texts){const value=text.nodeValue,fragment=document.createDocumentFragment();let end=0;for(const range of ranges){fragment.append(document.createTextNode(value.slice(end,range.start)));const mark=document.createElement('mark');mark.className='search-mark';mark.textContent=value.slice(range.start,range.end);if(!first)first=mark;fragment.append(mark);end=range.end;}fragment.append(document.createTextNode(value.slice(end)));text.replaceWith(fragment);}
 return first||target.querySelector?.('.search-mark')||null;
}
const reading=document.querySelector('[data-entry].reading-shell');if(reading){
 recordVisit(reading.dataset.entry);
 const id=reading.dataset.entry,body=document.querySelector('#reading-body'),toc=document.querySelector('.reading-toc'),previewReading=document.querySelector('meta[name=archive-reading]')?.content==='preview',key='markdown-library:reading:'+id+(previewReading?':preview':''),params=new URLSearchParams(location.search);
 const tocLinks=[...document.querySelectorAll('[data-toc]')],linksById=new Map(tocLinks.map(a=>[a.dataset.toc,a]));
 const langButtons=[...document.querySelectorAll('.language-switch button[data-lang-layer]')];
 const availableLayers=new Set(langButtons.map(b=>b.dataset.langLayer));
 const editionButtons=[...document.querySelectorAll('.edition-switch button[data-edition-layer]:not([disabled])')];
 const availableEditions=new Set(editionButtons.map(b=>b.dataset.editionLayer));
 const EDITION_ROLES=['first','definitive','second','third','fourth'];
 const editionStorageKey='markdown-library:edition-layers:'+id;
 function initialLayers(){
  if(params.get('q'))return {original:true,fr:true,en:true,zh:true};
  const savedLayers=readStorage('markdown-library:lang-layers',null);
  if(savedLayers&&typeof savedLayers==='object'){
   const state={original:savedLayers.original!==false,fr:savedLayers.fr!==false,en:savedLayers.en!==false,zh:savedLayers.zh!==false};
   if(availableLayers.size&&![...availableLayers].some(k=>state[k]))return {original:true,fr:true,en:true,zh:true};
   return state;
  }
  let legacy=readStorage('markdown-library:language','both');if(legacy==='en')legacy='original';
  if(legacy==='zh')return {original:false,fr:false,en:false,zh:true};
  if(legacy==='original')return {original:true,fr:true,en:true,zh:false};
  return {original:true,fr:true,en:true,zh:true};
 }
 function initialEditions(){
  const allOn=Object.fromEntries(EDITION_ROLES.map(r=>[r,true]));
  if(params.get('q')||availableEditions.size<=1)return allOn;
  const saved=readStorage(editionStorageKey,null);
  if(saved&&typeof saved==='object'){
   const st=Object.fromEntries(EDITION_ROLES.map(r=>[r,saved[r]!==false]));
   if(availableEditions.size&&![...availableEditions].some(k=>st[k]))return allOn;
   return st;
  }
  return allOn;
 }
 let layers=initialLayers();
 const figureButtons=[...document.querySelectorAll('[data-figure-layer]')];
 const figureChoice={original:layers.original,zh:layers.zh};
 if(!figureChoice.original&&!figureChoice.zh)figureChoice.zh=true;
 for(const b of figureButtons)b.addEventListener('click',()=>{
  const k=b.dataset.figureLayer;
  if(figureChoice[k]&&!figureChoice[k==='zh'?'original':'zh'])return;
  const place=readingPlace();
  figureChoice[k]=!figureChoice[k];applyLanguage();invalidate();
  if(place)restoreReadingPlace(place,jumpSerial,false);
 });
 let editions=initialEditions();
 let geometryDirty=true,geometry=null,scheduled=false,lastSave=0,lastOffset=0,activeLink=null,pinned=null,jumpSerial=0,jumpFrame=0,heldPlace=null,restoredTop=null;
 const headings=[...document.querySelectorAll('[data-heading]')],toolbar=reading.querySelector?.('.reading-toolbar')||document.querySelector('.reading-toolbar');
 function requestUpdate(){if(!scheduled){scheduled=true;requestAnimationFrame(update);}}
 function invalidate(){geometryDirty=true;if(heldPlace&&heldPlace.serial===jumpSerial&&Date.now()<heldPlace.until)restoreReadingPlace(heldPlace.place,heldPlace.serial,heldPlace.exact);requestUpdate();}
 function deriveLegacyMode(){
  const active=availableLayers.size?[...availableLayers].filter(k=>layers[k]):['original','fr','en','zh'].filter(k=>layers[k]);
  if(active.length!==1)return 'both';
  return active[0]==='zh'?'zh':'original';
 }
 function applyLanguage(){
  const rootEl=document.documentElement;
  rootEl.dataset.showOriginal=layers.original?'1':'0';
  rootEl.dataset.showFr=layers.fr?'1':'0';
  rootEl.dataset.showEn=layers.en?'1':'0';
  rootEl.dataset.showZh=layers.zh?'1':'0';
  rootEl.dataset.showEdFirst=editions.first?'1':'0';
  rootEl.dataset.showEdDefinitive=editions.definitive?'1':'0';
  rootEl.dataset.showEdSecond=editions.second?'1':'0';
  rootEl.dataset.showEdThird=editions.third?'1':'0';
  rootEl.dataset.showEdFourth=editions.fourth?'1':'0';
  rootEl.dataset.language=deriveLegacyMode();
  if(body&&availableLayers.size)shareReadingVisuals(body,Object.fromEntries(['original','fr','en','zh'].map(k=>[k,availableLayers.has(k)&&layers[k]])));
  else if(body?.querySelector?.('img[data-figure-zh]')){
   shareReadingVisuals(body,figureChoice);
   figureButtons.forEach(b=>b.setAttribute('aria-checked',String(!!figureChoice[b.dataset.figureLayer])));
  }
  langButtons.forEach(b=>b.setAttribute('aria-checked',String(!!layers[b.dataset.langLayer])));
  editionButtons.forEach(b=>b.setAttribute('aria-checked',String(!!editions[b.dataset.editionLayer])));
 }
 applyLanguage();
 function captureCaretAt(layer,rect,anchorX,line){
  if(!document.createRange||(!document.caretPositionFromPoint&&!document.caretRangeFromPoint))return null;
  const xs=[anchorX,rect.left+Math.min(rect.width*.25,90),rect.left+Math.min(rect.width*.65,300),rect.left+12].map(v=>Math.max(rect.left+3,Math.min(rect.right-3,v)));
  const ys=[line+4,line+12,line+22,line-2].filter(y=>y>=rect.top+1&&y<=rect.bottom-1);
  if(!ys.length)ys.push(Math.max(rect.top+2,Math.min(rect.bottom-2,line+4)));
  for(const y of ys){
   for(const x of xs){
    let caret=document.caretPositionFromPoint?.(x,y);
    if(!caret){const range=document.caretRangeFromPoint?.(x,y);if(range)caret={offsetNode:range.startContainer,offset:range.startOffset};}
    if(caret?.offsetNode?.nodeType===3&&layer.contains(caret.offsetNode)&&caret.offsetNode.length>0){
     const before=document.createRange();before.selectNodeContents(layer);before.setEnd(caret.offsetNode,caret.offset);
     const length=caret.offsetNode.length,from=Math.max(0,Math.min(caret.offset,length-1)),glyph=document.createRange();glyph.setStart(caret.offsetNode,from);glyph.setEnd(caret.offsetNode,Math.min(length,from+1));
     const g=glyph.getBoundingClientRect();
     if(g.height>0)return{character:before.toString().length-(caret.offset-from),characterTop:g.top-line,viewportY:g.top};
    }
   }
  }
  return null;
 }
 function readingPlace(forPersist=false){
  const line=readerOffset(),box=body.getBoundingClientRect();
  if(!forPersist&&scrollY<=4)return{atTop:true,node:body,layer:body,language:'zh',fraction:0,gap:0};
  if(box.bottom<line)return null;
  if(box.top>line){
   if(forPersist)return null;
   const introFirst=body.querySelector?.('#entry-intro p,#entry-intro h2,.bilingual-pair,.reading-block,[data-heading]')||body;
   const r=introFirst.getBoundingClientRect();
   return{node:introFirst,layer:introFirst,language:'zh',fraction:0,gap:r.top-line,viewportY:r.top};
  }
  const selector=forPersist?'.bilingual-pair,.reading-block,[data-heading],.book-illustration':'.bilingual-pair,#entry-intro>p,#entry-intro>ul>li,#entry-intro>ol>li,#entry-intro>blockquote,.reading-block>p,.reading-block>ul>li,.reading-block>ol>li,.reading-block>blockquote,.reading-block,[data-heading],.book-illustration';
  const x=Math.max(box.left+4,Math.min(box.right-4,box.left+Math.min(box.width*.45,220))),point=document.elementFromPoint?.(x,line+2);
  let node=point?.closest?.(selector);
  if(!node||!body.contains(node)){
   const blocks=[...body.querySelectorAll(selector)].filter(n=>!n.closest('details:not([open])')&&n.getBoundingClientRect().height>0);
   let lo=0,hi=blocks.length;while(lo<hi){const mid=(lo+hi)>>1;if(blocks[mid].getBoundingClientRect().bottom<=line)lo=mid+1;else hi=mid;}node=blocks[lo];
  }
  if(!node)return null;
  const childLayers=[...(node.children||[])].filter(n=>n.matches?.('.original,.translation-fr,.translation-en,.translation,.heading-original,.heading-fr,.heading-en,.heading-chinese'));
  const visible=childLayers.filter(n=>n.getBoundingClientRect().height>0),layer=visible.find(n=>n.getBoundingClientRect().bottom>line)||visible.at(-1)||node;
  const rect=layer.getBoundingClientRect(),within=rect.top<line;
  const layerKind=layer.matches?.('.translation,.heading-chinese')?'zh':layer.matches?.('.translation-en,.heading-en')?'en':layer.matches?.('.translation-fr,.heading-fr')?'fr':'original';
  const place={node,layer,language:layerKind,fraction:within?Math.max(0,Math.min(1,(line-rect.top)/Math.max(1,rect.height))):0,gap:within?0:rect.top-line,viewportY:within?line:rect.top};
  if(within){
   const hit=captureCaretAt(layer,rect,Math.max(rect.left+3,Math.min(rect.right-3,x)),line);
   if(hit){place.character=hit.character;place.characterTop=hit.characterTop;place.viewportY=hit.viewportY;}
  }
  return place;
 }
 function layerSelector(kind){
  return kind==='zh'?':scope > .translation,:scope > .heading-chinese':kind==='en'?':scope > .translation-en,:scope > .heading-en':kind==='fr'?':scope > .translation-fr,:scope > .heading-fr':':scope > .original,:scope > .heading-original';
 }
 function restoreReadingPlace(place,serial,exact=false){
  if(!place||serial!==jumpSerial)return;
  if(place.atTop){if(scrollY>0)scrollTo({top:0,behavior:'instant'});geometryDirty=true;requestUpdate();return;}
  if(!place.node?.isConnected)return;
  const order=[place.language,'zh','en','fr','original'];
  let layer=null;
  for(const k of order){
   if(!layers[k])continue;
   const cand=place.node.querySelector?.(layerSelector(k));
   if(cand&&cand.getBoundingClientRect().height){layer=cand;break;}
  }
  const target=layer||place.node,rect=target.getBoundingClientRect(),offset=readerOffset();
  let top=scrollY+rect.top+rect.height*place.fraction-offset-place.gap;
  if(exact&&target===place.layer&&Number.isInteger(place.character)&&document.createTreeWalker&&document.createRange){
   const w=document.createTreeWalker(target,NodeFilter.SHOW_TEXT);let text,remaining=place.character;
   while(text=w.nextNode()){if(remaining<text.length){const range=document.createRange();range.setStart(text,remaining);range.setEnd(text,remaining+1);const g=range.getBoundingClientRect();if(g.height>0)top=scrollY+g.top-offset-place.characterTop;break;}remaining-=text.length;}
  }
  const nextTop=Math.max(0,top);
  scrollTo({top:nextTop,behavior:'instant'});restoredTop=scrollY;geometryDirty=true;requestUpdate();
 }
 langButtons.forEach(b=>b.addEventListener('pointerdown',ev=>{if(ev.button===0)ev.preventDefault();}));
 langButtons.forEach(b=>b.addEventListener('click',()=>{
  const k=b.dataset.langLayer;if(!k)return;
  const next=!layers[k];
  const checkedCount=langButtons.filter(btn=>layers[btn.dataset.langLayer]).length;
  if(!next&&checkedCount<=1)return;
  const place=readingPlace();stopJump();const serial=jumpSerial;
  layers={...layers,[k]:next};
  writeStorage('markdown-library:lang-layers',layers);
  writeStorage('markdown-library:language',deriveLegacyMode());
  heldPlace=place?{place,serial,until:Date.now()+1200}:null;
  applyLanguage();
  if(!place){invalidate();return;}
  restoreReadingPlace(place,serial);
  if(place.atTop)return;
  let until=Date.now()+300,frames=0;
  function settle(){restoreReadingPlace(place,serial);if(serial===jumpSerial&&++frames<12&&Date.now()<until)requestAnimationFrame(settle);}
  requestAnimationFrame(settle);
 }));
 editionButtons.forEach(b=>b.addEventListener('pointerdown',ev=>{if(ev.button===0)ev.preventDefault();}));
 editionButtons.forEach(b=>b.addEventListener('click',()=>{
  const k=b.dataset.editionLayer;if(!k)return;
  const next=!editions[k];
  const checkedCount=editionButtons.filter(btn=>editions[btn.dataset.editionLayer]).length;
  if(!next&&checkedCount<=1)return;
  const place=readingPlace();stopJump();const serial=jumpSerial;
  editions={...editions,[k]:next};
  writeStorage(editionStorageKey,editions);
  heldPlace=place?{place,serial,until:Date.now()+1200}:null;
  applyLanguage();
  if(!place){invalidate();return;}
  restoreReadingPlace(place,serial);
  if(place.atTop)return;
  let until=Date.now()+300,frames=0;
  function settle(){restoreReadingPlace(place,serial);if(serial===jumpSerial&&++frames<12&&Date.now()<until)requestAnimationFrame(settle);}
  requestAnimationFrame(settle);
 }));
 let size=Number(readStorage('markdown-library:font',19));const font=()=>document.documentElement.style.setProperty('--body-size',size+'px');font();
 document.querySelectorAll('[data-font]').forEach(b=>b.addEventListener('click',()=>{stopJump();size=Math.max(15,Math.min(26,size+(b.dataset.font==='plus'?1:-1)));writeStorage('markdown-library:font',size);font();invalidate();}));
 document.querySelector('.mobile-toc-button')?.addEventListener('click',ev=>{const open=toc.classList.toggle('is-open');ev.currentTarget.setAttribute('aria-expanded',String(open));invalidate();});
 document.querySelectorAll('[data-toc-toggle]').forEach(b=>b.addEventListener('click',()=>{const expanded=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!expanded));document.getElementById(b.getAttribute('aria-controls')).hidden=expanded;invalidate();}));
 function openParents(target){let p=target.parentElement;while(p){if(p.tagName==='DETAILS')p.open=true;p=p.parentElement;}p=linksById.get(target.id)?.parentElement;while(p&&p!==toc){if(p.classList?.contains('toc-children')){p.hidden=false;p.parentElement?.querySelector('[data-toc-toggle]')?.setAttribute('aria-expanded','true');}p=p.parentElement;}geometryDirty=true;}
 function readerOffset(){const h=header?.getBoundingClientRect().height||100,top=toolbar&&typeof getComputedStyle==='function'?parseFloat(getComputedStyle(toolbar).top):h;return Math.ceil(Math.max(h,Number.isFinite(top)?top:0)+(toolbar?.getBoundingClientRect().height||55)+28);}
 function revealToc(point){const link=linksById.get(point.id),nav=toc?.querySelector?.('.toc-list');if(!link||!nav||!nav.clientHeight)return;const frame=nav.getBoundingClientRect(),box=link.getBoundingClientRect();if(box.top<frame.top)nav.scrollTop-=frame.top-box.top+8;else if(box.bottom>frame.bottom)nav.scrollTop+=box.bottom-frame.bottom+8;}
 function measure(){const box=body.getBoundingClientRect(),y=scrollY;geometry={top:box.top+y,bottom:box.bottom+y,headings:headings.filter(h=>{const f=h.closest('.front-matter');return !f||f.open;}).map(h=>({node:h,y:h.getBoundingClientRect().top+y}))};geometryDirty=false;}
 function update(){scheduled=false;if(geometryDirty||!geometry)measure();const offset=readerOffset();if(offset!==lastOffset){lastOffset=offset;reading.style.setProperty('--reader-anchor-offset',offset+'px');}
  const total=Math.max(1,geometry.bottom-geometry.top-innerHeight+offset),percent=Math.round(Math.max(0,Math.min(1,(scrollY-geometry.top+offset)/total))*100);
  const output=document.querySelector('#progress-percent'),bar=document.querySelector('#progress-bar');if(output.textContent!==percent+'%'){output.textContent=percent+'%';bar.style.width=percent+'%';}
  const list=geometry.headings;let lo=0,hi=list.length;while(lo<hi){const mid=(lo+hi)>>1;if(list[mid].y<=scrollY+offset+12)lo=mid+1;else hi=mid;}const active=list[Math.max(0,lo-1)]?.node;
  let locationId=pinned||active?.id,link=linksById.get(locationId);
  for(let hidden=link?.closest('ul.toc-children[hidden]');hidden;hidden=link?.closest('ul.toc-children[hidden]')){link=hidden.parentElement?.querySelector(':scope > .toc-row > a[data-toc]');if(link)locationId=link.dataset.toc;}
  if(link!==activeLink){activeLink?.classList.remove('is-active');activeLink?.removeAttribute('aria-current');link?.classList.add('is-active');link?.setAttribute('aria-current','location');activeLink=link;}
  if(Date.now()-lastSave>1200&&scrollY>geometry.top){lastSave=Date.now();writeStorage(key,{id,anchor:active?.id||'',y:Math.round(scrollY),progress:percent,updated:Date.now(),place:window.LibraryReader?.capture?.()||null});}
 }
 function stopJump(){jumpSerial++;heldPlace=null;restoredTop=null;if(jumpFrame)cancelAnimationFrame(jumpFrame);jumpFrame=0;pinned=null;}
 function preserveLayout(change){
  const place=readingPlace();stopJump();const serial=jumpSerial;
  change();geometryDirty=true;void reading.offsetHeight;
  if(!place){requestUpdate();return;}
  heldPlace={place,serial,exact:true,until:Date.now()+400};
  restoreReadingPlace(place,serial,true);
  const settle=()=>{if(serial!==jumpSerial)return;if(restoredTop!==null&&Math.abs(scrollY-restoredTop)>12){stopJump();return;}restoreReadingPlace(place,serial,true);};
  // A resized body and pending image/font layout can settle on the next frames.
  requestAnimationFrame(settle);
  [60,180].forEach(ms=>setTimeout(settle,ms));
 }
 function jump(anchor,initial=false,matchQuery=true){let target;if(typeof anchor==='string'){let key;try{key=decodeURIComponent(anchor);}catch{return;}target=document.getElementById(key);}else if(anchor?.nodeType===1)target=anchor;if(!target)return;if(target.classList.contains('anchor-alias'))target=target.parentElement;if(target.classList.contains('source-continuation')&&params.get('l')==='zh'&&matchQuery)target=document.getElementById(target.id+'--zh')||target;
  stopJump();const serial=jumpSerial;openParents(target);if(target.tagName==='DETAILS')target.open=true;pinned=linksById.has(target.id)?target.id:null;
  requestAnimationFrame(()=>{if(serial!==jumpSerial)return;const q=matchQuery&&params.get('q'),lang=params.get('l'),scope=q?(lang==='zh'?target.querySelector?.('.translation,.heading-chinese'):lang==='en'?(target.querySelector?.('.translation-en,.heading-en')||target.querySelector?.('.original,.heading-original')):lang==='fr'?(target.querySelector?.('.translation-fr,.heading-fr')||target.querySelector?.('.original,.heading-original')):lang?target.querySelector?.('.original,.heading-original'):null)||target:target,mark=q?highlightTarget(scope,q):null,point=mark||target;
   const destination=()=>Math.max(0,scrollY+point.getBoundingClientRect().top-readerOffset());
   const align=()=>{if(serial===jumpSerial){const top=destination();if(Math.abs(scrollY-top)>2)scrollTo({top,behavior:'instant'});}};
   const arrive=()=>{if(serial!==jumpSerial)return;jumpFrame=0;align();geometryDirty=true;update();revealToc(target);flash(mark||target.querySelector?.(':scope > summary,:scope > h2')||target);if(mark){mark.tabIndex=-1;mark.focus?.({preventScroll:true});}setTimeout(()=>{if(serial===jumpSerial){pinned=null;requestUpdate();}},220);};
   if(initial||reduced||mark){align();setTimeout(arrive,70);if(mark)[350,800].forEach(ms=>setTimeout(()=>{align();invalidate();},ms));return;}
   let end=destination(),start=scrollY,distance=end-start;
   // A far chapter jump animates the landing viewport, avoiding painting thousands of skipped screens.
   const travel=Math.max(360,innerHeight*.8);if(Math.abs(distance)>innerHeight*3){start=Math.max(0,end-Math.sign(distance)*travel);scrollTo({top:start,behavior:'instant'});distance=end-start;}
   const duration=Math.min(480,Math.max(220,Math.abs(distance)*.4)),began=performance.now();
   function frame(now){if(serial!==jumpSerial)return;const t=Math.min(1,(now-began)/duration),ease=1-Math.pow(1-t,3);scrollTo({top:start+distance*ease,behavior:'instant'});if(t<1)jumpFrame=requestAnimationFrame(frame);else arrive();}jumpFrame=requestAnimationFrame(frame);
  });
 }
 ['wheel','touchstart','pointerdown'].forEach(type=>addEventListener(type,stopJump,{passive:true}));
 addEventListener('keydown',ev=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(ev.key))stopJump();else if(ev.key==='Escape'&&!ev.defaultPrevented&&!document.querySelector('dialog[open]')&&toc?.classList?.contains('is-open')){ev.preventDefault();toc.classList.remove('is-open');document.querySelector('.mobile-toc-button')?.setAttribute('aria-expanded','false');invalidate();}});
 document.querySelector('.toc-list')?.addEventListener('click',ev=>{const a=ev.target.closest('a[data-toc]');if(!a)return;ev.preventDefault();history.pushState(null,'','#'+a.dataset.toc);toc.classList.remove('is-open');document.querySelector('.mobile-toc-button')?.setAttribute('aria-expanded','false');jump(a.dataset.toc,false,false);});
 document.addEventListener('click',ev=>{if(ev.defaultPrevented||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey||ev.target.closest('mark[data-user-note]'))return;const a=ev.target.closest('a[href]');if(!a||a.target||a.hasAttribute('download'))return;const u=new URL(a.href,location.href);if(u.origin===location.origin&&u.pathname===location.pathname&&u.search===location.search&&u.hash&&document.getElementById(decodeURIComponent(u.hash.slice(1)))){ev.preventDefault();history.pushState(null,'',u.hash);jump(u.hash.slice(1),false,false);}});
 addEventListener('hashchange',()=>{if(location.hash)jump(location.hash.slice(1));});
 if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(invalidate);if(header)observer.observe(header);if(toolbar)observer.observe(toolbar);observer.observe(body);}
 body.addEventListener('load',invalidate,true);body.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',invalidate));addEventListener('resize',invalidate);document.fonts?.ready?.then(invalidate);
 const saved=readStorage(key);let returningFromLogin=false;try{const pending=JSON.parse(sessionStorage.getItem('play-game-archive:return-to-reading:v1')||'null');const target=pending&&new URL(pending.url);returningFromLogin=!previewReading&&pending?.version===1&&target?.origin===location.origin&&target.pathname===location.pathname&&target.search===location.search&&Date.now()-pending.date<86400000;}catch{}if(returningFromLogin){/* The explicit login return will restore its stable position after authentication. */}else if(location.hash){const ready=document.fonts?.ready||Promise.resolve();ready.then(()=>jump(location.hash.slice(1),true));}else if(saved?.place){const ready=document.fonts?.ready||Promise.resolve();ready.then(()=>requestAnimationFrame(()=>{if(!window.LibraryReader?.restore(saved.place)&&saved?.y>400)scrollTo({top:saved.y,behavior:'instant'});invalidate();}));}else if(saved?.y>400)requestAnimationFrame(()=>{scrollTo({top:saved.y,behavior:'instant'});invalidate();});addEventListener('scroll',requestUpdate,{passive:true});update();window.LibraryReader={reveal:element=>jump(element,false,false),resumeAnchor:id=>jump(id,true,false),invalidate,preserveLayout,
 persist(){writeStorage(key,{id,anchor:activeLink?.dataset.toc||'',y:Math.round(scrollY),progress:Number(document.querySelector('#progress-percent')?.textContent.replace('%',''))||0,updated:Date.now(),place:window.LibraryReader.capture()});lastSave=Date.now();},
 capture(){
  const p=readingPlace(true);if(!p||!p.node?.id)return null;let plainCharacter;
  if(Number.isInteger(p.character)){let remaining=p.character,total=0;const walker=document.createTreeWalker(p.layer,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){const take=Math.min(remaining,node.length);if(!node.parentElement?.closest('.page-mark,.source-reference-number,.anchor-alias'))total+=take;remaining-=take;if(remaining<=0)break;}plainCharacter=total;}
  return {id:p.node.id,language:p.language,fraction:p.fraction,gap:p.gap,character:p.character,plainCharacter,characterTop:p.characterTop};
 },
 restore(saved){
  let node=document.getElementById(saved.id);if(!node||!body.contains(node))return false;
  if(node.classList.contains('anchor-alias'))node=node.parentElement;
  for(let parent=node.parentElement;parent&&parent!==body;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  const layer=node.querySelector(layerSelector(saved.language))||node;
  let character=saved.character;
  if(Number.isInteger(saved.plainCharacter)){let remaining=saved.plainCharacter,raw=0;const walker=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT);let text;while(text=walker.nextNode()){if(text.parentElement?.closest('.page-mark,.source-reference-number,.anchor-alias')){raw+=text.length;continue;}if(remaining<text.length){raw+=remaining;break;}remaining-=text.length;raw+=text.length;}character=raw;}
  const p={...saved,character,node,layer};stopJump();restoreReadingPlace(p,jumpSerial,true);return true;
 }
};
}
// Warm only a deliberate same-site navigation; the private worker keeps a bounded in-memory copy.
if(typeof navigator!=='undefined'&&!navigator.connection?.saveData&&!/2g/.test(navigator.connection?.effectiveType||'')){
 const warmed=new Set();let warming=0,intentTimer;
 function hint(event){const a=event.target.closest?.('a.gallery-card,a.bubble-card,.site-header nav a,.search-passage,.back-link');if(!a||event.pointerType==='touch'&&event.type==='pointerover')return;const u=new URL(a.href,location.href);u.hash='';if(u.origin!==location.origin||u.pathname===location.pathname||warmed.has(u.href))return;clearTimeout(intentTimer);intentTimer=setTimeout(()=>{if(warming||warmed.size>=8||document.hidden)return;warmed.add(u.href);warming++;fetch(u.href,{credentials:'same-origin',headers:{Accept:'text/html'},cache:'force-cache'}).then(r=>r.body?.cancel()).catch(()=>{}).finally(()=>warming--);},event.type==='touchstart'?0:100);}
 document.addEventListener('pointerover',hint,{passive:true});document.addEventListener('focusin',hint);document.addEventListener('touchstart',hint,{passive:true});
}

window.Library={compare,initials,sample,selectMixed,pack,searchLocations,queryTerms,matchRanges,groupSearchHits,data:DATA};
})();
