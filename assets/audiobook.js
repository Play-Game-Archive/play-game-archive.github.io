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
  const systemSupported = Boolean(native && window.SpeechSynthesisUtterance);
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
    <div class="audiobook-controls" role="group" aria-label="朗读控制"><button type="button" data-tts-prev>上一句</button><button type="button" data-tts-back15 aria-label="后退15秒">−15秒</button><button type="button" data-tts-play>播放</button><button type="button" data-tts-fwd15 aria-label="前进15秒">+15秒</button><button type="button" data-tts-next>下一句</button></div>
    <div class="audiobook-quick"><label class="audiobook-chapter-field">章节<select data-tts-chapter></select></label><label>语速<select data-tts-rate><option value="0.75">0.75×</option><option value="0.9">0.9×</option><option value="1">1×</option><option value="1.15">1.15×</option><option value="1.3">1.3×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label><label>定时关闭<select data-tts-timer><option value="0">关闭</option><option value="chapter">本章结束</option><option value="10">10分钟</option><option value="20">20分钟</option><option value="30">30分钟</option><option value="60">60分钟</option></select></label></div>
    <div class="audiobook-bottom"><label>朗读内容<select data-tts-language><option value="original">原文</option><option value="zh">汉译</option></select></label><label>声音<select data-tts-voice></select></div>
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
  let rate=1,voicePrefs={},mode='idle',sentences=[],sentenceIndex=0;
  let lastMessage='',endReached=false,mark=null,highlightRange=null,highlightKey='',highlightRects=[],lastSaved=0;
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

  // ---------- 系统声音：只用本机自带的真实声音，每种语言固定四个位置，所有条目一致 ----------
  function normalizedVoiceName(name){
    return String(name||'').normalize('NFKC').replace(/\s*\((?:enhanced|premium|compact|enhanced quality|增强|高级|优质|高品質|高质量)\)\s*$/i,'').trim();
  }
  // 性别只按系统声音的公开名称认定（Apple、Microsoft、Google 各自的说明），不认识的名字不标性别。
  const maleVoice=/\b(?:Daniel|Alex|Fred|George|Arthur|Tom|Aaron|Oliver|Lee|Jorge|Diego|Juan|Carlos|Thomas|Nicolas|Pierre|Henri|Jürgen|Markus|Hans|Yannick|Otoya|Takumi|Hattori|Yunxi|Yunyang|Li-mu|Limu|Rocko|Eddy|Yuri|Damien|Finn|Gordon|Rishi|Martin|Luciano|Luca|Federico|Xander|Claude|Reed|Declan|Shane|Stefan|Helmut|Kangkang|Danny|Felipe|Pavel|Mikhail|Paul|Mathieu|Frank|Raul|Pablo|Andres|Lucas|Dmitry|Nathan|Noah|Ethan|Evan|Jacques|Cem)\b|男声|男性|云希|云扬|云健|云泽|李沐|李牧|小宇|小明|小刚|男音/i;
  const femaleVoice=/\b(?:Samantha|Karen|Moira|Tessa|Serena|Victoria|Susan|Fiona|Zira|Ava|Allison|Am[eé]lie|Audrey|Aur[eé]lie|Flo|Anna|Petra|Vicki|Yuna|Mei-Jia|Meijia|Ting-Ting|Tingting|美嘉|Kyoko|O-ren|Mizuki|Nanami|Milena|M[oó]nica|Paulina|Luciana|Alice|Martha|Sara|Carmit|Ella|Zoe|Catherine|Katya|Hedda|Hanna|Hortense|Julie|Helena|Laura|Sabina|Sinji|Shelley|Lilian|Lili|Joana|Duda|Huihui|Yaoyao|Hanhan|Yating|Tracy|Claire|Ellen|Saskia|Katja|Marlene|C[eé]line|Nathalie|Marie|Elisa|Chiara|Fabiana|Leonor|Elvira|Isidora|Marisol|Rosa|Svetlana|Irina|Sora|Lekha|Yelda|Alva|Elsa|婷婷|美佳|辛姬|晓晓|晓伊|晓秋|慧慧|姚瑶|女音)\b/i;
  // 系统自带的演示腔、机器人腔声音：不作默认，除非这种语言在 本机 只有它们。
  const noveltyVoice=/^(?:Eddy|Flo|Reed|Rocko|Grandma|Grandpa|Jester|Wisp|Chipper|Bahh|Boing|Bubbles|Cellos|Organ|Trinoids|Whisper|Zarvox|Good News|Bad News|Bing|Superstar|Albert|Junior|Ralph|Kathy|Bells|Wobble|Fred)\b/i;
  // 各语言的地区优先顺序；原文所属地区（如英式英语原著）排最前。
  const LOCALE_ORDER={zh:['cn','sg','hk','tw','mo','hant'],en:['us','gb','au','ie','in','za','ca'],nl:['nl','be'],fr:['fr','ca'],pt:['br','pt'],es:['es','mx'],de:['de','at','ch'],it:['it','ch'],ar:['sa','ae','eg'],ko:['kr'],ja:['jp']};
  const chineseMale=/男声|男性|云希|云扬|云健|云泽|李沐|李牧|小宇|小明|小刚/u,chineseFemale=/婷婷|美嘉|美佳|辛姬|晓晓|晓伊|晓秋|慧慧|姚瑶/u;
  function voiceGender(v){const n=normalizedVoiceName(v.name);if(chineseFemale.test(n)||femaleVoice.test(n))return 'female';if(chineseMale.test(n)||maleVoice.test(n))return 'male';return '';}
  function voiceRank(v,lang){
    const region=String(v.lang||'').toLowerCase().split(/[-_]/)[1]||'';
    const own=baseLang(originalLang)===lang?String(originalLang).toLowerCase().split(/[-_]/)[1]:'';
    const order=LOCALE_ORDER[lang]||[],at=order.indexOf(region);
    const locale=own&&region===own?0:(at<0?90:at+1);
    return (noveltyVoice.test(normalizedVoiceName(v.name))?1000:0)+locale-(/enhanced|premium|增强|高级|优质/i.test(v.name)?0.5:0);
  }
  function localVoices(){
    const lang=language==='zh'?'zh':baseLang(originalLang);
    const values=(native?.getVoices?.()||[]).filter(v=>v.localService!==false&&baseLang(v.lang)===lang);
    values.sort((a,b)=>voiceRank(a,lang)-voiceRank(b,lang)||normalizedVoiceName(a.name).localeCompare(normalizedVoiceName(b.name)));
    // 演示腔、机器人腔声音不作默认：只有本机这种语言只剩它们时才列出
    const plain=values.filter(v=>!noveltyVoice.test(normalizedVoiceName(v.name)));
    const byName=new Map();for(const v of plain.length?plain:values){const key=normalizedVoiceName(v.name).toLowerCase();if(!byName.has(key))byName.set(key,v);}
    return [...byName.values()];
  }
  // 每种语言固定“男声1、男声2、女声1、女声2”四个位置，所有条目一致；只用本语种的声音，不借用别的语言。
  // 每种语言只列本机真实自带的声音：男声1…、女声1…；认不出性别的如实列为“声音N”。
  // 同一种语言在所有条目里列表一致；本机没有男声就不出现男声，不用变调冒充。
  function voiceOptions(){
    const real=localVoices(),out=[],add=(v,label,gender)=>out.push({key:v.voiceURI,label,title:normalizedVoiceName(v.name)+' · '+v.lang,voice:v,gender,pitch:1,variant:false});
    real.filter(v=>voiceGender(v)==='male').forEach((v,i)=>add(v,'男声'+(i+1),'male'));
    real.filter(v=>voiceGender(v)==='female').forEach((v,i)=>add(v,'女声'+(i+1),'female'));
    real.filter(v=>!voiceGender(v)).forEach((v,i)=>add(v,'声音'+(i+1),''));
    out.onlyNovelty=real.length>0&&real.every(v=>noveltyVoice.test(normalizedVoiceName(v.name)));
    return out;
  }
  function selectedVoice(){
    const options=voiceOptions();
    return options.find(v=>v.key===voicePrefs[language])||options.find(v=>v.gender==='male')||options.find(v=>v.gender==='female')||options[0]||null;
  }

  // ---------- 总体时间轴音轨 ----------
  // 系统朗读没有可供锁屏使用的音频流。这里按本章各句的预计时长即时生成一条极低音量的音轨，交给 <audio> 播放，
  // 系统媒体控件（含 iPhone 锁屏与后台）对应的就是这条音轨：标题、封面、播放/暂停、总时长与进度条。
  // 每句开口时把音轨对齐到这一句的起点，所以进度条反映的是实际读到哪里；拖动进度条则定位到对应的那一句。
  const TL_RATE=8000,TL_MAX=1500; // 每条音轨最长 25 分钟；读完自动续下一段
  const timeline=new Audio();timeline.preload='auto';timeline.hidden=true;timeline.dataset.audiobookTimeline='';panel.append(timeline);
  let starts=[],shift=0,wavSeconds=0,timelineUrl='',timelineFailed=false,timelineState='';
  let pace=1,paceWeight=0,anchor=0,anchorWall=0;
  function cps(lang){return /^(zh|ja|ko)$/i.test(baseLang(lang))?4.6:15;}
  function estimate(row){return (speechText(row.text).length/cps(row.lang)/rate+0.35)*pace;}
  function totalSeconds(){return sentences.length?starts[sentences.length-1]+estimate(sentences[sentences.length-1]):0;}
  function planTimeline(){
    starts=[];let t=0;
    for(const row of sentences){starts.push(t);t+=estimate(row);}
    makeTimeline(0);
  }
  function makeTimeline(from){
    shift=starts[Math.max(0,Math.min(from,starts.length-1))]||0;
    wavSeconds=Math.min(TL_MAX,Math.max(20,(totalSeconds()-shift)*1.2+45));
    timelineState='ready';
    const pcm=new Int16Array(Math.round(wavSeconds*TL_RATE));
    // 极低音量（约 -68 dB，正常音量下听不见）的真实信号：纯数字静音会被 iPhone 判定为“无声”而不接管后台，
    // 必须是真实音频流，锁屏与后台的媒体控件才会认它；声音本身来自系统朗读。
    let seed=20261205;for(let i=0;i<pcm.length;i++){seed=(seed*1103515245+12345)&0x7fffffff;pcm[i]=((seed>>>16)&31)-15;}
    const buf=new ArrayBuffer(44+pcm.length*2),v=new DataView(buf);
    const str=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
    str(0,'RIFF');v.setUint32(4,36+pcm.length*2,true);str(8,'WAVE');str(12,'fmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,TL_RATE*2,true);v.setUint32(28,TL_RATE*4,true);
    v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,pcm.length*2,true);
    new Int16Array(buf,44).set(pcm);
    if(timelineUrl)URL.revokeObjectURL(timelineUrl);
    timelineUrl=URL.createObjectURL(new Blob([buf],{type:'audio/wav'}));
    timeline.src=timelineUrl;
    if(mode==='playing')startTimeline();
  }
  function alignTimeline(index){
    if(!timelineUrl||starts[index]<shift-0.01||totalSeconds()-shift>wavSeconds-5){makeTimeline(index);return;}
    const at=starts[index]-shift;
    if(timeline.readyState>=1){if(Math.abs(timeline.currentTime-at)>0.3)timeline.currentTime=at;}
    else timeline.addEventListener('loadedmetadata',()=>{if(Math.abs(timeline.currentTime-at)>0.3)timeline.currentTime=at;},{once:true});
  }
  function startTimeline(){
    if(!timeline.src||!timeline.paused)return;
    const playing=timeline.play();
    if(playing&&playing.catch)playing.catch(()=>{timelineFailed=true;render('');});
    timeline.addEventListener('playing',()=>{timelineFailed=false;timelineState='playing';render('');},{once:true});
  }
  function position(){
    const row=sentences[sentenceIndex];if(!row)return 0;
    const done=mode==='playing'&&systemActive&&anchorWall;
    const within=done?(Date.now()-anchorWall)/1000:estimate(row)*Math.max(0,Math.min(1,(offset-row.start)/Math.max(1,row.end-row.start)));
    return Math.min(totalSeconds(),(done?anchor:starts[sentenceIndex]||0)+within);
  }
  function calibrate(row,seconds){
    const plain=estimate(row)/pace;if(!(seconds>0.4))return;
    const ratio=Math.max(0.45,Math.min(2.6,seconds/plain));
    pace=(pace*paceWeight+ratio)/(paceWeight+1);paceWeight=Math.min(30,paceWeight+1);
    for(let j=sentenceIndex+1;j<sentences.length;j++)starts[j]=starts[j-1]+estimate(sentences[j-1]);
  }
  function mediaMetadata(){
    try{navigator.mediaSession.metadata=new MediaMetadata({title,artist:currentGroup()?.label||'听书',album:'玩/游戏资料馆',artwork:[...hero.querySelectorAll('img:not([hidden])')].filter(img=>img.src).map(img=>({src:img.src}))});}catch{}
  }
  function mediaPosition(){
    if(!navigator.mediaSession?.setPositionState)return;
    const duration=Math.max(1,totalSeconds()),at=Math.max(0,Math.min(duration,position()));
    try{navigator.mediaSession.setPositionState({duration,position:at,playbackRate:1});}catch{}
  }
  function mediaState(state){
    try{if(navigator.audioSession&&state==='playing')navigator.audioSession.type='playback';}catch{}
    if(!navigator.mediaSession)return;
    try{navigator.mediaSession.playbackState=state;}catch{}
    if(state==='none')return;
    const actions={
      play:()=>{if(mode!=='playing')play();},
      pause:()=>{if(mode==='playing')pause();},
      stop:()=>{pause();mediaState('none');},
      previoustrack:()=>step(-1,true),
      nexttrack:()=>step(1,true),
      seekto:details=>{const t=Number(details?.seekTime);if(Number.isFinite(t))seekSeconds(t,true);},
      seekbackward:details=>seekSeconds(position()-(Number(details?.seekOffset)||15),true),
      seekforward:details=>seekSeconds(position()+(Number(details?.seekOffset)||15),true)
    };
    for(const [key,action] of Object.entries(actions))try{navigator.mediaSession.setActionHandler(key,action);}catch{}
    if(state==='playing')mediaPosition();
  }

  // ---------- 系统朗读 ----------
  let systemActive=null,systemInterruption=false,generation=0;
  function cancelSpeech(nextMode='idle',preserve=true){
    generation++;
    systemActive=null;queue=[];systemStalledAt=0;systemInterruption=false;anchorWall=0;
    try{native?.cancel();}catch{}
    try{timeline.pause();}catch{}
    mode=nextMode;if(preserve)save(true);
    mediaState(nextMode==='paused'?'paused':'none');
  }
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
  // ---------- 整段送入系统朗读 ----------
  // 一段话作为一次朗读交给系统，句间的停顿、语气、重音由系统语音引擎按标点自然处理；
  // 段内夹用的其他语言（英文、日文、俄文、韩文等）各自改用对应语言的系统声音读，声音性别尽量与主声音一致；
  // 朗读的同时预先排好后面的两段，段落之间不留空当。逐词位置事件只用于高亮与进度。
  let queue=[],anchorWhole=false,systemStalledAt=0,showFrame=0;
  function speechOf(text){
    const source=String(text||''),kept=new Array(source.length).fill(true);
    for(const m of source.matchAll(SPEECH_STRIP))for(let i=m.index;i<m.index+m[0].length;i++)kept[i]=false;
    let clean='',pending=false;const map=[];
    for(let i=0;i<source.length;i++){
      if(!kept[i]){pending=clean.length>0;continue;}
      const ch=source[i];
      if(/\s/u.test(ch)){pending=clean.length>0&&!clean.endsWith(' ');continue;}
      if(pending&&clean&&!clean.endsWith(' ')){clean+=' ';map.push(i);}
      pending=false;clean+=ch;map.push(i);
    }
    return {text:clean,map};
  }
  function scheduleShow(){if(showFrame)return;showFrame=requestAnimationFrame(()=>{showFrame=0;showCurrent();save();});}
  function sentenceAt(at){let i=Math.max(0,Math.min(sentences.length-1,sentenceIndex));while(i+1<sentences.length&&sentences[i+1].start<=at)i++;while(i>0&&sentences[i].start>at)i--;return i;}
  function chunkFrom(k,from){
    const first=sentences[k];if(!first)return null;
    const cap=/^(zh|ja|ko)$/i.test(baseLang(first.lang))?520:1000,base=from??first.start;
    let j=k,end=sentences[j].end;
    while(j+1<sentences.length&&sentences[j+1].unitIndex===first.unitIndex&&sentences[j+1].start-end<=1&&sentences[j+1].end-base<=cap){j++;end=sentences[j].end;}
    if(j===k&&end-base>cap)end=chunkEnd(first,base+Math.floor(cap*.8));
    return {i0:k,i1:j,start:base,end};
  }
  // 文字的书写系统：据此判断段落里的外文片段
  function scriptOf(ch){
    const c=ch.codePointAt(0);
    if(c>=0x3040&&c<=0x30ff||c>=0x31f0&&c<=0x31ff)return 'ja';
    if(c>=0xac00&&c<=0xd7af)return 'ko';
    if(c>=0x400&&c<=0x52f)return 'ru';
    if(c>=0x4e00&&c<=0x9fff||c>=0x3400&&c<=0x4dbf)return 'han';
    if(c>=0x41&&c<=0x5a||c>=0x61&&c<=0x7a||c>=0xc0&&c<=0x24f&&c!==0xd7&&c!==0xf7)return 'latin';
    return '';
  }
  const BASE_SCRIPT={zh:'han',ja:'ja',ko:'ko',ru:'ru'},RUN_LANG={latin:'en',ja:'ja',ko:'ko',ru:'ru',han:'zh'};
  function languageRuns(spoken,base){
    const baseScript=BASE_SCRIPT[baseLang(base)]||'latin',out=[];let cur=null;
    const open=(foreign,script,at)=>{cur={foreign,script,text:'',map:[],start:at,end:at};};
    const flush=()=>{if(cur&&cur.text)out.push(cur);cur=null;};
    for(let i=0;i<spoken.text.length;i++){
      const ch=spoken.text[i],script=scriptOf(ch),src=spoken.map[i];
      let foreign=script&&script!==baseScript&&!(baseScript==='ja'&&script==='han');
      if(!script){
        // 空格、数字、标点：夹在同一种外文之中，或是紧贴外文的简短 ASCII 串（如年份、编号）时归外文，其余归主体
        let j=i;while(j<spoken.text.length&&!scriptOf(spoken.text[j]))j++;
        if(cur&&cur.foreign&&j<spoken.text.length&&scriptOf(spoken.text[j])===cur.script){
          for(let k=i;k<j;k++){cur.text+=spoken.text[k];cur.map.push(spoken.map[k]);}cur.end=spoken.map[j-1]+1;i=j-1;continue;
        }
        if(cur&&cur.foreign){
          let tail=j;while(tail>i&&/\s/u.test(spoken.text[tail-1]))tail--;
          const core=spoken.text.slice(i,tail),span=spoken.text.slice(i,j);
          if(core&&core.length<=12&&!/[^\x20-\x7e]/u.test(span)&&/^[A-Za-z\u00c0-\u024f)]/u.test(spoken.text[i-1]||'')){
            for(let k=i;k<tail;k++){cur.text+=spoken.text[k];cur.map.push(spoken.map[k]);}cur.end=spoken.map[tail-1]+1;
            i=tail-1;continue;
          }
        }
        if(!cur||cur.foreign){flush();open(false,baseScript,src);}
        cur.text+=ch;cur.map.push(src);cur.end=src+1;continue;
      }
      if(!cur||cur.foreign!==foreign||cur.script!==script)flush();
      if(!cur)open(foreign,script,src);
      cur.text+=ch;cur.map.push(src);cur.end=src+1;
    }
    flush();
    // 只有一个拉丁字母的零碎片段不算外文；相邻的同种片段合并
    const merged=[];
    for(const r of out){
      if(r.foreign&&r.script==='latin'&&(r.text.match(/[A-Za-z]/g)||[]).length<2)r.foreign=false;
      const prev=merged[merged.length-1];
      if(prev&&prev.foreign===r.foreign&&(!r.foreign||prev.script===r.script)){prev.text+=r.text;prev.map.push(...r.map);prev.end=r.end;}
      else merged.push(r);
    }
    return merged;
  }
  const foreignVoiceCache=new Map();
  function foreignVoice(lang,gender){
    const key=lang+'|'+(gender||'');
    if(foreignVoiceCache.has(key))return foreignVoiceCache.get(key);
    let found=null;
    const values=(native?.getVoices?.()||[]).filter(v=>v.localService!==false&&baseLang(v.lang)===lang&&!noveltyVoice.test(normalizedVoiceName(v.name)));
    values.sort((a,b)=>voiceRank(a,lang)-voiceRank(b,lang)||normalizedVoiceName(a.name).localeCompare(normalizedVoiceName(b.name)));
    found=values.find(v=>voiceGender(v)===gender)||values[0]||null;
    foreignVoiceCache.set(key,found);
    return found;
  }
  function makeChunk(token,spec){
    const row=sentences[spec.i0],voice=selectedVoice();if(!row||!voice)return null;
    const spoken=speechOf(row.source.slice(spec.start,spec.end));if(!spoken.text)return null;
    const runs=languageRuns(spoken,row.lang),recs=[];
    for(const [n,run] of runs.entries()){
      const foreign=run.foreign&&foreignVoice(RUN_LANG[run.script]||'en',voice.gender);
      const u=new SpeechSynthesisUtterance(run.text);u.lang=foreign?foreign.lang:voice.voice.lang;u.voice=foreign||voice.voice;u.rate=rate;u.pitch=foreign?1:voice.pitch;
      recs.push({token,spec,row,utterance:u,start:run.start,run,first:n===0,tail:n===runs.length-1,foreign:Boolean(foreign),started:false,last:Date.now()});
    }
    const chunk={token,spec,recs};
    for(const rec of recs){
      const live=()=>rec.token===generation&&mode==='playing',current=()=>live()&&systemActive===rec;
      rec.chunk=chunk;
      rec.utterance.onstart=()=>{
        rec.started=true;rec.last=Date.now();
        if(!live())return;
        queue=queue.filter(c=>c!==chunk);systemActive=rec;
        if(rec.first){enter();startTimeline();mediaState('playing');save();prime();}
        else{const s=sentences[sentenceIndex],at=rec.spec.start+rec.start;anchor=starts[sentenceIndex]+estimate(s)*Math.max(0,at-s.start)/Math.max(1,s.end-s.start);anchorWall=Date.now();anchorWhole=false;}
        scheduleShow();
      };
      rec.utterance.onboundary=event=>{
        if(!current())return;
        rec.last=Date.now();
        const at=Number(event.charIndex),src=Number.isFinite(at)?rec.spec.start+rec.start+rec.run.map[Math.min(at,rec.run.map.length-1)]:NaN;
        if(!Number.isFinite(src))return;
        offset=src;
        let idx=sentenceAt(src);
        // 有的系统在一句话快读完时就提前报出下一句的位置；本句估计时长未过半时不换句
        if(idx!==sentenceIndex&&anchorWall&&(Date.now()-anchorWall)<0.5*estimate(sentences[sentenceIndex])){idx=sentenceIndex;offset=Math.max(offset,Math.min(sentences[idx].end-1,src));}
        if(idx!==sentenceIndex){
          if(anchorWall&&anchorWhole)calibrate(sentences[sentenceIndex],(Date.now()-anchorWall)/1000);
          sentenceIndex=idx;unitIndex=sentences[idx].unitIndex;anchor=starts[idx];anchorWall=Date.now();anchorWhole=true;
          alignTimeline(idx);save(true);
        }
        scheduleShow();
      };
      rec.utterance.onend=()=>{
        if(!current())return;
        systemActive=null;
        if(!rec.tail)return;
        if(anchorWall&&anchorWhole)calibrate(sentences[sentenceIndex],(Date.now()-anchorWall)/1000);
        anchorWall=0;
        if(!queue.length)advance(token);
      };
      rec.utterance.onerror=event=>{
        if(!current())return;systemActive=null;queue=[];anchorWall=0;mode='paused';try{timeline.pause();}catch{}mediaState('paused');save(true);
        if(event.error==='not-allowed')render('请点击“播放”。');
        else if(event.error==='interrupted'||event.error==='canceled'){systemInterruption=true;render('');}
        else render('系统朗读暂时中断，请点击“播放”继续。');
      };
    }
    const enter=()=>{
      sentenceIndex=sentenceAt(spec.start);unitIndex=sentences[sentenceIndex].unitIndex;offset=spec.start;
      anchorWhole=spec.start===sentences[sentenceIndex].start;
      const s=sentences[sentenceIndex];
      anchor=starts[sentenceIndex]+(anchorWhole?0:estimate(s)*(spec.start-s.start)/Math.max(1,s.end-s.start));
      anchorWall=Date.now();
      if(anchorWhole)alignTimeline(sentenceIndex);
    };
    const prime=()=>{
      let guard=0;
      const depth=document.visibilityState==='hidden'?8:2;
      while(queue.length<depth&&guard++<9){
        const k=(queue[queue.length-1]||chunk).spec.i1+1;
        if(k>=sentences.length)break;
        const next=chunkFrom(k),queued=next&&makeChunk(token,next);
        if(!queued)break;
        queue.push(queued);
        for(const r of queued.recs){try{native.speak(r.utterance);}catch{queue.pop();return;}}
      }
    };
    chunk.deepen=prime;
    return chunk;
  }
  function speak(token){
    if(token!==generation||mode!=='playing')return;
    if(availableAccount()!==account){resetAccount();return;}
    const row=sentences[sentenceIndex];if(!row||!selectedVoice()){pause();return;}
    offset=Math.max(row.start,Math.min(row.end-1,offset));unitIndex=row.unitIndex;
    let at=offset;while(at<row.end&&/\s/u.test(row.source[at]))at++;
    if(at>=row.end){advance(token);return;}
    queue=[];const chunk=makeChunk(token,chunkFrom(sentenceIndex,at));
    if(!chunk){pause();return;}
    systemActive=chunk.recs[0];systemStalledAt=0;offset=at;showCurrent();render('');
    for(const r of chunk.recs){try{native.speak(r.utterance);}catch{if(systemActive){systemActive=null;mode='paused';render('系统朗读暂时不可用。');mediaState('paused');}return;}}
  }
  // 后台看护：系统朗读被悄悄停掉（没有任何事件、也不在朗读或排队）时，从当前词重新开口。
  // 引擎仍在朗读或排队时绝不打断。
  setInterval(()=>{
    if(!account||mode!=='playing')return;
    if(sleepAt&&Date.now()>=sleepAt){sleepAt=0;sleepMode='0';pause();render('定时关闭：已暂停。');return;}
    if(native?.speaking||native?.pending){systemStalledAt=0;return;}
    if(systemActive&&Date.now()-systemActive.last<1500)return;
    systemStalledAt=systemStalledAt||Date.now();
    if(Date.now()-systemStalledAt<1200)return;
    systemStalledAt=0;systemActive=null;queue=[];try{native.cancel();}catch{}
    speak(generation);
  },500);
  function advance(token){
    if(token!==generation||mode!=='playing')return;
    if(sentenceIndex+1<sentences.length){
      sentenceIndex++;offset=sentences[sentenceIndex].start;unitIndex=sentences[sentenceIndex].unitIndex;anchorWall=0;queue=[];save(true);speak(token);return;
    }
    if(sleepMode==='chapter'){sleepMode='0';endReached=true;mode='idle';systemActive=null;queue=[];anchorWall=0;try{timeline.pause();}catch{}showCurrent(true);mediaState('none');save(true);render('定时关闭：本章已读完。');return;}
    if(groupIndex+1<groups.length){
      loadGroup(groupIndex+1);
      if(sentences.length&&selectedVoice()){save(true);speak(token);return;}
    }
    endReached=true;mode='idle';systemActive=null;queue=[];anchorWall=0;try{timeline.pause();}catch{}
    sentenceIndex=sentences.length-1;offset=sentences[sentenceIndex].end-1;
    showCurrent(true);mediaState('none');save(true);render('本章已读完。');
  }
  function loadGroup(index,keep=false){
    groupIndex=Math.max(0,Math.min(groups.length-1,index));if(!keep){unitIndex=0;offset=0;}endReached=false;
    if(!languageHasText(currentGroup(),language))language='original';
    buildSentences();refreshVoices();planTimeline();mediaMetadata();
  }

  // ---------- 句子、进度与高亮 ----------
  const SPEECH_STRIP=/\[turn to page [^\]]*\]|\[(?:Fig\.|图)\s?[^\]]*\]|<[^>]+>|[*_`#>|]|\s*\[\d+(?:\s*[,，–-]\s*\d+)*\]/g;
  function speechText(text){return speechOf(text).text;}
  const sentenceCache=new WeakMap();
  function buildSentences(keepUnit=unitIndex,keepOffset=offset){
    const g=currentGroup();sentences=[];if(!g){sentenceIndex=0;starts=[];return;}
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
    const {rows}=languages.get(language);sentences=rows;
    const exact=sentences.findIndex(s=>s.unitIndex===keepUnit&&s.start<=keepOffset&&keepOffset<s.end);
    const following=sentences.findIndex(s=>s.unitIndex>keepUnit||s.unitIndex===keepUnit&&s.start>=keepOffset);
    sentenceIndex=Math.max(0,exact>=0?exact:following>=0?following:sentences.length-1);
    const row=sentences[sentenceIndex];if(row){unitIndex=row.unitIndex;offset=Math.min(row.end-1,Math.max(row.start,exact>=0?keepOffset:row.start));}
  }
  function chapterProgress(){
    const bar=field('chapter-progress'),total=Math.max(1,totalSeconds()),now=position(),percent=Math.min(100,Math.max(0,Math.round(100*now/total)));
    bar.max=String(Math.round(total*10));bar.step='1';
    if(!bar.matches(':active'))bar.value=String(Math.round(now*10));bar.disabled=!sentences.length;
    field('percent').textContent=percent+'%';bar.setAttribute('aria-valuetext','本章 '+percent+'%，第 '+(sentenceIndex+1)+' 句，共 '+sentences.length+' 句');
    miniInfo.lastElementChild.textContent=(currentGroup()?.label||'')+' · '+percent+'%';
    field('prev').disabled=sentenceIndex<=0;field('next').disabled=sentenceIndex>=sentences.length-1;
  }
  function displayLyrics(row,at){
    const lyric=field('lyric');if(!row){lyric.replaceChildren();return;}
    let said=lyric.firstElementChild,rest=lyric.lastElementChild;
    if(!said){said=document.createElement('span');rest=document.createElement('span');lyric.append(said,rest);}
    const n=Math.max(0,Math.min(row.text.length,at-row.start));said.textContent=row.text.slice(0,n);rest.textContent=row.text.slice(n);
  }
  function render(message){
    if(message!==undefined)lastMessage=message;
    const g=currentGroup();
    field('chapter').value=g?.id||'';field('language').value=language;field('rate').value=String(rate);
    if(!chineseOriginal)field('language').options[1].disabled=!languageHasText(g,'zh');
    hero.querySelector('.audiobook-chapter-name').textContent=g?.label||'';
    field('play').textContent=mode==='playing'?'暂停':mode==='paused'?'继续':'播放';
    field('play').disabled=!account||!sentences.length||!systemSupported||!selectedVoice();
    button.classList.toggle('audiobook-onair',mode==='playing');
    const row=sentences[sentenceIndex];displayLyrics(row,offset);chapterProgress();
    let status=lastMessage;
    if(!status&&account){
      const options=voiceOptions();
      const langName=language==='zh'?'中文':'这种语言',noMale=options.length>0&&!options.some(v=>v.gender==='male');
      status=!systemSupported?'此浏览器不支持系统朗读。':!options.length?'这台设备没有安装'+langName+'朗读声音；可在系统设置里下载该语言的声音。':options.onlyNovelty?'本机'+langName+'只有演示腔声音，读起来不地道；建议在系统设置里下载该语言的声音。':noMale?'本机没有'+langName+'男声，列表里只列真实声音；可在系统设置里下载更多声音。':'';
    }
    if(account&&mode==='playing')status=(status?status+' ':'')+(timelineFailed||timelineState!=='playing'?'锁屏播放器未启用（点一下播放重试）。':'锁屏播放器已接管。');
    field('status').textContent=status;
  }
  // 声音列表在部分浏览器里是异步到的：面板打开后轮询到有声音为止
  let voicePoll=0;
  function ensureVoices(){
    clearInterval(voicePoll);
    voicePoll=setInterval(()=>{if(!account||voiceOptions().length){clearInterval(voicePoll);voicePoll=0;}if(account){refreshVoices();render('');}},300);
  }
  function refreshVoices(){
    const el=field('voice'),options=voiceOptions(),voice=selectedVoice();
    el.replaceChildren(...options.map(v=>{const option=new Option(v.label,v.key);option.title=v.title;return option;}));
    if(!options.length)el.append(new Option('暂无本机声音',''));
    el.disabled=!options.length;if(voice)el.value=voice.key;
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
      current = {id,label,heading:node,frontMatter,units:[],part: part};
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
      const o = layer(el,'original'), z = layer(el,'zh');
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

  // ---------- 统一控制 ----------
  function play(){
    if(!account||availableAccount()!==account||!sentences.length)return;
    if(mode==='playing'){pause();return;}
    try{navigator.audioSession.type='playback';}catch{}
    if(endReached){sentenceIndex=0;unitIndex=sentences[0].unitIndex;offset=sentences[0].start;endReached=false;}
    systemInterruption=false;timelineFailed=false;mode='playing';
    startTimeline();mediaState('playing');speak(++generation);
  }
  function pause(){
    if(mode==='idle')return;
    cancelSpeech('paused');render('');
  }
  function selectSentence(index,autoplay=false){
    if(index<0||index>=sentences.length)return;
    const running=autoplay||mode==='playing';
    cancelSpeech('idle',false);
    sentenceIndex=index;unitIndex=sentences[index].unitIndex;offset=sentences[index].start;endReached=false;
    showCurrent(true);save(true);lastMessage='';render('');
    if(running)play();
  }
  function step(delta,autoplay=false){selectSentence(sentenceIndex+delta,autoplay);}
  function seekSeconds(seconds,autoplay=false){
    const at=Math.max(0,Number(seconds)||0);
    let index=0;while(index+1<sentences.length&&starts[index+1]<=at)index++;
    selectSentence(index,autoplay);
  }
  function setGroup(index,keepPlaying=false){
    if(index<0||index>=groups.length)return;
    const running=keepPlaying||mode==='playing';
    cancelSpeech('idle',false);
    loadGroup(index);
    showCurrent(true);save(true);render('');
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
      loadGroup(groupIndex,true);
    }
    if(!voiceOptions().length)ensureVoices();
    render('');panel.hidden=false;minimizePanel(false);button.hidden=true;button.setAttribute('aria-expanded','true');field('play').focus({preventScroll:true});
  }
  function close(){
    cancelSpeech('idle');mode='idle';clearHighlight();mark?.classList.remove('audiobook-speaking');mark=null;
    setPlayerAddress(false);panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');restoreButton();button.focus({preventScroll:true});mediaState('none');
  }
  function resetAccount(){
    cancelSpeech('idle');
    mode='idle';clearHighlight();mark?.classList.remove('audiobook-speaking');mark=null;
    clearInterval(voicePoll);voicePoll=0;
    account=null;groups=[];sentences=[];starts=[];groupIndex=unitIndex=sentenceIndex=offset=0;voicePrefs={};endReached=false;
    try{timeline.removeAttribute('src');timeline.load();}catch{}
    if(timelineUrl){URL.revokeObjectURL(timelineUrl);timelineUrl='';}
    field('chapter').replaceChildren();field('lyric').replaceChildren();hero.querySelector('.audiobook-chapter-name').textContent='';field('status').textContent='';
    panel.hidden=true;button.hidden=false;button.setAttribute('aria-expanded','false');setPlayerAddress(false);restoreButton();mediaState('none');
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
  field('chapter-progress').addEventListener('input',e=>{field('percent').textContent=Math.min(100,Math.round(100*Number(e.target.value)/Math.max(1,Number(e.target.max))))+'%';});
  field('chapter-progress').addEventListener('change',e=>seekSeconds(Number(e.target.value)/10,mode==='playing'));
  field('language').addEventListener('change',e=>{
    const running=mode==='playing',u=unitIndex;
    cancelSpeech('idle',false);language=e.target.value;
    buildSentences(u,0);refreshVoices();planTimeline();
    showCurrent(true);save(true);render('');if(running)play();
  });
  field('voice').addEventListener('change',e=>{
    const running=mode==='playing';cancelSpeech('idle',false);voicePrefs[language]=e.target.value;save(true);
    render('');if(running)play();
  });
  field('rate').addEventListener('change',e=>{
    rate=Number(e.target.value)||1;
    const running=mode==='playing';cancelSpeech('idle',false);pace=1;paceWeight=0;planTimeline();
    render('');if(running)play();
  });
  field('play').addEventListener('click',play);field('prev').addEventListener('click',()=>step(-1));field('next').addEventListener('click',()=>step(1));
  field('back15').addEventListener('click',()=>seekSeconds(position()-15,mode==='playing'));field('fwd15').addEventListener('click',()=>seekSeconds(position()+15,mode==='playing'));
  let sleepMode='0',sleepAt=0;
  field('timer').addEventListener('change',e=>{sleepMode=e.target.value;sleepAt=/^\d+$/.test(sleepMode)&&sleepMode!=='0'?Date.now()+Number(sleepMode)*60000:0;lastMessage='';render('');});
  native?.addEventListener?.('voiceschanged',()=>{foreignVoiceCache.clear();if(account){refreshVoices();render('');}});
  timeline.addEventListener('timeupdate',()=>{
    if(mode!=='playing')return;
    // 音轨先于全章读完播尽：从当前这一句重新铺一段，进度显示不回退
    if(!timeline.paused)mediaPosition();
    save();
  });
  timeline.addEventListener('ended',()=>{
    if(mode!=='playing')return;
    starts[sentenceIndex]=Math.min(totalSeconds(),shift+Math.max(0,timeline.duration||wavSeconds));
    for(let j=sentenceIndex+1;j<sentences.length;j++)starts[j]=starts[j-1]+estimate(sentences[j-1]);
    makeTimeline(sentenceIndex);
  });
  timeline.addEventListener('error',()=>{if(account&&mode==='playing')render('锁屏时间轴音轨未能播放；朗读会继续。');});
  document.addEventListener('visibilitychange',()=>{
    if(!account)return;
    if(document.visibilityState==='hidden'){if(mode==='playing'){save(true);if(systemActive)try{systemActive.chunk?.deepen?.();}catch{}}return;}
    if(systemInterruption&&mode==='paused'){systemInterruption=false;play();showCurrent(true);return;}
    if(mode==='playing'){
      // Some browsers suspend an utterance in the background. On returning, resume it
      // from the last confirmed word boundary rather than advancing blindly.
      if(native?.paused){try{native.resume();}catch{}}
      else if(!native?.speaking&&!native?.pending){systemActive=null;queue=[];try{native.cancel();}catch{}speak(generation);}
      startTimeline();mediaState('playing');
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
