'use strict';
// This worker only reads same-origin private index resources; caches die with the worker.
const SEARCH_VERSION=1,SEARCH_ROOT=new URL('./search/',self.location.href);
class LimitedCache{
 constructor(limit){this.limit=limit;this.values=new Map();}
 get(key){if(!this.values.has(key))return;const value=this.values.get(key);this.values.delete(key);this.values.set(key,value);return value;}
 set(key,value){this.values.delete(key);this.values.set(key,value);while(this.values.size>this.limit)this.values.delete(this.values.keys().next().value);}
}
const bucketCache=new LimitedCache(8),blockCache=new LimitedCache(24);
let manifest=null,currentJob=null,serial=0;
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
function intersect(a,b){const result=[];let i=0,j=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){result.push(a[i]);i++;j++;}else if(a[i]<b[j])i++;else j++;}return Uint32Array.from(result);}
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
function matchScore(block,terms,rows){
 const row=rows.get(block.entry);if(!row)return null;
 const text=String(block.text??'').normalize('NFKC').toLowerCase();
 if(!terms.every(term=>text.includes(term)))return null;
 const name=[row.title,row.original,row.chinese].join(' ').toLowerCase();
 let occurrences=0;
 for(const term of terms){let from=0,at;while((at=text.indexOf(term,from))!==-1){occurrences++;from=at+term.length;}}
 return(block.lang==='meta'&&terms.every(term=>name.includes(term))?100:0)+occurrences*5-Math.min(5,text.length/500);
}
async function search(job,rows){
 const terms=queryTerms(job.q);if(!terms.length){emit(job,{hits:[],done:true});return;}
 if(!manifest){const loaded=await getJSON('manifest.json',job);if(loaded.version!==SEARCH_VERSION||loaded.chunkSize!==128||!Number.isSafeInteger(loaded.count)||loaded.count<0)throw Error('搜索索引版本不匹配');manifest=loaded;}
 const grams=queryGrams(terms),byBucket=new Map();
 for(const gram of grams){const key='grams/'+gramBucket(gram).toString(16).padStart(2,'0')+'.json';if(!byBucket.has(key))byBucket.set(key,[]);byBucket.get(key).push(gram);}
 const postings=[];let absent=false;
 await parallel([...byBucket],4,async([file,needed])=>{const data=await getJSON(file,job,bucketCache);for(const gram of needed){if(!Object.prototype.hasOwnProperty.call(data,gram)){absent=true;continue;}postings.push(decodePosting(data[gram],manifest.count));}});
 if(!live(job))return;
 if(absent||!postings.length){emit(job,{hits:[],done:true});return;}
 postings.sort((a,b)=>a.length-b.length);let candidates=postings[0];for(let i=1;i<postings.length&&candidates.length;i++)candidates=intersect(candidates,postings[i]);
 const chunks=new Map();for(const id of candidates){const chunk=Math.floor(id/manifest.chunkSize);if(!chunks.has(chunk))chunks.set(chunk,[]);chunks.get(chunk).push(id%manifest.chunkSize);}
 let scanned=0;
 // Common terms can touch almost every chunk. A single compressed private index
 // fetch avoids hundreds of round trips; parsing/scanning remain off the UI thread.
 if(chunks.size>96){
  const blocks=await getJSON('../search-index.json',job);if(!Array.isArray(blocks)||blocks.length!==manifest.count)throw Error('搜索索引格式错误');
  for(let lo=0;lo<candidates.length&&live(job);lo+=256){const hits=[];for(const id of candidates.subarray(lo,lo+256)){const block=blocks[id],score=matchScore(block,terms,rows);if(score!==null)hits.push({...block,score});}scanned=Math.min(lo+256,candidates.length);if(hits.length)emit(job,{hits,done:false,scanned,totalCandidates:candidates.length});}
  emit(job,{hits:[],done:true,scanned,totalCandidates:candidates.length});return;
 }
 await parallel([...chunks],5,async([chunk,positions])=>{
  if(!live(job))return;
  const blocks=await getJSON('blocks/'+chunk+'.json',job,blockCache);if(!Array.isArray(blocks))throw Error('搜索正文索引格式错误');
  const hits=[];
  for(const at of positions){const block=blocks[at];if(!block)throw Error('搜索正文索引不完整');const score=matchScore(block,terms,rows);if(score!==null)hits.push({...block,score});}
  scanned+=positions.length;if(hits.length)emit(job,{hits,done:false,scanned,totalCandidates:candidates.length});
 });
 emit(job,{hits:[],done:true,scanned,totalCandidates:candidates.length});
}
self.onmessage=event=>{
 currentJob?.controller.abort();
 const data=event.data||{},job={q:String(data.q??''),requestId:data.requestId??++serial,controller:new AbortController(),pending:new Map()};currentJob=job;
 const rows=new Map((data.rows||[]).map(row=>[row.id,row]));
 search(job,rows).catch(error=>{if(live(job))emit(job,{hits:[],error:error.message||'搜索暂时无法完成'});});
};
