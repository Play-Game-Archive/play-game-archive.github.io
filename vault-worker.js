'use strict';

const api = 'https://api.github.com/';
const owner = 'Play-Game-Archive';
const ownerId = 358516810;
const vaultOwner = 'Play-Game-Archive-Vault';
const vaultOwnerId = 365955276;
const authorizedAccounts = new Map([[ownerId, owner] ,[242607956,"ailanwhite010-svg"]]);
const repo = 'repos/' + vaultOwner + '/play-game-archive-notes';
const revision = '6c8a3d6524cfd5f18b70f347546e6be3017360ec';
const oauthKeyPath = 'contents/reading-envelope.json?ref=owner-access';
const publicFiles = new Set([
  '/favicon.ico','/apple-touch-icon.png','/apple-touch-icon-precomposed.png',
  '/__access/favicon.ico','/__access/app-icon-32.png','/__access/app-icon.svg','/__access/app-icon-180.png','/__access/app-icon-192.png','/__access/app-icon-512.png','/__access/site.webmanifest',
  '/vault-worker.js', '/__access/login.html', '/__access/github-callback.html', '/__access/login.css',
  '/__access/brand-en.svg', '/__access/brand-zh.svg', '/__access/member-protect.js', '/__access/member-session.js', '/__access/member-login.js', '/__access/reader-access.js'
]);
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
const forcedHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};
const pagePolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.github.com; frame-src 'self' blob:; base-uri 'none'; object-src 'none'; frame-ancestors 'self'";
const librarianPagePolicy = pagePolicy.replace("connect-src 'self' https://api.github.com", "connect-src 'self' https://api.github.com https://api.openai.com https://generativelanguage.googleapis.com https://api.anthropic.com https://api.x.ai https://api.deepseek.com https://api.moonshot.cn https://open.bigmodel.cn https://api.minimaxi.com https://api.minimax.io");
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('play-game-archive-github-oauth', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('session');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function db(type, value) {
  return database.then(store => new Promise((resolve, reject) => {
    const tx = store.transaction('session', type === 'get' ? 'readonly' : 'readwrite');
    const bucket = tx.objectStore('session');
    const command = type === 'get' ? bucket.get('owner') : type === 'put' ? bucket.put(value, 'owner') : bucket.delete('owner');
    tx.oncomplete = () => resolve(command.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

let state, manifestPromise = null, generation = 0;
const clearFiles = new Map();
let clearBytes = 0;
function clearReadingMemory() { clearFiles.clear(); clearBytes = 0; }
async function session() {
  if (state === undefined) {
    const before = generation;
    const stored = await db('get');
    if (before === generation && state === undefined) state = stored || null;
  }
  if (state) {
    const id = state.id ?? (state.username === owner ? ownerId : null);
    if (state.expires <= Date.now() || state.vaultOwnerId !== vaultOwnerId || !authorizedAccounts.has(id) || authorizedAccounts.get(id) !== state.username) await forget();
  }
  return state;
}
async function forget() {
  state = null;
  manifestPromise = null;
  clearReadingMemory();
  generation++;
  await db('delete');
  const tabs = await self.clients.matchAll({ type: 'window' });
  tabs.forEach(tab => tab.postMessage({ type: 'private-logout' }));
}

async function readingFetch(url, options) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined;
      const response = await fetch(url, { ...options, signal });
      if (attempt === 0 && [429, 500, 502, 503, 504].includes(response.status)) {
        await response.body?.cancel();
        await new Promise(resolve => setTimeout(resolve, 300));
        continue;
      }
      return response;
    } catch (error) {
      if (attempt) throw error;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
}
async function github(path, token, raw = false) {
  const response = await readingFetch(new URL(path, api), {
    headers: { Authorization: 'Bearer ' + token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
    credentials: 'omit', cache: 'no-store', redirect: 'error'
  });
  if (!response.ok) {
    const error = new Error(response.status === 401 ? 'GitHub 授权已过期，请重新登入。' :
      response.status === 403 || response.status === 404 ? '请检查资料馆 GitHub App 的私有仓库权限。' : 'GitHub 连接暂时失败。');
    error.status = response.status;
    throw error;
  }
  return raw ? response.arrayBuffer() : response.json();
}
function vaultPath(path) {
  return repo + '/contents/' + path + '?ref=' + revision;
}
function unbase64(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), s => s.charCodeAt(0));
}
async function decrypt(key, bytes, name) {
  if (bytes.byteLength < 29) throw new Error('资料馆文件不完整。');
  const view = new Uint8Array(bytes);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: view.subarray(0, 12),
    additionalData: encoder.encode('play-game-vault:v1:' + name) }, key, view.subarray(12));
}
// Contents responses can transcode binary bytes when mistaken for UTF-16 text.
// Git blob base64 is byte-preserving; use it only after authenticated decryption fails.
const authenticatedReads = new WeakMap();
async function decryptExact(key, bytes, name, path, token) {
  let reads = authenticatedReads.get(key);
  if (!reads) { reads = new Map(); authenticatedReads.set(key, reads); }
  if (reads.has(path)) return reads.get(path);
  const pending = (async () => {
    try { return await decrypt(key, bytes, name); }
    catch {
      const file = await github(vaultPath(path), token);
      if (!/^[0-9a-f]{40,64}$/.test(file.sha || '')) throw new Error('资料馆文件标识无效。');
      const blob = await github(repo + '/git/blobs/' + file.sha, token);
      if (blob.encoding !== 'base64' || !Number.isSafeInteger(blob.size) || blob.size < 29 || blob.size > 98000000 || typeof blob.content !== 'string') throw new Error('资料馆原始文件格式无效。');
      const exact = unbase64(blob.content);
      if (exact.byteLength !== blob.size || blob.size !== file.size) throw new Error('资料馆原始文件不完整。');
      const clear = await decrypt(key, exact, name);
      if (name !== 'manifest') {
        const cache = await caches.open('play-game-encrypted-files-v1').catch(() => null);
        await cache?.put(new URL('/__access/cache/' + path, self.location.origin), new Response(exact)).catch(() => {});
      }
      return clear;
    }
  })().finally(() => reads.delete(path));
  reads.set(path, pending);
  return pending;
}

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
async function manifest(active) {
  const encrypted = await github(vaultPath('manifest.bin'), active.token, true);
  let clear;
  try {
    clear = await decryptExact(active.key, encrypted, 'manifest', 'manifest.bin', active.token);
  } catch (error) {
    if (error.status) throw error;
    throw new Error('阅读密钥与此资料馆不匹配。');
  }
  const map = JSON.parse(decoder.decode(await inflate(clear)));
  if (map.version !== 1 || !map.files?.['index.html'] || !map.files?.['assets/catalog.js']) {
    throw new Error('资料馆目录文件格式有误。');
  }
  return map.files;
}

async function readingKey(token, unlock) {
  const encrypted = await github(repo + '/' + oauthKeyPath, token, true);
  const setting = JSON.parse(decoder.decode(encrypted));
  if (setting.version !== 1) throw new Error('资料馆阅读配置有误。');
  const packet = /^pga-oauth-key1\.([A-Za-z0-9_-]{50,200})$/.exec(setting?.value || '')?.[1];
  if (!packet) throw new Error('资料馆阅读配置有误。');
  const bytes = unbase64(packet);
  const wrappingKey = await crypto.subtle.importKey('raw', unbase64(unlock), 'AES-GCM', false, ['decrypt']);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0,12),
    additionalData: encoder.encode('play-game-archive/oauth/reading-key/v1') }, wrappingKey, bytes.subarray(12));
  if (clear.byteLength !== 32) throw new Error('资料馆阅读配置有误。');
  return crypto.subtle.importKey('raw', clear, 'AES-GCM', false, ['decrypt']);
}

async function signIn(token, expiresIn, unlock) {
  if (typeof token !== 'string' || !/^ghu_[A-Za-z0-9_]{24,255}$/.test(token) ||
      !Number.isSafeInteger(expiresIn) || expiresIn < 60 || expiresIn > 28800 ||
      typeof unlock !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(unlock)) {
    throw new Error('GitHub 登入响应有误。');
  }
  const before = generation;
  const profile = await github('user', token);
  if (!authorizedAccounts.has(profile.id) || authorizedAccounts.get(profile.id) !== profile.login) throw new Error('此 GitHub 账号没有资料馆访问权限。');
  const repository = await github(repo, token);
  if (!repository.private || repository.owner?.id !== vaultOwnerId) throw new Error('私有资料馆仓库不可用。');
  const key = await readingKey(token, unlock);
  const next = { id: profile.id, username: profile.login, vaultOwnerId, token, key, expires: Date.now() + expiresIn * 1000 };
  const files = await manifest(next);
  if (generation !== before) throw new Error('会话已变化，请重新登入。');
  await db('put', next);
  if (generation !== before) throw new Error('会话已变化，请重新登入。');
  clearReadingMemory();
  state = next;
  manifestPromise = Promise.resolve(files);
  generation++;
  return { username: next.username };
}

async function receive(message) {
  switch (message.type) {
    case 'login':
      return signIn(message.token, message.expiresIn, message.unlock);
    case 'session': {
      const active = await session();
      return active ? { username: active.username } : null;
    }
    case 'account': {
      const active = await session();
      return active ? { username: active.username, token: active.token, id: active.id ?? ownerId } : null;
    }
    case 'logout':
      await forget();
      return null;
    default:
      throw new Error('无效的访问请求。');
  }
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  const port = event.ports[0];
  if (!port || !event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
  event.waitUntil(receive(event.data || {}).then(
    result => port.postMessage({ ok: true, result }),
    error => port.postMessage({ ok: false, error: error.message })
  ));
});

const encryptedRequests = new Map();
let running = 0;
const queue = [];
async function download(path, token) {
  if (running >= 8) await new Promise(resolve => queue.push(resolve));
  else running++;
  try {
    return await github(vaultPath(path), token, true);
  } finally {
    const resume = queue.shift();
    if (resume) resume();
    else running--;
  }
}
async function loadEncrypted(object, active) {
  const name = 'blobs/' + object.slice(0, 2) + '/' + object + '.bin';
  const cacheKey = new URL('/__access/cache/' + name, self.location.origin);
  const cache = await caches.open('play-game-encrypted-files-v1').catch(() => null);
  const cached = await cache?.match(cacheKey).catch(() => null);
  if (cached) return cached.arrayBuffer();
  if (encryptedRequests.has(object)) return encryptedRequests.get(object);
  const pending = download(name, active.token).then(async bytes => {
    await cache?.put(cacheKey, new Response(bytes)).catch(() => {});
    return bytes;
  }).finally(() => encryptedRequests.delete(object));
  encryptedRequests.set(object, pending);
  return pending;
}
async function readVaultPayload(active, [object, , , chunks]) {
  async function readPart(id) {
    if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('资料馆分块索引无效。');
    const encrypted = await loadEncrypted(id, active);
    return decryptExact(active.key, encrypted, id, 'blobs/' + id.slice(0, 2) + '/' + id + '.bin', active.token);
  }
  if (chunks === undefined) return readPart(object);
  if (!Array.isArray(chunks) || !chunks.length) throw new Error('资料馆分块索引无效。');
  const parts = new Array(chunks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, chunks.length) }, async () => {
    while (next < chunks.length) {
      const idx = next++;
      parts[idx] = await readPart(chunks[idx]);
    }
  }));
  const data = await new Blob(parts).arrayBuffer();
  const verified = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b => b.toString(16).padStart(2, '0')).join('');
  if (verified !== object) throw new Error('资料馆文件完整性校验失败。');
  return data;
}
// When only the public editorial layer changes, an existing authorized
// reader can use it without moving or repacking the underlying sources.
// No requests, storage or authorization decisions are made here.
const sharedProse = null; /*__SHARED_PROSE__*/
async function presentReading(body, path) {
  const id = /^entry\/([a-f0-9]{14})\/index\.html$/.exec(path)?.[1];
  if (!id || !sharedProse) return body;
  const ranges = sharedProse.entries[id];
  const source = sharedProse.preview.includes(id);
  if (!ranges && !source) return body;
  const page = decoder.decode(body);
  let text = page;
  const digest = async part => {
    const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(part));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  };
  for (const [field, [prior, next, edits]] of Object.entries(ranges || {})) {
    if (source && field !== 'description' && field !== 'introduction') return body;
    const [open, close] = sharedProse.sections[field];
    const start = text.indexOf(open);
    if (start < 0) return body;
    const offset = start + open.length;
    const end = text.indexOf(close, offset);
    if (end < offset) return body;
    const block = text.slice(offset, end);
    if (await digest(block) !== prior) return body;
    let cursor = 0, rendered = '';
    for (const [pos, remove, insert] of edits) {
      if (cursor > pos || pos + remove > block.length) return body;
      rendered += block.slice(cursor, pos) + insert;
      cursor = pos + remove;
    }
    rendered += block.slice(cursor);
    if (await digest(rendered) !== next) return body;
    text = text.slice(0, offset) + rendered + text.slice(end);
  }
  if (source) text = separateSourceLinks(text);
  return text === page ? body : encoder.encode(text).buffer;
}

async function openFile(active, path, change) {
  if (!manifestPromise) manifestPromise = manifest(active).catch(error => { manifestPromise = null; throw error; });
  const files = await manifestPromise;
  const record = Object.hasOwn(files, path) ? files[path] : null;
  if (!record) return null;
  const [object, type, compressed] = record;
  if (!/^[0-9a-f]{64}$/.test(object)) throw new Error('索引记录无效。');
  let body = clearFiles.get(object);
  if (body) { clearFiles.delete(object); clearFiles.set(object, body); }
  else {
    const clear = await readVaultPayload(active, record);
    body = compressed ? await inflate(clear) : clear;
    if (change !== generation || (await session()) !== active) return null;
    if (sharedProse && type.startsWith('text/html')) {
      body = await presentReading(body, path);
      if (change !== generation || (await session()) !== active) return null;
    }
    // Large search indexes are not retained alongside long reading pages.
    if (body.byteLength <= 6 * 1024 * 1024) {
      while (clearFiles.size && (clearFiles.size >= 48 || clearBytes + body.byteLength > 24 * 1024 * 1024)) {
        const first = clearFiles.keys().next().value;
        clearBytes -= clearFiles.get(first).byteLength; clearFiles.delete(first);
      }
      clearFiles.set(object, body); clearBytes += body.byteLength;
    }
  }
  if (change !== generation || (await session()) !== active) return null;
  return new Response(body, {
    headers: { ...forcedHeaders, 'Content-Type': type,
      ...(type.startsWith('text/html') ? { 'Content-Security-Policy': path==='librarian/index.html' ? librarianPagePolicy : pagePolicy } : {}) }
  });
}

async function loginPage() {
  const shell = await fetch('/__access/login.html', { cache: 'no-store' });
  return new Response(shell.body, { headers: { ...forcedHeaders, 'Content-Type': 'text/html; charset=utf-8' } });
}
async function handle(event, url) {
  const request = event.request;
  const navigation = request.mode === 'navigate';
  // Only public HTML/assets exist on Pages. No hidden full text is served here.
  const inactive = () => /^\/(?:texts|api)(?:\/|$)/.test(url.pathname)
    ? new Response(null, { status:401, headers:forcedHeaders })
    : fetch(request, {cache:'no-store'});
  const active = await session();
  if (!active) return inactive();
  const change = generation;
  let path;
  try {
    path = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  } catch {
    return new Response(null, { status: 400, headers: forcedHeaders });
  }
  if (navigation && path && !path.endsWith('/') && !path.includes('.', path.lastIndexOf('/') + 1)) {
    return Response.redirect(new URL(url.pathname + '/' + url.search, url.origin), 302);
  }
  if (!path || path.endsWith('/')) path += 'index.html';
  try {
    const file = await openFile(active, path, change);
    if (change !== generation || !state) return inactive();
    if (file) return file;
    return inactive();
  } catch (error) {
    if (error.status === 401 || error.status === 403 || error.status === 404) {
      await forget();
      return inactive();
    }
    return new Response('资料馆暂时无法读取，请刷新重试。', {
      status: 502, headers: { ...forcedHeaders, 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET' || publicFiles.has(url.pathname)) return;
  // Same public speech weights for all readers. No account data is stored in this directory.
  if(url.pathname.startsWith('/assets/mandarin-v1/'))return;
  // Shared UI and public cover art are identical across both reading editions.
  if (/^\/assets\/(?:[^/]+\.(?:js|css)|(?:fonts|display|graph)\/)/.test(url.pathname) &&
      !['/assets/catalog.js','/assets/search-index.json'].includes(url.pathname)) return;
  event.respondWith(handle(event, url));
});
