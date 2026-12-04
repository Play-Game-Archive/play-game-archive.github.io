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
  const panel = document.createElement('section');
  panel.className = 'audiobook-panel';
  panel.id = 'audiobook-panel';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby','audiobook-heading');
  panel.innerHTML = `<header class="audiobook-header"><h2 id="audiobook-heading">听</h2><div><button type="button" data-tts-minimize aria-label="收起或展开有声书" aria-expanded="true">收起</button><button type="button" data-tts-close aria-label="关闭有声书">×</button></div></header>
    <p class="audiobook-local">普通话音轨在设备上生成。初次播放约需下载 51 MB 语音包。</p>
    <div class="audiobook-fields">
      <label class="audiobook-chapter-field">播放方式<select data-tts-engine><option value="local">本机普通话 · 锁屏音轨</option><option value="native">系统实时朗读</option><option value="track">锁屏音轨（个人 OpenAI API）</option></select></label>
      <label class="audiobook-chapter-field">章节<select data-tts-chapter></select></label>
      <label>语言<select data-tts-language><option value="original">原文</option><option value="zh">汉译</option></select></label>
      <label>语速<select data-tts-rate><option value="0.75">0.75×</option><option value="0.9">0.9×</option><option value="1">1×</option><option value="1.15">1.15×</option><option value="1.3">1.3×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label>
      <label class="audiobook-voice-field">本机声音<select data-tts-voice></select></label>
    </div>
    <label class="audiobook-follow"><input type="checkbox" data-tts-follow checked> 跟随并高亮当前句</label>
    <section class="audiobook-track" data-tts-track-settings hidden>
      <p data-tts-external-info>所选文字将发送至 OpenAI 合成语音，费用计入您的 API 账号。音轨保存在当前播放页内存中。</p>
      <label>个人 API 密钥<input type="password" autocomplete="off" data-tts-api-key placeholder="仅在当前播放页使用"></label>
      <label>AI 声音<select data-tts-api-voice><option value="alloy">Alloy</option><option value="ash">Ash</option><option value="coral">Coral</option><option value="echo">Echo</option><option value="fable">Fable</option><option value="onyx" selected>Onyx · 浑厚</option><option value="nova">Nova</option><option value="sage">Sage</option><option value="shimmer">Shimmer</option><option value="marin">Marin</option><option value="cedar">Cedar · 温润</option></select></label>
      <label data-tts-local-field>普通话声色<select data-tts-local-voice><option value="52">沉稳 · 低声线</option><option value="88">温和 · 中声线</option><option value="33">明亮 · 高声线</option></select></label>
      <label>起播方式<select data-tts-buffer><option value="live">首段生成即播放</option><option value="buffered">先缓冲约半分钟</option><option value="complete">整段备好再播放 · 锁屏连续听</option></select></label>
      <label>一次准备范围<select data-tts-scope><option value="1000">从此处起约 1,000 字</option><option value="3000">当前处起约 3,000 字符</option><option value="12000">当前处起约 12,000 字符</option><option value="chapter">本章全文（本机）／剩余全文（API）</option></select></label>
      <p data-tts-estimate></p><label class="audiobook-consent"><input type="checkbox" data-tts-consent> 我确认只发送以上范围至个人 API，了解会产生费用</label>
      <button type="button" data-tts-prepare>合成并播放</button><button type="button" data-tts-cancel-track hidden>取消准备</button>
      <p data-tts-track-status role="status"></p>
      <input data-tts-seek type="range" min="0" max="0" step=".1" value="0" aria-label="音轨位置" disabled>
    </section>
    <div class="audiobook-position" data-tts-position></div>
    <div class="audiobook-controls" role="group" aria-label="朗读控制">
      <button type="button" data-tts-prev>上一句</button><button type="button" data-tts-play>播放</button><button type="button" data-tts-next>下一句</button>
      <button type="button" data-tts-start>本章开头</button><button type="button" data-tts-restore>上次位置</button><button type="button" data-tts-next-chapter>下一章</button>
      <button type="button" data-tts-stop>停止</button><button type="button" data-tts-locate>定位原文</button>
    </div>
    <p class="audiobook-status" data-tts-status role="status" aria-live="polite"></p>
    <div class="audiobook-sync"><p data-tts-sync role="status"></p><button type="button" data-tts-use-cloud hidden>采用云端续读</button><button type="button" data-tts-clear>清除本书续读及偏好</button></div>`;
  document.body.append(panel);
  const audio=document.createElement('audio');audio.preload='auto';audio.hidden=true;audio.setAttribute('playsinline','');document.body.append(audio);
  const field = id => panel.querySelector('[data-tts-' + id + ']');
  if (chineseOriginal) { field('language').options[0].textContent = '中文原文'; field('language').options[1].remove(); }

  const title=document.querySelector('.entry-header h1')?.textContent||item.chinese||item.title;
  field('minimize').textContent='回到原文';field('close').title='停止并关闭';
  const hero=document.createElement('div');hero.className='audiobook-now';
  hero.innerHTML='<div class="audiobook-art"><img alt="" hidden></div><p class="audiobook-book"></p><p class="audiobook-chapter-name"></p><p class="audiobook-lyric" data-tts-lyric></p>';
  hero.querySelector('.audiobook-book').textContent=title;
  const cover=document.querySelector('.entry-header .entry-media img');
  if(cover?.getAttribute('src')){const img=hero.querySelector('img');img.src=cover.currentSrc||cover.src;img.hidden=false;}
  else hero.querySelector('.audiobook-art').hidden=true;
  const progress=document.createElement('div');progress.className='audiobook-chapter-progress';
  progress.innerHTML='<label for="tts-chapter-progress">本章进度</label><output data-tts-percent>0%</output><input id="tts-chapter-progress" type="range" min="0" max="1" value="0" step="1" data-tts-chapter-progress>';
  const settings=document.createElement('details');settings.className='audiobook-settings';
  const summary=document.createElement('summary');summary.textContent='更多播放设置';settings.append(summary);
  for(const node of panel.querySelectorAll('.audiobook-local,.audiobook-fields,.audiobook-follow,.audiobook-track,.audiobook-sync'))settings.append(node);
  const controls=panel.querySelector('.audiobook-controls');
  panel.append(settings);
  const quick=document.createElement('div');quick.className='audiobook-quick';
  for(const key of ['chapter','rate'])quick.append(field(key).closest('label'));
  const voiceButton=document.createElement('button');voiceButton.type='button';voiceButton.className='audiobook-quick-voice';voiceButton.setAttribute('aria-label','选择朗读声音');voiceButton.addEventListener('click',()=>{settings.open=true;settings.scrollIntoView({block:'nearest'});(engine==='native'?field('voice'):engine==='local'?field('local-voice'):field('api-voice')).focus({preventScroll:true});});quick.append(voiceButton);
  const extras=document.createElement('div');extras.className='audiobook-controls audiobook-extra';
  for(const key of ['start','restore','next-chapter','stop','locate'])extras.append(field(key));settings.append(extras);
  const miniInfo=document.createElement('div');miniInfo.className='audiobook-mini-info';
  miniInfo.innerHTML='<strong></strong><span></span>';
  miniInfo.firstElementChild.textContent=title;
  panel.querySelector('.audiobook-header').after(miniInfo);
  const clock=document.createElement('output');clock.className='audiobook-clock';clock.setAttribute('aria-label','实际音轨时间');progress.append(clock);
  controls.before(hero,progress);controls.after(quick);
  function clockText(value) {
    const n=Math.max(0,Math.floor(value||0));
    return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  }
  function updateClock() {
    // The right value is an actual, complete chapter duration, never a partial buffer.
    clock.textContent=track?.fullChapter?(clockText(audio.currentTime)+' / '+(track.complete?clockText(track.duration):'--:--')):'';
    clock.hidden=!track?.fullChapter;
  }
  field('chapter-progress').addEventListener('change',e=>seekChapter(e.target.value));
  field('chapter-progress').addEventListener('input',e=>{field('percent').textContent=Math.round(100*Number(e.target.value)/Math.max(1,Number(e.target.max)))+'%';});
  const backToPlayer=document.createElement('button');backToPlayer.type='button';backToPlayer.className='audiobook-return';backToPlayer.textContent='播放页';backToPlayer.setAttribute('aria-label','展开听书播放页');backToPlayer.addEventListener('click',()=>minimizePanel(false));panel.querySelector('.audiobook-header>div').prepend(backToPlayer);
  function displayLyrics(text,range,at){
    const lyric=field('lyric'),part=text.slice(range.start,range.end),length=Math.max(1,part.length);
    let ink=lyric.firstElementChild,remaining=lyric.lastElementChild;
    if(!ink){ink=document.createElement('span');remaining=document.createElement('span');lyric.append(ink,remaining);}
    const n=Math.min(length,Math.max(0,at-range.start));ink.textContent=part.slice(0,n);remaining.textContent=part.slice(n);
  }
  // Only stable IDs and offsets are retained. No source text or audio is persisted.
  const storageKey = account => 'play-game-archive:tts:v1:' + encodeURIComponent(account) + ':' + encodeURIComponent(entryId);
  const read = account => {
    try { const value = JSON.parse(localStorage.getItem(storageKey(account)) || 'null'); return value?.version === 1 ? value : null; } catch { return null; }
  };
  let account = null, groups = [], groupIndex = 0, unitIndex = 0, offset = 0;
  let voicePrefs = {}, rate = 1, language = chineseOriginal ? 'original' : 'zh';
  let previous = null, mode = 'idle', generation = 0, live = null, mark = null;
  let lastMessage = '', lastSaved = 0, endReached = false, positioned = false;
  let engine='native',track=null,preparing=null,suppressPause=false,gestureWarmUrl='',highlightRange=null,highlightKey='',highlightRects=[];
  let actorEpoch=0, revision=0, cloud={version:0,dirty:false,deleted:false,ready:false,busy:false,loading:false,conflict:false,wanted:false,remote:null};
  const cloudKey=id=>storageKey(id)+':sync';
  const cloudAvailable=()=>account&&account!=='local'&&account!=='preview-guest'&&availableAccount()===account&&window.LibraryLibrarianStore?.request;
  const sameActor=(ticket,id)=>actorEpoch===ticket&&account===id&&availableAccount()===id;
  function syncMessage(message) {
    field('sync').textContent=message || '';
    field('use-cloud').hidden=!cloud.conflict;
    field('clear').disabled=cloud.loading||cloud.busy||(!previous&&!cloud.version);
  }
  function writeLocal() {
    if(!account)return;
    try{
      const key=storageKey(account);
      if(previous)localStorage.setItem(key,JSON.stringify(previous));else localStorage.removeItem(key);
      if(account!=='local')localStorage.setItem(cloudKey(account),JSON.stringify({version:cloud.version,dirty:cloud.dirty,deleted:cloud.deleted}));
    }catch{}
  }
  function initCloud() {
    actorEpoch++;revision=0;
    let meta;
    try {meta=JSON.parse(localStorage.getItem(cloudKey(account))||'null');}catch{}
    cloud={version:Number.isSafeInteger(meta?.version)&&meta.version>=0?meta.version:0,dirty:Boolean(meta?.dirty||(!meta&&previous)),deleted:Boolean(meta?.deleted),ready:false,busy:false,loading:false,conflict:false,wanted:false,remote:null};
    syncMessage(account==='local'?'续读和偏好保存于此设备。':'正在准备账号续读同步…');
  }
  function remotePosition(record) {
    if(!record||record.deleted||record.id!==entryId||!/^[-\w.:%]{1,200}$/.test(record.chapterId||'')||!/^[-\w.:%]{1,200}$/.test(record.unitId||''))return null;
    const voices={};
    for(const name of ['original','zh'])if(typeof record.voices?.[name]==='string'&&record.voices[name].length<=400)voices[name]=record.voices[name];
    if(['52','88','33'].includes(record.voices?.localMandarin))voices.localMandarin=record.voices.localMandarin;
    if(['live','buffered','complete'].includes(record.voices?.startBuffer))voices.startBuffer=record.voices.startBuffer;
    return {version:1,contentHash:typeof record.contentHash==='string'&&/^[a-f0-9]{0,128}$/i.test(record.contentHash)?record.contentHash:'',
      chapterId:record.chapterId,unitId:record.unitId,offset:Number.isSafeInteger(record.offset)&&record.offset>=0?record.offset:0,
      language:record.language==='zh'?'zh':'original',rate:[.75,.9,1,1.15,1.3,1.5,1.75,2].includes(record.rate)?record.rate:1,
      voices,finished:Boolean(record.finished),...(record.preferenceLanguage?{preferenceLanguage:record.preferenceLanguage==='zh'?'zh':'original'}:{})};
  }
  function cloudRecord() {
    if(!previous)return null;
    const safe=remotePosition({...previous,id:entryId});if(!safe)return null;
    const {version,...data}=safe;return {id:entryId,...data};
  }
  const statusCode=e=>Number(e?.status||e?.statusCode||e?.code);
  const missing=e=>statusCode(e)===404||/不存在|未找到|not found/i.test(String(e?.message||''));
  const conflict=e=>statusCode(e)===409||/版本冲突|冲突|version mismatch|conflict/i.test(String(e?.message||''));
  function adoptRemote(record,explicit=false) {
    previous=remotePosition(record);cloud.version=Number.isSafeInteger(record?.version)?record.version:0;
    cloud.dirty=false;cloud.deleted=false;cloud.conflict=false;cloud.remote=record||null;revision++;
    if(previous){
      rate=previous.rate;voicePrefs={...voicePrefs,...previous.voices};
      if(explicit||previous.chapterId===currentGroup()?.id)positionFrom(previous);
      else {
        positioned=false;
        const requested=previous.preferenceLanguage||previous.language;
        if(!chineseOriginal&&languageHasText(currentGroup(),requested))language=requested;
      }
    }else {
      positioned=false;unitIndex=0;offset=0;endReached=false;rate=1;voicePrefs={};selectInitialLanguage();
    }
    writeLocal();refreshVoices();render(explicit?'已采用云端续读位置。点击播放继续。':undefined);
    syncMessage('已读取账号续读；无需上传书文或音频。');
  }
  async function loadCloud() {
    if(account==='local'){syncMessage('续读和偏好保存于此设备。');return;}
    if(!cloudAvailable()){syncMessage('账号同步暂不可用；当前位置保存在本机。');return;}
    if(cloud.loading||cloud.busy)return;
    const ticket=actorEpoch,id=account;
    cloud.loading=true;syncMessage('正在读取账号续读…');
    let current;
    try{
      const value=await window.LibraryLibrarianStore.request('playback.history',{id:entryId,limit:1});
      current=value?.current ?? value?.record ?? null;
      if(current&&current.id!==entryId)throw Error('续读记录不匹配。');
    }catch(e){if(!sameActor(ticket,id))return;if(!missing(e)){cloud.loading=false;cloud.ready=false;syncMessage('账号同步暂不可用；当前位置保存在本机。');return;}current=null;}
    if(!sameActor(ticket,id))return;
    cloud.loading=false;cloud.ready=true;
    const remoteVersion=Number.isSafeInteger(current?.version)?current.version:0;
    const remote=remotePosition(current);
    cloud.remote=current;
    if(cloud.dirty && remoteVersion!==cloud.version){
      // An independently modified device wins no automatic write. Explicit adoption is possible.
      cloud.conflict=true;syncMessage('云端续读已在另一设备变更。保留本机位置，未覆盖云端；可主动采用云端续读。');return;
    }
    cloud.conflict=false;
    if(cloud.dirty){syncMessage('本机续读尚待同步。');flushCloud();}
    else {
      // If the reader has just opened the panel on another chapter, the resume button retains the cloud bookmark.
      adoptRemote(current);
    }
  }
  async function flushCloud() {
    if(!account||account==='local'||!cloud.dirty)return;
    if(!cloudAvailable()){syncMessage('账号同步暂不可用；当前位置保存在本机。');return;}
    if(cloud.conflict)return;
    if(cloud.loading||cloud.busy){cloud.wanted=true;return;}
    if(!cloud.ready){loadCloud();return;}
    const actor=account,ticket=actorEpoch,rev=revision,expectedVersion=cloud.version,deleteIt=cloud.deleted,record=cloudRecord();
    if(!deleteIt&&!record)return;
    if(deleteIt&&expectedVersion===0){cloud.dirty=false;cloud.deleted=false;writeLocal();syncMessage('已清除本机续读及偏好。');return;}
    cloud.busy=true;cloud.wanted=false;syncMessage('正在同步账号续读…');
    try {
      const result=await window.LibraryLibrarianStore.request(deleteIt?'playback.delete':'playback.save',deleteIt?{id:entryId,expectedVersion}:{record,expectedVersion});
      if(!sameActor(ticket,actor))return;
      const saved=result?.record ?? result;
      if(!Number.isSafeInteger(saved?.version)||saved.version<=expectedVersion)throw Error('账号续读版本无法确认。');
      cloud.version=saved.version;cloud.remote=saved;cloud.busy=false;
      if(rev===revision){cloud.dirty=false;cloud.deleted=false;}
      writeLocal();syncMessage(cloud.dirty?'本机续读已更新；稍后继续同步。':deleteIt?'已清除账号续读及偏好。':'续读及偏好已同步到账号。');
      if(cloud.wanted&&cloud.dirty)flushCloud();
    }catch(e){
      if(!sameActor(ticket,actor))return;
      cloud.busy=false;cloud.wanted=false;
      if(conflict(e)){cloud.ready=false;loadCloud();}
      else {cloud.ready=false;syncMessage('账号同步暂不可用；当前位置保存在本机，下次打开或暂停时重试。');}
    }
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
  const chapterMaps=new WeakMap();
  function timelineFor(group){
    if(!group)return null;
    let maps=chapterMaps.get(group);
    if(!maps){maps={};chapterMaps.set(group,maps);}
    if(!maps[language]){
      const from=[],stops=[];let length=0;
      for(const u of group.units){
        const text=textOf(u,language);from.push(length);
        let start=0;while(start<text.length){
          while(start<text.length&&/\s/u.test(text[start]))start++;
          if(start>=text.length)break;
          const bounds=sentenceAt(text,start,unitLang(u));
          stops.push(length+bounds.start);start=Math.max(start+1,bounds.end);
        }
        length+=text.length;
      }
      maps[language]={from,length,stops};
    }
    return maps[language];
  }
  function chapterProgress(){
    const map=timelineFor(currentGroup()),bar=field('chapter-progress');
    if(!map)return;
    const value=Math.min(map.length,endReached?map.length:(map.from[unitIndex]||0)+offset);
    bar.max=String(map.length);if(document.activeElement!==bar||!bar.matches(':active'))bar.value=String(value);
    bar.disabled=!map.length;
    const bounds=currentUnit()?sentenceAt(textOf(currentUnit(),language),offset,unitLang(currentUnit())):{start:0};
    const start=(map.from[unitIndex]||0)+bounds.start;
    field('prev').disabled=!(map.stops?.length&&start>map.stops[0]);
    field('next').disabled=!(map.stops?.length&&start<map.stops.at(-1));
    const percent=map.length?Math.round(100*value/map.length):0;
    field('percent').textContent=percent+'%';bar.setAttribute('aria-valuetext','本章 '+percent+'%');
    miniInfo.lastElementChild.textContent=(currentGroup()?.label||'')+' · '+percent+'%';
    bar.style.setProperty('--played',percent+'%');updateClock();
  }
  function seekChapter(raw){
    const g=currentGroup(),map=timelineFor(g);if(!g||!map?.length)return;
    const at=Math.min(map.length-1,Math.max(0,Number(raw)||0));let lo=0,hi=g.units.length-1;
    while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(map.from[mid]<=at)lo=mid;else hi=mid-1;}
    const unit=g.units[lo],text=textOf(unit,language),start=sentenceAt(text,at-map.from[lo],unitLang(unit)).start;
    const running=mode==='playing';
    if(engine!=='native'&&track){
      const seg=track.timeline.find(x=>x.unitIndex===lo && x.start<=start && start<x.end);
      if(seg){setMediaPosition(seg.time);return;}
    }
    halt('idle',undefined,false,false);releaseTrack();unitIndex=lo;offset=start;endReached=false;positioned=true;
    showSentence(unit,text,start,unitLang(unit));save(true);render(engine!=='native'?'已定位。可从这句合成锁屏音轨。':'已定位到所选句。');
    if(running&&(engine==='native'||engine==='local'))play();
  }
  function currentGroup() { return groups[groupIndex]; }
  function currentUnit() { return currentGroup()?.units[unitIndex]; }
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
  function languageHasText(g,lang) { return !!g?.units.some(u => lang==='zh'?u.hasZh:u.hasOriginal); }
  function selectInitialLanguage() {
    const readLang = document.documentElement.dataset.language;
    language = chineseOriginal ? 'original' : readLang === 'original' ? 'original' : 'zh';
    if (!languageHasText(currentGroup(),language)) language='original';
  }
  function snapshot() {
    const u=currentUnit(),g=currentGroup();
    if (!account || !u || !g) return null;
    return {version:1,contentHash:item.contentHash || '',chapterId:g.id,unitId:u.id,offset,language,rate,voices:{...voicePrefs},finished:endReached};
  }
  function save(force=false, explicit=false) {
    const position=snapshot();
    if (!position || (!force && Date.now()-lastSaved<750)) return;
    const before=JSON.stringify(previous);
    if(positioned||(!previous&&explicit)) previous=position;
    else if(previous) previous={...previous,rate,voices:{...voicePrefs},preferenceLanguage:language};
    if(!previous) return;
    if(before!==JSON.stringify(previous)) {
      revision++;cloud.dirty=true;cloud.deleted=false;
      writeLocal();
    }
    lastSaved=Date.now();
  }
  function positionFrom(saved) {
    if (!saved) return false;
    const gi=groups.findIndex(g => g.id===saved.chapterId || g.units.some(u => u.id===saved.unitId));
    if (gi < 0) return false;
    groupIndex=gi;
    const ui=currentGroup().units.findIndex(u => u.id===saved.unitId);
    unitIndex=ui<0?0:ui;
    language=(!chineseOriginal && saved.language==='zh' && languageHasText(currentGroup(),'zh'))?'zh':'original';
    const sameContent=!saved.contentHash||!item.contentHash||saved.contentHash===item.contentHash;
    offset=ui>=0 && sameContent && Number.isFinite(saved.offset)?Math.max(0,Math.min(textOf(currentUnit(),language).length,saved.offset)):0;
    // Changed edition offsets are not reused silently.
    endReached=Boolean(sameContent && saved.finished); positioned=true;
    mode='idle';
    return true;
  }
  function getVoiceOptions() {
    let values=[];
    try { values=native?.getVoices() || []; } catch {}
    const lang=language==='zh'?'zh':originalLang;
    const v=values.filter(voice => voice.localService === true && baseLang(voice.lang)===baseLang(lang));
    return v.sort((a,b) => Number(b.lang.toLowerCase()===String(lang).toLowerCase()) - Number(a.lang.toLowerCase()===String(lang).toLowerCase()) || Number(/yunxi|yunyang|daniel|george|alex|lee|aaron|云希|云扬|男声|男音/i.test(b.name))-Number(/yunxi|yunyang|daniel|george|alex|lee|aaron|云希|云扬|男声|男音/i.test(a.name))||Number(b.default)-Number(a.default)|| a.name.localeCompare(b.name));
  }
  function selectedVoice() {
    const pref=voicePrefs[language];
    const options=getVoiceOptions();
    return options.find(v => v.voiceURI===pref) || options[0] || null;
  }
  function refreshVoices() {
    const select=field('voice'), options=getVoiceOptions(), chosen=selectedVoice();
    select.replaceChildren();
    if (!options.length) {
      select.append(new Option('未检测到此语言的本机声音',''));
      select.disabled=true;
      return;
    }
    select.disabled=false;
    options.forEach(v => select.append(new Option(v.name+' · '+v.lang,v.voiceURI)));
    select.value=chosen.voiceURI;
  }
  function render(message) {
    if(message!==undefined) lastMessage=message;button.classList.toggle('audiobook-onair',mode==='playing');
    field('chapter').value=currentGroup()?.id || '';
    field('language').value=language;
    if (!chineseOriginal) field('language').options[1].disabled=!languageHasText(currentGroup(),'zh');
    field('rate').value=String(rate);
    field('play').textContent=mode==='playing'?'暂停':mode==='paused'?'继续':'播放';field('play').removeAttribute('aria-label');
    const g=currentGroup();
    hero.querySelector('.audiobook-chapter-name').textContent=g?.label||'';
    if(g&&currentUnit()){
      const text=textOf(currentUnit(),language),at=Math.max(0,Math.min(offset,text.length-1));
      displayLyrics(text,sentenceAt(text,at,unitLang(currentUnit())),at);
    }else field('lyric').replaceChildren();
    chapterProgress();
    field('position').textContent=g ? `${g.part ? g.part+' / ' : ''}${g.label} · 第 ${unitIndex+1} / ${g.units.length} 段`+(endReached?' · 已读至章末':'') : '没有可朗读段落。';
    ['play','start','locate','stop','restore','next-chapter'].forEach(key => field(key).disabled=!(account&&g));
    field('play').disabled=!g||!account||(engine==='native'?(!supported||!selectedVoice()):(engine==='local' ? (!canReadMandarin()||(!track&&!!preparing)) : !track));
    field('voice').closest('label').hidden=engine!=='native';
    field('track-settings').hidden=engine==='native';
    field('engine').value=engine;
    field('engine').querySelector('[value="local"]').disabled = !canReadMandarin();
    for (const control of ['api-key','api-voice','consent']) field(control).closest('label').hidden = engine!=='track';
    field('external-info').hidden = engine!=='track';
    field('local-field').hidden = engine!=='local';
    field('local-voice').value = voicePrefs.localMandarin || '52';
    field('buffer').value=voicePrefs.startBuffer || ((matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1)?'complete':'live');
    field('buffer').disabled=!!preparing;
    if(engine==='local' && !track && !preparing) field('play').textContent='播放';
    if(preparing && (!track||track.autoContinue)){field('play').disabled=false;field('play').textContent='准备中';field('play').setAttribute('aria-label','取消准备语音');}
    voiceButton.textContent=engine==='local'?(field('local-voice').selectedOptions[0]?.textContent.split(' · ')[0]||'声音'):engine==='native'?'声音':'AI声音';
    updateClock();
    field('prepare').disabled=!!preparing||!account||mode==='playing';
    field('cancel-track').hidden=!preparing;
    
    field('next-chapter').disabled=!g||groupIndex>=groups.length-1;
    field('restore').disabled=!previous;
    field('stop').disabled=mode === 'idle' && !live && !preparing;
    let status=lastMessage;
    if (engine==='native' && !supported) status='此浏览器不支持系统朗读。请尝试支持 Speech Synthesis 的浏览器。';
    else if (engine==='native' && !selectedVoice() && g) status='没有检测到该语言可在本机处理的系统声音。请先在系统辅助功能/语音设置中安装本机声音；不会使用在线声音。';
    const routine=/^(?:已选择章节|正播放已准备|可以锁屏|点击播放后|已设置语速|已选择本机声音|已选择普通话声色|正在本机实时朗读|正在衔接|正在载入|正在生成开头|音轨已暂停|已暂停[；锁屏]|已定位|已恢复上次朗读|已停止[，。])/;
    field('status').textContent=status&&!routine.test(status)?status:'';

    field('clear').disabled=cloud.loading||cloud.busy||(!previous&&!cloud.version);
  }
  // Retain a DOM range, not a rewritten paragraph, so existing page/anchor IDs remain intact.
  const sentenceCache=new Map();
  function sentenceAt(text,at,lang) {
    const cacheKey=lang+"\u0000"+text;let segments=sentenceCache.get(cacheKey);
    if(!segments){
    try {segments=Array.from(new Intl.Segmenter(lang||'en',{granularity:'sentence'}).segment(text),x=>[x.index,x.index+x.segment.length]);}
    catch {segments=[];let start=0;for(const m of text.matchAll(/[。！？.!?]+[”’」』")）]*/gu)){segments.push([start,m.index+m[0].length]);start=m.index+m[0].length;}if(start<text.length)segments.push([start,text.length]);}
    if(sentenceCache.size>=64)sentenceCache.delete(sentenceCache.keys().next().value);
    sentenceCache.set(cacheKey,segments);
    }
    let [start,end]=segments.find(([a,b])=>at>=a&&at<b)||segments.at(-1)||[0,text.length];
    while(start<end&&/\s/u.test(text[start]))start++;
    while(end>start&&/\s/u.test(text[end-1]))end--;
    return {start,end};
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
    if(!highlightRange||!field('follow').checked||document.visibilityState==='hidden'||(!panel.hidden&&!panel.classList.contains('audiobook-mini')))return;
    paintRects();const rect=highlightRange.getBoundingClientRect();
    if(!rect.height)return;
    const top=Math.max(50,parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'))||0);
    const panelRect=panel.hidden?null:panel.getBoundingClientRect();
    const bottom=panelRect?.width>innerWidth*.68?Math.max(top+80,panelRect.top-10):innerHeight-80;
    if(force||rect.top<top+30||rect.bottom>bottom)window.scrollTo({top:Math.max(0,scrollY+rect.top-(top+Math.max(40,(bottom-top)/3))),behavior:'smooth'});
  }
  function showSentence(unit,text,at,lang) {
    if(!unit||!text)return;
    const sentence=sentenceAt(text,Math.min(at,Math.max(0,text.length-1)),lang);
    const key=[unit.id,language,sentence.start,sentence.end].join(':');
    displayLyrics(text,sentence,at);chapterProgress();
    if(!field('follow').checked)return;
    const el=unit.intro?unit.el:layer(unit.el,language);if(!el)return;
    if(window.CSS?.highlights&&window.Highlight){
      const sung=sentenceRange(el,sentence.start,Math.min(at,sentence.end));
      if(sung)CSS.highlights.set('audiobook-spoken',new Highlight(sung));else CSS.highlights.delete('audiobook-spoken');
    }
    if(key===highlightKey){return;}
    clearHighlight(false);
    for(let p=el.parentElement;p&&p!==body;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    const view=document.documentElement.dataset.language;
    if((language==='zh'&&view==='original')||(language==='original'&&view==='zh'&&!chineseOriginal)){
      document.querySelector('.language-switch [data-language="'+language+'"]')?.click();
    }
    highlightRange=sentenceRange(el,sentence.start,sentence.end);highlightKey=key;
    if(!highlightRange)return;
    try {if(window.CSS?.highlights&&window.Highlight)CSS.highlights.set('audiobook-current',new Highlight(highlightRange));else paintRects();}catch{paintRects();}
    followSentence();
  }
  function setMark(unit) {
    mark?.classList.remove('audiobook-speaking');
    mark=unit?.el||null;
    mark?.classList.add('audiobook-speaking');if(!unit)clearHighlight();
  }
  function halt(nextMode='idle', message, persist=true, sync=true) {
    generation++;
    const wasLive=live!==null;
    live=null;
    if(track){track.autoContinue=false;updateAudioPosition();suppressPause=true;audio.pause();suppressPause=false;updateMediaSession(nextMode);}
    if (wasLive || (mode==='playing'&&engine==='native')) { try { native?.cancel(); } catch {} }
    mode=nextMode;
    if(nextMode==='idle') setMark(null);
    if(persist) {save(true);if(sync)flushCloud();}
    render(message);
  }
  // Map the normalized source by code-unit offset (SpeechSynthesis boundary indices).
  // Prefer punctuation/space breaks, avoiding surrogate splits.
  function chunk(text,start,lang) {
    const max=/^(zh|ja|ko)$/i.test(baseLang(lang))?100:160;
    const sentence=sentenceAt(text,Math.min(start,Math.max(0,text.length-1)),lang);
    let end=Math.min(text.length,start+max,Math.max(start+1,sentence.end));
    if (end<text.length) {
      if (/^[\uDC00-\uDFFF]$/.test(text[end])) end--;
      const cut=text.slice(start,end);
      const floor=Math.floor(cut.length*.45);
      let best=-1;
      for(let i=floor;i<cut.length;i++) if(/[。！？；.!?;\n]/u.test(cut[i])) best=i+1;
      if(best<0)for(let i=floor;i<cut.length;i++)if(/[\s，、,：:]/u.test(cut[i]))best=i+1;
      if(best>0)end=start+best;
    }
    const raw=text.slice(start,end); const leading=raw.length-raw.trimStart().length;
    return {text:raw.trim(),begin:start+leading,end};
  }
  function finishChapter() {
    endReached=true;
    halt('idle',groupIndex<groups.length-1?'本章已朗读完毕。可继续下一章。':'已朗读到全书末尾。');
  }
  function nextUtterance(token) {
    if (token!==generation || mode!=='playing') return;
    if (availableAccount()!==account) { resetAccount('阅读权限已变更，朗读停止。'); return; }
    const g=currentGroup();
    if(!g) return halt();
    while(unitIndex<g.units.length) {
      const unit=currentUnit();
      const text=textOf(unit,language);
      const lang=unitLang(unit);
      if(offset>=text.length || !text) {
        if (unitIndex>=g.units.length-1) { offset=text.length; return finishChapter(); }
        unitIndex++;offset=0;continue;
      }
      const voice=selectedVoice();
      // Never call speech synthesis without a strictly local, matching voice.
      if (!voice || voice.localService!==true || baseLang(voice.lang)!==baseLang(lang)) return halt('paused','当前段落没有相匹配的本机声音。');
      const segment=chunk(text,offset,lang);
      if(!segment.text) { offset=segment.end;continue; }
      offset=segment.begin;
      const utterance=new SpeechSynthesisUtterance(segment.text);
      utterance.voice=voice; utterance.lang=voice.lang; utterance.rate=rate;
      live=utterance;
      setMark(unit);showSentence(unit,text,offset,lang);
      save(true);
      render('正在本机实时朗读。');
      const active=()=>token===generation && mode==='playing' && live===utterance;
      utterance.onboundary=ev=>{
        if(!active())return;
        if(Number.isFinite(ev.charIndex) && ev.charIndex>=0 && ev.charIndex<segment.text.length) offset=Math.max(offset,segment.begin+ev.charIndex);
        showSentence(unit,text,offset,lang);save();
      };
      utterance.onend=()=>{
        if(!active())return;
        live=null; offset=segment.end;save(true);
        nextUtterance(token);
      };
      utterance.onerror=ev=>{
        if(!active())return;
        live=null;halt('paused',ev.error==='not-allowed'?'系统需要一次点击授权，请再次点击继续。':'系统朗读中断；可点击继续或切换本机声音。');
      };
      try { native.speak(utterance); } catch { live=null;halt('paused','系统朗读暂时不可用。'); }
      return;
    }
    finishChapter();
  }
  function play() {
    if (availableAccount()!==account || !account || !currentGroup()) return;
    if(engine!=='native'){
      if(preparing&&(!track||track.autoContinue)){preparing.abort();return;}
      if(engine==='local'&&!track)prepareTrack();else playTrack();return;
    }
    if(!supported)return;
    if (mode==='playing') return halt('paused','已暂停；继续时从最近的朗读位置起读。');
    if (!selectedVoice()) return render('请安装或选择本机的系统声音。');
    if(endReached) { unitIndex=0;offset=0;endReached=false; }
    positioned=true;mode='playing';nextUtterance(++generation);
  }
  function setGroup(index) {
    if(index<0 || index>=groups.length)return;
    halt('idle',undefined,false);releaseTrack();
    groupIndex=index;unitIndex=0;offset=0;endReached=false;positioned=false;
    if(!languageHasText(currentGroup(),language))language='original';
    refreshVoices();save(true);render('已选择章节，点击播放起读。');field('consent').checked=false;updateEstimate();
  }
  function stepSentence(delta){
    const map=timelineFor(currentGroup());if(!map?.stops.length)return;
    const at=(map.from[unitIndex]||0)+offset;
    let lo=0,hi=map.stops.length-1;
    while(lo<hi){const m=Math.ceil((lo+hi)/2);if(map.stops[m]<=at)lo=m;else hi=m-1;}
    const target=map.stops[lo+delta];
    if(target!==undefined)seekChapter(target);
  }
  function resetAccount(message='') {
    // Save under the prior account before clearing; leave no readable text in panel.
    halt('idle',message,true,false);releaseTrack();actorEpoch++;
    sentenceCache.clear();clearSpeechCache();account=null;groups=[];previous=null;voicePrefs={};positioned=false;offset=0;unitIndex=0;groupIndex=0;endReached=false;
    engine='native';field('api-key').value='';field('consent').checked=false;field('chapter').replaceChildren();
    field('position').textContent='';
    field('status').textContent=message;field('sync').textContent='';field('use-cloud').hidden=true;
    setPlayerAddress(false);field('lyric').replaceChildren();hero.querySelector('.audiobook-chapter-name').textContent='';field('percent').textContent='0%';
    panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');
  }
  function setPlayerAddress(expanded){
    const u=new URL(location.href);
    if(expanded && u.searchParams.get('listen')!=='1'){
      u.searchParams.set('listen','1');history.pushState({...history.state,archivePlayer:entryId},'',u);
    }else if(!expanded && u.searchParams.has('listen')){
      u.searchParams.delete('listen');const state={...history.state};delete state.archivePlayer;
      history.replaceState(state,'',u);
    }
  }
  function minimizePanel(mini,updateAddress=true) {
    if(updateAddress)setPlayerAddress(!mini);
    panel.classList.toggle('audiobook-mini',mini);
    field('minimize').textContent=mini?'收起':'回到原文';
    field('minimize').setAttribute('aria-label',mini?'收为圆形听书按钮':'回到阅读视图，继续听书');
    if(mini){settings.open=false;backToPlayer.focus({preventScroll:true});}else field('minimize').focus({preventScroll:true});
    field('minimize').setAttribute('aria-expanded',String(!mini));
    if(highlightRange)requestAnimationFrame(()=>followSentence(true));
  }
  function trackPlan() {
    const limit=field('scope').value==='chapter' ? Infinity : Math.max(1,Math.min(12000,Number(field('scope').value)||1000));
    const list=[];let used=0,gi=groupIndex,ui=unitIndex,start=offset,group=currentGroup();
    if(!group)return {list,used,complete:false,endUnit:0,endOffset:0,groupIndex:gi};
    const requestedUnit=endReached?0:ui,requestedOffset=endReached?0:start;
    const fullChapter=engine==='local'&&field('scope').value==='chapter';
    if(endReached||fullChapter){ui=0;start=0;}
    const fullTimeline=fullChapter||(ui===0&&start===0&&field('scope').value==='chapter');
    for(;ui<group.units.length;ui++,start=0){
      const unit=group.units[ui],text=textOf(unit,language),lang=unitLang(unit);
      let at=Math.max(0,Math.min(start,text.length));
      while(at<text.length){
        while(at<text.length&&/\s/u.test(text[at]))at++;
        if(at>=text.length)break;
        const sentence=sentenceAt(text,at,lang);
        let end=Math.min(text.length,Math.max(at+1,sentence.end),at+(engine==='local'?(list.length?60:18):4000),at+(limit-used));
        if(engine==='local'&&end<sentence.end){
          const stops=Array.from(text.slice(at,end).matchAll(/[，、；：,;:]/gu));
          const natural=stops.at(-1)?.index;if(natural>=6)end=at+natural+1;
        }
        // Avoid cutting a Unicode surrogate pair.
        const safeEnd=end<text.length&&/^[\uDC00-\uDFFF]$/.test(text[end])?end-1:end;
        if(safeEnd<=at)return {list,used,complete:false,endUnit:ui,endOffset:at,groupIndex:gi};
        const part=text.slice(at,safeEnd);
        if(part.trim()){list.push({unitIndex:ui,start:at,end:safeEnd,sentenceStart:sentence.start,sentenceEnd:sentence.end,text:part,lang});used+=part.length;}
        at=safeEnd;
        if(used>=limit)return {list,used,complete:ui===group.units.length-1&&at>=text.length,endUnit:ui,endOffset:at,groupIndex:gi,fullChapter:false,requestedUnit,requestedOffset};
      }
    }
    const last=group.units[group.units.length-1];
    return {list,used,complete:true,endUnit:group.units.length-1,endOffset:textOf(last,language).length,groupIndex:gi,fullChapter:fullTimeline,requestedUnit,requestedOffset};
  }
  function canReadMandarin() {
    return language==='zh' || baseLang(originalLang)==='zh';
  }
  function updateEstimate() {
    if(engine==='native'||!account||!currentGroup())return;
    const plan=trackPlan();
    field('estimate').textContent=plan.used?'本次选中 '+plan.used.toLocaleString()+' 字符、'+plan.list.length+' 段语音。'+(plan.fullChapter?'覆盖全章，可按章节时间轴定位。':plan.complete?'覆盖本章余下内容。':'只覆盖所选范围，结束时需解锁再准备。'):'当前位置没有可准备的内容。';
  }
  function audioError(message) {field('track-status').textContent=message;render(message);}
  // Count MPEG Layer III audio frames rather than estimating time from the download size.
  function readSpeechMP3(bytes) {
    const data=new Uint8Array(bytes), rates=[44100,48000,32000];
    const high=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
    const low=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
    let pos=0,duration=0,signature='',blocks=[],blockStart=0;
    if(data[0]===73 && data[1]===68 && data[2]===51){
      if(data.length<10)throw Error('语音文件头不完整。');
      const size=(data[6]<<21)+(data[7]<<14)+(data[8]<<7)+data[9];
      pos=10+size+(data[5]&16?10:0);blockStart=pos;
    }
    while(pos+4<=data.length){
      if(data[pos]===84&&data[pos+1]===65&&data[pos+2]===71&&data.length-pos===128)break;
      const b=data[pos+1],c=data[pos+2],version=(b>>3)&3,layer=(b>>1)&3;
      const bitrate=(version===3?high:low)[c>>4],sr=rates[(c>>2)&3]/(version===3?1:version===2?2:4);
      if(data[pos]!==255||(b&224)!==224||version===1||layer!==1||!bitrate||!sr)throw Error('语音流包含无法识别的音频帧。');
      const length=Math.floor((version===3?144000:72000)*bitrate/sr)+((c>>1)&1);
      if(pos+length>data.length)throw Error('音频帧不完整。');
      const mono=data[pos+3]>>6===3,fmt=[version,sr,mono].join('/');
      if(signature&&fmt!==signature)throw Error('同一句的音频格式有变化。');signature=fmt;
      const tag=pos+4+((b&1)?0:2)+(version===3?(mono?17:32):(mono?9:17));
      const name=String.fromCharCode(...data.subarray(tag,tag+4));
      if(name==='Xing'||name==='Info'){
        if(pos>blockStart)blocks.push(data.subarray(blockStart,pos));
        blockStart=pos+length;
      }else duration+=(version===3?1152:576)/sr;
      pos+=length;
    }
    if(!duration)throw Error('这句没有可播放的音频。');
    if(pos>blockStart)blocks.push(data.subarray(blockStart,pos));
    return {blob:new Blob(blocks,{type:'audio/mpeg'}),duration,signature};
  }
  function waveFile(clips) {
    const bytes=clips.reduce((n,clip)=>n+clip.size,0),header=new ArrayBuffer(44),view=new DataView(header);
    const text=(offset,word)=>{for(let i=0;i<word.length;i++)view.setUint8(offset+i,word.charCodeAt(i));};
    text(0,'RIFF');view.setUint32(4,36+bytes,true);text(8,'WAVE');text(12,'fmt ');
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
    view.setUint32(24,8000,true);view.setUint32(28,16000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
    text(36,'data');view.setUint32(40,bytes,true);
    return new Blob([header,...clips],{type:'audio/wav'});
  }
  // Replaying or revisiting a chapter can reuse its locally generated sentences in RAM.
  // The cache is scoped to this page and cleared on account changes.
  const speechCache=new Map();let speechCacheBytes=0;
  function clearSpeechCache(){speechCache.clear();speechCacheBytes=0;}
  function recentSpeech(key){
    const hit=speechCache.get(key);
    if(hit){speechCache.delete(key);speechCache.set(key,hit);}
    return hit;
  }
  function rememberSpeech(key,value){
    if(value.blob.size>16*1024*1024)return;
    while(speechCacheBytes+value.blob.size>16*1024*1024&&speechCache.size){
      const [old,clip]=speechCache.entries().next().value;speechCache.delete(old);speechCacheBytes-=clip.blob.size;
    }
    if(!speechCache.has(key)){speechCache.set(key,value);speechCacheBytes+=value.blob.size;}
  }
  function openMandarinWorker(signal) {
    const site=document.querySelector('meta[name="site-root"]').content;
    const worker=new Worker(new URL(site+'assets/mandarin-v1/speech-worker.js',document.baseURI));
    let pending,serial=0;
    const stop=()=>{worker.terminate();if(pending){pending.reject(new DOMException('已停止','AbortError'));pending=null;}};
    signal.addEventListener('abort',stop,{once:true});
    worker.onmessage=({data})=>{
      if(!pending||data.id!==pending.id)return;
      const task=pending;pending=null;
      if(data.error)task.reject(Error(data.error));
      else if(data.pcm?.byteLength)task.resolve({blob:new Blob([data.pcm]),signature:'pcm16/8000',duration:data.pcm.byteLength/16000});
      else task.reject(Error('本机语音包没有生成声音。'));
    };
    worker.onerror=()=>{if(pending){pending.reject(Error('本机语音启动失败，可切换系统朗读。'));pending=null;}};
    return {
      speak:(text,voice)=>new Promise((resolve,reject)=>{
        if(signal.aborted)return reject(new DOMException('已停止','AbortError'));
        pending={id:++serial,resolve,reject};worker.postMessage({id:serial,text,voice});
      }),
      close:()=>{signal.removeEventListener('abort',stop);stop();}
    };
  }
  async function externalSpeech(text,voice,token,signal) {
          const response=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal,
            headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
            body:JSON.stringify({model:'gpt-4o-mini-tts',voice,input:text,instructions:'Read verbatim in the language of the text. Use a steady, warm and resonant audiobook voice with natural pauses.',response_format:'mp3'})});
          if(!response.ok)throw Error(({401:'个人 API 密钥无效。',403:'此账号没有语音模型权限。',429:'语音额度或请求频率受限。'})[response.status]||'语音提供方返回 '+response.status);
          const bytes=await response.arrayBuffer();
          return readSpeechMP3(bytes);
  }
  function warmAudioFromGesture(){
    if(!navigator.userActivation?.isActive||audio.src)return;
    gestureWarmUrl=URL.createObjectURL(waveFile([new Blob([new Uint8Array(1600)])]));
    audio.src=gestureWarmUrl;audio.play().catch(()=>{});
  }
  function releaseWarmAudio(){
    if(gestureWarmUrl){URL.revokeObjectURL(gestureWarmUrl);gestureWarmUrl='';}
  }
  async function prepareTrack() {
    if(engine==='native'||preparing||availableAccount()!==account||!account)return;
    const local=engine==='local',token=local?'':field('api-key').value.trim();
    if(local&&!canReadMandarin()){audioError('本机语音包适用于普通话，请切换到中文或选择系统朗读。');return;}
    if(!local&&(!token||!field('consent').checked)){audioError('输入个人 API 密钥，并确认本次朗读范围和费用。');return;}
    const plan=trackPlan();if(!plan.list.length){audioError('这里已到章末。');return;}
    halt('idle',undefined,false);releaseTrack();warmAudioFromGesture();field('consent').checked=false;
    const controller=new AbortController(),signal=controller.signal,ticket=actorEpoch,actor=account,voice=local?Number(field('local-voice').value):field('api-voice').value;
    let voiceWorker;
    const startBuffer=field('buffer').value;
    const parts=[],timeline=[];let next=0,done=0,total=0,count=0,seconds=0,format='';
    preparing=controller;render(local?'正在载入普通话语音包并生成第一句…':'正在生成开头的声音…');
    const liveSession=()=>sameActor(ticket,actor)&&engine!=='native'&&groupIndex===plan.groupIndex;
    const check=()=>{if(signal.aborted||!liveSession())throw new DOMException('停止','AbortError');};
    function requestedTime(){
      if(!plan.fullChapter)return 0;
      const segment=timeline.find(s=>s.unitIndex===plan.requestedUnit&&s.start<=plan.requestedOffset&&s.end>plan.requestedOffset)
        || timeline.find(s=>s.unitIndex>plan.requestedUnit || s.unitIndex===plan.requestedUnit&&s.start>=plan.requestedOffset);
      return segment?segment.time+Math.max(0,Math.min(1,(plan.requestedOffset-segment.start)/(segment.end-segment.start)))*segment.duration:null;
    }
    const swap=(first=false)=>{
      if(!count || (!first && track?.count===count))return;
      const old=track,oldTime=old ? Math.min(old.duration,Number(audio.currentTime)||0) : (requestedTime()||0);
      const resume=first || mode==='playing' || old?.autoContinue;
      const last=plan.list[count-1];
      const clips=parts.slice(0,count).map(x=>x.blob);
      const url=URL.createObjectURL(local?waveFile(clips):new Blob(clips,{type:'audio/mpeg'}));
      track={url,timeline:timeline.slice(),count,duration:seconds,groupIndex,fullChapter:Boolean(plan.fullChapter),complete:count===plan.list.length&&plan.complete,
        endUnit:last.unitIndex,endOffset:last.end,pending:count<plan.list.length,extend:()=>swap(),autoContinue:false};
      const active=track;
      suppressPause=true;audio.pause();audio.src=url;releaseWarmAudio();audio.load();audio.playbackRate=rate;suppressPause=false;
      if(old)URL.revokeObjectURL(old.url);
      field('seek').disabled=false;field('seek').max=String(seconds);field('seek').value=String(oldTime);
      const start=()=>{
        if(track!==active||!liveSession())return;
        if(oldTime>0)audio.currentTime=Math.min(oldTime,Math.max(0,seconds-.01));
        if(resume){mode='idle';playTrack();}else render();
      };
      if(audio.readyState>=1)start();else audio.addEventListener('loadedmetadata',start,{once:true});
    };
    try{
      await Promise.all(Array.from({length:local?1:Math.min(3,plan.list.length)},async()=>{
        while(next<plan.list.length){
          check();const i=next++,part=plan.list[i];
          let encoded;
          if(local){
            const key=String(voice)+'\u0000'+part.text;
            encoded=recentSpeech(key);
            if(!encoded){
              voiceWorker ||= openMandarinWorker(signal);
              encoded=await voiceWorker.speak(part.text,voice);check();rememberSpeech(key,encoded);
            }
          }else encoded=await externalSpeech(part.text,voice,token,signal);
          check();
          if(format&&format!==encoded.signature)throw Error('音频格式发生变化，请重新选择声音。');
          format=encoded.signature;total+=encoded.blob.size;
          if(total>96*1024*1024)throw Error('本次音轨已达手机内存限额，可从当前位置继续。');
          parts[i]=encoded;done++;
          while(parts[count]){
            const a=plan.list[count];timeline.push({unitIndex:a.unitIndex,start:a.start,end:a.end,time:seconds,duration:parts[count].duration});
            seconds+=parts[count].duration;count++;
          }
          const firstReady=startBuffer==='live' || count===plan.list.length || (startBuffer==='buffered' && seconds>=30*rate);
          if(!track&&count&&firstReady&&(requestedTime()!==null||count===plan.list.length))swap(true);
          else if(track?.autoContinue&&count>track.count)swap();
          else if(track&&track.duration-audio.currentTime<4 && seconds-track.duration>=12)swap();
          field('track-status').textContent='已生成 '+done+' / '+plan.list.length+' 段';
          if(!track){field('play').textContent='准备 '+Math.round(done/plan.list.length*100)+'%';field('play').setAttribute('aria-label','取消准备语音');}
        }
      }));
      check();swap(!track);
      field('track-status').textContent='连续音轨已就绪 · '+Math.floor(seconds/60)+'分'+Math.floor(seconds%60)+'秒';
      render(mode==='playing'?'可以锁屏继续收听。':'点击播放后可锁屏收听。');
    }catch(e){
      controller.abort();
      if(liveSession()){
        if(track){if(e.name!=='AbortError')swap();track.pending=false;track.autoContinue=false;}
        audioError(e.name==='AbortError'?'已取消后续合成。':'合成中断。'+(e.message||'连接失败。'));
      }
    }finally{voiceWorker?.close();if(preparing===controller){preparing=null;if(!track&&gestureWarmUrl){audio.pause();audio.removeAttribute('src');audio.load();releaseWarmAudio();}render();updateEstimate();}}
  }
  function releaseTrack() {
    if(preparing){preparing.abort();preparing=null;}
    if(track){
      const old=track;track=null;suppressPause=true;
      audio.pause();audio.removeAttribute('src');audio.load();suppressPause=false;URL.revokeObjectURL(old.url);
    }
    if(gestureWarmUrl){audio.pause();audio.removeAttribute('src');audio.load();releaseWarmAudio();}
    const seek=field('seek');seek.disabled=true;seek.max='0';seek.value='0';
    field('track-status').textContent='';
    try{if(navigator.audioSession?.type==='playback')navigator.audioSession.type='auto';}catch{}
    if(navigator.mediaSession){
      try{navigator.mediaSession.playbackState='none';navigator.mediaSession.metadata=null;navigator.mediaSession.setPositionState();}catch{}
      for(const command of ['play','pause','stop','seekbackward','seekforward','seekto','previoustrack','nexttrack'])try{navigator.mediaSession.setActionHandler(command,null);}catch{}
    }
    if(engine!=='native')updateEstimate();
  }
  function audioSegment(time) {
    if(!track?.timeline.length)return null;
    const items=track.timeline;let lo=0,hi=items.length-1;
    while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(items[mid].time<=time)lo=mid;else hi=mid-1;}
    return items[lo];
  }
  function updateAudioPosition(force=false) {
    if(!track||track.groupIndex!==groupIndex||!account)return;
    const segment=audioSegment(audio.currentTime);
    if(!segment)return;
    const changed=unitIndex!==segment.unitIndex;
    unitIndex=segment.unitIndex;
    // Exact sentence timestamps are known from PCM durations. Character progress within that sentence is approximate.
    const fraction=Math.max(0,Math.min(1,(audio.currentTime-segment.time)/segment.duration));
    offset=Math.min(segment.end,segment.start+Math.floor((segment.end-segment.start)*fraction));
    positioned=true;const unit=currentUnit(),text=textOf(unit,language);
    if(changed||mark!==unit.el)setMark(unit);
    showSentence(unit,text,Math.min(segment.end-1,offset),unitLang(unit));field('seek').value=String(audio.currentTime);
    save(force);if(changed)render();updateMediaSession();
  }
  function setMediaPosition(t) {
    if(!track)return;audio.currentTime=Math.max(0,Math.min(track.duration,Number(t)||0));updateAudioPosition(true);
  }
  function installMediaSession() {
    try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
    const session=navigator.mediaSession;if(!session)return;
    try{session.metadata=new MediaMetadata({title:item.chinese||item.title||item.original||'有声书',artist:'玩/游戏资料馆',album:currentGroup()?.label||'有声书'});}catch{}
    const actions={play:()=>{if(mode!=='playing')playTrack();},pause:()=>halt('paused','已暂停锁屏音轨。'),stop:()=>{halt('idle','已停止，保留当前位置。');releaseTrack();},
      seekbackward:e=>setMediaPosition(audio.currentTime-(e.seekOffset||15)),seekforward:e=>setMediaPosition(audio.currentTime+(e.seekOffset||15)),seekto:e=>setMediaPosition(e.seekTime),
      previoustrack:()=>setMediaPosition(Math.max(0,(audioSegment(audio.currentTime)?.time||0)-.05)),
      nexttrack:()=>{const s=audioSegment(audio.currentTime);if(s)setMediaPosition(s.time+s.duration+.01);}};
    for(const [command,fn] of Object.entries(actions))try{session.setActionHandler(command,fn);}catch{}
  }
  function updateMediaSession(next=mode) {
    if(!track||!navigator.mediaSession)return;
    try{navigator.mediaSession.playbackState=next==='playing'?'playing':'paused';
      if(track.duration>0)navigator.mediaSession.setPositionState({duration:track.duration,playbackRate:rate,position:Math.max(0,Math.min(track.duration,audio.currentTime))});
    }catch{}
  }
  function playTrack() {
    if(engine==='native'||!track||!sameActor(actorEpoch,account)){render('请先准备当前范围的锁屏音轨。');return;}
    if(mode==='playing'){halt('paused','已暂停锁屏音轨；点击继续。');return;}
    if(audio.ended){render('本次音轨已结束，请准备下一段。');return;}
    installMediaSession();audio.playbackRate=rate;mode='playing';positioned=true;updateMediaSession('playing');render('正播放已准备的连续音轨。');
    const active=track;
    audio.play().catch(()=>{if(track===active){mode='paused';updateMediaSession('paused');render('浏览器暂未允许播放，请再次点击继续。');}});
    
  }
  function onTrackEnded() {
    if(!track)return;
    if(track.pending&&preparing){
      track.autoContinue=true;mode='paused';track.extend();render('正在衔接下一句…');return;
    }
    const finished=track;unitIndex=finished.endUnit;offset=finished.endOffset;positioned=true;
    endReached=finished.complete;
    mode='idle';setMark(null);save(true);flushCloud();
    releaseTrack();
    render(endReached?'本章已朗读完毕。可继续下一章。':'当前连续音轨已播完。请解锁后准备下一段。');
  }
  audio.addEventListener('timeupdate',()=>{if(track&&availableAccount()===account)updateAudioPosition();});
  audio.addEventListener('seeked',()=>{if(track)updateAudioPosition(true);});
  audio.addEventListener('ended',onTrackEnded);
  audio.addEventListener('pause',()=>{if(track&&!suppressPause&&mode==='playing'&&audio.paused&&!audio.ended&&audio.readyState>=2){mode='paused';updateAudioPosition(true);flushCloud();updateMediaSession('paused');render('音轨已暂停。');}});
  audio.addEventListener('error',()=>{if(track){releaseTrack();render('浏览器无法读取这段音轨，请重新准备或使用本机实时朗读。');}});
  function login() {
    setPlayerAddress(true);
    if(window.LibraryAccess?.login){window.LibraryAccess.login({action:'listen',message:'登入后使用听书。'});return;}
    window.LibraryAccount?.open?.('登入后使用听书。');
  }
  function open() {
    const eligible=availableAccount();
    if(!eligible) {
      if(window.LibraryAccount?.ready) Promise.race([Promise.resolve(window.LibraryAccount.ready),new Promise(resolve=>setTimeout(resolve,1800))]).then(()=>{if(availableAccount())open();else login();},login);
      else login();
      return;
    }
    const firstOpen=account!==eligible || !groups.length;
    if(firstOpen) {
      if(account) resetAccount();
      account=eligible;groups=collect();groupIndex=groupFromReader();unitIndex=0;offset=0;mode='idle';endReached=false;positioned=false;
      const local=read(account);previous=local?remotePosition({...local,id:entryId}):null;initCloud();
      const pace=Number(previous?.rate);
      rate=[.75,.9,1,1.15,1.3,1.5,1.75,2].includes(pace)?pace:1;
      voicePrefs=previous?.voices && typeof previous.voices==='object'?{...previous.voices}:{};
      selectInitialLanguage();
      // Retain preference across openings, but open on the reader's current chapter.
      const preferred=previous?.preferenceLanguage || previous?.language;
      if (preferred==='original' || (preferred==='zh' && !chineseOriginal && languageHasText(currentGroup(),'zh'))) language=preferred;
      field('chapter').replaceChildren(...groups.map(g => new Option(g.part?g.part+' / '+g.label:g.label,g.id)));
      if(previous?.chapterId===currentGroup()?.id) positionFrom(previous);
    } else if(panel.hidden && mode==='idle') {
      const current=groupFromReader();
      if(current!==groupIndex) { groupIndex=current;unitIndex=0;offset=0;endReached=false;positioned=false;if(!languageHasText(currentGroup(),language))language='original'; }
    }
    if(firstOpen&&canReadMandarin()){engine='local';field('scope').value='chapter';}
    if(firstOpen&&!positioned){
      const anchorId=window.LibraryReader?.capture?.()?.id,anchor=anchorId&&document.getElementById(anchorId);
      const visibleIndex=anchor?currentGroup()?.units.findIndex(u=>isInside(u.el,anchor)||isInside(anchor,u.el)):-1;
      if(visibleIndex>=0)unitIndex=visibleIndex;
    }
    refreshVoices();render();panel.hidden=false;minimizePanel(false);updateEstimate();
    button.hidden=true;button.setAttribute('aria-expanded','true');field('play').focus({preventScroll:true});loadCloud();
  }
  function close() { setPlayerAddress(false);halt('idle','已停止。');releaseTrack();panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');restoreButton();button.focus({preventScroll:true}); }
  // Keep the position independent of reading progress and account data.
  const buttonPositionKey='play-game-archive:listen-button:v1';
  let buttonPosition,drag=null,ignoreClick=false;
  try{const saved=JSON.parse(localStorage.getItem(buttonPositionKey)||'null');if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y)&&['','left','right'].includes(saved.dock))buttonPosition=saved;}catch{}
  function viewportBounds(){
    return {width:document.documentElement.clientWidth,height:window.innerHeight};
  }
  function placeButton(x,y,dock='',savePosition=false){
    const {width,height}=viewportBounds(),size=button.offsetWidth||52;
    const inset=8,visible=Math.round(size*.60);
    const top=Math.min(Math.max(inset,y),Math.max(inset,height-size-inset));
    const left=dock==='left'?visible-size:dock==='right'?width-visible:Math.min(Math.max(inset,x),Math.max(inset,width-size-inset));
    button.style.left=left+'px';button.style.top=top+'px';button.style.right='auto';button.style.bottom='auto';
    button.dataset.dock=dock;buttonPosition={x:left/Math.max(1,width-size),y:top/Math.max(1,height-size),dock};
    button.setAttribute('aria-label',dock?'听书，已贴边；点击或向内拖动展开':'打开听书，可拖动贴边');
    if(savePosition)try{localStorage.setItem(buttonPositionKey,JSON.stringify(buttonPosition));}catch{}
  }
  function restoreButton(){
    if(!buttonPosition||button.hidden)return;
    const {width,height}=viewportBounds(),size=button.offsetWidth||52;
    placeButton(buttonPosition.x*(width-size),buttonPosition.y*(height-size),buttonPosition.dock);
  }
  button.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary)return;
    const b=button.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-b.left,dy:e.clientY-b.top,moved:false};
    ignoreClick=false;
    button.setPointerCapture(e.pointerId);
  });
  button.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
    drag.moved=true;button.classList.add('audiobook-dragging');
    const {width}=viewportBounds(),size=button.offsetWidth,x=e.clientX-drag.dx;
    const dock=x<2?'left':x+size>width-2?'right':'';
    placeButton(x,e.clientY-drag.dy,dock);
  });
  function endDrag(e){
    if(!drag||drag.id!==e.pointerId)return;
    if(drag.moved){
      const {width}=viewportBounds(),b=button.getBoundingClientRect();
      const dock=b.left<18?'left':b.right>width-18?'right':'';
      placeButton(b.left,b.top,dock,true);ignoreClick=true;
    }
    drag=null;button.classList.remove('audiobook-dragging');
  }
  button.addEventListener('pointerup',endDrag);button.addEventListener('pointercancel',endDrag);
  button.addEventListener('click',()=>{
    if(ignoreClick){ignoreClick=false;return;}
    if(button.dataset.dock){const b=button.getBoundingClientRect(),{width}=viewportBounds();
      placeButton(button.dataset.dock==='left'?10:width-b.width-10,b.top,'',true);return;}
    if(panel.hidden)open();else minimizePanel(!panel.classList.contains('audiobook-mini'));
  });
  addEventListener('resize',restoreButton);
  requestAnimationFrame(restoreButton);
  field('close').addEventListener('click',close);
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();if(panel.classList.contains('audiobook-mini'))close();else minimizePanel(true);}});
  field('chapter').addEventListener('change',e=>setGroup(groups.findIndex(g=>g.id===e.target.value)));
  field('language').addEventListener('change',e=>{
    const lang=e.target.value;
    halt('idle',undefined,false);
    releaseTrack();language=lang;if(engine==='local'&&!canReadMandarin())engine='native';offset=0;endReached=false;refreshVoices();save(true,true);flushCloud();render('已切换语言，从当前段落开头播放。');field('consent').checked=false;updateEstimate();
  });
  field('voice').addEventListener('change',e=>{
    const playing=mode==='playing';
    halt('idle',undefined,false);voicePrefs[language]=e.target.value;save(true,true);flushCloud();
    if(playing)play();else render('已选择本机声音。');
  });
  field('rate').addEventListener('change',e=>{
    const playing=mode==='playing', chosenRate=Number(e.target.value)||1;
    halt('idle',undefined,false);rate=chosenRate;audio.playbackRate=rate;save(true,true);flushCloud();
    if(playing)play();else render('已设置语速。');
  });
  field('play').addEventListener('click',play);
  field('prev').addEventListener('click',()=>stepSentence(-1));
  field('next').addEventListener('click',()=>stepSentence(1));
  field('start').addEventListener('click',()=>{const wasPlaying=mode==='playing';setGroup(groupIndex);if(wasPlaying)play();});
  field('restore').addEventListener('click',()=>{
    halt('idle',undefined,false);
    releaseTrack();if(positionFrom(previous)) { refreshVoices();render('已恢复上次朗读位置。点击播放继续。');save(true); }
    else render('上次的段落已不在此版本中，请重新选择章节。');
  });
  field('use-cloud').addEventListener('click',()=>{
    if(!cloud.conflict)return;
    halt('idle',undefined,false);releaseTrack();adoptRemote(cloud.remote,true);
  });
  field('clear').addEventListener('click',()=>{
    if(!account||!confirm('清除本书已保存的朗读位置及声音偏好？'))return;
    clearSpeechCache();
    halt('idle',undefined,false);
    releaseTrack();previous=null;positioned=false;offset=0;unitIndex=0;endReached=false;rate=1;voicePrefs={};selectInitialLanguage();
    revision++;cloud.dirty=true;cloud.deleted=true;writeLocal();
    refreshVoices();render('已清除本机续读及偏好。');flushCloud();
  });
  field('next-chapter').addEventListener('click',()=>{if(groupIndex<groups.length-1){setGroup(groupIndex+1);if(engine!=='track')play();else render('已选择下一章，请准备此章的锁屏音轨。');}});
  field('stop').addEventListener('click',()=>{halt('idle','已停止，保留当前位置。');releaseTrack();render();});
  field('locate').addEventListener('click',()=>{minimizePanel(true);const el=currentUnit()?.el;if(highlightRange)followSentence(true);else if(el)window.LibraryReader?.reveal?.(el);});
  field('minimize').addEventListener('click',()=>{
    if(!panel.classList.contains('audiobook-mini')){minimizePanel(true);return;}
    panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');restoreButton();button.focus({preventScroll:true});
    if(highlightRange)followSentence(true);
  });
  field('follow').addEventListener('change',()=>{if(!field('follow').checked)clearHighlight();else if(currentUnit()){const text=textOf(currentUnit(),language);showSentence(currentUnit(),text,offset,unitLang(currentUnit()));followSentence(true);}});
  field('engine').addEventListener('change',e=>{const next=e.target.value;halt('idle',undefined,false);releaseTrack();engine=next;field('scope').value=next==='local'?'chapter':'1000';render(next==='local'?'普通话在本机合成。初次播放约需下载 51 MB 语音包。':next==='track'?'先确认本次范围和费用，再准备锁屏音轨。':'已切回本机实时朗读。');updateEstimate();});
  field('local-voice').addEventListener('change',e=>{
    const newVoice=e.target.value,playing=mode==='playing';
    halt('idle',undefined,false);releaseTrack();voicePrefs.localMandarin=newVoice;save(true,true);flushCloud();
    render('已选择普通话声色。');if(playing)prepareTrack();
  });
  field('buffer').addEventListener('change',()=>{voicePrefs.startBuffer=field('buffer').value;save(true,true);flushCloud();});
  field('scope').addEventListener('change',()=>{field('consent').checked=false;updateEstimate();});
  field('prepare').addEventListener('click',prepareTrack);
  field('cancel-track').addEventListener('click',()=>{preparing?.abort();});
  field('seek').addEventListener('input',e=>{if(track){audio.currentTime=Number(e.target.value);updateAudioPosition();}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(track){updateAudioPosition();if(audio.ended)onTrackEnded();}if(highlightRange)followSentence(true);}});
  addEventListener('resize',()=>{paintRects();});
  native?.addEventListener?.('voiceschanged',()=>{if(!panel.hidden&&account){refreshVoices();render();}});
  addEventListener('archive-account-change',()=>{if(account&&account!=='local')resetAccount('阅读权限已变更，朗读停止。');});
  window.LibraryAccount?.onChange?.(next=>{if(account && account!=='local' && next?.id!==account) resetAccount('阅读权限已变更，朗读停止。');});
  navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='private-logout' && account)resetAccount('已登出，朗读停止。');});
  document.addEventListener('click',e=>{
    const target=e.target.closest?.('a[href],[data-archive-account]');
    if(!account||!target)return;
    if(target.matches('[data-archive-account]')) { if(account!=='local')resetAccount('已停止朗读。');return; }
    if(target.hasAttribute('download')||!target.getAttribute('href')||target.getAttribute('href').startsWith('javascript:'))return;
    if(target.hash&&target.origin===location.origin&&target.pathname===location.pathname)return;
    halt('idle','已停止朗读。');releaseTrack();
  },true);
  addEventListener('popstate',()=>{
    if(new URL(location.href).searchParams.get('listen')==='1'){if(!account||panel.hidden)open();else minimizePanel(false,false);}
    else if(account&&!panel.hidden){minimizePanel(true,false);}
  });
  addEventListener('pagehide',()=>{if(account){halt('idle','已停止朗读。');releaseTrack();}});
  // Protect against a session invalidation which hides member content without immediately dispatching account events.
  if(edition==='member') new MutationObserver(()=>{if(account && availableAccount()!==account)resetAccount('阅读权限已变更，朗读停止。');}).observe(document.body,{attributes:true,attributeFilter:['hidden']});
  if(new URL(location.href).searchParams.get('listen')==='1'){
    Promise.resolve(window.LibraryAccount?.ready).then(()=>{if(availableAccount())open();}).catch(()=>{});
  }
  window.LibraryAudiobook={open,stop:()=>{halt('idle','已停止朗读。');releaseTrack();},minimize:()=>minimizePanel(true)};
})();
