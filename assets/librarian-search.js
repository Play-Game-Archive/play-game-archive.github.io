'use strict';
importScripts('./search-worker.js');

const TIER_LABELS = {
  books: { code: 'primary-book', label: '原著书目', weight: 1.35 },
  articles: { code: 'primary-article', label: '学术论文', weight: 1.30 },
  works_textual: { code: 'primary-work', label: '文学全文作品', weight: 1.25 },
  works: { code: 'secondary-work', label: '作品产品档案', weight: 1.00 },
  archives: { code: 'secondary-archive', label: '档案卡片', weight: 0.92 },
  concepts: { code: 'secondary-concept', label: '索引标签', weight: 0.95 },
  courses: { code: 'secondary-course', label: '参考资料课纲', weight: 0.90 }
};

function tierFor(meta) {
  if (!meta) return { code: 'other', label: '馆藏', weight: 1.0 };
  if (meta.category === 'works' && meta.textualWork) return TIER_LABELS.works_textual;
  return TIER_LABELS[meta.category] || { code: 'other', label: '馆藏', weight: 1.0 };
}

async function fetchPhraseCandidates(termsList, job, count) {
  // Deduplicate ALL gram bucket reads across ALL phrases and fetch them in parallel!
  const byBucket = new Map();
  const phraseGrams = termsList.map(terms => {
    const grams = queryGrams(terms);
    for (const g of grams) {
      const key = 'grams/' + gramBucket(g).toString(16).padStart(2, '0') + '.json';
      if (!byBucket.has(key)) byBucket.set(key, new Set());
      byBucket.get(key).add(g);
    }
    return grams;
  });
  const gramPostings = new Map();
  await parallel([...byBucket.entries()], 8, async ([file, gramSet]) => {
    const data = await getJSON(file, job, bucketCache);
    for (const g of gramSet) {
      if (Object.prototype.hasOwnProperty.call(data, g)) {
        gramPostings.set(g, decodePosting(data[g], count));
      }
    }
  });
  return phraseGrams.map(grams => {
    const sets = [];
    for (const g of grams) {
      const p = gramPostings.get(g);
      if (!p) return new Uint32Array(0);
      sets.push(p);
    }
    sets.sort((a, b) => a.length - b.length);
    let cur = sets[0] || new Uint32Array(0);
    for (let i = 1; i < sets.length && cur.length; i++) cur = intersect(cur, sets[i]);
    return cur;
  });
}

const INDEX_SECTION_RE = /^(?:[A-Z]|索引|index|目录|contents|参考文献|references|bibliography|works cited|ludography|游戏清单|书目索引)$/i;
function scoreBlock(block, queryList, preferred, scopeSet, tier) {
  const hay = String(block.text || '').normalize('NFKC').toLowerCase();
  const matched = [];
  for (let i = 0; i < queryList.length; i++) {
    if (queryList[i].every(term => hay.includes(term))) matched.push(i);
  }
  if (!matched.length) return (preferred.has(block.entry) || scopeSet.has(block.entry)) && block.section === '简介' ? 1 : 0;
  const sec = String(block.section || '').trim();
  const substance = INDEX_SECTION_RE.test(sec) ? 0.22 : hay.length < 45 ? 0.38 : hay.length >= 90 ? 1.3 : 1.0;
  const base = matched.reduce((sum, idx) => sum + 6 + Math.min(4, hay.split(queryList[idx][0]).length - 1), 0)
    + (preferred.has(block.entry) ? 8 : 0)
    + (scopeSet.has(block.entry) ? 10 : 0)
    + (block.lang !== 'meta' && hay.length >= 80 ? 3.5 : 0);
  return base * (tier?.weight || 1.0) * substance;
}

function extractSiblingLayers(blocks, pos, target) {
  let origText = '', enText = '', zhText = '', origLang = target.lang || 'en';
  const start = Math.max(0, pos - 2), end = Math.min(blocks.length - 1, pos + 2);
  for (let i = start; i <= end; i++) {
    const b = blocks[i];
    if (!b || b.entry !== target.entry || b.anchor !== target.anchor) continue;
    if (b.lang === 'zh') zhText = b.text || '';
    else if (b.lang === 'en' && origText && origLang !== 'en') enText = b.text || '';
    else if (b.lang !== 'meta') {
      if (!origText) { origText = b.text || ''; origLang = b.lang || origLang; }
      else if (b.lang === 'en') enText = b.text || '';
    }
  }
  if (!origText && !zhText) origText = target.text || '';
  return { origLang, origText: origText.slice(0, 1200), enText: enText.slice(0, 1200), zhText: zhText.slice(0, 1200) };
}

function bestFirst(a, b) {
  return b.score - a.score || Number(b.lang === 'zh') - Number(a.lang === 'zh') || a.entry.localeCompare(b.entry) || a.anchor.localeCompare(b.anchor);
}

self.onmessage = async e => {
  currentJob?.controller.abort();
  const started = Date.now();
  const { requestId, phrases = [], preferred = [], scopeEntries = [], deep = false, primaryOnly = false, entryMeta = {} } = e.data || {};
  const job = currentJob = { controller: new AbortController(), pending: new Map(), requestId };
  try {
    const cleanPhrases = [...new Set(phrases.map(String).map(v => v.trim().normalize('NFKC').toLowerCase()).filter(v => v.length >= 2 && v.length <= 100))].slice(0, 8);
    const termsList = cleanPhrases.map(queryTerms).filter(t => t.length > 0);
    const fav = new Set(preferred.slice(0, 8));
    const scopeSet = new Set(scopeEntries.slice(0, 12));
    const [loadedManifest, loadedLayout] = await Promise.all([
      getJSON('manifest.json', job),
      loadLayout(job)
    ]);
    if (loadedManifest.version !== 1 || loadedManifest.chunkSize !== 128) throw Error('馆藏索引版本不符。');

    const perPhraseIds = termsList.length ? await fetchPhraseCandidates(termsList, job, loadedManifest.count) : [];
    // Score every candidate block ID by multi-phrase hit frequency BEFORE reading any block text file!
    const blockVote = new Map();
    for (const arr of perPhraseIds) {
      for (let i = 0; i < arr.length; i++) {
        const id = arr[i];
        blockVote.set(id, (blockVote.get(id) || 0) + 1);
      }
    }

    // Build entry-aware prioritized chunk selection (capped at 24 chunks for 对话 / 40 for 工作!)
    const selectedChunks = new Map(); // chunk -> number[]
    let totalEntriesCount = 0;
    let totalMatchedCandidateEntries = 0;

    if (loadedLayout && loadedLayout.spans.length) {
      totalEntriesCount = loadedLayout.entries.length;
      const sortedIds = Uint32Array.from([...blockVote.keys()].sort((a, b) => a - b));
      const spans = loadedLayout.spans, entriesArr = loadedLayout.entries;
      const entryBuckets = new Map();
      let sp = 0;
      for (let i = 0; i < sortedIds.length; i++) {
        const id = sortedIds[i];
        while (sp + 2 < spans.length && spans[sp + 1] < id) sp += 3;
        if (sp + 2 >= spans.length || id < spans[sp]) continue;
        const entryId = entriesArr[spans[sp + 2]];
        if (scopeSet.size && !scopeSet.has(entryId)) continue;
        const meta = entryMeta[entryId];
        const tier = tierFor(meta);
        if (primaryOnly && !tier.code.startsWith('primary-')) continue;
        let rec = entryBuckets.get(entryId);
        if (!rec) { rec = { entry: entryId, tier, totalVotes: 0, maxVote: 0, chunkMap: new Map() }; entryBuckets.set(entryId, rec); }
        const v = blockVote.get(id) || 1;
        rec.totalVotes += v;
        if (v > rec.maxVote) rec.maxVote = v;
        const ch = Math.floor(id / 128), pos = id % 128;
        let cRec = rec.chunkMap.get(ch);
        if (!cRec) { cRec = { chunk: ch, score: 0, positions: [] }; rec.chunkMap.set(ch, cRec); }
        cRec.score += v * v;
        cRec.positions.push(pos);
      }
      totalMatchedCandidateEntries = entryBuckets.size;

      // Rank entries by multi-phrase density + preferred/scope + primary literature weight
      const rankedEntries = [...entryBuckets.values()].map(rec => {
        const bonus = (scopeSet.has(rec.entry) ? 60 : 0) + (fav.has(rec.entry) ? 35 : 0);
        const score = (rec.maxVote * 18 + Math.log2(1 + rec.totalVotes) * 14 + bonus) * rec.tier.weight;
        return { rec, score };
      }).sort((a, b) => b.score - a.score);

      const maxChunks = deep ? 42 : 24;
      const maxPerEntry = scopeSet.size === 1 ? maxChunks : scopeSet.size > 1 ? 8 : deep ? 4 : 3;
      const topEntryPool = rankedEntries.slice(0, deep ? 28 : 18);
      for (const { rec } of topEntryPool) {
        if (selectedChunks.size >= maxChunks) break;
        const topEntryChunks = [...rec.chunkMap.values()].sort((a, b) => b.score - a.score).slice(0, maxPerEntry);
        for (const cRec of topEntryChunks) {
          if (selectedChunks.size >= maxChunks) break;
          const existing = selectedChunks.get(cRec.chunk);
          if (existing) {
            const set = new Set(existing);
            for (const p of cRec.positions) set.add(p);
            selectedChunks.set(cRec.chunk, [...set]);
          } else {
            selectedChunks.set(cRec.chunk, [...cRec.positions]);
          }
        }
      }
    } else {
      // Fallback if layout.json absent
      const chunkScores = new Map();
      for (const [id, v] of blockVote) {
        const ch = Math.floor(id / 128), pos = id % 128;
        let c = chunkScores.get(ch);
        if (!c) { c = { chunk: ch, score: 0, positions: [] }; chunkScores.set(ch, c); }
        c.score += v * v;
        c.positions.push(pos);
      }
      for (const c of [...chunkScores.values()].sort((a, b) => b.score - a.score).slice(0, deep ? 40 : 24)) {
        selectedChunks.set(c.chunk, c.positions);
      }
      totalEntriesCount = Object.keys(entryMeta).length || 3000;
    }

    const perBook = new Map();
    let visited = 0, matching = 0;
    const chunkJobs = [...selectedChunks.entries()];
    await parallel(chunkJobs, 10, async ([chunk, positions]) => {
      const blocks = await getJSON('blocks/' + chunk + '.json', job, blockCache);
      for (const pos of positions) {
        const b = blocks[pos];
        if (!b || typeof b.text !== 'string' || !b.text.trim() || !/^\w{14}$/.test(b.entry) || !(/^[\w.:%-]{1,200}$/).test(b.anchor)) continue;
        if (b.anchor === 'entry-title') continue;
        if (scopeSet.size && !scopeSet.has(b.entry)) continue;
        const tier = tierFor(entryMeta[b.entry]);
        if (primaryOnly && !tier.code.startsWith('primary-')) continue;
        const score = scoreBlock(b, termsList, fav, scopeSet, tier);
        if (!score) continue;
        matching++;
        const limit = (fav.has(b.entry) || scopeSet.has(b.entry)) ? 6 : 3;
        const arr = perBook.get(b.entry) || [];
        if (arr.length >= limit && arr.at(-1).score > score) continue;
        const hay = b.text.toLowerCase();
        const found = termsList.flat().map(t => hay.indexOf(t)).filter(n => n >= 0);
        const start = found.length ? Math.max(0, Math.min(...found) - 220) : 0;
        const layers = extractSiblingLayers(blocks, pos, b);
        const hit = {
          entry: b.entry,
          anchor: b.anchor,
          lang: b.lang,
          section: b.section || '',
          pages: '',
          tierCode: tier.code,
          tierLabel: tier.label,
          origLang: layers.origLang,
          origText: layers.origText,
          enText: layers.enText,
          zhText: layers.zhText,
          score,
          text: b.text.slice(start, start + 1150)
        };
        const prior = arr.findIndex(x => x.anchor === b.anchor);
        if (prior >= 0) {
          if (bestFirst(hit, arr[prior]) >= 0) continue;
          arr.splice(prior, 1);
        }
        arr.push(hit);
        arr.sort(bestFirst);
        if (arr.length > limit) arr.pop();
        perBook.set(b.entry, arr);
      }
      visited++;
      if (live(job) && (visited === chunkJobs.length || visited % 8 === 0)) {
        self.postMessage({ requestId, progress: { done: visited, total: chunkJobs.length } });
      }
    });

    const ranked = [...perBook.values()].sort((a, b) => bestFirst(a[0], b[0]));
    const results = deep
      ? ranked.flatMap(arr => arr.slice(0, 3)).slice(0, 28)
      : ranked.flat().sort(bestFirst).slice(0, 16);
    if (live(job)) {
      self.postMessage({
        requestId,
        results,
        coverage: {
          entries: totalEntriesCount || Object.keys(entryMeta).length,
          blocks: loadedManifest.count,
          candidates: blockVote.size,
          matchedBlocks: matching,
          matchedEntries: totalMatchedCandidateEntries || ranked.length,
          scannedChunks: chunkJobs.length,
          elapsedMs: Date.now() - started,
          phrases: cleanPhrases,
          method: 'ranked-topk-chunks'
        }
      });
    }
  } catch (err) {
    if (live(job)) self.postMessage({ requestId, error: err.message || '无法读取馆藏。' });
  }
};
