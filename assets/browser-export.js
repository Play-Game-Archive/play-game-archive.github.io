(() => {
  'use strict';
  const root=new URL(document.querySelector('meta[name="site-root"]')?.content||'./',location.href);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const when=value=>Number.isNaN(new Date(value).getTime())?String(value??''):new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
  const sourceCache=new Map();
  const check=signal=>{if(signal?.aborted)throw new DOMException('已取消','AbortError');};
  async function sourceFor(row){
    if(!sourceCache.has(row.id))sourceCache.set(row.id,fetch(new URL(row.url,root),{credentials:'omit'}).then(r=>{if(!r.ok)throw Error('无法读取所选条目。');return r.text();}).then(html=>new DOMParser().parseFromString(html,'text/html')).catch(e=>{sourceCache.delete(row.id);throw e;}));
    return sourceCache.get(row.id);
  }
  async function chapters(row){
    if(!row?.url)return [];
    const doc=await sourceFor(row),source=doc.querySelector('#reading-body');
    return [...doc.querySelectorAll('.toc-list [data-toc]')].map(link=>({id:link.dataset.toc,title:link.textContent.trim(),level:Number(link.closest('.toc-node')?.className.match(/depth-(\d+)/)?.[1]||2)})).filter(c=>source?.querySelector(`[id="${CSS.escape(c.id)}"]`));
  }
  function selectChapters(source,ids,outline){
    if(!ids?.length)return source;
    const order=[...source.querySelectorAll('*')],position=new Map(order.map((node,i)=>[node,i]));
    const points=outline.map(c=>({...c,node:source.querySelector(`[id="${CSS.escape(c.id)}"]`)})).filter(c=>c.node);
    const intervals=[];
    for(const id of ids){
      const i=points.findIndex(c=>c.id===id);if(i<0)continue;
      const start=points[i];
      if(id==='entry-intro'){
        const descendants=[start.node,...start.node.querySelectorAll('*')];
        intervals.push({start:position.get(start.node),end:Math.max(...descendants.map(node=>position.get(node)))+1,startNode:start.node,endNode:start.node,endAfter:true});
      }else{
        const end=points.slice(i+1).find(c=>c.level<=start.level&&!start.node.contains(c.node));
        intervals.push({start:position.get(start.node),end:end?position.get(end.node):order.length,startNode:start.node,endNode:end?.node,endAfter:false});
      }
    }
    if(!intervals.length)throw Error('所选章节已更新，请重新选择。');
    intervals.sort((a,b)=>a.start-b.start);const merged=[];
    for(const interval of intervals){const last=merged.at(-1);if(last&&interval.start<=last.end){if(interval.end>last.end){last.end=interval.end;last.endNode=interval.endNode;last.endAfter=interval.endAfter;}}else merged.push({...interval});}
    const selected=source.cloneNode(false);
    for(const interval of merged){const range=source.ownerDocument.createRange();range.setStartBefore(interval.startNode);if(interval.endNode){if(interval.endAfter)range.setEndAfter(interval.endNode);else range.setEndBefore(interval.endNode);}else range.setEnd(source,source.childNodes.length);selected.append(range.cloneContents());}
    return selected;
  }

function textNodes(root,language='both'){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n,list=[],text='';while(n=w.nextNode()){if(n.parentElement.closest('script,style,.katex-html'))continue;if(language==='zh'&&n.parentElement.closest('.original,.translation-fr,.translation-en,.heading-original,.heading-fr,.heading-en')&&!n.parentElement.closest('pre'))continue;if(language==='original'&&n.parentElement.closest('.translation,.translation-fr,.translation-en,.heading-chinese,.heading-fr,.heading-en'))continue;list.push({n,start:text.length,end:text.length+n.length});text+=n.nodeValue;}return{list,text};}
function fold(text){let out='',map=[],pos=0;for(const ch of text){const s=ch.normalize('NFKC').toLowerCase().replace(/\s/g,'');for(let j=0;j<s.length;j++)map.push({start:pos,end:pos+ch.length});out+=s;pos+=ch.length;}return{out,map};}
function anchorTextScope(root,anchor,wholeSection=false){
 if(!anchor||!root.contains(anchor))return()=>false;
 if(!wholeSection)return node=>anchor.contains(node);
 const depth=node=>Number(node.getAttribute('aria-level')||node.tagName.match(/^H([1-6])$/)?.[1]||2),level=depth(anchor);
 const next=[...root.querySelectorAll('[data-heading]')].find(node=>node!==anchor&&!anchor.contains(node)&&(anchor.compareDocumentPosition(node)&4)&&depth(node)<=level);
 const range=root.ownerDocument.createRange();range.setStartBefore(anchor);if(next)range.setEndBefore(next);else range.setEnd(root,root.childNodes.length);
 return node=>range.intersectsNode(node);
}
function annotate(source,notes,config){const reanchored=new Set();for(const note of notes){const index=textNodes(source,config.language==='both'?(note.language||'both'):config.language),f=fold(index.text);const q=fold(note.quote||'').out;if(!q)continue;let at=0,best=null,runner=null;const rawAnchor=note.anchorId?source.querySelector('[id="'+CSS.escape(note.anchorId)+'"]'):null;const anchor=rawAnchor?.classList.contains('anchor-alias')?rawAnchor.parentElement:rawAnchor;const inAnchorScope=anchorTextScope(source,anchor,rawAnchor?.dataset.aliasScope==='section');const prefix=fold(note.prefix||'').out.slice(-64),suffix=fold(note.suffix||'').out.slice(0,64);while((at=f.out.indexOf(q,at))>=0){const start=f.map[at].start,end=f.map[at+q.length-1].end,before=f.out.slice(Math.max(0,at-64),at),after=f.out.slice(at+q.length,at+q.length+64);let score=0;for(let i=1;i<=prefix.length;i++)if(before.endsWith(prefix.slice(-i)))score++;for(let i=1;i<=suffix.length;i++)if(after.startsWith(suffix.slice(0,i)))score++;if(anchor&&index.list.some(p=>inAnchorScope(p.n)&&p.start<=start&&p.end>start))score+=200;score-=Math.abs(start-(note.start||0))/Math.max(1000,index.text.length);const candidate={start,end,score,inAnchor:!!anchor&&index.list.some(p=>inAnchorScope(p.n)&&p.start<=start&&p.end>start)};if(!best||score>best.score){runner=best;best=candidate;}else if(!runner||score>runner.score)runner=candidate;at+=q.length;}if(!best||(runner&&best.score-runner.score<2)||(anchor&&!best.inAnchor&&best.score<8)){
 if(anchor&&config.scope==='both'){
  const language=config.language==='both'?(note.language||'both'):config.language,layer=language==='zh'?anchor.querySelector('.translation'):language==='original'?anchor.querySelector('.original'):null;const point=anchor.matches('p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th')?anchor:(layer||anchor).querySelector('p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th');
  if(point){const mark=document.createElement('mark');mark.dataset.note=note.id;mark.dataset.reanchored='true';mark.className='note-position-anchor';point.prepend(mark);reanchored.add(note.id);}
 }
 continue;
}for(const p of index.list){if(p.start>=best.end||p.end<=best.start)continue;const a=Math.max(0,best.start-p.start),b=Math.min(p.n.length,best.end-p.start);if(!p.n.parentNode)continue;let target=p.n;if(b<target.length)target.splitText(b);if(a)target=target.splitText(a);const mark=document.createElement('mark');mark.dataset.note=note.id;mark.className='note-'+(note.color||'yellow');target.replaceWith(mark);mark.append(target);}}}


  function filterLanguage(source,options,row){
    const both=options.language==='both';
    window.shareReadingVisuals(source,{original:options.language!=='zh',en:both,zh:options.language!=='original'});
    // Export only the selected image files; don't leak alternate file names
    // or the original source path into standalone HTML inside Markdown/ePub.
    for(const el of source.querySelectorAll('[data-figure-zh],[data-figure-copy]')){
      for(const key of ['figureZh','figureCopy','figureNative','nativeAlt','nativeTitle','figureGroup','figureAssisted'])delete el.dataset[key];
    }
    if(both)source.querySelectorAll('.is-duplicate-source-image').forEach(n=>{
      if(!n.querySelector('img[data-inline-pictogram]'))n.remove();
    });
    if(options.language==='zh')source.querySelectorAll('.original,.translation-fr,.translation-en,.heading-original,.heading-fr,.heading-en').forEach(n=>n.remove());
    if(options.language==='original'){
      if(['books','articles'].includes(row.category)&&row.language!=='zh'&&row.reading!=='bibliographic')source.querySelectorAll('.editorial-intro').forEach(n=>n.remove());
      source.querySelectorAll('.translation,.translation-fr,.translation-en,.heading-chinese,.heading-fr,.heading-en').forEach(n=>n.remove());
    }
  }
  // Standalone editions retain the source even where readers suppress colour.
  const EDITION_NOTES={"wenji": "#2b547e", "quanji": "#7e3555", "mew": "#246654", "mecw": "#4d478c", "apparat": "#786026", "first": "#a24528", "karatani-1993": "#a24528", "karatani-2008": "#2b547e"};
  const editionCSS=palette=>Object.entries(palette).map(([edition,color])=>'.ed-note-ref[data-note-ed="'+edition+'"]{color:'+color+'}').join('');
  async function prepare(row,options={},annotations=[],signal){
    check(signal);if(!row)throw Error('请选择要导出的条目。');
    options={scope:'both',language:'both',chapters:[],...options};const exportFormat=options.format==='epub'?'epub':'md';
    if(!['both','body','notes'].includes(options.scope)||!['both','original','zh'].includes(options.language))throw Error('导出选项无效。');
    let notes=options.scope==='body'?[]:annotations.filter(n=>n.entryId===row.id&&!n.deleted).map(n=>({...n})),source=null,meta=null,outline=[];
    if(row.url){
      const url=new URL(row.url,root),documentCopy=await sourceFor(row);check(signal);
      // 条目页页头的题名、署名与封面：ePub 的书名页和封面取自这里
      const header=documentCopy.querySelector('.entry-header'),coverRaw=header?.querySelector('.entry-media img')?.getAttribute('src');
      meta={url:url.href,originalTitle:header?.querySelector('.entry-original')?.textContent.trim()||'',citation:header?.querySelector('.citation')?.textContent.trim()||'',cover:coverRaw?new URL(coverRaw,url).href:''};
      source=documentCopy.querySelector('#reading-body')?.cloneNode(true);if(!source)throw Error('条目正文尚未载入。');
      source.querySelectorAll('script,style,iframe,object,embed,.book-note-index,.source-residual-notes,.source-inline-note-heading,.katex-html').forEach(n=>n.remove());
      for(const node of source.querySelectorAll('*'))for(const attribute of [...node.attributes])if(/^on/i.test(attribute.name))node.removeAttribute(attribute.name);
      source.querySelectorAll('img').forEach(img=>{
        const raw=img.getAttribute('src');if(!raw){img.remove();return;}
        const asset=new URL(raw,url);
        if(['http:','https:'].includes(asset.protocol)||/^data:image\//i.test(raw))img.src=asset.href;else img.remove();
      });
      source.querySelectorAll('a[href]').forEach(a=>{
        const raw=a.getAttribute('href');if(raw.startsWith('#'))return;
        const link=new URL(raw,url);if(['https:','http:','mailto:'].includes(link.protocol))a.href=link.href;else a.removeAttribute('href');
      });
      outline=await chapters(row);source=selectChapters(source,options.chapters||[],outline);check(signal);
      if(options.chapters?.length){
        const text=source.textContent.normalize('NFKC').replace(/\s/g,'');
        notes=notes.filter(n=>(n.anchorId&&source.querySelector(`[id="${CSS.escape(n.anchorId)}"]`))||(String(n.quote||'').trim()&&text.includes(String(n.quote).normalize('NFKC').replace(/\s/g,''))));
      }
      if(options.scope==='both')annotate(source,notes,options);
      // Exported fragments have no access to the site's stylesheet. Preserve
      // the reader's semantic distinction even inside links or quotations.
      for(const mark of source.querySelectorAll(':is(.translation,.original-source[lang="zh"]) :is(em.em-emph,strong.prose-emphasis)')){
        if(mark.closest('h1,h2,h3,h4,h5,h6,.source-toc,.source-note-heading,.source-reference-pair,.source-index-entry,.source-frontmatter,.source-authors,.source-caption'))continue;
        const stress=source.ownerDocument.createElement('strong');
        stress.className='prose-emphasis';
        stress.setAttribute('style','font-style:inherit;font-weight:600;line-height:inherit;-webkit-text-emphasis:filled dot;-webkit-text-emphasis-position:under;text-emphasis:filled dot;text-emphasis-position:under right');
        stress.append(...mark.childNodes);mark.replaceWith(stress);
      }
      filterLanguage(source,options,row);
      source.querySelectorAll('.page-mark').forEach(n=>{n.textContent='[turn to page '+n.textContent.trim()+']';});
    }
    check(signal);
    return {id:row.id,title:row.name||row.title||row.chinese||row.original||'条目',format:'md',exportFormat,options,notes,semanticHtml:source?.innerHTML||'',state:'ready',signal,meta:meta||{},outline,row:{language:row.language||'',category:row.category||''}};
  }
  async function imageData(src,signal){
    const response=await fetch(src,{credentials:'omit',signal});if(!response.ok)throw Error('原图暂时无法读取。');return response.blob();
  }
  const dataUrl=blob=>new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(blob);});
  const plain=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\\`*_{}\[\]#]/g,'\\$&');
  function noteMarkdown(note){
    const quote='> '+plain(note.quote).replace(/\n/g,'\n> '),body=String(note.body||'').trim();
    return quote+'\n\n'+(body?'**Ivan:**\n\n'+plain(note.body)+'\n\n':'')+'<time datetime="'+esc(note.createdAt)+'">'+esc(when(note.createdAt))+'</time>';
  }
  async function markdown(job){
    check(job.signal);
    const notes=job.notes||[],title='# '+plain(job.title)+'\n\n';
    if(job.options.scope==='notes')return new Blob([title+notes.map(noteMarkdown).join('\n\n')+'\n'],{type:'text/markdown;charset=utf-8'});
    const body=new DOMParser().parseFromString('<main>'+job.semanticHtml+'</main>','text/html').querySelector('main'),images=new Map();
    for(const img of body.querySelectorAll('img')){
      check(job.signal);const url=new URL(img.src,root);if(url.protocol==='data:'||url.origin!==root.origin)continue;
      if(!images.has(url.href))images.set(url.href,imageData(url.href,job.signal).then(dataUrl).catch(error=>{check(job.signal);return url.href;}));
      img.src=await images.get(url.href);
    }
    function anchor(node){return node.id?'\n<a id="'+esc(node.id)+'"></a>\n':'';}
    function md(node){
      if(node.nodeType===Node.TEXT_NODE)return plain(node.textContent);
      if(node.nodeType!==Node.ELEMENT_NODE)return '';
      const tag=node.localName;
      if(node.classList.contains('page-mark'))return node.textContent;if(node.classList.contains('source-continuation'))return [...node.childNodes].map(md).join('');
      if(node.classList.contains('image-page-spread'))return '\n\n'+node.outerHTML+'\n\n';
      if(tag==='span'&&node.classList.contains('ed-note-ref')){
        const color=EDITION_NOTES[node.dataset.noteEd];
        if(color)node.style.color=color;
        return node.outerHTML;
      }
      if(tag==='img')return '!['+plain(node.alt||'')+']('+node.src+')';
      if(tag==='pre'){
        const raw=node.textContent,fence='`'.repeat(Math.max(3,...(raw.match(/`+/g)||[]).map(v=>v.length+1))),language=node.querySelector('code')?.className.match(/(?:^|\s)language-([^\s]+)/)?.[1]||'text';
        return '\n\n'+anchor(node)+fence+language+'\n'+raw.replace(/\n$/,'')+'\n'+fence+'\n\n';
      }
      if(tag==='code'){const raw=node.textContent,fence='`'.repeat(Math.max(1,...(raw.match(/`+/g)||[]).map(v=>v.length+1))),pad=/^`|`$/.test(raw)?' ':'';return fence+pad+raw+pad+fence;}
      if(tag==='ol'&&(node.hasAttribute('reversed')||[...node.children].some(li=>li.hasAttribute('value'))))return '\n\n'+node.outerHTML+'\n\n';
      if(tag==='math'||['sup','sub','del','s'].includes(tag))return node.outerHTML;
      if(['table','dl','details'].includes(tag))return '\n\n'+node.outerHTML+'\n\n';
      const text=[...node.childNodes].map(md).join('');
      if(/^h[1-6]$/.test(tag)){
        const layers=[...node.children].filter(n=>n.matches('.heading-original,.heading-fr,.heading-en,.heading-native,.heading-chinese'));
        const heading=layers.length>1?layers.map(n=>md(n).trim()).join(' / '):text.trim();
        const depth=Number(node.getAttribute('aria-level'))||Number(tag[1]);
        if(depth>6)return '\n\n'+node.outerHTML+'\n\n';
        return '\n\n'+anchor(node)+'#'.repeat(depth)+' '+heading+'\n\n';
      }
      if(tag==='blockquote')return '\n\n<blockquote style="font-style:italic">'+node.innerHTML+'</blockquote>\n\n';
      // Keep inline HTML content literal inside emphasis; Markdown punctuation here must not become new syntax.
      if(tag==='strong'&&node.classList.contains('prose-emphasis'))return node.outerHTML;
      if(tag==='em'||tag==='i')return '<em>'+node.innerHTML+'</em>';
      if(tag==='strong'||tag==='b')return '<strong>'+node.innerHTML+'</strong>';
      if(tag==='a'&&node.hasAttribute('href')){
        const href=node.getAttribute('href').replace(/</g,'%3C').replace(/>/g,'%3E');
        // Escape link text, but keep a linked image's own delimiters intact.
        const label=node.querySelector('img')?text:text.replace(/(?<!\\)([\[\]])/g,'\\$1');
        const sep=node.querySelector('img')&&node.previousElementSibling?.matches('a.original-image-link')?'\n\n':'';
        return sep+'['+label+'](<'+href+'>)';
      }
      if(tag==='p')return '\n\n'+anchor(node)+text.trim().replace(/^(\s*\d+)([.)])(?=\s)/gm,'$1\\$2')+'\n\n';
      if(tag==='mark')return text?'<mark'+(node.dataset.note?' data-note="'+esc(node.dataset.note)+'"':'')+'>'+text+'</mark>':'';
      if(tag==='li'){
        const list=node.parentElement,ordered=list?.localName==='ol',siblings=[...list.children].filter(n=>n.localName==='li'),hiddenMarker=node.style.listStyleType==='none'||list.style.listStyleType==='none';
        const prefix=hiddenMarker?'':ordered?((Number(list.getAttribute('start'))||1)+siblings.indexOf(node))+'. ':'- ',lines=text.trim().split('\n');
        const before=node.hasAttribute('data-page-before-item')?lines[0].match(/^(\[turn to page [^\]]+\])/):null;if(before)lines[0]=lines[0].slice(before[1].length);
        return '\n'+(before?before[1]:'')+prefix+lines[0]+lines.slice(1).map(line=>'\n'+(line?'    '+line:'')).join('');
      }
      if(tag==='ul'||tag==='ol')return '\n'+anchor(node)+text+'\n';
      if(tag==='br')return '  \n';
      if(tag==='hr')return '\n\n---\n\n';
      return anchor(node)+text;
    }
    const main=md(body).trim(),appendix=notes.length?'\n\n## 笔记\n\n'+notes.map(noteMarkdown).join('\n\n'):'';
    check(job.signal);return new Blob([title+main+appendix+'\n'],{type:'text/markdown;charset=utf-8'});
  }
  // ---------- ePub ----------
  // 在浏览器内直接打包：只存储不压缩的 ZIP（ePub 允许，兼容性最好），不依赖任何外部库。
  const CRC_TABLE=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
  function crc32(bytes){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=CRC_TABLE[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  function zipStore(files){
    const encoder=new TextEncoder(),parts=[],central=[];let offset=0;
    const now=new Date(),date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate(),time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
    for(const file of files){
      const name=encoder.encode(file.name),data=file.data instanceof Uint8Array?file.data:encoder.encode(file.data),size=data.byteLength,crc=crc32(data);
      const local=new Uint8Array(30),lv=new DataView(local.buffer);
      lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(8,0,true);lv.setUint16(10,time,true);lv.setUint16(12,date,true);
      lv.setUint32(14,crc,true);lv.setUint32(18,size,true);lv.setUint32(22,size,true);lv.setUint16(26,name.length,true);
      parts.push(local,name,data);
      const entry=new Uint8Array(46),cv=new DataView(entry.buffer);
      cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,time,true);cv.setUint16(14,date,true);
      cv.setUint32(16,crc,true);cv.setUint32(20,size,true);cv.setUint32(24,size,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
      central.push(entry,name);offset+=local.byteLength+name.byteLength+size;
    }
    const size=central.reduce((n,part)=>n+part.byteLength,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
    ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,size,true);ev.setUint32(16,offset,true);
    return new Blob([...parts,...central,end],{type:'application/epub+zip'});
  }
  const IMAGE_EXT={'image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/svg+xml':'svg','image/webp':'webp','image/avif':'avif'},EXT_TYPE=Object.fromEntries(Object.entries(IMAGE_EXT).map(([type,ext])=>[ext,type]));
  async function imageExt(blob){
    const type=String(blob.type||'').split(';')[0].toLowerCase();if(IMAGE_EXT[type])return IMAGE_EXT[type];
    const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    if(head[0]===0xff&&head[1]===0xd8)return 'jpg';if(head[0]===0x89&&head[1]===0x50)return 'png';if(head[0]===0x47&&head[1]===0x49)return 'gif';
    if(head[0]===0x52&&head[1]===0x49&&head[8]===0x57&&head[9]===0x45)return 'webp';return 'img';
  }
  // 多数阅读软件只认 JPEG／PNG／GIF：其余格式（webp、avif）转成 JPEG，转换不了就保留原文件
  async function portableImage(blob,signal){
    if(/^image\/(jpeg|png|gif|svg\+xml)$/i.test(blob.type||''))return blob;
    try{
      const bitmap=await createImageBitmap(blob);check(signal);
      const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
      const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0);bitmap.close?.();
      const jpeg=await new Promise(done=>canvas.toBlob(done,'image/jpeg',0.9));check(signal);
      if(jpeg?.size)return jpeg;
    }catch(error){check(signal);}
    return blob;
  }
  async function fetchImage(src,signal){
    try{const response=await fetch(src,{credentials:'omit',signal});if(!response.ok)return null;return await portableImage(await response.blob(),signal);}
    catch(error){check(signal);return null;}
  }
  const XHTML='http://www.w3.org/1999/xhtml',XML_FORBIDDEN=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
  // HTML 片段转成合法的 XHTML 文本：去掉 XML 不接受的属性名，去掉 XML 1.0 不允许的控制字符
  function innerXml(fragment){
    // 始终在离屏文档里处理，不把片段挂进当前页面（否则浏览器会去请求已经改成包内路径的图片）
    const holder=fragment.ownerDocument.createElementNS(XHTML,'div');holder.append(fragment);
    for(const node of holder.querySelectorAll('*')){
      if(node.namespaceURI&&node.namespaceURI!==XHTML)continue;
      for(const attribute of [...node.attributes])if((attribute.namespaceURI===null&&attribute.name.includes(':')&&!/^xml:(lang|space)$/.test(attribute.name))||!/^[A-Za-z_:][A-Za-z0-9._:-]*$/.test(attribute.name))node.removeAttribute(attribute.name);
    }
    const out=new XMLSerializer().serializeToString(holder);
    return out.slice(out.indexOf('>')+1,-6).replace(XML_FORBIDDEN,'');
  }
  // depth：文件相对包根目录的层数，决定样式表的相对路径
  function xhtmlDocument(title,language,body,depth=0){
    return '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="'+esc(language)+'"><head><meta charset="utf-8"/><title>'+esc(title)+'</title><link rel="stylesheet" type="text/css" href="'+(depth?'../':'')+'style.css"/></head><body>'+body+'</body></html>\n';
  }
  const headingTitle=(node,label='')=>{
    if(!node.matches('h1,h2,h3,h4,h5,h6,[role="heading"]')&&label)return label;
    if(node.querySelector('.page-mark')){
      node=node.cloneNode(true);node.querySelectorAll('.page-mark').forEach(mark=>mark.remove());
    }
    const layers=[...node.children].filter(n=>n.matches('.heading-original,.heading-fr,.heading-en,.heading-native,.heading-chinese'));return (layers.length>1?layers.map(n=>n.textContent).join(' / '):node.textContent).replace(/\s+/g,' ').trim();};
  // 按目录的主级标题拆成多个文件；篇幅很短的条目（卡片、标签）不拆
  function splitChapters(body,outline){
    const points=[];
    if(outline?.length){
      const levels=[...new Set(outline.map(c=>c.level))].sort((a,b)=>a-b),level=levels.find(l=>outline.filter(c=>c.level===l).length>=5)??levels[0];
      for(const c of outline)if(c.level===level){const node=body.querySelector('[id="'+CSS.escape(c.id)+'"]');if(node)points.push(node);}
    }
    if(!points.length||body.textContent.length<15000)return [{title:'',top:null,fragment:body}];
    const copy=(start,end)=>{const range=body.ownerDocument.createRange();start?range.setStartBefore(start):range.setStart(body,0);end?range.setEndBefore(end):range.setEnd(body,body.childNodes.length);return range.cloneContents();};
    const labels=new Map(outline.map(c=>[c.id,c.title]));
    const parts=[],opening=copy(null,points[0]),heading=opening.querySelector('h1,h2,h3,h4,h5,h6');
    if(opening.textContent.trim())parts.push({title:heading?headingTitle(heading):'开篇',top:null,fragment:opening});
    for(let i=0;i<points.length;i++)parts.push({title:headingTitle(points[i],labels.get(points[i].id)),top:points[i],fragment:copy(points[i],points[i+1])});
    return parts;
  }
  // 正文图片全部取回并放进包内（阅读软件不加载外部图片）；取不到的换成它的替代文字
  async function embedImages(fragment,prefix,signal,images,report){
    for(const img of fragment.querySelectorAll('img')){
      check(signal);const src=img.getAttribute('src')||'';
      for(const name of ['srcset','sizes','loading','decoding','fetchpriority'])img.removeAttribute(name);
      const blob=src&&/^(data:|https?:)/i.test(src)?await fetchImage(src,signal):null;
      if(!blob){report.missing++;const alt=img.getAttribute('alt')||'';img.replaceWith(img.ownerDocument.createTextNode(alt?'〔图片：'+alt+'〕':'〔图片暂不可用〕'));continue;}
      const name='images/'+prefix+'-'+(++report.images)+'.'+await imageExt(blob);
      images.set(name,blob);img.setAttribute('alt',img.getAttribute('alt')||'');img.setAttribute('src','../'+name);
      // A zoom link must open the same language image inside the EPUB, even offline.
      img.closest('a.original-image-link')?.setAttribute('href','../'+name);
    }
  }
  const nest=items=>{const root=[],stack=[{level:0,children:root}];for(const item of items){const node={...item,children:[]};while(stack.at(-1).level>=node.level)stack.pop();stack.at(-1).children.push(node);stack.push(node);}return root;};
  const navList=items=>items.length?'<ol>'+items.map(n=>'<li><a href="'+esc(n.href)+'">'+esc(n.title)+'</a>'+navList(n.children)+'</li>').join('')+'</ol>':'';
  function ncxPoints(items,out){for(const n of items){out.count++;out.parts.push('<navPoint id="navPoint-'+out.count+'" playOrder="'+out.count+'"><navLabel><text>'+esc(n.title)+'</text></navLabel><content src="'+esc(n.href)+'"/>');ncxPoints(n.children,out);out.parts.push('</navPoint>');}}
  const noteHtml=note=>'<section class="epub-note"'+(note.id?' id="note-'+esc(String(note.id).replace(/[^A-Za-z0-9_-]/g,''))+'"':'')+'><blockquote><p>'+esc(note.quote)+'</p></blockquote>'+(String(note.body||'').trim()?'<p>'+esc(note.body)+'</p>':'')+'<p class="epub-note-time"><time datetime="'+esc(note.createdAt)+'">'+esc(when(note.createdAt))+'</time></p></section>';
  const EPUB_CSS=editionCSS(EDITION_NOTES)+'@media (prefers-color-scheme:dark){'+editionCSS({"wenji": "#8ab8e6", "quanji": "#df92b3", "mew": "#7bc8b4", "mecw": "#aca6eb", "apparat": "#d4be7d", "first": "#e4947a", "karatani-1993": "#e4947a", "karatani-2008": "#8ab8e6"})+'}'
    +'.ed-note-ref{font-size:.86em;white-space:nowrap}.edition-signature p{text-align:right}.edition-imprint p{font-size:.87em}.edition-badge{display:block;font-size:.82em}'
    +'em.em-title[data-script="zh"]{font-style:inherit}'+'body{font-family:"Songti SC","Noto Serif CJK SC",serif;line-height:1.75;margin:0 .6em;color:#111}'
    +'h1,h2,h3,h4,h5,h6{font-family:inherit;line-height:1.35;margin:1.5em 0 .6em}h1{font-size:1.6em}h2{font-size:1.35em}h3{font-size:1.18em}h4,h5,h6{font-size:1.05em}'
    +'p{margin:.45em 0}.bilingual-pair{margin:.9em 0}.bilingual-pair .original{margin-bottom:.25em;color:#444}.bilingual-pair .translation-en{margin:.25em 0;padding-top:.25em;border-top:1px solid #d5cfc0;color:#333}.bilingual-pair .original+.translation,.bilingual-pair .translation-en+.translation{margin-top:.25em;padding-top:.25em;border-top:1px solid #d5cfc0}.entry-summary{margin:0 0 1.2em}'
    +'.page-mark{font-size:.7em;color:#8a8a8a;vertical-align:super}img{max-width:100%;height:auto}figure,.book-illustration{margin:1.2em 0;text-align:center}figcaption{font-size:.85em;color:#555;text-align:center;margin:.4em 0}'
    +'table{border-collapse:collapse;width:100%;margin:1em 0;font-size:.82em}td,th{border:1px solid #999;padding:.3em .45em;vertical-align:top}th{background:#eee}'
    +'pre{white-space:pre-wrap;word-break:break-all;font-size:.82em;background:#f3f3f3;padding:.7em;margin:1em 0}code,kbd,samp{font-family:monospace;font-size:.92em}'
    +'blockquote{font-style:italic;margin:.9em 1.2em;padding-left:.9em;border-left:2px solid #bbb;color:#333}img[data-inline-pictogram]{display:inline-block;height:1.12em;width:auto;margin:0;vertical-align:middle}a{color:#1a4fa0;text-decoration:none}hr{border:0;border-top:1px solid #bbb;margin:1.6em 0}li{margin:.25em 0}sup,sub{font-size:.72em}mark{background:#fff1a0;color:inherit}'
    +'.epub-cover{text-align:center;padding:0}.epub-cover img{max-width:100%;max-height:100%}.epub-titlepage{margin-top:22%;text-align:center}.epub-titlepage h1{font-size:1.9em}'
    +'.epub-original{color:#444}.epub-citation,.epub-source{font-size:.85em;color:#555}.epub-note{margin:1.2em 0}.epub-note blockquote{margin:.6em 0 .2em}.epub-note-time{font-size:.75em;color:#777}nav ol{list-style:none;padding-left:1em}';
  async function epub(job){
    check(job.signal);
    const options=job.options,notes=job.notes||[],meta=job.meta||{},encoder=new TextEncoder(),now=new Date();
    const today=now.toISOString().slice(0,10),modified=now.toISOString().replace(/\.\d{3}Z$/,'Z');
    const random=()=>globalThis.crypto?.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:r&3|8).toString(16);});
    const language=options.language==='original'?(job.row.language||'en'):'zh',uid='urn:uuid:'+random();
    const creators=meta.citation.split(' · ')[0].split(' / ').map(s=>s.trim()).filter(Boolean);
    const files=[{name:'mimetype',data:encoder.encode('application/epub+zip')},{name:'META-INF/container.xml',data:encoder.encode('<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n')},{name:'OEBPS/style.css',data:encoder.encode(EPUB_CSS)}];
    const manifest=[{id:'nav',href:'nav.xhtml',type:'application/xhtml+xml',extra:' properties="nav"'},{id:'ncx',href:'toc.ncx',type:'application/x-dtbncx+xml'},{id:'css',href:'style.css',type:'text/css'}],spine=[];
    // 封面：条目页页头显示的那张图
    let cover='';
    if(meta.cover){const blob=await fetchImage(meta.cover,job.signal);if(blob){cover='images/cover.'+await imageExt(blob);files.push({name:'OEBPS/'+cover,data:new Uint8Array(await blob.arrayBuffer())});manifest.push({id:'cover-image',href:cover,type:blob.type.split(';')[0]||EXT_TYPE[cover.split('.').pop()]||'image/jpeg',extra:' properties="cover-image"'});}}
    if(cover){files.push({name:'OEBPS/cover.xhtml',data:encoder.encode(xhtmlDocument(job.title,language,'<div class="epub-cover"><img src="'+esc(cover)+'" alt="封面"/></div>'))});manifest.push({id:'cover',href:'cover.xhtml',type:'application/xhtml+xml'});spine.push('cover');}
    const titlePage='<section epub:type="titlepage" class="epub-titlepage"><h1>'+esc(job.title)+'</h1>'+(meta.originalTitle?'<p class="epub-original">'+esc(meta.originalTitle)+'</p>':'')+(meta.citation?'<p class="epub-citation">'+esc(meta.citation)+'</p>':'')+(meta.url?'<p class="epub-source">来源：<a href="'+esc(meta.url)+'">'+esc(meta.url)+'</a></p>':'')+'</section>';
    files.push({name:'OEBPS/titlepage.xhtml',data:encoder.encode(xhtmlDocument(job.title,language,titlePage))});manifest.push({id:'titlepage',href:'titlepage.xhtml',type:'application/xhtml+xml'});spine.push('titlepage');
    const toc=[],images=new Map(),report={images:0,missing:0};
    if(options.scope!=='notes'&&job.semanticHtml){
      const main=new DOMParser().parseFromString('<main>'+job.semanticHtml+'</main>','text/html').querySelector('main'),body=main.ownerDocument.createDocumentFragment();body.append(...main.childNodes);
      const labelById=new Map((job.outline||[]).map(c=>[c.id,c.title]));
      const levelById=new Map((job.outline||[]).map(c=>[c.id,c.level])),levelOf=node=>levelById.get(node.id)||Number(node.tagName[1])||2;
      for(const [n,part] of splitChapters(body,job.outline).entries()){
        const id='ch'+(n+1),href='text/'+id+'.xhtml';await embedImages(part.fragment,id,job.signal,images,report);check(job.signal);
        const level=part.top?levelOf(part.top):1,title=part.title||job.title;
        // Capture navigation and MathML before innerXml consumes the fragment.
        const extra=part.fragment.querySelector('math')?' properties="mathml"':'';
        toc.push({href,title,level});
        for(const heading of part.fragment.querySelectorAll('[data-heading]'))if(heading.id&&heading.id!==part.top?.id)toc.push({href:href+'#'+heading.id,title:headingTitle(heading,labelById.get(heading.id)),level:Math.max(level+1,levelOf(heading))});
        files.push({name:'OEBPS/'+href,data:encoder.encode(xhtmlDocument(title,language,innerXml(part.fragment),1))});manifest.push({id,href,type:'application/xhtml+xml',extra});spine.push(id);
      }
    }
    for(const [name,blob] of images){files.push({name:'OEBPS/'+name,data:new Uint8Array(await blob.arrayBuffer())});manifest.push({id:'img-'+name.slice(7).replace(/[^A-Za-z0-9-]/g,'-'),href:name,type:blob.type.split(';')[0]||EXT_TYPE[name.split('.').pop()]||'image/jpeg',extra:''});}
    if(notes.length){files.push({name:'OEBPS/notes.xhtml',data:encoder.encode(xhtmlDocument('笔记',language,'<section epub:type="endnotes" class="epub-notes"><h1>笔记</h1>'+notes.map(noteHtml).join('')+'</section>'))});manifest.push({id:'notes',href:'notes.xhtml',type:'application/xhtml+xml',extra:''});spine.push('notes');toc.push({href:'notes.xhtml',title:'笔记',level:1});}
    if(!toc.length)toc.push({href:'titlepage.xhtml',title:job.title,level:1});
    const tree=nest(toc);
    files.push({name:'OEBPS/nav.xhtml',data:encoder.encode(xhtmlDocument('目录',language,'<nav epub:type="toc" id="toc"><h1>目录</h1>'+navList(tree)+'</nav>'))});
    const points={count:0,parts:[]};ncxPoints(tree,points);
    files.push({name:'OEBPS/toc.ncx',data:encoder.encode('<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="'+esc(uid)+'"/><meta name="dtb:depth" content="'+toc.reduce((m,t)=>Math.max(m,t.level),1)+'"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>'+esc(job.title)+'</text></docTitle><navMap>'+points.parts.join('')+'</navMap></ncx>\n')});
    files.push({name:'OEBPS/content.opf',data:encoder.encode('<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="'+esc(language)+'">\n<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n<dc:identifier id="pub-id">'+esc(uid)+'</dc:identifier>\n<dc:title>'+esc(job.title)+'</dc:title>\n'+creators.map(c=>'<dc:creator>'+esc(c)+'</dc:creator>').join('')+'\n<dc:language>'+esc(language)+'</dc:language>\n<dc:publisher>玩／游戏资料馆</dc:publisher>\n'+(meta.url?'<dc:source>'+esc(meta.url)+'</dc:source>\n':'')+'<dc:date>'+today+'</dc:date>\n<meta property="dcterms:modified">'+modified+'</meta>\n'+(cover?'<meta name="cover" content="'+esc(cover)+'"/>\n':'')+'</metadata>\n<manifest>\n'+manifest.map(m=>'<item id="'+m.id+'" href="'+esc(m.href)+'" media-type="'+esc(m.type)+'"'+(m.extra||'')+'/>').join('\n')+'\n</manifest>\n<spine toc="ncx">\n'+spine.map(id=>'<itemref idref="'+id+'"/>').join('\n')+'\n</spine>\n</package>\n')});
    check(job.signal);job.epubReport={images:report.images,missing:report.missing,chapters:spine.length-(cover?1:0)-(notes.length?1:0)};
    return zipStore(files);
  }
  window.LibraryAccount?.onChange(()=>sourceCache.clear());
  window.LibraryBrowserExport={prepare,chapters,blob:job=>job.exportFormat==='epub'?epub(job):markdown(job)};
})();
