'use strict';
(() => {
  const providers=Object.freeze({
    openai:{name:'OpenAI', url:'https://api.openai.com/v1/chat/completions',model:'gpt-4.1-mini'},
    deepseek:{name:'DeepSeek',url:'https://api.deepseek.com/chat/completions',model:'deepseek-chat'}
  });
  const prefix='play-game-archive:librarian:key:v1:';
  const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  const identity=id=>{if(!/^github-[0-9]+$/.test(id))throw Error('请重新登入资料馆。');return id;};
  async function wrappingKey(pass,salt){
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  function profiles(account){try{return JSON.parse(localStorage.getItem(prefix+identity(account))||'{}')}catch{return {}}}
  async function remember(account,provider,model,token,pass){
    if(!pass||pass.length<10)throw Error('请输入至少十个字符的本机解锁口令。');
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await wrappingKey(pass,salt),aad=new TextEncoder().encode(identity(account)+'/'+provider);
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,new TextEncoder().encode(token));
    localStorage.setItem(prefix+identity(account),JSON.stringify({provider,model,salt:encode(salt),iv:encode(iv),cipher:encode(cipher)}));
  }
  async function unlock(account,pass){
    const saved=profiles(account);
    if(!providers[saved.provider]||!saved.cipher)throw Error('此账号尚未在本机保存 API 密钥。');
    try{
      const key=await wrappingKey(pass,decode(saved.salt));
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(saved.iv),additionalData:new TextEncoder().encode(identity(account)+'/'+saved.provider)},key,decode(saved.cipher));
      return {provider:saved.provider,model:saved.model,token:new TextDecoder().decode(plain)};
    }catch{throw Error('口令无法解锁此账号的密钥。');}
  }
  async function complete(config,messages,signal,jsonOutput=false){
    const target=providers[config.provider];
    if(!target||!config.token||!config.model)throw Error('请先连接自己的 API。');
    const body={model:config.model,messages,stream:false};
    if(config.provider==='openai')body.store=false;
    if(jsonOutput)body.response_format={type:'json_object'};
    let response;try{response=await fetch(target.url,{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',redirect:'error',signal,headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:JSON.stringify(body)})}
    catch(e){if(signal.aborted)throw e;throw Error('未能连接 '+target.name+'，请检查网络和此提供方的浏览器访问权限。');}
    if(!response.ok)throw Error(({401:'API 密钥无效，请重新连接。',403:'此账号没有使用所选模型的权限。',404:'提供方未找到这个模型。',429:'个人 API 额度不足或请求过于频繁。',400:'提供方无法处理当前模型或请求。'})[response.status]||target.name+' 暂时无法回答（'+response.status+'）。');
    const data=await response.json(),answer=data.choices?.[0]?.message?.content;
    if(typeof answer!=='string'||!answer.trim())throw Error('模型未返回可保存的文字。');
    return answer.trim();
  }
  window.LibraryLibrarianProvider={providers,complete,remember,unlock,profiles,forget:account=>localStorage.removeItem(prefix+identity(account))};
})();
