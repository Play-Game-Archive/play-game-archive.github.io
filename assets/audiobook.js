(() => {
  'use strict';
  const root = document.querySelector('.reading-shell[data-entry]');
  const body = document.querySelector('#reading-body');
  const toolbar = root?.querySelector('.reader-actions');
  if (!root || !body || !toolbar || document.querySelector('[data-audiobook]')) return;
  const entryId = root.dataset.entry;
  const item = (window.LIBRARY_DATA || []).find(entry => entry.id === entryId);
  if (!item) return;
  const sourceText = ['books','articles'].includes(item.category) || Boolean(item.textualWork);

  const edition = document.querySelector('meta[name="archive-reading"]')?.content;
  const accountEdition = document.querySelector('meta[name="archive-notes"]')?.content;
  const native = window.speechSynthesis;
  const supported = Boolean(native && window.SpeechSynthesisUtterance);
  const availableAccount = () => {
    if (edition === 'local' && !accountEdition) return 'local';
    if (edition === 'member' && !document.body.hidden && !body.querySelector('[data-reading-gate]')) {
      return window.LibraryAccount?.current?.id || null;
    }
    if (edition === 'preview' && !document.body.hidden) return window.LibraryAccount?.current?.id || null;
    return null;
  };
  const baseLang = lang => String(lang || '').toLowerCase().split(/[-_]/)[0];
  const originalLang = sourceText ? (item.language || 'en') : 'zh-CN';
  const chineseOriginal = baseLang(originalLang) === 'zh';
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.audiobook = '';
  const triggerGlyph=document.createElement('span');triggerGlyph.textContent='听';button.append(triggerGlyph);button.className='audiobook-trigger';button.setAttribute('aria-label','打开听书，可拖动贴边');
  button.setAttribute('aria-controls','audiobook-panel');
  button.setAttribute('aria-expanded','false');
  document.body.append(button);
  const panel=document.createElement('section');
  panel.className='audiobook-panel';panel.id='audiobook-panel';panel.hidden=true;
  panel.setAttribute('aria-labelledby','audiobook-heading');
  panel.innerHTML=`
    <header class="audiobook-header"><h2 id="audiobook-heading">听</h2><div><button type="button" class="audiobook-return" aria-label="展开听书">播放页</button><button type="button" data-tts-minimize>回到原文</button><button type="button" data-tts-close aria-label="停止并关闭听书">×</button></div></header>
    <div class="audiobook-mini-info"><strong></strong><span></span></div>
    <div class="audiobook-now"><div class="audiobook-art"><img alt="" hidden></div><p class="audiobook-book"></p><p class="audiobook-chapter-name"></p><p class="audiobook-lyric" data-tts-lyric></p></div>
    <div class="audiobook-chapter-progress"><label for="tts-chapter-progress">本章进度</label><output data-tts-percent>0%</output><input id="tts-chapter-progress" type="range" min="0" max="1" value="0" step="1" data-tts-chapter-progress></div>
    <div class="audiobook-controls" role="group" aria-label="朗读控制"><button type="button" data-tts-prev>上一句</button><button type="button" data-tts-play>播放</button><button type="button" data-tts-next>下一句</button></div>
    <div class="audiobook-quick"><label class="audiobook-chapter-field">章节<select data-tts-chapter></select></label><label>语速<select data-tts-rate><option value="0.75">0.75×</option><option value="0.9">0.9×</option><option value="1">1×</option><option value="1.15">1.15×</option><option value="1.3">1.3×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label></div>
    <div class="audiobook-bottom"><label>朗读内容<select data-tts-language><option value="original">原文</option><option value="zh">汉译</option></select></label><label>声音<select data-tts-voice></select></label></div>
    <p class="audiobook-status" data-tts-status role="status" aria-live="polite"></p>`;
  document.body.append(panel);
  const field=id=>panel.querySelector('[data-tts-'+id+']');
  const hero=panel.querySelector('.audiobook-now'),miniInfo=panel.querySelector('.audiobook-mini-info');
  const title=document.querySelector('.entry-header h1')?.textContent||item.chinese||item.title;
  hero.querySelector('.audiobook-book').textContent=title;miniInfo.firstElementChild.textContent=title;
  const cover=document.querySelector('.entry-header .entry-media img');
  if(cover?.getAttribute('src')){const img=hero.querySelector('img');img.src=cover.currentSrc||cover.src;img.hidden=false;}
  else hero.querySelector('.audiobook-art').hidden=true;
  if(chineseOriginal){field('language').options[0].textContent='中文原文';field('language').options[1].remove();}
  let account=null,groups=[],groupIndex=0,unitIndex=0,offset=0,language=chineseOriginal?'original':'zh';
  let rate=1,voicePrefs={},mode='idle',generation=0,active=null,sentences=[],sentenceIndex=0;
  let lastMessage='',endReached=false,systemInterruption=false,mark=null,highlightRange=null,highlightKey='',highlightRects=[],lastSaved=0;
  const storageKey=id=>'play-game-archive:tts:v1:'+encodeURIComponent(id)+':'+encodeURIComponent(entryId);
  function save(force=false){
    if(!account||(!force&&Date.now()-lastSaved<750))return;
    const g=currentGroup(),u=currentUnit();if(!g||!u)return;
    try{localStorage.setItem(storageKey(account),JSON.stringify({version:1,contentHash:item.contentHash||'',chapterId:g.id,unitId:u.id,offset,language,rate,voices:voicePrefs,finished:endReached}));lastSaved=Date.now();}catch{}
  }
  function read(){
    try{const value=JSON.parse(localStorage.getItem(storageKey(account))||'null');return value?.version===1?value:null;}catch{return null;}
  }
  function currentGroup(){return groups[groupIndex];}
  function currentUnit(){return currentGroup()?.units[unitIndex];}
  function languageHasText(g,lang){return !!g?.units.some(u=>lang==='zh'?u.hasZh:u.hasOriginal);}
  function selectInitialLanguage(){
    language=chineseOriginal||document.documentElement.dataset.language==='original'?'original':'zh';
    if(!languageHasText(currentGroup(),language))language='original';
  }
  function normalizedVoiceName(name){
    return String(name||'').normalize('NFKC').replace(/\s*\((?:enhanced|premium|compact|增强|高级|优质|高品質|高质量)\)\s*$/i,'').trim();
  }
  const maleVoice=/\b(?:Daniel|Alex|Fred|George|Arthur|Tom|Aaron|Oliver|Lee|Jorge|Diego|Juan|Carlos|Thomas|Nicolas|Pierre|Henri|Jürgen|Markus|Hans|Yannick|Otoya|Takumi|Hattori|Yunxi|Yunyang|Li-mu|Limu|Rocko|Eddy|Yuri|Damien|Finn|Gordon|Rishi|Martin|Luciano|Luca|Federico|Google UK English Male)\b|男声|男性|云希|云扬|云健|云泽|李沐|李牧|小宇|小明|小刚|男音/i;
  const femaleVoice=/\b(?:Samantha|Karen|Moira|Tessa|Serena|Victoria|Susan|Fiona|Zira|Ava|Allison|Am[eé]lie|Audrey|Aur[eé]lie|Flo|Anna|Petra|Vicki|Yuna|Mei-Jia|Meijia|Ting-Ting|Tingting|Kyoko|O-ren|Mizuki|Nanami|Milena|M[oó]nica|Paulina|Luciana|Alice|Martha|Sara|Carmit|Google UK English Female)\b|女声|女性|美嘉|婷婷|美佳|晓晓|晓伊|晓秋|女音/i;
  function voiceGender(v){const n=String(v.name||'');if(maleVoice.test(n))return 'male';if(femaleVoice.test(n))return 'female';return '';}
  function voiceName(v){return normalizedVoiceName(v.name)||v.lang;}
  function getVoiceOptions(){
    const lang=language==='zh'?'zh':baseLang(originalLang);
    const values=(native?.getVoices?.()||[]).filter(v=>v.localService===true&&baseLang(v.lang)===lang);
    const quality=v=>Number(/enhanced|premium|增强|高级/i.test(v.name))*3+Number(v.default);
    values.sort((a,b)=>quality(b)-quality(a)||voiceName(a).localeCompare(voiceName(b)));
    const byName=new Map();for(const v of values){const key=voiceName(v).toLowerCase();if(!byName.has(key))byName.set(key,v);}const unique=[...byName.values()];
    const women=unique.filter(v=>voiceGender(v)==='female').slice(0,2);
    const men=unique.filter(v=>voiceGender(v)==='male').slice(0,2);
    const known=women.concat(men);
    const unknown=unique.filter(v=>!voiceGender(v)).slice(0,Math.max(0,4-known.length));
    return known.concat(unknown);
  }
  function selectedVoice(){
    const options=getVoiceOptions();return options.find(v=>v.voiceURI===voicePrefs[language])||options.find(v=>voiceGender(v)==='male')||options[0]||null;
  }
  function refreshVoices(){
    const el=field('voice'),options=getVoiceOptions(),voice=selectedVoice();
    const counts={female:0,male:0,unknown:0};
    el.replaceChildren(...options.map(v=>{
      const gender=voiceGender(v)||'unknown',label=(gender==='female'?'女声':gender==='male'?'男声':'声音')+(++counts[gender]);
      const option=new Option(label,v.voiceURI);option.title=voiceName(v);return option;
    }));
    if(!options.length)el.append(new Option('暂无本机声音',''));
    el.disabled=!options.length;if(voice)el.value=voice.voiceURI;
  }
  const sentenceCache=new WeakMap();
  function buildSentences(keepUnit=unitIndex,keepOffset=offset){
    const g=currentGroup();sentences=[];if(!g){sentenceIndex=0;return;}
    let languages=sentenceCache.get(g);if(!languages){languages=new Map();sentenceCache.set(g,languages);}
    if(!languages.has(language)){
      const rows=[];let total=0;
      for(let i=0;i<g.units.length;i++){
        const unit=g.units[i],text=textOf(unit,language),lang=unitLang(unit);
        let ranges;
        try{ranges=[...new Intl.Segmenter(lang,{granularity:'sentence'}).segment(text)].map(seg=>[seg.index,seg.index+seg.segment.length]);}catch{
          ranges=[];let start=0;for(const m of text.matchAll(/[。！？.!?]+[”’」』")）]*/gu)){ranges.push([start,m.index+m[0].length]);start=m.index+m[0].length;}if(start<text.length)ranges.push([start,text.length]);
        }
        for(let [a,b] of ranges){while(a<b&&/\s/u.test(text[a]))a++;while(b>a&&/\s/u.test(text[b-1]))b--;if(b>a)rows.push({unit,unitIndex:i,start:a,end:b,source:text,text:text.slice(a,b),lang,position:total+a});}
        total+=text.length;
      }
      languages.set(language,{rows,total});
    }
    const {rows,total}=languages.get(language);sentences=rows;
    field('chapter-progress').max=String(Math.max(1,total||0));
    const exact=sentences.findIndex(s=>s.unitIndex===keepUnit&&s.start<=keepOffset&&keepOffset<s.end);
    const following=sentences.findIndex(s=>s.unitIndex>keepUnit||s.unitIndex===keepUnit&&s.start>=keepOffset);
    sentenceIndex=Math.max(0,exact>=0?exact:following>=0?following:sentences.length-1);
    const row=sentences[sentenceIndex];if(row){unitIndex=row.unitIndex;offset=Math.min(row.end-1,Math.max(row.start,exact>=0?keepOffset:row.start));}
  }
  function chapterProgress(){
    const row=sentences[sentenceIndex],bar=field('chapter-progress'),total=Number(bar.max)||1;
    const pos=row?Math.max(0,row.position+offset-row.start):0;
    const value=endReached?total:Math.min(total,pos);
    if(!bar.matches(':active'))bar.value=String(value);bar.disabled=!sentences.length;
    const percent=Math.round(100*value/total);field('percent').textContent=percent+'%';bar.setAttribute('aria-valuetext','本章 '+percent+'%');
    field('prev').disabled=sentenceIndex<=0;field('next').disabled=sentenceIndex>=sentences.length-1;
    miniInfo.lastElementChild.textContent=(currentGroup()?.label||'')+' · '+percent+'%';
  }
  function displayLyrics(row,at){
    const lyric=field('lyric');if(!row){lyric.replaceChildren();return;}
    let said=lyric.firstElementChild,rest=lyric.lastElementChild;
    if(!said){said=document.createElement('span');rest=document.createElement('span');lyric.append(said,rest);}
    const n=Math.max(0,Math.min(row.text.length,at-row.start));said.textContent=row.text.slice(0,n);rest.textContent=row.text.slice(n);
  }
  function render(message){
    if(message!==undefined)lastMessage=message;
    const g=currentGroup();field('chapter').value=g?.id||'';field('language').value=language;field('rate').value=String(rate);
    if(!chineseOriginal)field('language').options[1].disabled=!languageHasText(g,'zh');
    hero.querySelector('.audiobook-chapter-name').textContent=g?.label||'';
    field('play').textContent=mode==='playing'?'暂停':mode==='paused'?'继续':'播放';
    field('play').disabled=!account||!sentences.length||!supported||!selectedVoice();
    button.classList.toggle('audiobook-onair',mode==='playing');displayLyrics(sentences[sentenceIndex],offset);chapterProgress();
    field('status').textContent=!supported?'此浏览器不支持系统朗读。':!selectedVoice()&&account?'未检测到这种语言的本机声音。':lastMessage;
  }
  const excluded = '.entry-citations,[data-reading-gate],.anchor-alias,.page-mark,.source-reference-number,.source-editorial-note,[aria-hidden="true"],script,style';
  const isInside = (a,b) => a && b && (a === b || a.contains(b));
  const clean = element => {
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode(node) { return node.parentElement?.closest(excluded) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }
    });
    const parts = []; let before = null;
    while (walk.nextNode()) {
      const node=walk.currentNode;
      const block=node.parentElement?.closest('p,li,blockquote,dd,dt,pre,td,th,figcaption');
      if(parts.length && block!==before) parts.push(' ');
      parts.push(node.nodeValue);before=block;
    }
    return parts.join('').replace(/\s+/gu,' ').trim();
  };
  const layer = (el, lang) => {
    const z = el.querySelector(':scope > .translation,:scope > .heading-chinese');
    const o = el.querySelector(':scope > .original,:scope > .heading-original');
    if (o || z) return lang === 'zh' ? z : (o || (chineseOriginal ? z : null));
    if (lang === 'zh') return baseLang(el.getAttribute('lang') || originalLang) === 'zh' ? el : null;
    return el;
  };
  const textOf = (unit,lang) => {
    if(unit.intro) return lang==='zh'||unit.hasOriginal ? clean(unit.el) : '';
    const el = layer(unit.el,lang);
    return el ? clean(el) : '';
  };
  const unitLang = unit => unit.intro ? 'zh-CN' : (layer(unit.el,language)?.getAttribute('lang') || (language === 'zh' ? 'zh-CN' : originalLang));
  const headingLabel = el => {
    const zh = el.querySelector(':scope > .heading-chinese');
    const en = el.querySelector(':scope > .heading-original');
    return (zh && clean(zh)) || (en && clean(en)) || clean(el) || '未命名章节';
  };
  const chapterTitle = el => [...el.querySelectorAll(':scope > .heading-original,:scope > .heading-chinese')].map(clean).filter(Boolean).concat(clean(el));
  const isPart = el => chapterTitle(el).some(x => /^(?:part|book|section)\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five)\b|^第[一二三四五六七八九十百〇零两\d]+[单部篇卷](?:元|分)?(?:\s|[：:、.]|$)/iu.test(x));
  const isExplicitChapter = el => chapterTitle(el).some(x => /^(?:chapter\s+(?:\d+|[ivxlcdm]+)\b|\d+[.、:]?\s+(?!\d)|第[一二三四五六七八九十百〇零两\d]+章)/iu.test(x));
  // Respect top-level units/parts, and the chapter level nested within each part.
  const collect = () => {
    const candidates = [...body.querySelectorAll('h1[data-heading][id],h2[data-heading][id],h3[data-heading][id],h4[data-heading][id],h5[data-heading][id],h6[data-heading][id],.bilingual-pair[id],.reading-block[id],.source-note-pair[id],.source-caption[id],.source-code-pair[id],.source-index-entry[id]')]
      .filter(el => !el.closest(excluded) && !el.parentElement?.closest('.bilingual-pair,.reading-block,.source-note-pair,.source-caption,.source-code-pair,.source-index-entry'));
    const introduction=body.querySelector('.entry-summary');
    const introUnits=[...(introduction?.querySelectorAll(':scope > p,:scope > ul,:scope > ol,:scope > blockquote') || [])]
      .filter(el=>clean(el)).map((el,n)=>({el,id:el.id||'entry-intro-tts-'+(n+1),hasOriginal:!sourceText||chineseOriginal,hasZh:true,intro:true}));
    const isHeading = el => /^H[1-6]$/.test(el.tagName);
    const depth = el => Number(el.tagName.slice(1));
    const front = body.querySelector('details.front-matter');
    const mainHeadings = candidates.filter(el => isHeading(el) && !isInside(front,el));
    const shallow = Math.min(9,...mainHeadings.map(depth));
    const found = introUnits.length ? [{id:'entry-intro',label:'简介',heading:introduction,frontMatter:false,units:introUnits,part:''}] : [];
    let current = null, partLevel = null, part = '';
    function chapter(id,label,node,frontMatter=false) {
      current = {id,label,heading:node,frontMatter,units:[],part:part};
      found.push(current);
    }
    for (const el of candidates) {
      const inFront = isInside(front,el);
      if (inFront) {
        if (!current?.frontMatter) { part=''; chapter(front.id || 'front-matter','前置内容',front,true); }
      } else {
        if (current?.frontMatter) current = null;
        if (isHeading(el)) {
          const level = depth(el);
          if (isPart(el)) {
            part = headingLabel(el);
            partLevel = level;
            current = null;
            // A part heading is structural; the following chapter is not merged with it.
            continue;
          }
          if (partLevel !== null && level <= partLevel) { partLevel = null; part = ''; }
          const newChapter = isExplicitChapter(el) || (partLevel === null ? level === shallow : level === partLevel + 1);
          if (!current || newChapter) chapter(el.id,headingLabel(el),el);
        }
        if (!current) chapter(el.id,part ? part+' · 正文' : '正文',el);
      }
      const o = layer(el,'original'), z=layer(el,'zh');
      const hasOriginal=Boolean(o && clean(o)), hasZh=Boolean(z && clean(z));
      if (!hasOriginal && !hasZh) continue;
      current.units.push({el,id:el.id,hasOriginal,hasZh});
    }
    return found.filter(group => group.units.length);
  };
  function groupFromReader() {
    const id = window.LibraryReader?.capture?.()?.id;
    const anchor = id && document.getElementById(id);
    if (anchor && (!sourceText || !anchor.closest('.entry-summary'))) {
      const exact = groups.findIndex(g => isInside(g.heading,anchor) || g.units.some(u => isInside(u.el,anchor) || isInside(anchor,u.el)));
      if (exact >=0) return exact;
      // Structural part headings themselves do not contribute spoken text.
      const following = groups.findIndex(g => anchor.compareDocumentPosition(g.heading) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (following>=0) return following;
    }
    return Math.max(0,groups.findIndex(g => !g.frontMatter && g.id!=='entry-intro'));
  }
  function sentenceRange(el,start,end) {
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement?.closest(excluded)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
    let pending=false,lastBlock=null,at=0,started=false,first=null,last=null;
    while(walker.nextNode()){
      const n=walker.currentNode,block=n.parentElement?.closest('p,li,blockquote,dd,dt,pre,td,th,figcaption');
      if(started&&block!==lastBlock)pending=true;lastBlock=block;
      for(let i=0;i<n.length;i++){
        const ch=n.nodeValue[i];if(/\s/u.test(ch)){if(started)pending=true;continue;}
        if(pending&&started){at++;pending=false;}
        if(at>=start&&at<end){if(!first)first=[n,i];last=[n,i+1];}
        at++;started=true;if(at>=end)break;
      }
      if(at>=end)break;
    }
    if(!first||!last)return null;
    const r=document.createRange();r.setStart(...first);r.setEnd(...last);return r;
  }
  function clearHighlight(removeSpoken=true) {
    if(removeSpoken)try{window.CSS?.highlights?.delete('audiobook-spoken');}catch{}
    try{window.CSS?.highlights?.delete('audiobook-current');}catch{}
    highlightRects.forEach(x=>x.remove());highlightRects=[];highlightRange=null;highlightKey='';
  }
  function paintRects() {
    highlightRects.forEach(x=>x.remove());highlightRects=[];
    if(!highlightRange||window.CSS?.highlights)return;
    for(const r of highlightRange.getClientRects()){
      if(!r.width||!r.height)continue;
      const box=document.createElement('span');box.className='audiobook-sentence-rect';box.setAttribute('aria-hidden','true');
      Object.assign(box.style,{left:scrollX+r.left+'px',top:scrollY+r.top+'px',width:r.width+'px',height:r.height+'px'});
      document.body.append(box);highlightRects.push(box);
    }
  }
  function followSentence(force=false) {
    if(!highlightRange||document.visibilityState==='hidden'||(!panel.hidden&&!panel.classList.contains('audiobook-mini')))return;
    paintRects();const rect=highlightRange.getBoundingClientRect();
    if(!rect.height)return;
    const top=Math.max(50,parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'))||0);
    const panelRect=panel.hidden?null:panel.getBoundingClientRect();
    const bottom=panelRect?.width>innerWidth*.68?Math.max(top+80,panelRect.top-10):innerHeight-80;
    if(force||rect.top<top+30||rect.bottom>bottom)window.scrollTo({top:Math.max(0,scrollY+rect.top-(top+Math.max(40,(bottom-top)/3))),behavior:'smooth'});
  }

  function showCurrent(force=false){
    const row=sentences[sentenceIndex];if(!row)return;
    unitIndex=row.unitIndex;offset=Math.max(row.start,Math.min(row.end-1,offset));
    displayLyrics(row,offset);chapterProgress();
    const element=row.unit.intro?row.unit.el:layer(row.unit.el,language);if(!element)return;
    if(mark!==row.unit.el){mark?.classList.remove('audiobook-speaking');mark=row.unit.el;mark.classList.add('audiobook-speaking');}
    const key=[row.unit.id,language,row.start,row.end].join(':');
    if(key!==highlightKey){
      clearHighlight(false);
      for(let p=element.parentElement;p&&p!==body;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
      const view=document.documentElement.dataset.language;
      if((language==='zh'&&view==='original')||(language==='original'&&view==='zh'&&!chineseOriginal))document.querySelector('.language-switch [data-language="'+language+'"]')?.click();
      highlightRange=sentenceRange(element,row.start,row.end);highlightKey=key;
      if(highlightRange)try{if(window.CSS?.highlights&&window.Highlight)CSS.highlights.set('audiobook-current',new Highlight(highlightRange));else paintRects();}catch{paintRects();}
      followSentence(force);
    }else if(force)followSentence(true);
    if(window.CSS?.highlights&&window.Highlight){
      const sung=sentenceRange(element,row.start,offset);
      if(sung)CSS.highlights.set('audiobook-spoken',new Highlight(sung));else CSS.highlights.delete('audiobook-spoken');
    }
  }
  // MediaSession exposes standard transport controls on platforms that publish speech as media.
  // No silent or unrelated audio is played; the active utterance is the single source of truth.
  function mediaState(state){
    try{if(navigator.audioSession)navigator.audioSession.type=state==='playing'?'playback':'auto';}catch{}
    if(!navigator.mediaSession)return;
    try{
      if(state==='none'){navigator.mediaSession.metadata=null;navigator.mediaSession.setPositionState();navigator.mediaSession.playbackState='none';return;}
      const art=hero.querySelector('.audiobook-art img');
      navigator.mediaSession.metadata=new MediaMetadata({title,artist:'玩/游戏资料馆',album:currentGroup()?.label||'听',artwork:art.src?[{src:art.src}]:[]});
      navigator.mediaSession.playbackState=state;
    }catch{}
    const actions={play:()=>{if(mode!=='playing')play();},pause:()=>{if(mode==='playing')pause();},stop:()=>{pause();mediaState('none');},
      previoustrack:()=>step(-1,true),nexttrack:()=>step(1,true)};
    for(const [key,action] of Object.entries(actions))try{navigator.mediaSession.setActionHandler(key,action);}catch{}
  }
  function cancelSpeech(nextMode='idle',preserve=true){
    generation++;
    active=null;systemInterruption=false;
    try{native?.cancel();}catch{}
    mode=nextMode;if(preserve)save(true);
    mediaState(nextMode==='paused'?'paused':'none');
  }
  // Each spoken chunk belongs to exactly one sentence. The cursor is independent of late
  // boundary events from a canceled utterance, which cannot alter the selected sentence.
  function chunkEnd(row,at){
    const limit=/^(zh|ja|ko)$/i.test(baseLang(row.lang))?120:220;
    let end=Math.min(row.end,at+limit);
    if(end<row.end){
      if(/[\uDC00-\uDFFF]/u.test(row.source[end]))end--;
      const candidate=row.source.slice(at,end),floor=Math.floor(candidate.length*.6);
      for(let i=candidate.length-1;i>=floor;i--)if(/[\s，、；：,;:]/u.test(candidate[i])){end=at+i+1;break;}
    }
    return Math.max(at+1,end);
  }
  function speak(token){
    if(token!==generation||mode!=='playing')return;
    if(availableAccount()!==account){resetAccount();return;}
    const row=sentences[sentenceIndex],voice=selectedVoice();
    if(!row||!voice){pause();return;}
    // Select a single sentence and retain it until onend, even for long chunks.
    offset=Math.max(row.start,Math.min(row.end-1,offset));unitIndex=row.unitIndex;
    let start=offset;
    while(start<row.end&&/\s/u.test(row.source[start]))start++;
    if(start>=row.end){advance(token);return;}
    const end=chunkEnd(row,start),raw=row.source.slice(start,end).trimEnd();
    if(!raw){advance(token);return;}
    const u=new SpeechSynthesisUtterance(raw);u.lang=voice.lang;u.voice=voice;u.rate=rate;
    const current={utterance:u,token,row,start,end};active=current;
    const valid=()=>active===current&&generation===token&&mode==='playing'&&row===sentences[sentenceIndex];
    offset=start;showCurrent();render('');
    u.onstart=()=>{if(valid()){mediaState('playing');showCurrent();}};
    u.onboundary=event=>{
      if(!valid())return;
      const at=Number(event.charIndex);
      if(Number.isFinite(at)&&at>=0)offset=Math.max(offset,Math.min(end-1,start+at));
      showCurrent();save();
    };
    u.onend=()=>{
      if(!valid())return;active=null;
      if(end<row.end){offset=end;speak(token);return;}
      advance(token);
    };
    u.onerror=event=>{
      if(!valid())return;active=null;mode='paused';mediaState('paused');save(true);
      if(event.error==='not-allowed')render('请点击继续播放。');
      else if(event.error==='interrupted'||event.error==='canceled'){systemInterruption=true;render('');}
      else render('系统朗读暂时中断，请点击继续。');
    };
    u.onpause=()=>{if(valid()&&document.visibilityState==='visible')mediaState('paused');};
    u.onresume=()=>{if(valid())mediaState('playing');};
    try{native.speak(u);}catch{if(valid()){active=null;mode='paused';render('系统朗读暂时不可用。');mediaState('paused');}}
  }
  function advance(token){
    if(token!==generation||mode!=='playing')return;
    if(sentenceIndex+1<sentences.length){
      sentenceIndex++;offset=sentences[sentenceIndex].start;unitIndex=sentences[sentenceIndex].unitIndex;save(true);speak(token);return;
    }
    if(groupIndex+1<groups.length){
      groupIndex++;unitIndex=0;offset=0;endReached=false;
      if(!languageHasText(currentGroup(),language))language='original';
      buildSentences();refreshVoices();render('');
      if(sentences.length&&selectedVoice()){save(true);speak(token);return;}
    }
    endReached=true;mode='idle';active=null;mediaState('none');save(true);render('');
  }
  function play(){
    if(!account||availableAccount()!==account||!selectedVoice()||!sentences.length)return;
    if(mode==='playing'){pause();return;}
    if(endReached){sentenceIndex=0;unitIndex=sentences[0].unitIndex;offset=sentences[0].start;endReached=false;}
    systemInterruption=false;mode='playing';mediaState('playing');speak(++generation);
  }
  function pause(){
    cancelSpeech('paused');render('');
  }
  function selectSentence(index,autoplay=false){
    if(index<0||index>=sentences.length)return;
    const running=autoplay||mode==='playing';
    cancelSpeech(running?'paused':mode==='paused'?'paused':'idle',false);
    sentenceIndex=index;unitIndex=sentences[index].unitIndex;offset=sentences[index].start;endReached=false;
    showCurrent(true);save(true);render('');
    if(running)play();
  }
  function step(delta,autoplay=false){selectSentence(sentenceIndex+delta,autoplay);}
  function seekChapter(value){
    if(!sentences.length)return;
    const at=Math.max(0,Number(value)||0);let low=0,high=sentences.length-1;
    while(low<high){const middle=Math.ceil((low+high)/2);if(sentences[middle].position<=at)low=middle;else high=middle-1;}
    selectSentence(low);
  }
  function setGroup(index){
    if(index<0||index>=groups.length)return;
    const running=mode==='playing';cancelSpeech('idle',false);
    groupIndex=index;unitIndex=0;offset=0;endReached=false;
    if(!languageHasText(currentGroup(),language))language='original';
    buildSentences();refreshVoices();showCurrent(true);save(true);render('');
    if(running)play();
  }
  function setPlayerAddress(expanded){
    const u=new URL(location.href);
    if(expanded&&u.searchParams.get('listen')!=='1'){u.searchParams.set('listen','1');history.pushState({...history.state,archivePlayer:entryId},'',u);}
    else if(!expanded&&u.searchParams.has('listen')){u.searchParams.delete('listen');const state={...history.state};delete state.archivePlayer;history.replaceState(state,'',u);}
  }
  function minimizePanel(mini,updateAddress=true){
    if(updateAddress)setPlayerAddress(!mini);
    panel.classList.toggle('audiobook-mini',mini);
    field('minimize').textContent=mini?'收起':'回到原文';
    field('minimize').setAttribute('aria-label',mini?'收为圆形听书按钮':'回到原文，继续朗读');
    if(mini){panel.querySelector('.audiobook-return').focus({preventScroll:true});requestAnimationFrame(()=>showCurrent(true));}
    else field('minimize').focus({preventScroll:true});
  }
  function login(){
    setPlayerAddress(true);
    if(window.LibraryAccess?.login){window.LibraryAccess.login({action:'listen',message:'登入后使用听书。'});return;}
    window.LibraryAccount?.open?.('登入后使用听书。');
  }
  function open(){
    const eligible=availableAccount();
    if(!eligible){Promise.race([Promise.resolve(window.LibraryAccount?.ready),new Promise(resolve=>setTimeout(resolve,1800))]).then(()=>{if(availableAccount())open();else login();},login);return;}
    if(account!==eligible||!groups.length){
      if(account)resetAccount();
      account=eligible;groups=collect();groupIndex=groupFromReader();unitIndex=0;offset=0;endReached=false;selectInitialLanguage();
      const saved=read();
      if(saved){
        rate=[.75,.9,1,1.15,1.3,1.5,1.75,2].includes(saved.rate)?saved.rate:1;voicePrefs={original:saved.voices?.original,zh:saved.voices?.zh};
        if(saved.chapterId===currentGroup()?.id){
          const position=currentGroup().units.findIndex(u=>u.id===saved.unitId);
          if(position>=0&&(!saved.contentHash||!item.contentHash||saved.contentHash===item.contentHash)){unitIndex=position;offset=Math.max(0,saved.offset||0);}
          if(!chineseOriginal&&saved.language==='zh'&&languageHasText(currentGroup(),'zh'))language='zh';
          else if(saved.language==='original')language='original';
        }
      }
      const anchor=window.LibraryReader?.capture?.()?.id,element=anchor&&document.getElementById(anchor);
      if(element&&(!saved||saved.chapterId!==currentGroup()?.id)){
        const found=currentGroup()?.units.findIndex(u=>isInside(u.el,element)||isInside(element,u.el));
        if(found>=0)unitIndex=found;
      }
      field('chapter').replaceChildren(...groups.map(g=>new Option(g.part?g.part+' / '+g.label:g.label,g.id)));
      buildSentences();
    }
    refreshVoices();render('');panel.hidden=false;minimizePanel(false);button.hidden=true;button.setAttribute('aria-expanded','true');field('play').focus({preventScroll:true});
  }
  function close(){
    cancelSpeech('idle');clearHighlight();mark?.classList.remove('audiobook-speaking');mark=null;
    setPlayerAddress(false);panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');restoreButton();button.focus({preventScroll:true});
  }
  function resetAccount(){
    cancelSpeech('idle');clearHighlight();mark?.classList.remove('audiobook-speaking');mark=null;
    account=null;groups=[];sentences=[];groupIndex=unitIndex=sentenceIndex=offset=0;voicePrefs={};endReached=false;
    field('chapter').replaceChildren();field('lyric').replaceChildren();hero.querySelector('.audiobook-chapter-name').textContent='';field('status').textContent='';
    panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');setPlayerAddress(false);restoreButton();
  }
  const buttonPositionKey='play-game-archive:listen-button:v1';
  let buttonPosition,drag=null,ignoreClick=false;
  try{const saved=JSON.parse(localStorage.getItem(buttonPositionKey)||'null');if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y)&&['','left','right'].includes(saved.dock))buttonPosition=saved;}catch{}
  function viewportBounds(){
    return {width:document.documentElement.clientWidth,height:window.innerHeight};
  }
  function placeButton(x,y,dock='',savePosition=false){
    const {width,height}=viewportBounds(),size=button.offsetHeight||52;
    const inset=8,visible=Math.round(size*.60);
    const top=Math.min(Math.max(inset,y),Math.max(inset,height-size-inset));
    const left=dock==='left'?0:dock==='right'?width-visible:Math.min(Math.max(inset,x),Math.max(inset,width-size-inset));
    button.style.left=left+'px';button.style.top=top+'px';button.style.right='auto';button.style.bottom='auto';
    button.dataset.dock=dock;buttonPosition={x:left/Math.max(1,width-size),y:top/Math.max(1,height-size),dock};
    button.setAttribute('aria-label',dock?'听书，已贴边；点击或向内拖动展开':'打开听书，可拖动贴边');
    if(savePosition)try{localStorage.setItem(buttonPositionKey,JSON.stringify(buttonPosition));}catch{}
  }
  function restoreButton(){
    if(!buttonPosition||button.hidden)return;
    const {width,height}=viewportBounds(),size=button.offsetHeight||52;
    placeButton(buttonPosition.x*(width-size),buttonPosition.y*(height-size),buttonPosition.dock);
  }
  function beginDrag(id,x,y){
    const b=button.getBoundingClientRect();
    drag={id,x,y,dx:x-b.left,dy:y-b.top,moved:false};ignoreClick=false;
  }
  function moveDrag(id,x,y){
    if(!drag||drag.id!==id)return;
    if(!drag.moved&&Math.hypot(x-drag.x,y-drag.y)<6)return;
    drag.moved=true;button.classList.add('audiobook-dragging');
    const {width}=viewportBounds(),size=button.offsetHeight,left=x-drag.dx;
    const dock=left<2?'left':left+size>width-2?'right':'';
    placeButton(left,y-drag.dy,dock);
  }
  function endDrag(id){
    if(!drag||drag.id!==id)return;
    if(drag.moved){
      const {width}=viewportBounds(),b=button.getBoundingClientRect();
      const dock=b.left<18?'left':b.right>width-18?'right':'';
      placeButton(b.left,b.top,dock,true);ignoreClick=true;
    }
    drag=null;button.classList.remove('audiobook-dragging');
  }
  button.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    beginDrag(e.pointerId,e.clientX,e.clientY);
    try{button.setPointerCapture(e.pointerId);}catch{}
  });
  window.addEventListener('pointermove',e=>moveDrag(e.pointerId,e.clientX,e.clientY));
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>endDrag(e.pointerId));
  button.addEventListener('mousedown',e=>{if(e.button===0&&!drag)beginDrag('mouse',e.clientX,e.clientY);});
  window.addEventListener('mousemove',e=>moveDrag('mouse',e.clientX,e.clientY));
  window.addEventListener('mouseup',()=>endDrag('mouse'));
  button.addEventListener('touchstart',e=>{const t=e.changedTouches[0];if(!drag&&t)beginDrag('touch-'+t.identifier,t.clientX,t.clientY);},{passive:true});
  window.addEventListener('touchmove',e=>{for(const t of e.changedTouches)moveDrag('touch-'+t.identifier,t.clientX,t.clientY);if(drag?.moved&&String(drag.id).startsWith('touch-')&&e.cancelable)e.preventDefault();},{passive:false});
  for(const type of ['touchend','touchcancel'])window.addEventListener(type,e=>{for(const t of e.changedTouches)endDrag('touch-'+t.identifier);});
  button.addEventListener('click',()=>{
    if(ignoreClick){ignoreClick=false;return;}
    if(button.dataset.dock){const b=button.getBoundingClientRect(),{width}=viewportBounds();
      placeButton(button.dataset.dock==='left'?10:width-button.offsetHeight-10,b.top,'',true);return;}
    if(panel.hidden)open();else minimizePanel(!panel.classList.contains('audiobook-mini'));
  });
  addEventListener('resize',restoreButton);
  requestAnimationFrame(restoreButton);
  field('close').addEventListener('click',close);
  panel.querySelector('.audiobook-return').addEventListener('click',()=>minimizePanel(false));
  field('minimize').addEventListener('click',()=>{
    if(!panel.classList.contains('audiobook-mini'))minimizePanel(true);
    else{panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');restoreButton();button.focus({preventScroll:true});showCurrent(true);}
  });
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();if(panel.classList.contains('audiobook-mini'))close();else minimizePanel(true);}});
  field('chapter').addEventListener('change',e=>setGroup(groups.findIndex(g=>g.id===e.target.value)));
  field('chapter-progress').addEventListener('input',e=>{field('percent').textContent=Math.round(100*Number(e.target.value)/Math.max(1,Number(e.target.max)))+'%';});
  field('chapter-progress').addEventListener('change',e=>seekChapter(e.target.value));
  field('language').addEventListener('change',e=>{
    const running=mode==='playing',u=unitIndex;cancelSpeech('idle',false);language=e.target.value;offset=0;endReached=false;
    buildSentences(u,0);refreshVoices();showCurrent(true);save(true);render('');if(running)play();
  });
  field('voice').addEventListener('change',e=>{
    const running=mode==='playing';cancelSpeech('idle',false);voicePrefs[language]=e.target.value;save(true);render('');if(running)play();
  });
  field('rate').addEventListener('change',e=>{
    const running=mode==='playing';cancelSpeech('idle',false);rate=Number(e.target.value)||1;save(true);render('');if(running)play();
  });
  field('play').addEventListener('click',play);field('prev').addEventListener('click',()=>step(-1));field('next').addEventListener('click',()=>step(1));
  native?.addEventListener?.('voiceschanged',()=>{if(account){refreshVoices();render('');}});
  document.addEventListener('visibilitychange',()=>{
    if(!account)return;
    if(document.visibilityState==='hidden'){if(mode==='playing'){mediaState('playing');save(true);}return;}
    if(systemInterruption&&mode==='paused'){systemInterruption=false;play();showCurrent(true);return;}
    if(mode==='playing'){
      // Some browsers suspend an utterance in the background. On returning, resume it
      // from the last confirmed word boundary rather than advancing blindly.
      if(native?.paused){try{native.resume();}catch{}}
      else if(!native?.speaking){generation++;active=null;try{native.cancel();}catch{}speak(generation);}
      mediaState('playing');
    }
    showCurrent(true);
  });
  addEventListener('resize',paintRects);
  addEventListener('archive-account-change',()=>{if(account&&availableAccount()!==account)resetAccount();});
  window.LibraryAccount?.onChange?.(next=>{if(account&&account!=='local'&&next?.id!==account)resetAccount();});
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='private-logout'&&account)resetAccount();});
  if(edition==='member')new MutationObserver(()=>{if(account&&availableAccount()!==account)resetAccount();}).observe(document.body,{attributes:true,attributeFilter:['hidden']});
  addEventListener('popstate',()=>{if(new URL(location.href).searchParams.get('listen')==='1'){if(!account||panel.hidden)open();else minimizePanel(false,false);}else if(account&&!panel.hidden)minimizePanel(true,false);});
  addEventListener('pagehide',()=>{if(account)cancelSpeech('idle');});
  if(new URL(location.href).searchParams.get('listen')==='1')Promise.resolve(window.LibraryAccount?.ready).then(()=>{if(availableAccount())open();}).catch(()=>{});
  window.LibraryAudiobook={open,stop:()=>{cancelSpeech('idle');render('');},minimize:()=>minimizePanel(true)};
})();
