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

function textNodes(root,language='both'){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n,list=[],text='';while(n=w.nextNode()){if(n.parentElement.closest('script,style,.katex-html'))continue;if(language==='zh'&&n.parentElement.closest('.original,.heading-original')&&!n.parentElement.closest('pre'))continue;if(language==='original'&&n.parentElement.closest('.translation,.heading-chinese'))continue;list.push({n,start:text.length,end:text.length+n.length});text+=n.nodeValue;}return{list,text};}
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
    if(options.language==='zh')source.querySelectorAll('.original,.heading-original').forEach(node=>{
      // Original-language code and figures also belong to the Chinese reading view.
      if(node.classList.contains('original')){
        const translation=node.parentElement.querySelector('.translation');
        for(const visual of node.querySelectorAll('img,pre')){
          const same=translation&&[...translation.querySelectorAll(visual.localName)].some(other=>visual.localName==='img'?other.src===visual.src:other.textContent===visual.textContent);
          if(!same)node.before(visual.cloneNode(true));
        }
      }
      node.remove();
    });
    if(options.language==='original'){
      if(['books','articles'].includes(row.category)&&row.language!=='zh'&&row.reading!=='bibliographic')source.querySelectorAll('.editorial-intro').forEach(n=>n.remove());
      source.querySelectorAll('.translation,.heading-chinese').forEach(n=>n.remove());
    }
  }
  async function prepare(row,options={},annotations=[],signal){
    check(signal);if(!row)throw Error('请选择要导出的条目。');
    options={scope:'both',language:'both',chapters:[],...options,format:'md'};
    if(!['both','body','notes'].includes(options.scope)||!['both','original','zh'].includes(options.language))throw Error('导出选项无效。');
    let notes=options.scope==='body'?[]:annotations.filter(n=>n.entryId===row.id&&!n.deleted).map(n=>({...n})),source=null;
    if(row.url){
      const url=new URL(row.url,root),documentCopy=await sourceFor(row);check(signal);
      source=documentCopy.querySelector('#reading-body')?.cloneNode(true);if(!source)throw Error('条目正文尚未载入。');
      source.querySelectorAll('script,style,iframe,object,embed,.book-note-index,.katex-html').forEach(n=>n.remove());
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
      source=selectChapters(source,options.chapters||[],await chapters(row));check(signal);
      if(options.chapters?.length){
        const text=source.textContent.normalize('NFKC').replace(/\s/g,'');
        notes=notes.filter(n=>(n.anchorId&&source.querySelector(`[id="${CSS.escape(n.anchorId)}"]`))||(String(n.quote||'').trim()&&text.includes(String(n.quote).normalize('NFKC').replace(/\s/g,''))));
      }
      if(options.scope==='both')annotate(source,notes,options);
      filterLanguage(source,options,row);
      source.querySelectorAll('.page-mark').forEach(n=>{n.textContent='[turn to page '+n.textContent.trim()+']';});
    }
    check(signal);
    return {id:row.id,title:row.name||row.title||row.chinese||row.original||'条目',format:'md',options,notes,semanticHtml:source?.innerHTML||'',state:'ready',signal};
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
        const layers=[...node.children].filter(n=>n.matches('.heading-original,.heading-native,.heading-chinese'));
        const heading=layers.length>1?layers.map(n=>md(n).trim()).join(' / '):text.trim();
        const depth=Number(node.getAttribute('aria-level'))||Number(tag[1]);
        if(depth>6)return '\n\n'+node.outerHTML+'\n\n';
        return '\n\n'+anchor(node)+'#'.repeat(depth)+' '+heading+'\n\n';
      }
      if(tag==='blockquote')return '\n\n<blockquote style="font-style:italic">'+node.innerHTML+'</blockquote>\n\n';
      // Keep inline HTML content literal inside emphasis; Markdown punctuation here must not become new syntax.
      if(tag==='em'||tag==='i')return '<em>'+node.innerHTML+'</em>';
      if(tag==='strong'||tag==='b')return '**'+text+'**';
      if(tag==='a'&&node.hasAttribute('href')){const href=node.getAttribute('href');return '['+text.replace(/(?<!\\)([\[\]])/g,'\\$1')+'](<'+href.replace(/</g,'%3C').replace(/>/g,'%3E')+'>)';}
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
  window.LibraryAccount?.onChange(()=>sourceCache.clear());
  window.LibraryBrowserExport={prepare,chapters,blob:markdown};
})();
