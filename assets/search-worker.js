'use strict';
// This worker only reads same-origin private index resources; caches die with the worker.
const SEARCH_VERSION=1,SEARCH_ROOT=new URL('./search/',self.location.href);
class LimitedCache{
 constructor(limit){this.limit=limit;this.values=new Map();}
 get(key){if(!this.values.has(key))return;const value=this.values.get(key);this.values.delete(key);this.values.set(key,value);return value;}
 set(key,value){this.values.delete(key);this.values.set(key,value);while(this.values.size>this.limit)this.values.delete(this.values.keys().next().value);}
}
const bucketCache=new LimitedCache(8),blockCache=new LimitedCache(24);
let manifest=null,layoutCache=null,currentJob=null,activePager=null,serial=0;
function gramBucket(gram){let hash=0x811c9dc5;for(let i=0;i<gram.length;i++){hash^=gram.charCodeAt(i);hash=Math.imul(hash,0x01000193);}return(hash>>>0)&255;}
function queryTerms(q){return(q.normalize('NFKC').toLowerCase().match(/"[^"]+"|\S+/g)||[]).map(x=>x.replace(/^"|"$/g,'')).filter(Boolean);}
function queryGrams(terms){const grams=new Set();for(const term of terms){const chars=Array.from(term);if(chars.length===1)grams.add(chars[0]);else for(const at of new Set(Array.from({length:Math.min(9,chars.length-1)},(_,i)=>Math.round(i*(chars.length-2)/Math.max(1,Math.min(9,chars.length-1)-1)))))grams.add(chars[at]+chars[at+1]);}return[...grams];}
function decodePosting(encoded,count){
 if(typeof encoded!=='string')throw Error('搜索候选索引格式错误');
 const binary=atob(encoded),ids=[];let last=0,delta=0,factor=1;
 for(let i=0;i<binary.length;i++){
  const byte=binary.charCodeAt(i);delta+=(byte&127)*factor;
  if(byte&128){factor*=128;if(factor>0x100000000)throw Error('搜索候选索引超出范围');}
  else{const id=last+delta;if(id>=count||(ids.length&&id<=last))throw Error('搜索候选索引顺序错误');ids.push(id);last=id;delta=0;factor=1;}
 }
 if(factor!==1)throw Error('搜索候选索引不完整');
 return Uint32Array.from(ids);
}
function intersect(a,b){
 if(!a.length||!b.length)return new Uint32Array(0);
 // Gallop when one list is much smaller than the other (common in multi-term / CJK+Latin queries).
 if(a.length>b.length){const t=a;a=b;b=t;}
 const result=[];
 if(b.length>a.length*16){
  let lo=0;
  for(let i=0;i<a.length&&lo<b.length;i++){
   const target=a[i];let step=1,hi=lo;
   while(hi<b.length&&b[hi]<target){lo=hi;hi+=step;step<<=1;}
   if(hi>=b.length)hi=b.length-1;
   while(lo<=hi){const mid=(lo+hi)>>1;if(b[mid]===target){result.push(target);lo=mid+1;break;}if(b[mid]<target)lo=mid+1;else hi=mid-1;}
  }
  return Uint32Array.from(result);
 }
 let i=0,j=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){result.push(a[i]);i++;j++;}else if(a[i]<b[j])i++;else j++;}
 return Uint32Array.from(result);
}
function live(job){return currentJob===job&&!job.controller.signal.aborted;}
function emit(job,message){if(live(job))self.postMessage({q:job.q,requestId:job.requestId,...message});}
async function parallel(items,limit,fn){let next=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const at=next++;await fn(items[at],at);}}));}
async function getJSON(relative,job,cache){
 const cached=cache?.get(relative);if(cached!==undefined)return cached;
 let pending=job.pending.get(relative);if(pending)return pending;
 pending=(async()=>{const response=await fetch(new URL(relative,SEARCH_ROOT),{credentials:'same-origin',cache:'no-store',signal:job.controller.signal});if(!response.ok)throw Error('搜索索引读取失败');const value=await response.json();if(!live(job))throw new DOMException('Search cancelled','AbortError');cache?.set(relative,value);return value;})();
 job.pending.set(relative,pending);
 try{return await pending;}finally{job.pending.delete(relative);}
}
async function loadLayout(job){
 if(layoutCache)return layoutCache;
 try{
  const raw=await getJSON('layout.json',job);
  if(raw&&Array.isArray(raw.entries)&&Array.isArray(raw.spans)){
   layoutCache={entries:raw.entries,spans:raw.spans,metaSet:new Set(raw.meta||[])};
   return layoutCache;
  }
 }catch{}
 return null;
}
function mapCandidatesToEntries(candidates,layout,chunkSize){
 const byEntry=new Map(),spans=layout.spans,entries=layout.entries,metaSet=layout.metaSet;
 let sp=0;
 for(let i=0;i<candidates.length;i++){
  const id=candidates[i];
  while(sp+2<spans.length&&spans[sp+1]<id)sp+=3;
  if(sp+2>=spans.length||id<spans[sp])continue;
  const entry=entries[spans[sp+2]];
  let rec=byEntry.get(entry);
  if(!rec){rec={entry,count:0,hasMeta:false,chunks:new Map()};byEntry.set(entry,rec);}
  rec.count++;
  if(metaSet.has(id))rec.hasMeta=true;
  const chunk=Math.floor(id/chunkSize),pos=id%chunkSize;
  let arr=rec.chunks.get(chunk);
  if(!arr){arr=[];rec.chunks.set(chunk,arr);}
  arr.push(pos);
 }
 return byEntry;
}
function matchScore(block,terms,rows){
 const row=rows.get(block.entry);if(!row)return null;
 const text=String(block.text??'').normalize('NFKC').toLowerCase();
 if(!terms.every(term=>text.includes(term)))return null;
 const name=[row.title,row.original,row.chinese].join(' ').toLowerCase();
 let occurrences=0;
 for(const term of terms){let from=0,at;while((at=text.indexOf(term,from))!==-1){occurrences++;from=at+term.length;}}
 return(block.lang==='meta'&&terms.every(term=>name.includes(term))?100:0)+occurrences*5-Math.min(5,text.length/500);
}
function entryPriority(rec,terms,rows){
 const row=rows.get(rec.entry);if(!row)return -1;
 const name=[row.title,row.original,row.chinese,row.creator?.join(' ')].filter(Boolean).join(' ').normalize('NFKC').toLowerCase();
 const allInName=terms.every(t=>name.includes(t)),anyInName=allInName||terms.some(t=>name.includes(t));
 const primary=row.category==='books'||row.category==='articles'||row.textualWork?26:row.category==='works'?14:8;
 return(allInName?260:anyInName?95:0)+(rec.hasMeta?38:0)+primary+Math.min(95,Math.log2(1+rec.count)*20);
}
async function fetchChunkWave(job,pager,chunkList){
 const hits=[];let scannedNow=0;
 await parallel(chunkList,10,async chunkId=>{
  if(!live(job))return;
  const positions=pager.chunkPositions.get(chunkId);if(!positions||!positions.length)return;
  const blocks=await getJSON('blocks/'+chunkId+'.json',job,blockCache);if(!Array.isArray(blocks))throw Error('搜索正文索引格式错误');
  for(const at of positions){const block=blocks[at];if(!block)throw Error('搜索正文索引不完整');const score=matchScore(block,pager.terms,pager.rows);if(score!==null)hits.push({...block,score});}
  pager.fetchedChunks.add(chunkId);scannedNow+=positions.length;
 });
 pager.scanned+=scannedNow;
 return hits;
}
async function searchPaged(job,rows,terms,candidates,layout){
 const byEntry=mapCandidatesToEntries(candidates,layout,manifest.chunkSize);
 const rankedEntries=[...byEntry.values()].map(rec=>({rec,priority:entryPriority(rec,terms,rows)})).filter(x=>x.priority>=0).sort((a,b)=>b.priority-a.priority);
 const chunkPositions=new Map(),orderedChunks=[],seenChunk=new Set();
 for(const id of candidates){const chunk=Math.floor(id/manifest.chunkSize);let arr=chunkPositions.get(chunk);if(!arr){arr=[];chunkPositions.set(chunk,arr);}arr.push(id%manifest.chunkSize);}
 // Order chunks by entry relevance so the very first 28 chunks surface the top-ranked books & articles immediately.
 for(const {rec} of rankedEntries){
  const entryChunks=[...rec.chunks.keys()].sort((a,b)=>rec.chunks.get(b).length-rec.chunks.get(a).length);
  for(const ch of entryChunks){if(!seenChunk.has(ch)){seenChunk.add(ch);orderedChunks.push(ch);}}
 }
 const pager={q:job.q,terms,rows,orderedChunks,chunkPositions,byEntry,fetchedChunks:new Set(),cursor:0,scanned:0,totalCandidates:candidates.length,totalCandidateEntries:rankedEntries.length};
 activePager=pager;
 const waveSize=orderedChunks.length<=44?orderedChunks.length:32;
 const wave=orderedChunks.slice(0,waveSize);pager.cursor=wave.length;
 const hits=await fetchChunkWave(job,pager,wave);
 if(!live(job))return;
 const remainingChunks=orderedChunks.length-pager.fetchedChunks.size;
 emit(job,{hits,done:true,paged:true,hasMore:remainingChunks>0,remainingChunks,totalChunks:orderedChunks.length,fetchedChunks:pager.fetchedChunks.size,scanned:pager.scanned,totalCandidates:pager.totalCandidates,totalCandidateEntries:pager.totalCandidateEntries});
}
async function loadMore(job,mode,targetEntry){
 const pager=activePager;
 if(!pager){emit(job,{hits:[],done:true,hasMore:false});return;}
 let wave=[];
 if(mode==='entry'&&targetEntry){
  const rec=pager.byEntry.get(targetEntry);
  if(rec)wave=[...rec.chunks.keys()].filter(ch=>!pager.fetchedChunks.has(ch)).slice(0,32);
 }else{
  while(pager.cursor<pager.orderedChunks.length&&wave.length<36){
   const ch=pager.orderedChunks[pager.cursor++];
   if(!pager.fetchedChunks.has(ch))wave.push(ch);
  }
 }
 const hits=wave.length?await fetchChunkWave(job,pager,wave):[];
 if(!live(job))return;
 const remainingChunks=pager.orderedChunks.length-pager.fetchedChunks.size;
 const entryRemaining=targetEntry&&pager.byEntry.get(targetEntry)?[...pager.byEntry.get(targetEntry).chunks.keys()].filter(ch=>!pager.fetchedChunks.has(ch)).length:0;
 emit(job,{hits,done:true,paged:true,action:mode,targetEntry:targetEntry||'',hasMore:remainingChunks>0,entryRemaining,remainingChunks,totalChunks:pager.orderedChunks.length,fetchedChunks:pager.fetchedChunks.size,scanned:pager.scanned,totalCandidates:pager.totalCandidates,totalCandidateEntries:pager.totalCandidateEntries});
}
async function search(job,rows,paged=false){
 const terms=queryTerms(job.q);if(!terms.length){emit(job,{hits:[],done:true});return;}
 if(!manifest){const loaded=await getJSON('manifest.json',job);if(loaded.version!==SEARCH_VERSION||loaded.chunkSize!==128||!Number.isSafeInteger(loaded.count)||loaded.count<0)throw Error('搜索索引版本不匹配');manifest=loaded;}
 const grams=queryGrams(terms),byBucket=new Map();
 for(const gram of grams){const key='grams/'+gramBucket(gram).toString(16).padStart(2,'0')+'.json';if(!byBucket.has(key))byBucket.set(key,[]);byBucket.get(key).push(gram);}
 const postings=[];let absent=false;
 const layoutPromise=paged&&manifest.hasLayout?loadLayout(job):Promise.resolve(null);
 await parallel([...byBucket],8,async([file,needed])=>{const data=await getJSON(file,job,bucketCache);for(const gram of needed){if(!Object.prototype.hasOwnProperty.call(data,gram)){absent=true;continue;}postings.push(decodePosting(data[gram],manifest.count));}});
 if(!live(job))return;
 if(absent||!postings.length){activePager=null;emit(job,{hits:[],done:true});return;}
 postings.sort((a,b)=>a.length-b.length);let candidates=postings[0];for(let i=1;i<postings.length&&candidates.length;i++)candidates=intersect(candidates,postings[i]);
 if(!candidates.length){activePager=null;emit(job,{hits:[],done:true});return;}
 const layout=await layoutPromise;
 if(paged&&layout){await searchPaged(job,rows,terms,candidates,layout);return;}
 const chunks=new Map();for(const id of candidates){const chunk=Math.floor(id/manifest.chunkSize);if(!chunks.has(chunk))chunks.set(chunk,[]);chunks.get(chunk).push(id%manifest.chunkSize);}
 let scanned=0;
 if(chunks.size>96){
  const blocks=await getJSON('../search-index.json',job);if(!Array.isArray(blocks)||blocks.length!==manifest.count)throw Error('搜索索引格式错误');
  for(let lo=0;lo<candidates.length&&live(job);lo+=256){const hits=[];for(const id of candidates.subarray(lo,lo+256)){const block=blocks[id],score=matchScore(block,terms,rows);if(score!==null)hits.push({...block,score});}scanned=Math.min(lo+256,candidates.length);if(hits.length)emit(job,{hits,done:false,scanned,totalCandidates:candidates.length});}
  emit(job,{hits:[],done:true,scanned,totalCandidates:candidates.length});return;
 }
 await parallel([...chunks],10,async([chunk,positions])=>{
  if(!live(job))return;
  const blocks=await getJSON('blocks/'+chunk+'.json',job,blockCache);if(!Array.isArray(blocks))throw Error('搜索正文索引格式错误');
  const hits=[];
  for(const at of positions){const block=blocks[at];if(!block)throw Error('搜索正文索引不完整');const score=matchScore(block,terms,rows);if(score!==null)hits.push({...block,score});}
  scanned+=positions.length;if(hits.length)emit(job,{hits,done:false,scanned,totalCandidates:candidates.length});
 });
 emit(job,{hits:[],done:true,scanned,totalCandidates:candidates.length});
}
self.onmessage=event=>{
 const data=event.data||{};
 if(data.action==='more'||data.action==='entry'){
  currentJob?.controller.abort();
  const job={q:activePager?.q||'',requestId:data.requestId??++serial,controller:new AbortController(),pending:new Map()};currentJob=job;
  loadMore(job,data.action,data.entry||'').catch(error=>{if(live(job))emit(job,{hits:[],error:error.message||'继续检索失败'});});
  return;
 }
 currentJob?.controller.abort();activePager=null;
 const job={q:String(data.q??''),requestId:data.requestId??++serial,controller:new AbortController(),pending:new Map()};currentJob=job;
 const rows=new Map((data.rows||[]).map(row=>[row.id,row]));
 search(job,rows,data.mode==='paged').catch(error=>{if(live(job))emit(job,{hits:[],error:error.message||'搜索暂时无法完成'});});
};
