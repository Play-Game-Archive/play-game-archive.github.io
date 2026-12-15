(() => {
  'use strict';
  const ROWS=window.LIBRARY_DATA||[],browser=window.LibraryBrowserExport;
  const CATS={articles:'文章',books:'书目',works:'作品产品',archives:'档案卡片',concepts:'索引标签',courses:'参考资料'};
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dialog=document.createElement('dialog');dialog.className='export-dialog';
  dialog.innerHTML=`<header class="export-head"><h2>导出</h2><button data-export-close aria-label="关闭导出">×</button></header>
  <div class="export-grid"><section class="export-settings">
    <div class="export-picker"><div class="export-choice-head"><h3>条目 <output data-export-count>0</output></h3><button data-export-select>全选</button><button data-export-clear>清空</button></div><input class="export-filter" type="search" placeholder="筛选条目" aria-label="筛选导出条目"><div class="export-entry-list"></div></div>
    <p class="export-current" hidden></p>
    <fieldset><legend>导出内容</legend><label>格式<select name="format"><option value="md">Markdown</option><option value="epub">ePub</option></select></label><p class="export-format-note" hidden>ePub 会带上这个条目在网页上显示的封面，正文图片也一并打进文件里。</p><label>内容<select name="scope"><option value="both">正文与笔记</option><option value="body">仅正文</option><option value="notes">仅笔记</option></select></label><label>语言<select name="language"><option value="both">原文与汉译</option><option value="zh">汉译／汉语原文</option><option value="original">原文</option></select></label><label>章节<select name="sectionMode"><option value="all">全部章节</option><option value="selected">选择章节</option></select></label><div class="export-sections" hidden></div></fieldset>
    <div class="export-download-row"><button data-export-download disabled>下载Markdown</button></div><output class="export-status" aria-live="polite"></output>
  </section></div>`;
  document.body.append(dialog);
  const q=s=>dialog.querySelector(s),list=q('.export-entry-list'),status=q('.export-status'),download=q('[data-export-download]'),sections=q('.export-sections');
  let exportRows=[...ROWS],selected=new Set(),filter='',globalMode=false,run=0,controller=null,busy=false;
  const selectedSections=new Map();
  const label=row=>[row.original,row.chinese].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(' ')||row.title||row.name;
  const visibleRows=()=>exportRows.filter(r=>!filter.trim()||[r.title,r.original,r.chinese,CATS[r.category]].join(' ').toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  function render(){
    q('.export-picker').hidden=!globalMode;
    const current=q('.export-current');current.hidden=globalMode;current.textContent=globalMode?'':label(exportRows.find(r=>selected.has(r.id))||{});
    list.innerHTML=globalMode?visibleRows().map(r=>`<label class="export-entry-choice"><input type="checkbox" value="${esc(r.id)}" ${selected.has(r.id)?'checked':''}><span>${esc(label(r))}<small>${CATS[r.category]||'原条目笔记'}</small></span></label>`).join(''):'';
    q('[data-export-count]').value=String(selected.size);download.disabled=busy||!selected.size||!browser;
  }
  function invalidate(){run++;controller?.abort();busy=false;status.textContent='';download.disabled=!selected.size||!browser;}
  function options(){return Object.fromEntries([...dialog.querySelectorAll('[name]')].map(n=>[n.name,n.value]));}
  const formatName=o=>o.format==='epub'?'ePub':'Markdown';
  // 下载按钮与格式说明随“格式”变化
  function syncFormat(){const o=options();download.textContent='下载'+formatName(o);q('.export-format-note').hidden=o.format!=='epub';}
  async function renderSections(){
    sections.hidden=q('[name=sectionMode]').value!=='selected';if(sections.hidden)return;
    const token=run;sections.innerHTML='';
    for(const id of selected){
      const row=exportRows.find(r=>r.id===id),outline=await browser.chapters(row);if(token!==run)return;
      const values=selectedSections.get(id)||new Set();selectedSections.set(id,values);
      const section=document.createElement('details');section.open=selected.size===1;section.className='export-section-group';
      section.innerHTML=`<summary>${esc(label(row))}</summary><div class="export-section-actions"><button data-sections-all="${esc(id)}">全选</button><button data-sections-none="${esc(id)}">清空</button></div>${outline.map(c=>`<label class="export-section-choice" style="padding-inline-start:${Math.max(0,c.level-2)*12}px"><input type="checkbox" data-export-section data-entry="${esc(id)}" value="${esc(c.id)}" ${values.has(c.id)?'checked':''}><span>${esc(c.title)}</span></label>`).join('')||'<p class="notes-empty">无独立章节</p>'}`;sections.append(section);
    }
  }
  async function save(){
    if(!selected.size||!browser||busy)return;
    const o=options(),account=window.LibraryAccount?.current;
    if(window.LibraryAccount&&!account&&o.scope!=='body'){dialog.close();window.LibraryAccount.open('登入后可导出自己的笔记。');return;}
    controller?.abort();controller=new AbortController();const signal=controller.signal,token=++run,ids=[...selected];
    const active=()=>!signal.aborted&&token===run&&account===window.LibraryAccount?.current;
    busy=true;download.disabled=true;status.textContent='正在生成'+formatName(o)+'…';
    try{
      const notes=o.scope==='body'?[]:window.LibraryNotes?await window.LibraryNotes.all():[];
      if(!active())return;
      for(let i=0;i<ids.length;i++){
        const row=exportRows.find(r=>r.id===ids[i]),chapters=o.sectionMode==='selected'?[...(selectedSections.get(ids[i])||[])]:[];
        if(o.sectionMode==='selected'&&!chapters.length)throw Error('请选择要导出的章节。');
        const job=await browser.prepare(row,{...o,chapters},notes,signal);if(!active())return;
        const blob=await browser.blob(job);if(!active())return;
        const missing=o.format==='epub'&&job.epubReport?.missing?'（有 '+job.epubReport.missing+' 张图片未能嵌入）':'';
        const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=job.title.replace(/[\\/:*?"<>|]/g,'_').slice(0,150)+(o.format==='epub'?'.epub':'.md');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
        status.textContent=(ids.length>1?'已下载 '+(i+1)+' / '+ids.length:'已下载'+formatName(o))+missing;
      }
    }catch(error){if(active())status.textContent=error.message||'文件生成失败';}
    finally{if(token===run){busy=false;download.disabled=!selected.size;}}
  }
  async function open(trigger){
    if(window.LibraryAccount&&!window.LibraryAccount.current){
      if(window.LibraryAccess)window.LibraryAccess.login({action:trigger?.hasAttribute?.('data-export-global')?'export-global':'export'});
      else window.LibraryAccount.open('登入后即可导出。');
      return;
    }
    invalidate();const token=run,account=window.LibraryAccount?.current;exportRows=[...ROWS];
    if(window.LibraryNotes&&(!window.LibraryAccount||account))for(const note of await window.LibraryNotes.all()){
      if(token!==run||account!==window.LibraryAccount?.current)return;
      if(!note.deleted&&!exportRows.some(r=>r.id===note.entryId))exportRows.push({id:note.entryId,title:note.entryTitle||'原条目笔记',category:'notes'});
    }
    if(token!==run)return;
    const id=document.querySelector('.reading-shell[data-entry]')?.dataset.entry;
    globalMode=trigger?.hasAttribute?.('data-export-global')||!id;
    if(!globalMode&&!exportRows.some(r=>r.id===id))exportRows.push({id,title:document.querySelector('.entry-header h1')?.textContent||document.title,url:location.href});
    selected=new Set(globalMode?[]:[id]);filter='';q('.export-filter').value='';selectedSections.clear();q('[name=sectionMode]').value='all';q('[name=format]').value='md';sections.hidden=true;sections.innerHTML='';syncFormat();
    dialog.classList.toggle('entry-export',!globalMode);render();if(!dialog.open)dialog.showModal();q('.export-settings').scrollTop=0;list.scrollTop=0;
  }
  const updateSections=()=>renderSections().catch(error=>{status.textContent=error.message;});
  list.addEventListener('change',e=>{if(e.target.checked)selected.add(e.target.value);else selected.delete(e.target.value);invalidate();render();updateSections();});
  q('.export-filter').addEventListener('input',e=>{filter=e.target.value;render();});
  q('[data-export-select]').addEventListener('click',()=>{visibleRows().forEach(r=>selected.add(r.id));invalidate();render();updateSections();});
  q('[data-export-clear]').addEventListener('click',()=>{selected.clear();invalidate();render();sections.innerHTML='';});
  q('[name=sectionMode]').addEventListener('change',()=>{invalidate();updateSections();});
  sections.addEventListener('change',e=>{if(!e.target.matches('[data-export-section]'))return;const set=selectedSections.get(e.target.dataset.entry)||new Set();if(e.target.checked)set.add(e.target.value);else set.delete(e.target.value);selectedSections.set(e.target.dataset.entry,set);invalidate();});
  sections.addEventListener('click',e=>{const all=e.target.closest('[data-sections-all]'),none=e.target.closest('[data-sections-none]');if(!all&&!none)return;const id=all?.dataset.sectionsAll||none.dataset.sectionsNone,inputs=[...sections.querySelectorAll(`[data-export-section][data-entry="${CSS.escape(id)}"]`)];selectedSections.set(id,new Set(all?inputs.map(n=>n.value):[]));inputs.forEach(n=>n.checked=!!all);invalidate();});
  dialog.querySelectorAll('[name]:not([name=sectionMode])').forEach(n=>n.addEventListener('change',()=>{invalidate();syncFormat();}));
  download.addEventListener('click',save);
  q('[data-export-close]').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',invalidate);
  dialog.addEventListener('cancel',e=>{if(document.querySelector('.pga-confirm-dialog[open]')){e.preventDefault();return;}e.stopPropagation();});
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape'&&dialog.open&&!document.querySelector('.pga-confirm-dialog[open]')){e.preventDefault();e.stopPropagation();dialog.close();}});
  window.LibraryAccount?.onChange(()=>{invalidate();selected.clear();selectedSections.clear();sections.innerHTML='';if(dialog.open)dialog.close();});
  dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
  document.addEventListener('click',e=>{const button=e.target.closest('[data-export]');if(button)open(button).catch(error=>{status.textContent=error.message;});});
  window.LibraryExport={open};
})();
