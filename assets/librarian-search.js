'use strict';
importScripts('./search-worker.js');

async function candidates(terms,job,count){
  const sets=[];
  for(const gram of queryGrams(terms)){
    const key='grams/'+gramBucket(gram).toString(16).padStart(2,'0')+'.json';
    const data=await getJSON(key,job,bucketCache);
    if(!Object.hasOwn(data,gram))return [];
    sets.push(decodePosting(data[gram],count));
  }
  sets.sort((a,b)=>a.length-b.length);
  return sets.length?sets.reduce(intersect):[];
}
function scoreBlock(block,query,preferred){
  const hay=block.text.normalize('NFKC').toLowerCase();
  const matches=query.filter(terms=>terms.every(term=>hay.includes(term)));
  if(!matches.length)return preferred.has(block.entry)&&block.section==='简介'?1:0;
  return matches.reduce((sum,terms)=>sum+5+Math.min(3,hay.split(terms[0]).length-1),0)
    +(preferred.has(block.entry)?8:0)+(block.lang!=='meta'&&hay.length>=90?3:0);
}
function bestFirst(a,b){return b.score-a.score||Number(b.lang==='zh')-Number(a.lang==='zh')||a.entry.localeCompare(b.entry)||a.anchor.localeCompare(b.anchor);}
self.onmessage=async e=>{
  currentJob?.controller.abort();
  const {requestId,phrases=[],preferred=[],deep=false}=e.data;
  const job=currentJob={controller:new AbortController(),pending:new Map(),requestId};
  try{
    const terms=[...new Set(phrases.map(String).map(v=>v.trim().normalize('NFKC').toLowerCase()).filter(v=>v.length>=2&&v.length<=100))].slice(0,8).map(queryTerms);
    const fav=new Set(preferred.slice(0,8)),manifest=await getJSON('manifest.json',job),ranges=await getJSON('research-ranges.json',job);
    if(manifest.version!==1||manifest.chunkSize!==128)throw Error('馆藏索引版本不符。');
    // The gram intersections cover every visible entry. Every candidate is checked against its original text.
    const ids=new Set();for(const pieces of terms)for(const id of await candidates(pieces,job,manifest.count))ids.add(id);
    for(const entry of fav)for(const [start,end] of ranges[entry]||[])for(let n=start;n<=end;n++)ids.add(n);
    const groups=new Map();for(const id of ids){const chunk=Math.floor(id/128);if(!groups.has(chunk))groups.set(chunk,[]);groups.get(chunk).push(id%128);}
    const perBook=new Map();let visited=0,matching=0;
    await parallel([...groups],6,async ([chunk,positions])=>{
      const blocks=await getJSON('blocks/'+chunk+'.json',job,blockCache);
      for(const pos of positions){
        const b=blocks[pos];if(!b||typeof b.text!=='string'||!b.text.trim()||!/^\w{14}$/.test(b.entry)||!(/^[\w.:%-]{1,200}$/).test(b.anchor))continue;
        const score=scoreBlock(b,terms,fav);if(!score)continue;matching++;
        const limit=fav.has(b.entry)?8:4,arr=perBook.get(b.entry)||[];
        if(arr.length>=limit&&arr.at(-1).score>score)continue;
        const hay=b.text.toLowerCase(),found=terms.flat().map(t=>hay.indexOf(t)).filter(n=>n>=0),start=found.length?Math.max(0,Math.min(...found)-230):0;
        const hit={entry:b.entry,anchor:b.anchor,lang:b.lang,section:b.section,score,text:b.text.slice(start,start+1150)};
        const prior=arr.findIndex(x=>x.anchor===b.anchor);
        if(prior>=0){if(bestFirst(hit,arr[prior])>=0)continue;arr.splice(prior,1);}
        arr.push(hit);arr.sort(bestFirst);if(arr.length>limit)arr.pop();perBook.set(b.entry,arr);
      }
      visited++;if(live(job)&&(visited===groups.size||visited%25===0))self.postMessage({requestId,progress:{done:visited,total:groups.size}});
    });
    const ranked=[...perBook.values()].sort((a,b)=>bestFirst(a[0],b[0]));
    const results=deep?ranked.flatMap(arr=>arr.slice(0,2)):ranked.flat().sort(bestFirst).slice(0,16);
    if(live(job))self.postMessage({requestId,results,coverage:{entries:Object.keys(ranges).length,blocks:manifest.count,candidates:ids.size,matchedBlocks:matching,matchedEntries:ranked.length,method:'all-indexed-passages'}});
  }catch(e){if(live(job))self.postMessage({requestId,error:e.message||'无法读取馆藏。'});}
};
