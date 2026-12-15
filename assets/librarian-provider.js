'use strict';
(() => {
  const providers = Object.freeze({
    openai: {name:'OpenAI', base:'https://api.openai.com/v1', logo:'assets/providers/openai.svg'},
    google: {name:'Google Gemini', base:'https://generativelanguage.googleapis.com/v1beta', protocol:'gemini', logo:'assets/providers/google.svg'},
    anthropic: {name:'Anthropic', base:'https://api.anthropic.com/v1', protocol:'anthropic', logo:'assets/providers/anthropic.svg'},
    grok: {name:'Grok', base:'https://api.x.ai/v1', logo:'assets/providers/grok.svg'},
    deepseek: {name:'DeepSeek', base:'https://api.deepseek.com', logo:'assets/providers/deepseek.svg'},
    moonshot: {name:'Kimi', base:'https://api.moonshot.cn/v1', logo:'assets/providers/moonshot.svg'},
    zhipu: {name:'Zhipu GLM', base:'https://open.bigmodel.cn/api/paas/v4', logo:'assets/providers/zhipu.svg'},
    minimax: {name:'MiniMax', base:'https://api.minimaxi.com/v1', fallbackBase:'https://api.minimax.io/v1', logo:'assets/providers/minimax.svg'}
  });
  const resolvedBases = new Map();
  function service(id) {
    if (!Object.hasOwn(providers,id)) throw Error('请选择服务商。');
    return providers[id];
  }
  function activeBase(id, target) {
    return resolvedBases.get(id) || target.base;
  }
  function headers(target, key) {
    if (!key) throw Error('请填写此服务商的 API 密钥。');
    if (target.protocol==='gemini') return {'x-goog-api-key':key};
    if (target.protocol==='anthropic') return {'x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'};
    return {Authorization:'Bearer '+key};
  }
  async function fetchRaw(target, key, address, signal, body, timeoutMs = 120000) {
    const options={method:body?'POST':'GET',signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:headers(target,key)};
    if(body){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
    const controller=new AbortController(), cancel=()=>controller.abort();
    if(signal?.aborted)signal.throwIfAborted();
    signal?.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(cancel,body?timeoutMs:22000);
    options.signal=controller.signal;
    let res;
    try { res=await fetch(address,options); }
    catch(e) {
      if(signal?.aborted)throw e;
      if(controller.signal.aborted)throw Error(target.name+'连接超时，请重试。');
      throw Error('浏览器无法连接'+target.name+'。请检查网络、服务地区及该服务商的跨域访问限制。');
    } finally { clearTimeout(timer);signal?.removeEventListener('abort',cancel); }
    if(!res.ok){
      const msg=({400:'不接受此请求或模型参数',401:'未接受此密钥',403:'拒绝访问，请检查模型权限或服务地区',404:'未提供此接口或模型',429:'请求过于频繁或额度不足'})[res.status]||'服务暂时不可用';
      throw Error(target.name+msg+'（HTTP '+res.status+'）。');
    }
    return res;
  }
  async function call(target, key, address, signal, body) {
    const res=await fetchRaw(target,key,address,signal,body);
    try{return await res.json();}catch{throw Error(target.name+'没有返回有效的 JSON 响应。');}
  }
  function isTextCandidate(id){
    return !/(?:embedding|embed-|rerank|whisper|transcrib|dall-e|image(?:gen)?|imagen|(^|-)tts|moderation|realtime|speech|(?:^|-)audio|sora|video|veo-|babbage|davinci-002)/i.test(id);
  }
  async function listModelsAt(target, base, key, signal) {
    const out=new Map(), seen=new Set();let cursor='';
    do {
      const u=new URL(base+'/models');
      if(target.protocol==='gemini'){u.searchParams.set('pageSize','1000');if(cursor)u.searchParams.set('pageToken',cursor);}
      if(target.protocol==='anthropic'){u.searchParams.set('limit','1000');if(cursor)u.searchParams.set('after_id',cursor);}
      const data=await call(target,key,u,signal);
      const rows=target.protocol==='gemini'?data.models:data.data;
      if(!Array.isArray(rows))throw Error(target.name+'没有返回可识别的模型列表。');
      for(const row of rows){
        if(!row||typeof row!=='object')continue;
        if(target.protocol==='gemini'&&!row.supportedGenerationMethods?.includes('generateContent'))continue;
        const model=target.protocol==='gemini'?String(row.name||'').replace(/^models\//,''):row.id;
        if(typeof model==='string'&&model.length<=256&&isTextCandidate(model))out.set(model,row.displayName||row.display_name||model);
      }
      cursor=target.protocol==='gemini'?data.nextPageToken:target.protocol==='anthropic'&&data.has_more?data.last_id:'';
      if(cursor&&seen.has(cursor))throw Error('服务商返回了重复的模型分页。');
      if(cursor)seen.add(cursor);
    }while(cursor);
    if(!out.size)throw Error('此密钥未列出可用于文字对话的模型。');
    return [...out].map(([id,label])=>({id,label}));
  }
  async function listModels(id, key, signal) {
    const target=service(id);
    try {
      const rows=await listModelsAt(target,target.base,key,signal);
      resolvedBases.set(id,target.base);
      return rows;
    } catch(err) {
      if(signal?.aborted||!target.fallbackBase)throw err;
      const rows=await listModelsAt(target,target.fallbackBase,key,signal);
      resolvedBases.set(id,target.fallbackBase);
      return rows;
    }
  }
  function buildPayload(config, messages, { jsonOutput = false, stream = false } = {}) {
    const {provider,model}=config, target=service(provider), base=activeBase(provider,target);
    let address=base+'/chat/completions',body={model,messages,stream:!!stream};
    const system=messages.filter(m=>m.role==='system').map(m=>m.content).join('\n\n'), dialog=messages.filter(m=>m.role!=='system');
    if(target.protocol==='gemini'){
      address=base+'/models/'+encodeURIComponent(model)+(stream?':streamGenerateContent?alt=sse':':generateContent');
      body={contents:dialog.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]}))};
      if(system)body.systemInstruction={parts:[{text:system}]};
      if(jsonOutput)body.generationConfig={responseMimeType:'application/json'};
    }else if(target.protocol==='anthropic'){
      address=base+'/messages';body={model,max_tokens:jsonOutput?1024:4096,messages:dialog,stream:!!stream};
      if(system)body.system=system;
    }else if(provider==='openai'){body.store=false;}
    return {target,address,body};
  }
  function extractFullText(target, data) {
    if(target.protocol==='gemini')return data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('')||'';
    if(target.protocol==='anthropic')return data.content?.filter(p=>p.type==='text').map(p=>p.text).join('')||'';
    return data.choices?.[0]?.message?.content||'';
  }
  function extractStreamDelta(target, data) {
    if(!data||typeof data!=='object')return '';
    if(target.protocol==='gemini')return data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('')||'';
    if(target.protocol==='anthropic')return data.type==='content_block_delta'&&data.delta?.type==='text_delta'?(data.delta.text||''):'';
    return data.choices?.[0]?.delta?.content||'';
  }
  async function complete(config,messages,signal,jsonOutput=false) {
    const {token,model}=config;
    if(!model||!token)throw Error('请先选择模型并连接自己的 API。');
    const {target,address,body}=buildPayload(config,messages,{jsonOutput,stream:false});
    const data=await call(target,token,address,signal,body);
    const answer=extractFullText(target,data);
    if(typeof answer!=='string'||!answer.trim())throw Error(target.name+'未返回可保存的文字。');
    return answer.trim();
  }
  async function streamComplete(config,messages,signal,onDelta) {
    const {token,model}=config;
    if(!model||!token)throw Error('请先选择模型并连接自己的 API。');
    const {target,address,body}=buildPayload(config,messages,{jsonOutput:false,stream:true});
    const res=await fetchRaw(target,token,address,signal,body,180000);
    const ctype=(res.headers.get('content-type')||'').toLowerCase();
    if(!res.body||ctype.includes('application/json')){
      const data=await res.json();
      const full=extractFullText(target,data);
      if(!full.trim())throw Error(target.name+'未返回可保存的文字。');
      if(typeof onDelta==='function')onDelta(full,full);
      return full.trim();
    }
    const reader=res.body.getReader(), decoder=new TextDecoder('utf-8');
    let buf='', full='';
    const processLine=line=>{
      const trimmed=line.trim();
      if(!trimmed.startsWith('data:'))return;
      const payload=trimmed.slice(5).trim();
      if(!payload||payload==='[DONE]')return;
      try {
        const parsed=JSON.parse(payload);
        const delta=extractStreamDelta(target,parsed);
        if(delta){
          full+=delta;
          if(typeof onDelta==='function')onDelta(delta,full);
        }
      } catch {}
    };
    try {
      while(true){
        if(signal?.aborted)signal.throwIfAborted();
        const {done,value}=await reader.read();
        if(done)break;
        buf+=decoder.decode(value,{stream:true});
        let nl;
        while((nl=buf.indexOf('\n'))>=0){
          processLine(buf.slice(0,nl));
          buf=buf.slice(nl+1);
        }
      }
      if(buf.trim())processLine(buf);
    } finally {
      try{reader.releaseLock();}catch{}
    }
    if(!full.trim())throw Error(target.name+'未返回可保存的文字。');
    return full.trim();
  }
  window.LibraryLibrarianProvider={providers,listModels,complete,streamComplete};
})();
