'use strict';
const here = new URL('./', self.location.href);
let ready;
const letters = '诶|比|西|迪|伊|艾弗|吉|艾尺|艾|杰|开|艾勒|艾姆|恩|欧|皮|丘|阿尔|艾斯|提|优|维|达布留|艾克斯|歪|泽德'.split('|');
const digits = '零一二三四五六七八九';
function integer(value) {
  if (value.length > 8 || value.startsWith('0')) return Array.from(value, d => digits[+d]).join('');
  const small = n => {
    let out = '', pending = false;
    for (const [i, c] of [...String(n)].entries()) {
      const unit = String(n).length - i - 1;
      if (c === '0') { pending = !!out; continue; }
      if (pending) out += '零';
      pending = false;
      out += digits[+c] + ['', '十', '百', '千'][unit];
    }
    return out;
  };
  const n = Number(value), high = Math.floor(n / 10000), low = n % 10000;
  const reading = high ? small(high) + '万' + (low ? (low < 1000 ? '零' : '') + small(low) : '') : small(n);
  return reading.replace(/^一十/, '十');
}
function normalize(text) {
  return text.normalize('NFKC')
    .replace(/(\d+(?:\.\d+)?)%/g, '百分之$1')
    .replace(/\d{4}(?=年)/g, year => [...year].map(d => digits[+d]).join(''))
    .replace(/\d+(?:\.\d+)?/g, numeral => { const [whole, frac] = numeral.split('.'); return integer(whole) + (frac ? '点' + [...frac].map(d => digits[+d]).join('') : ''); })
    .replace(/[a-z]/gi, c => letters[c.toUpperCase().charCodeAt(0) - 65]);
}
// The cache contains only versioned public speech assets. Reader text and generated audio stay in memory.
async function asset(name) {
  const url = new URL(name, here).href;
  let cache;
  try { cache = await caches.open('pga-mandarin-aishell3-v1'); const stored = await cache.match(url); if (stored) return stored; } catch {}
  const response = await fetch(url, {credentials:'omit'});
  if (!response.ok) throw Error('语音包下载失败，请重试。');
  if (cache) { try { await cache.put(url, response.clone()); } catch {} }
  return response;
}
async function packed(spec) {
  const data=new Uint8Array(spec.bytes), chunks=new Array(spec.parts.length);let next=0;
  await Promise.all(Array.from({length:3},async()=>{
    while(next<spec.parts.length){
      const i=next++,part=await asset(spec.parts[i]);chunks[i]=new Uint8Array(await part.arrayBuffer());
    }
  }));
  let offset=0;for(const a of chunks){data.set(a,offset);offset+=a.length;}
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
  if(offset!==spec.bytes||digest!==spec.sha256)throw Error('语音包校验失败，请刷新重试。');
  return data;
}
async function initialize() {
  importScripts(new URL('ort.wasm.min.js', here).href);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = here.href;
  const files=await (await asset('resources.json')).json();
  const [network, wasm, dictionary, vocabulary] = await Promise.all([
    packed(files.model), packed(files.engine), asset('lexicon.txt').then(x => x.text()), asset('tokens.txt').then(x => x.text())
  ]);
  ort.env.wasm.wasmBinary=wasm;
  const tokens = new Map(vocabulary.trim().split(/\r?\n/).map(line => {const [key,id] = line.split(/\s+/); return [key,Number(id)];}));
  const words = new Map();
  let maxWord = 1;
  for (const line of dictionary.trim().split(/\r?\n/)) {
    const [word, ...phones] = line.split(/\s+/);
    words.set(word, phones.map(p => tokens.get(p)));
    maxWord = Math.max(maxWord, word.length);
  }
  const runtime = await ort.InferenceSession.create(network, {executionProviders:['wasm']});
  return {words,maxWord,runtime};
}
function sounds(text, words, maxWord) {
  const plain = normalize(text), ids = [0];
  for (let i = 0; i < plain.length;) {
    let end = Math.min(i + maxWord, plain.length);
    while (end > i && !words.has(plain.slice(i,end))) end--;
    if (end > i) { ids.push(...words.get(plain.slice(i,end))); i=end; }
    else { if (ids.at(-1) !== 2) ids.push(2); i += plain.codePointAt(i) > 65535 ? 2 : 1; }
  }
  ids.push(1);
  return ids;
}
self.onmessage = async ({data}) => {
  try {
    ready ||= initialize();
    const {words,maxWord,runtime} = await ready;
    const phones = sounds(data.text, words, maxWord);
    const tensor = (values,dims) => new ort.Tensor('int64',BigInt64Array.from(values,BigInt),dims);
    const scalar = value => new ort.Tensor('float32',Float32Array.of(value),[1]);
    const inputs = {x:tensor(phones,[1,phones.length]),x_length:tensor([phones.length],[1]),sid:tensor([data.voice],[1]),
      noise_scale:scalar(0.60),length_scale:scalar(1.02),noise_scale_w:scalar(0.72)};
    const outputs = await runtime.run(inputs);
    const wave = outputs.y.data, samples = new Int16Array(wave.length);
    for (let i=0; i<wave.length; i++) samples[i] = Math.round(Math.max(-1,Math.min(1,wave[i])) * 32767);
    for (const t of [...Object.values(inputs),...Object.values(outputs)]) t.dispose();
    self.postMessage({id:data.id,pcm:samples.buffer},[samples.buffer]);
  } catch (e) {
    ready = undefined;
    self.postMessage({id:data.id,error:'普通话语音包暂时不可用。' + String(e?.message || '').slice(0,170)});
  }
};
