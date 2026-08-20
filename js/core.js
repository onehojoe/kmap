/* KMAP core — km1 계약 · 파싱 · 엣지 빌더 · 군집 · 레이아웃
 * 의존성 0. 네트워크 요청 0. 전부 이 파일 안에서 계산된다.
 *
 * ── km1 계약 ────────────────────────────────────────────────
 *  nodes : {id,label,path,folder,folderTop,kind,ext,ts,size,deg,cluster,x,y}
 *  edges : {s,t,rule,w}                rule ∈ fs|link|time|sim
 *  clusters: {id,label,count,members[]}
 *  렌더러는 이 계약만 안다. 파서를 추가해도 렌더러는 바뀌지 않는다.
 * ────────────────────────────────────────────────────────── */
(function (global) {
'use strict';

/* ───────── 종류 판정 : 색은 3종이 상한(검증됨), 그 이상은 형태로 ───────── */
const EXT_KIND = {
  md:['doc','circle'], txt:['doc','circle'], rtf:['doc','circle'],
  doc:['doc','circle'], docx:['doc','circle'], pdf:['doc','diamond'],
  xls:['doc','square'], xlsx:['doc','square'], csv:['doc','square'],
  ppt:['doc','diamond'], pptx:['doc','diamond'],
  jpg:['image','circle'], jpeg:['image','circle'], png:['image','circle'],
  gif:['image','circle'], webp:['image','circle'], heic:['image','circle'],
  svg:['image','square'],
  dwg:['other','tri'], dxf:['other','tri'], rvt:['other','tri'], ifc:['other','tri'],
  js:['other','square'], py:['other','square'], json:['other','square'],
};
const KIND_META = {
  doc:   { label:'문서',   slot:1 },
  image: { label:'이미지', slot:2 },
  other: { label:'기타',   slot:3 },
};
function classify(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  const hit = EXT_KIND[ext];
  return { ext, kind: hit ? hit[0] : 'other', shape: hit ? hit[1] : 'circle' };
}

/* ───────── 토큰화 : 라틴은 단어, 한글은 문자 바이그램 ───────── */
const STOP = new Set(['그리고','하지만','그러나','대해서','있습니다','합니다','입니다','the','and','for','with','that','this','from','are','was']);
function tokenize(text) {
  if (!text) return [];
  const t = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#*_>|`~\-\[\]()\/\\.,:;!?"'{}]/g, ' ');
  const out = [];
  const lat = t.toLowerCase().match(/[a-z][a-z0-9]{2,}/g);
  if (lat) for (const w of lat) if (!STOP.has(w)) out.push(w);
  const runs = t.match(/[가-힣]{2,}/g);
  if (runs) for (const r of runs) {
    for (let i = 0; i < r.length - 1; i++) {
      const g = r.slice(i, i + 2);
      if (!STOP.has(g)) out.push(g);
    }
  }
  return out;
}

/* ───────── 1. 파일 → 노드 ───────── */
function buildNodes(files) {
  const nodes = files.map((f, i) => {
    const parts = f.path.split('/');
    const name = parts[parts.length - 1];
    const folder = parts.slice(0, -1).join('/') || '/';
    const { ext, kind, shape } = classify(name);
    return {
      id: i,
      label: name.replace(/\.[^.]+$/, ''),
      path: f.path,
      folder,
      folderTop: parts.length > 2 ? parts[parts.length - 2] : (parts[0] || '/'),
      depth: parts.length - 1,
      kind, shape, ext,
      ts: f.mtime || 0,
      size: f.size || 0,
      text: f.text || '',
      deg: 0, cluster: 0, x: 0, y: 0, vx: 0, vy: 0,
    };
  });
  return nodes;
}

/* ───────── 2. 엣지 빌더 ───────── */
const EdgeKey = (a, b) => (a < b ? a + ',' + b : b + ',' + a);

/* 2-1 파일시스템 : 같은 폴더 안 시간순 체인 + 폴더 대표 간 다리 */
function edgesFs(nodes) {
  const byFolder = new Map();
  for (const n of nodes) {
    if (!byFolder.has(n.folder)) byFolder.set(n.folder, []);
    byFolder.get(n.folder).push(n);
  }
  const edges = [];
  const reps = [];
  for (const [folder, list] of byFolder) {
    list.sort((a, b) => a.ts - b.ts);
    for (let i = 1; i < list.length; i++) edges.push({ s: list[i - 1].id, t: list[i].id, rule: 'fs', w: 0.5 });
    reps.push({ folder, node: list[0] });
  }
  // 폴더끼리는 경로 접두사가 가장 긴 이웃과 잇는다 (계층 다리)
  reps.sort((a, b) => a.folder.localeCompare(b.folder));
  for (let i = 1; i < reps.length; i++) {
    edges.push({ s: reps[i - 1].node.id, t: reps[i].node.id, rule: 'fs', w: 0.18 });
  }
  return edges;
}

/* 2-2 명시 링크 : [[위키링크]] 와 마크다운 링크 */
function edgesLink(nodes) {
  const byLabel = new Map();
  for (const n of nodes) if (!byLabel.has(n.label)) byLabel.set(n.label, n.id);
  const seen = new Set(), edges = [];
  for (const n of nodes) {
    if (!n.text) continue;
    const re = /\[\[([^\]|#]+)/g;
    let m;
    while ((m = re.exec(n.text))) {
      const tgt = byLabel.get(m[1].trim());
      if (tgt == null || tgt === n.id) continue;
      const k = EdgeKey(n.id, tgt);
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push({ s: n.id, t: tgt, rule: 'link', w: 1.0 });
    }
  }
  return edges;
}

/* 2-3 시간 인접 : 다른 폴더인데 같은 시간대에 만진 것 (통화기록의 대체재) */
function edgesTime(nodes, windowMs) {
  const win = windowMs || 4 * 3600 * 1000;
  const sorted = nodes.slice().sort((a, b) => a.ts - b.ts);
  const edges = [], seen = new Set(), cnt = new Map();
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const dt = sorted[j].ts - sorted[i].ts;
      if (dt > win) break;
      if (sorted[i].folder === sorted[j].folder) continue;
      const a = sorted[i].id, b = sorted[j].id;
      if ((cnt.get(a) || 0) >= 2 || (cnt.get(b) || 0) >= 2) continue;
      const k = EdgeKey(a, b);
      if (seen.has(k)) continue;
      seen.add(k);
      cnt.set(a, (cnt.get(a) || 0) + 1);
      cnt.set(b, (cnt.get(b) || 0) + 1);
      edges.push({ s: a, t: b, rule: 'time', w: 0.28 * (1 - dt / win) + 0.12 });
    }
  }
  return edges;
}

/* 2-4 의미 유사도 : TF-IDF 코사인 상위 K
 * ※ P0는 브라우저 내 TF-IDF(모델 다운로드 0·네트워크 0). 임베딩 모델(Transformers.js)은 P1 교체 대상. */
function buildTfIdf(nodes) {
  const df = new Map();
  const tfs = nodes.map(n => {
    const tf = new Map();
    for (const tok of tokenize(n.text + ' ' + n.path)) tf.set(tok, (tf.get(tok) || 0) + 1);
    for (const k of tf.keys()) df.set(k, (df.get(k) || 0) + 1);
    return tf;
  });
  const N = nodes.length, maxDf = Math.max(3, N * 0.42);
  const vecs = tfs.map(tf => {
    const v = new Map(); let norm = 0;
    for (const [k, c] of tf) {
      const d = df.get(k);
      if (d > maxDf || d < 2) continue;             // 너무 흔하거나 한 번뿐인 말은 뺀다
      const w = (1 + Math.log(c)) * Math.log(N / d);
      v.set(k, w); norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [k, w] of v) v.set(k, w / norm);
    return v;
  });
  return { vecs, df, tfs };
}

function edgesSim(nodes, vecs, opts) {
  const K = (opts && opts.k) || 3, MIN = (opts && opts.min) || 0.17;
  const inv = new Map();                            // term → [[doc, weight], ...]
  vecs.forEach((v, i) => {
    for (const [t, w] of v) {
      if (!inv.has(t)) inv.set(t, []);
      inv.get(t).push([i, w]);
    }
  });
  const seen = new Set(), edges = [];
  for (let i = 0; i < vecs.length; i++) {
    const acc = new Map();
    for (const [t, w] of vecs[i]) {
      const post = inv.get(t);
      if (!post || post.length > 220) continue;     // 초대형 포스팅은 신호가 없다
      for (const [j, w2] of post) if (j !== i) acc.set(j, (acc.get(j) || 0) + w * w2);
    }
    const top = [...acc.entries()].filter(e => e[1] >= MIN).sort((a, b) => b[1] - a[1]).slice(0, K);
    for (const [j, s] of top) {
      const k = EdgeKey(i, j);
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push({ s: i, t: j, rule: 'sim', w: Math.min(1, s * 1.6) });
    }
  }
  return edges;
}

/* ───────── 3. 군집 : 레이블 전파(결정적) ───────── */
function cluster(nodes, edges) {
  const adj = nodes.map(() => []);
  for (const e of edges) { adj[e.s].push([e.t, e.w]); adj[e.t].push([e.s, e.w]); }
  let lab = nodes.map((_, i) => i);
  for (let it = 0; it < 14; it++) {
    let moved = 0;
    for (let i = 0; i < nodes.length; i++) {
      const score = new Map();
      for (const [j, w] of adj[i]) score.set(lab[j], (score.get(lab[j]) || 0) + w);
      if (!score.size) continue;
      let best = lab[i], bv = -1;
      for (const [l, v] of score) if (v > bv || (v === bv && l < best)) { best = l; bv = v; }
      if (best !== lab[i]) { lab[i] = best; moved++; }
    }
    if (!moved) break;
  }
  const groups = new Map();
  lab.forEach((l, i) => { if (!groups.has(l)) groups.set(l, []); groups.get(l).push(i); });
  let kept = [...groups.values()].filter(g => g.length >= 3);
  const small = [...groups.values()].filter(g => g.length < 3).flat();

  /* ★같은 이름으로 해석되는 군집은 합친다.
     레이블 전파는 사슬형 그래프에서 잘 쪼개져 '시공/시공/시공' 같은 동명 군집을 60개씩 만든다.
     이름(= 지배적 폴더)이 같다면 그것이 실제 묶음이다. 합치지 않으면 지층 x축이 압축되고 패널이 넘친다. */
  const merged = new Map();
  for (const g of kept) {
    const nm = nameCluster(nodes, g);
    if (!merged.has(nm)) merged.set(nm, []);
    merged.get(nm).push(...g);
  }
  kept = [...merged.entries()].sort((a, b) => b[1].length - a[1].length);
  if (small.length) kept.push(['기타', small]);

  const clusters = kept.map(([label, members], ci) => {
    members.forEach(i => { nodes[i].cluster = ci; });
    return { id: ci, label, count: members.length, members };
  });
  return clusters;
}

function nameCluster(nodes, members) {
  const cnt = new Map();
  for (const i of members) {
    const f = (nodes[i].folderTop || '/').replace(/^\d+[_\s]/, '');
    cnt.set(f, (cnt.get(f) || 0) + 1);
  }
  let best = '', bv = 0;
  for (const [f, c] of cnt) if (c > bv) { bv = c; best = f; }
  if (!best) return '기타';
  return bv / members.length >= 0.34 ? best : best + ' 외';
}

/* ───────── 4. 레이아웃 ───────── */

/* 4-1 힘기반 — step()을 rAF에서 돌린다(= 점진 렌더의 실체) */
function Force(nodes, edges, w, h) {
  this.n = nodes; this.e = edges; this.w = w; this.h = h;
  this.alpha = 1;
  const R = Math.min(w, h) * 0.36;
  nodes.forEach((nd, i) => {
    const a = (i * 2.399963) % (Math.PI * 2);
    const r = R * Math.sqrt((i + 1) / nodes.length);
    nd.x = w / 2 + Math.cos(a) * r;
    nd.y = h / 2 + Math.sin(a) * r;
    nd.vx = nd.vy = 0;
  });
}
Force.prototype.step = function () {
  const N = this.n, E = this.e, a = this.alpha;
  if (a < 0.006) return false;
  const cx = this.w / 2, cy = this.h / 2;
  /* 노드가 적을수록 더 밀어낸다 — 적은 노드가 한 덩어리로 뭉쳐 털뭉치가 되는 것을 막는다 */
  const REP = 3000 * (1 + 150 / N.length);
  for (let i = 0; i < N.length; i++) {
    const p = N[i];
    for (let j = i + 1; j < N.length; j++) {
      const q = N[j];
      let dx = p.x - q.x, dy = p.y - q.y;
      let d2 = dx * dx + dy * dy;
      if (d2 > 90000) continue;
      if (d2 < 1) { d2 = 1; dx = (i % 7) - 3; dy = (j % 7) - 3; }
      const f = REP / d2, d = Math.sqrt(d2);
      const fx = (dx / d) * f, fy = (dy / d) * f;
      p.vx += fx; p.vy += fy; q.vx -= fx; q.vy -= fy;
    }
  }
  for (const e of E) {
    const p = N[e.s], q = N[e.t];
    const dx = q.x - p.x, dy = q.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    /* 약한 연결(시간인접)은 길고 느슨하게, 강한 연결(명시링크)은 짧고 단단하게
       → 군집이 위치로 분리된다. 이게 '레이아웃 = 의미 함수'의 실제 구현부다. */
    const rest = 55 + 130 * (1 - e.w);
    const f = (d - rest) * 0.05 * (0.08 + e.w * 1.5);
    const fx = (dx / d) * f, fy = (dy / d) * f;
    p.vx += fx; p.vy += fy; q.vx -= fx; q.vy -= fy;
  }
  for (const p of N) {
    p.vx += (cx - p.x) * 0.021;                 // 중력을 세게 — 고립 노드가 날아가 굳는 것을 막는다
    p.vy += (cy - p.y) * 0.021;
    p.vx *= 0.80; p.vy *= 0.80;
    const sp = Math.hypot(p.vx, p.vy);          // 속도 상한
    if (sp > 28) { p.vx = (p.vx / sp) * 28; p.vy = (p.vy / sp) * 28; }
    p.x += p.vx * a; p.y += p.vy * a;
  }
  this.alpha *= 0.978;
  return true;
};

/* 4-2 PCA 2D 투영 — TF-IDF 벡터의 주성분 2·3축 (UMAP 아님. 정직하게 PCA로 적는다) */
function layoutPCA(nodes, vecs, w, h) {
  /* 희소 표현 그대로 멱승법(power iteration). 어휘가 수천이어도 문서당 항 수만큼만 돈다. */
  const idx = new Map();
  for (const v of vecs) for (const k of v.keys()) if (!idx.has(k)) idx.set(k, idx.size);
  const D = idx.size || 1;
  const rows = vecs.map(v => {
    const ks = new Int32Array(v.size), ws = new Float32Array(v.size);
    let i = 0; for (const [k, x] of v) { ks[i] = idx.get(k); ws[i] = x; i++; }
    return { ks, ws };
  });
  const comps = [];
  for (let c = 0; c < 3; c++) {
    let vec = new Float32Array(D);
    for (let i = 0; i < D; i++) vec[i] = Math.sin(i * 12.9898 + c * 78.233) * 43758.5453 % 1;
    for (let it = 0; it < 20; it++) {
      const out = new Float32Array(D);
      for (const r of rows) {
        let dot = 0;
        for (let k = 0; k < r.ks.length; k++) dot += r.ws[k] * vec[r.ks[k]];
        if (!dot) continue;
        for (let k = 0; k < r.ks.length; k++) out[r.ks[k]] += r.ws[k] * dot;
      }
      for (const prev of comps) {                       // 디플레이션(직교화)
        let d = 0;
        for (let i = 0; i < D; i++) d += out[i] * prev[i];
        for (let i = 0; i < D; i++) out[i] -= d * prev[i];
      }
      let nrm = 0;
      for (let i = 0; i < D; i++) nrm += out[i] * out[i];
      nrm = Math.sqrt(nrm) || 1;
      for (let i = 0; i < D; i++) out[i] /= nrm;
      vec = out;
    }
    comps.push(vec);
  }
  const pa = comps[1], pb = comps[2];                   // 1축은 '평균 방향'이라 버린다
  const xs = [], ys = [];
  rows.forEach(r => {
    let a = 0, b = 0;
    for (let k = 0; k < r.ks.length; k++) { a += r.ws[k] * pa[r.ks[k]]; b += r.ws[k] * pb[r.ks[k]]; }
    xs.push(a); ys.push(b);
  });
  fitFill(nodes, xs, ys, w, h, 0.10);
}

/* 축마다 2~98 백분위로 늘려 프레임을 채운다(밖은 가장자리로).
   최소·최대로 맞추면 이상점 하나 때문에 세로 포스터에서 그림이 가운데 뭉친다. */
function fitFill(nodes, xs, ys, w, h, pad) {
  const p = pad == null ? 0.1 : pad;
  const q = (a, t) => { const s = a.slice().sort((m, n) => m - n); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * t)))]; };
  const x0 = q(xs, 0.02), x1 = q(xs, 0.98), y0 = q(ys, 0.02), y1 = q(ys, 0.98);
  const sx = (w * (1 - 2 * p)) / ((x1 - x0) || 1), sy = (h * (1 - 2 * p)) / ((y1 - y0) || 1);
  const mx = w * 0.03, my = h * 0.03;
  nodes.forEach((n, i) => {
    n.x = Math.max(mx, Math.min(w - mx, w * p + (xs[i] - x0) * sx));
    n.y = Math.max(my, Math.min(h - my, h * p + (ys[i] - y0) * sy));
  });
}

function fitTo(nodes, xs, ys, w, h, pad) {
  const p = pad == null ? 0.1 : pad;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sx = (w * (1 - 2 * p)) / ((x1 - x0) || 1), sy = (h * (1 - 2 * p)) / ((y1 - y0) || 1);
  nodes.forEach((n, i) => {
    n.x = w * p + (xs[i] - x0) * sx;
    n.y = h * p + (ys[i] - y0) * sy;
  });
}

/* 4-3 계층(DAG) — 층 = 최상위 폴더, 층 안의 x = 시간순 */
function layoutDag(nodes, w, h) {
  const layers = [...new Set(nodes.map(n => n.folderTop))].sort();
  const li = new Map(layers.map((l, i) => [l, i]));
  const rows = layers.map(() => []);
  nodes.slice().sort((a, b) => a.ts - b.ts).forEach(n => rows[li.get(n.folderTop)].push(n));
  const padY = h * 0.1, stepY = (h - padY * 2) / Math.max(1, layers.length - 1);
  rows.forEach((row, r) => {
    const stepX = (w * 0.86) / Math.max(1, row.length);
    row.forEach((n, i) => {
      n.x = w * 0.07 + stepX * (i + 0.5);
      n.y = padY + stepY * r + ((i % 2) ? 9 : -9);
    });
  });
  return layers;
}

/* 4-4 지층 — y = 시간, x = 군집 */
function layoutStrata(nodes, clusters, w, h) {
  const ts = nodes.map(n => n.ts), t0 = Math.min(...ts), t1 = Math.max(...ts);
  const C = Math.max(1, clusters.length);
  const colW = (w * 0.88) / C;
  const seq = new Map();
  nodes.slice().sort((a, b) => a.ts - b.ts).forEach(n => {
    const k = n.cluster, i = seq.get(k) || 0;
    seq.set(k, i + 1);
    n.x = w * 0.06 + colW * (n.cluster + 0.5) + ((i % 7) - 3) * (colW * 0.11);
    n.y = h * 0.08 + ((n.ts - t0) / ((t1 - t0) || 1)) * h * 0.84;
  });
  return { t0, t1, colW, C };
}

/* 4-5 고리와 격자 (원본 참고: RADIUM, "I studied Blender's shortcuts…" 영상 프레임)
 *
 * ★원본의 분류 방식 — 형태를 흉내 낸 게 아니라 이 논리를 따른다.
 *   영상은 모든 항목을 한 규칙으로 배치하지 않았다. **가지 수로 두 부류를 먼저 가른 뒤,
 *   각각에 다른 배치를 줬다.**
 *     · 가지가 여럿 달린 것 → 방사형 민들레, 바깥 고리에
 *     · 가지가 없거나 한둘인 것 → 관계가 없으니 배치로 관계를 흉내 내지 않고 **중앙에 격자로 줄 세움**
 *     · 중앙을 비워 도넛을 만들어 두 부류를 확실히 갈랐다
 *   즉 위치가 '복잡도'를 나르고, 색이 '종류'를 나른다.
 */
function layoutDandelion(nodes, edges, clusters, w, h) {
  const N = nodes.length;
  const adj = nodes.map(() => []);
  edges.forEach(e => { adj[e.s].push(e.t); adj[e.t].push(e.s); });

  /* 1) ★먼저 두 부류로 가른다 — 이음이 빈약한 하위 28%는 '격자행'.
     원본은 "가지가 하나뿐인 것"을 갈랐지만, 우리 데이터는 폴더 체인 때문에 순수 고아가 거의 없다.
     그래서 고정 임계 대신 분위수를 쓴다 — 어떤 폴더를 넣어도 기준이 무너지지 않는다. */
  const degs = nodes.map(n => n.deg).sort((a, b) => a - b);
  const cut = degs[Math.floor(degs.length * 0.28)];
  const loose = [], rich = [];
  nodes.forEach((n, i) => (n.deg <= cut ? loose : rich).push(i));

  // 2) 허브는 '이음이 넉넉한 쪽'에서만 고른다
  const order = rich.slice().sort((a, b) => nodes[b].deg - nodes[a].deg || a - b);
  const H = Math.max(6, Math.min(120, Math.round(Math.sqrt(rich.length) * 2.0)));
  const isHub = new Uint8Array(N), blocked = new Uint8Array(N), hubs = [];
  loose.forEach(i => { blocked[i] = 1; });
  for (const i of order) {
    if (hubs.length >= H) break;
    if (blocked[i]) continue;
    isHub[i] = 1; hubs.push(i); blocked[i] = 1;
    for (const j of adj[i]) blocked[j] = 1;
  }
  for (const i of order) { if (hubs.length >= H) break; if (!isHub[i]) { isHub[i] = 1; hubs.push(i); } }
  const hi = new Map(hubs.map((x, k) => [x, k]));

  const parent = new Int32Array(N).fill(-1);
  const members = hubs.map(() => []);
  const looseSet = new Set(loose);
  nodes.forEach((n, i) => {
    if (isHub[i] || looseSet.has(i)) { parent[i] = isHub[i] ? i : -1; return; }
    let best = -1, sc = -1;
    for (const j of adj[i]) if (isHub[j] && nodes[j].deg > sc) { sc = nodes[j].deg; best = j; }
    if (best < 0) for (const x of hubs) if (nodes[x].cluster === n.cluster) { best = x; break; }
    if (best < 0) best = hubs[i % hubs.length];
    parent[i] = best; members[hi.get(best)].push(i);
  });

  /* 3) 중앙 격자 — 관계가 빈약한 것들. 같은 폴더끼리 최대 3개씩 짧은 사슬로 묶어 줄 세운다.
        (배치로 관계를 지어내지 않는다. 그냥 정렬한다 — 이게 원본이 중앙에서 한 일이다) */
  const byFolder = new Map();
  loose.forEach(i => {
    const f = nodes[i].folder;
    if (!byFolder.has(f)) byFolder.set(f, []);
    byFolder.get(f).push(i);
  });
  const chains = [];
  for (const list of byFolder.values())
    for (let i = 0; i < list.length; i += 3) chains.push(list.slice(i, i + 3));

  const cells = chains.length;
  const cols = Math.max(1, Math.ceil(Math.sqrt(cells * 2.0)));
  const rows = Math.max(1, Math.ceil(cells / cols));
  const cellW = 42, cellH = 21, dx = 12;
  const gW = cols * cellW, gH = rows * cellH;
  const chainOf = new Int32Array(N).fill(-1);
  chains.forEach((ch, idx) => {
    const cx0 = -gW / 2 + (idx % cols) * cellW + cellW * 0.16;
    const cy0 = -gH / 2 + Math.floor(idx / cols) * cellH + cellH / 2;
    ch.forEach((id, j) => {
      nodes[id].x = cx0 + dx * j;
      nodes[id].y = cy0 + ((j % 2) ? 2.6 : -2.6);
      chainOf[id] = idx;
    });
  });

  const bigK = hubs.map((_, k) => k), smallK = [];

  // 4) 바깥 고리 — 중앙 격자를 피해 스파이럴 패킹(안쪽 반지름부터 시작하면 도넛이 된다)
  const rad = hubs.map((_, k) => 8 + 9.5 * Math.sqrt(members[k].length + 1));
  const R0 = cells ? Math.hypot(gW, gH) / 2 + 34 : 0;
  const ord = bigK.slice().sort((a, b) => rad[b] - rad[a]);
  const px = new Float64Array(hubs.length), py = new Float64Array(hubs.length);
  const placed = [];
  const ringStart = Math.max(1, Math.round(R0 / 5));
  for (const k of ord) {
    let done = false;
    for (let ring = ringStart; ring < ringStart + 1200 && !done; ring++) {
      const R = ring * 5, steps = Math.max(12, Math.round(R * 0.9));
      for (let s = 0; s < steps; s++) {
        const a = (s / steps) * 6.2832 + ring * 0.55;
        const x = Math.cos(a) * R, y = Math.sin(a) * R;
        let ok = true;
        for (const q of placed) {
          const gap = rad[k] + rad[q] + 2;
          if ((x - px[q]) * (x - px[q]) + (y - py[q]) * (y - py[q]) < gap * gap) { ok = false; break; }
        }
        if (ok) { px[k] = x; py[k] = y; placed.push(k); done = true; break; }
      }
    }
    if (!done) { px[k] = R0 + rad[k]; py[k] = 0; placed.push(k); }
  }

  // 5) 민들레 갓 — 잎을 두 겹 고리로
  bigK.forEach(k => {
    const hub = hubs[k];
    nodes[hub].x = px[k]; nodes[hub].y = py[k];
    const m = members[k], cnt = m.length || 1;
    m.forEach((id, j) => {
      const ring = j % 2, idx2 = (j - ring) / 2;
      const per = Math.max(1, Math.ceil(cnt / 2));
      const a = (idx2 / per) * 6.2832 + k * 0.61 + ring * (3.1416 / per);
      const r = rad[k] * (ring ? 0.97 : 0.62);
      nodes[id].x = px[k] + Math.cos(a) * r;
      nodes[id].y = py[k] + Math.sin(a) * r;
    });
  });

  // 6) 월드에 등방으로 맞춘다 (민들레가 타원으로 눌리면 안 된다)
  const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const P = 0.045;
  const sc2 = Math.min((w * (1 - 2 * P)) / ((x1 - x0) || 1), (h * (1 - 2 * P)) / ((y1 - y0) || 1));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  nodes.forEach(n => { n.x = w / 2 + (n.x - cx) * sc2; n.y = h / 2 + (n.y - cy) * sc2; });

  const inGrid = new Uint8Array(N);
  loose.forEach(i => { inGrid[i] = 1; });
  return { hubs, parent, isHub, inGrid, chains, chainOf, members,
           counts: { hubs: hubs.length, ring: rich.length, grid: loose.length, cut } };
}

/* ───────── 5. 컨텍스트 팩 ───────── */
function contextPack(km, setLabel, limit) {
  const T = (global.COPY && global.COPY.pack) || {};
  const N = km.nodes, lim = limit || 20;
  const hubs = N.slice().sort((a, b) => b.deg - a.deg).slice(0, lim);
  const dt = t => new Date(t).toISOString().slice(0, 10);
  const L = [];
  L.push('# ' + (T.title || 'Context Pack') + ' — ' + setLabel);
  L.push('');
  L.push('> ' + (T.lead || ''));
  L.push('');
  L.push('## ' + (T.hOverview || ''));
  L.push('- ' + km.stats.files + ' · ' + N.length + ' · ' + km.edges.length + ' · ' + km.clusters.length +
         '  (파일 · 노드 · 이음 · 무리)');
  L.push('- ' + dt(km.stats.t0) + ' ~ ' + dt(km.stats.t1));
  L.push('- ' + (T.rules || ''));
  L.push('');
  L.push('## ' + (T.hStructure || ''));
  km.clusters.forEach(c => {
    const top = c.members.map(i => N[i]).sort((a, b) => b.deg - a.deg).slice(0, 5);
    L.push('### ' + c.label + ' (' + c.count + ')');
    L.push((T.rep || '') + ': ' + top.map(n => n.label).join(' · '));
  });
  L.push('');
  L.push('## ' + (T.hHubs || '') + ' (' + lim + ')');
  hubs.forEach((n, i) => L.push((i + 1) + '. **' + n.label + '** — ' + n.path + ' (' + n.deg + ', ' + dt(n.ts) + ')'));
  L.push('');
  L.push('## ' + (T.hTime || ''));
  const byMonth = new Map();
  N.forEach(n => { const k = new Date(n.ts).toISOString().slice(0, 7); byMonth.set(k, (byMonth.get(k) || 0) + 1); });
  [...byMonth.entries()].sort().forEach(([m, c]) => L.push('- ' + m + ' : ' + c));
  L.push('');
  L.push('---');
  L.push('_' + (T.foot ? T.foot(lim) : '') + '_');
  return L.join('\n');
}

/* ───────── 6. 파이프라인 (단계별 콜백 = 점진 렌더) ───────── */
function buildProgressive(files, w, h, onStage, stopAfter) {
  const nodes = buildNodes(files);
  const km = { version: 'km1', nodes, edges: [], clusters: [], stats: {} };
  const ts = nodes.map(n => n.ts);
  km.stats = { files: files.length, t0: Math.min(...ts), t1: Math.max(...ts) };

  /* 라벨이 아니라 '키'를 넘긴다 — 화면에 나가는 말은 js/copy.js 한 곳에만 있다 */
  const steps = [
    ['fs', () => { km.edges.push(...edgesFs(nodes)); }],
    ['link', () => { km.edges.push(...edgesLink(nodes)); }],
    ['time', () => { km.edges.push(...edgesTime(nodes)); }],
    ['sim', () => {
      const { vecs } = buildTfIdf(nodes);
      km.vecs = vecs;
      km.edges.push(...edgesSim(nodes, vecs));
    }],
    ['cluster', () => {
      km.clusters = cluster(nodes, km.edges);
      const deg = new Array(nodes.length).fill(0);
      km.edges.forEach(e => { deg[e.s]++; deg[e.t]++; });
      nodes.forEach((n, i) => { n.deg = deg[i]; });
    }],
  ];
  let i = 0;
  const stop = stopAfter == null ? steps.length : stopAfter;   // 검수용 단계 정지 훅
  function next() {
    if (i >= Math.min(stop, steps.length)) { onStage(null, km, true); return; }
    const [label, fn] = steps[i++];
    onStage(label, km, false);
    setTimeout(() => { fn(); onStage(null, km, false, true); next(); }, 16);
  }
  next();
  return km;
}

global.KM = {
  KIND_META, classify, tokenize,
  buildNodes, edgesFs, edgesLink, edgesTime, buildTfIdf, edgesSim,
  cluster, Force, layoutPCA, layoutDag, layoutStrata, layoutDandelion, fitTo, fitFill,
  contextPack, buildProgressive,
};
})(window);
