/* KMAP app — 화면 배선 · 점진 렌더 · 필터 · 포스터 내보내기
 * 화면에 나가는 말은 전부 js/copy.js 에서 온다(이 파일에 한국어 문자열을 두지 않는다).
 */
(function () {
'use strict';

const $ = s => document.querySelector(s);
const C = window.COPY;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FREE_LIMIT = 200;
const TEXTY = /\.(md|markdown|txt|csv|tsv|json|js|ts|py|html|css|yml|yaml|log|rtf)$/i;
const q = new URLSearchParams(location.search);
const STAGE_LIMIT = q.get('stages') ? +q.get('stages') : undefined;

const S = {
  km: null, style: 'constellation', setLabel: '', setDesc: '',
  zoom: 1, panx: 0, pany: 0, sel: null, clusterOnly: null,
  kindOn: new Set(['doc', 'image', 'other']),
  ruleOn: new Set(['fs', 'link', 'time', 'sim']),
  growth: 1, live: null, building: false, truncated: 0,
  timeRange: null, focus: null, focusKey: '', playing: false, recording: false,
};

/* ═════════ 문구 주입 ═════════ */
function applyCopy() {
  document.title = C.docTitle;
  const d = document.querySelector('meta[name=description]');
  if (d) d.setAttribute('content', C.docDesc);
  document.querySelectorAll('[data-c]').forEach(el => { el.textContent = C[el.dataset.c]; });
  document.querySelectorAll('[data-c-title]').forEach(el => { el.title = C[el.dataset.cTitle]; });
  document.querySelectorAll('[data-c-aria]').forEach(el => { el.setAttribute('aria-label', C[el.dataset.cAria]); });
}
applyCopy();

/* ═════════ 히어로 ═════════ */
let hero = null;
function startHero(files) {
  const cv = $('#heroCanvas'), ctx = cv.getContext('2d');
  const km = { version: 'km1', nodes: KM.buildNodes(files.slice(0, 130)), edges: [], clusters: [], stats: {} };
  km.edges = KM.edgesFs(km.nodes).concat(KM.edgesLink(km.nodes));
  const deg = new Array(km.nodes.length).fill(0);
  km.edges.forEach(e => { deg[e.s]++; deg[e.t]++; });
  km.nodes.forEach((n, i) => { n.deg = deg[i]; });
  km.clusters = KM.cluster(km.nodes, km.edges);
  hero = km;
  const loop = t => {
    if (hero !== km || $('#landing').hidden) return;
    const r = fit(cv);
    const mode = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    KMR.draw(ctx, km, 'constellation', r, { t, zoom: 1.06, reduceMotion: REDUCE, hideLabels: true, mode });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
function fit(cv) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  cv.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}

/* ═════════ 예시 ═════════ */
let MANIFEST = [];
const EMOJI = { photos: '📸', notes: '📝', work: '💼' };
fetch('samples/_manifest.json?v=38').then(r => r.json()).then(m => {
  MANIFEST = m;
  const row = $('#sampleRow');
  m.forEach(s => {
    const b = document.createElement('button');
    b.className = 'sample-btn';
    b.innerHTML = '<span class="sample-emoji">' + (EMOJI[s.key] || '📁') + '</span>' +
      '<span class="sample-txt"><b></b><span></span></span>';
    b.querySelector('b').textContent = s.label;
    b.querySelector('.sample-txt span').textContent = C.sampleDesc[s.key] || s.desc;
    b.onclick = () => loadSample(s);
    row.appendChild(b);
  });
  const notes = m.find(x => x.key === 'notes') || m[0];
  fetch('samples/' + notes.file + '?v=38').then(r => r.json()).then(d => startHero(d.files));
}).catch(e => console.error('manifest', e));

function loadSample(s) {
  fetch('samples/' + s.file + '?v=38').then(r => r.json()).then(d => start(d.files, s.label, C.sampleDesc[s.key] || s.desc));
}

/* ═════════ 폴더 투입 ═════════ */
const dz = $('#dropzone');
dz.onclick = () => $('#folderInput').click();
dz.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dz.click(); } };
$('#folderInput').onchange = e => readFileList([...e.target.files]);
['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('over'); }));
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => e.preventDefault());
dz.addEventListener('drop', e => {
  const entries = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (entries.length) readEntries(entries);
  else readFileList([...e.dataTransfer.files]);
});

async function readEntries(entries) {
  const out = [];
  async function walk(entry, prefix) {
    if (out.length > FREE_LIMIT * 6) return;
    if (entry.isFile) {
      await new Promise(res => entry.file(f => { f._rel = prefix + entry.name; out.push(f); res(); }, res));
    } else if (entry.isDirectory) {
      const rd = entry.createReader();
      let batch;
      do {
        batch = await new Promise(res => rd.readEntries(res, () => res([])));
        for (const c2 of batch) await walk(c2, prefix + entry.name + '/');
      } while (batch.length);
    }
  }
  for (const e of entries) await walk(e, '');
  readFileList(out);
}

async function readFileList(fileObjs) {
  if (!fileObjs.length) return;
  const rootName = (fileObjs[0].webkitRelativePath || fileObjs[0]._rel || fileObjs[0].name).split('/')[0];
  const all = fileObjs.filter(f => !/(^|\/)\./.test(f.webkitRelativePath || f._rel || f.name));
  S.truncated = Math.max(0, all.length - FREE_LIMIT);
  const files = [];
  for (const f of all.slice(0, FREE_LIMIT)) {
    const path = f.webkitRelativePath || f._rel || f.name;
    let text = '';
    if (TEXTY.test(path) && f.size < 400_000) { try { text = await f.text(); } catch (_) {} }
    files.push({ path, mtime: f.lastModified || Date.now(), size: f.size, text: text || path.replace(/[\/_.-]/g, ' ') });
  }
  start(files, rootName, files.length + ' / ' + all.length);
}

/* ═════════ 시작 = 점진 렌더 ═════════ */
function start(files, label, desc) {
  hero = null;
  $('#landing').hidden = true;
  $('#app').hidden = false;
  S.setLabel = label; S.setDesc = desc;
  $('#setLabel').textContent = label;
  $('#setDesc').textContent = desc || '';
  S.zoom = 1; S.panx = 0; S.pany = 0; S.sel = null; S.clusterOnly = null;
  S.kindOn = new Set(['doc', 'image', 'other']);
  S.ruleOn = new Set(['fs', 'link', 'time', 'sim']);
  S.style = 'constellation'; S.building = true; S.growth = 1;
  S.km = null; S.live = null;
  applySurface();
    $('#progress').hidden = false;
  if (S.truncated) toast(C.toastTrunc(FREE_LIMIT, S.truncated), 4200);

  /* 콜백이 동기로 먼저 온다 — 첫 호출에서 상태를 세운다 */
  KM.buildProgressive(files, 1000, 620, (stageKey, km, done, refreshed) => {
    if (!S.km) {
      S.km = km;
      S.live = new KM.Force(km.nodes, km.edges, 1000, 620);
      buildFilters(); buildRatios(); startLoop();
    }
    if (stageKey) $('#progressText').textContent = C.stage[stageKey] || '';
    if (refreshed) { km._terrain = null; km.layouts = {}; S.live.alpha = Math.max(S.live.alpha, 0.55); }
    if (done) {
      S.building = false;
      $('#progress').hidden = true;
      buildPanel(); buildStrip(); buildAsks(); buildBrush();
    }
  }, STAGE_LIMIT);
}

/* 시뮬레이션 좌표를 지금 화면비의 월드에 맞춰 쓴다 — 발산해도 프레임이 깨지지 않는다 */
function syncLive(rect) {
  const km = S.km;
  if (!km) return;
  const WH = KMR.worldFor(rect);
  const entry = KMR.ensure(km, 'constellation', WH, true);
  const buf = entry.buf;
  const qt = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
  const xs = km.nodes.map(n => n.x).sort((a, b) => a - b);
  const ys = km.nodes.map(n => n.y).sort((a, b) => a - b);
  const x0 = qt(xs, 0.03), x1 = qt(xs, 0.97), y0 = qt(ys, 0.03), y1 = qt(ys, 0.97);
  const P = 0.08;
  const s = Math.min((WH.W * (1 - 2 * P)) / ((x1 - x0) || 1), (WH.H * (1 - 2 * P)) / ((y1 - y0) || 1));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const mx = WH.W * 0.02, my = WH.H * 0.02;
  km.nodes.forEach((n, i) => {
    buf[i * 2] = Math.max(mx, Math.min(WH.W - mx, WH.W / 2 + (n.x - cx) * s));
    buf[i * 2 + 1] = Math.max(my, Math.min(WH.H - my, WH.H / 2 + (n.y - cy) * s));
  });
}

/* 크롬이 가리는 자리 — 라벨은 이 사각형들을 피해 앉는다.
   v33에서 크롬을 캔버스 위로 띄우면서 질문 알약이 노드 라벨을 덮었다.
   알약을 옮기는 대신 **라벨이 비켜서게** 한다(그림이 주인공이라는 원칙 유지).
   매 프레임 재는 건 낭비라 200ms 스로틀 + 레이아웃이 바뀌는 사건에서 무효화. */
const CHROME_SEL = ['#asks', '#answer', '.hud', '.rail', '.drawer', '#brush', '#strip', '#progress'];
let avoidCache = null, avoidAt = -1e9;
function invalidateAvoid() { avoidAt = -1e9; }
function chromeAvoid(now) {
  if (avoidCache && now - avoidAt < 200) return avoidCache;
  const cv = $('#graph');
  if (!cv) return [];
  const cr = cv.getBoundingClientRect(), pad = 6, out = [];
  CHROME_SEL.forEach(sel => {
    const el = $(sel);
    if (!el || el.hidden || el.offsetParent === null) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    out.push([r.left - cr.left - pad, r.top - cr.top - pad,
              r.right - cr.left + pad, r.bottom - cr.top + pad]);
  });
  avoidCache = out; avoidAt = now;
  return out;
}

let looping = false, growT = 0;
function startLoop() { if (!looping) { looping = true; requestAnimationFrame(loop); } }

function loop(t) {
  requestAnimationFrame(loop);
  if ($('#app').hidden || !S.km) return;
  const cv = $('#graph'), ctx = cv.getContext('2d'), r = fit(cv);
  const st = KMR.byKey(S.style);
  if (st.layout === 'force') {
    if (S.live && S.live.alpha > 0.006) S.live.step();
    syncLive(r);
  }
  if (S.style === 'mycelium' && !REDUCE && growT) {
    S.growth = Math.min(1, (performance.now() - growT) / 1500);
    if (S.growth >= 1) growT = 0;
  }
  if (S.playing) tickPlay();
  KMR.draw(ctx, S.km, S.style, r, {
    t: t || 0, zoom: S.zoom, panx: S.panx, pany: S.pany, live: true,
    kindOn: S.kindOn, ruleOn: S.ruleOn, clusterOnly: S.clusterOnly,
    timeRange: S.timeRange, focus: S.focus, focusKey: S.focusKey,
    growth: S.growth, reduceMotion: REDUCE, avoid: chromeAvoid(t || 0),
  });
  if (S.sel) drawSel(ctx, r);
}
function drawSel(ctx, r) {
  const WH = KMR.worldFor(r);
  const entry = S.km.layouts[KMR.lkey(KMR.byKey(S.style).layout, WH)];
  if (!entry) return;
  const v = KMR.makeView(r, S, WH), L = entry.buf;
  ctx.save();
  ctx.strokeStyle = KMR.byKey(S.style).mode === 'light' ? '#0b0b0b' : '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(v.X(L[S.sel.id * 2]), v.Y(L[S.sel.id * 2 + 1]), 13, 0, 6.2832); ctx.stroke();
  ctx.restore();
}

/* ═════════ 필터 · 범례 · 통계 ═════════ */
function buildFilters() {
  const mode = KMR.byKey(S.style).mode;
  const kf = $('#kindFilter'); kf.innerHTML = '';
  Object.keys(KM.KIND_META).forEach(k => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.setAttribute('aria-pressed', String(S.kindOn.has(k)));
    b.innerHTML = '<span class="swatch circle" style="background:' + KMR.PAL[mode][k] + '"></span>';
    b.appendChild(document.createTextNode(C.kind[k]));
    b.onclick = () => {
      S.kindOn.has(k) ? S.kindOn.delete(k) : S.kindOn.add(k);
      b.setAttribute('aria-pressed', String(S.kindOn.has(k)));
      S.km._terrain = null; buildPanel();
    };
    kf.appendChild(b);
  });
  const rf = $('#ruleFilter'); rf.innerHTML = '';
  Object.keys(C.rule).forEach(k => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.setAttribute('aria-pressed', String(S.ruleOn.has(k)));
    b.textContent = C.rule[k];
    b.onclick = () => {
      S.ruleOn.has(k) ? S.ruleOn.delete(k) : S.ruleOn.add(k);
      b.setAttribute('aria-pressed', String(S.ruleOn.has(k)));
    };
    rf.appendChild(b);
  });
}
function nodeVisible(n) {
  return S.kindOn.has(n.kind)
    && (S.clusterOnly == null || n.cluster === S.clusterOnly)
    && (!S.timeRange || (n.ts >= S.timeRange[0] && n.ts <= S.timeRange[1]))
    && (!S.focus || S.focus(n));
}
function visibleCounts() {
  const km = S.km;
  const nodes = km.nodes.filter(nodeVisible);
  const edges = km.edges.filter(e => S.ruleOn.has(e.rule) && nodeVisible(km.nodes[e.s]) && nodeVisible(km.nodes[e.t]));
  return { nodes: nodes.length, edges: edges.length };
}

/* ═════════ 질문 버튼 ═════════ */
function buildAsks() {
  const row = $('#asks'); row.innerHTML = '';
  [['hub', askHub], ['orphan', askOrphan], ['busy', askBusy], ['all', askAll]].forEach(([k, fn]) => {
    const b = document.createElement('button');
    b.className = 'ask' + (k === 'all' ? ' plain' : '');
    b.dataset.a = k;
    b.textContent = C.ask[k];
    b.onclick = () => { fn(); markAsk(k); };
    row.appendChild(b);
  });
  row.appendChild($('#answer'));      // 답은 질문 줄 아래에 붙인다(겹침 방지)
}
function markAsk(k) {
  [...$('#asks').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.a === k)));
}
function say(msg) {
  const el = $('#answer');
  if (!msg) { el.hidden = true; return; }
  el.textContent = msg; el.hidden = false;
}
function askAll() {
  S.focus = null; S.focusKey = ''; S.timeRange = null; S.clusterOnly = null;
  S.km._terrain = null; syncBrush(); buildPanel(); say('');
}
function askHub() {
  const top = S.km.nodes.slice().sort((a, b) => b.deg - a.deg);
  const cut = top[Math.min(top.length - 1, 9)].deg;
  S.focus = (top.filter(n => n.deg >= cut).length < S.km.nodes.length) ? (n => n.deg >= cut) : null;
  S.focusKey = 'hub';
  S.timeRange = null; S.clusterOnly = null;
  setStyle('constellation');
  say(C.answer.hub(top.slice(0, 3).map(n => n.label.length > 18 ? n.label.slice(0, 17) + '…' : n.label).join(' · '), top.filter(n => n.deg >= cut).length));
}
function askOrphan() {
  const orphans = S.km.nodes.filter(n => n.deg <= 1);
  /* 해당이 없으면 화면을 비우지 않는다 — 빈 캔버스는 답이 아니라 고장처럼 보인다 */
  S.focus = orphans.length ? (n => n.deg <= 1) : null;
  S.focusKey = orphans.length ? 'orphan' : '';
  S.timeRange = null; S.clusterOnly = null;
  setStyle('constellation');
  say(C.answer.orphan(orphans.length));
}
function askBusy() {
  const by = new Map();
  S.km.nodes.forEach(n => {
    const k = new Date(n.ts).toISOString().slice(0, 7);
    by.set(k, (by.get(k) || 0) + 1);
  });
  let best = '', bv = 0;
  for (const [m, c] of by) if (c > bv) { bv = c; best = m; }
  const t0 = Date.parse(best + '-01T00:00:00Z');
  const t1 = new Date(new Date(t0).setUTCMonth(new Date(t0).getUTCMonth() + 1)).getTime();
  S.focus = null; S.focusKey = 'busy'; S.timeRange = [t0, t1]; S.clusterOnly = null;
  setStyle('strata'); syncBrush();
  say(C.answer.busy(best, bv));
}
function buildPanel() {
  const km = S.km; if (!km) return;
  const vc = visibleCounts();
  $('#stats').innerHTML = [
    [C.statFiles, km.stats.files], [C.statNodes, vc.nodes],
    [C.statEdges, vc.edges], [C.statClusters, km.clusters.length],
  ].map(([k, v]) => '<div class="stat"><div class="k">' + k + '</div><div class="v">' + v.toLocaleString() + '</div></div>').join('');

  const mode = KMR.byKey(S.style).mode;
  const shapes = {};
  km.nodes.forEach(n => { (shapes[n.kind] = shapes[n.kind] || new Set()).add(n.shape); });
  $('#legend').innerHTML = Object.keys(KM.KIND_META).map(k => {
    const col = KMR.PAL[mode][k], n = km.nodes.filter(x => x.kind === k).length;
    const sh = [...(shapes[k] || ['circle'])].slice(0, 3)
      .map(s => '<span class="mark ' + s + '" style="' + (s === 'tri' ? 'border-bottom-color:' : 'background:') + col + '"></span>').join('');
    return '<div class="legend-row">' + sh + C.kind[k] + '<span class="n">' + n + '</span></div>';
  }).join('');

  const SHOWN = 12, head = km.clusters.slice(0, SHOWN);
  $('#clusterList').innerHTML = head.map((c, i) => {
    const step = KMR.SEQ[Math.min(KMR.SEQ.length - 1, 1 + Math.floor(i * (KMR.SEQ.length - 1) / Math.max(1, head.length)))];
    return '<li data-c2="' + c.id + '" class="' + (S.clusterOnly === c.id ? 'on' : '') + '">' +
      '<span class="dot" style="background:' + step + '"></span>' + c.label + '<span class="n">' + c.count + '</span></li>';
  }).join('') + (km.clusters.length > SHOWN ? '<li class="more">' + C.more(km.clusters.length - SHOWN) + '</li>' : '');
  [...$('#clusterList').children].forEach(li => {
    if (li.dataset.c2 == null) return;
    li.onclick = () => {
      const id = +li.dataset.c2;
      S.clusterOnly = S.clusterOnly === id ? null : id;
      S.km._terrain = null; buildPanel();
    };
  });
}

/* ═════════ 스타일 스트립 ═════════ */
function buildStrip() {
  const strip = $('#strip'); strip.innerHTML = '';
  KMR.STYLES.forEach(st => {
    const t = C.style[st.key];
    const b = document.createElement('button');
    b.className = 'style-btn';
    b.setAttribute('aria-pressed', String(st.key === S.style));
    const c2 = document.createElement('canvas');
    const dpr = Math.min(2, devicePixelRatio || 1);
    c2.width = 118 * dpr; c2.height = 52 * dpr;
    b.appendChild(c2);
    const lab = document.createElement('span');
    lab.className = 'lab';
    const bd = document.createElement('b'); bd.textContent = t.label;
    const sm = document.createElement('small'); sm.textContent = t.sub;
    lab.appendChild(bd); lab.appendChild(sm); b.appendChild(lab);
    b.onclick = () => setStyle(st.key);
    strip.appendChild(b);
    setTimeout(() => {
      const cx = c2.getContext('2d');
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      KMR.draw(cx, S.km, st.key, { w: 118, h: 52 }, { t: 0, zoom: 1, reduceMotion: true, growth: 1, hideLabels: true });
    }, 0);
  });
}
/* 캔버스 위에 뜬 크롬은 문서 테마가 아니라 **그림의 표면**을 따른다.
   (라이트 테마 × 성좌 = 검은 하늘 위 검은 글씨 였던 v33 결함의 근원) */
function applySurface() {
  const st = KMR.byKey(S.style);
  const stage = $('.stage');
  if (stage) stage.setAttribute('data-surface', st.mode === 'light' ? 'light' : 'dark');
}

function setStyle(key) {
  S.style = key; S.sel = null;   S.growth = key === 'mycelium' ? 0 : 1;
  applySurface();
  growT = key === 'mycelium' ? performance.now() : 0;
  S.km._terrain = null;
  [...$('#strip').children].forEach((b, i) => b.setAttribute('aria-pressed', String(KMR.STYLES[i].key === key)));
  buildFilters(); buildPanel();
}

/* ═════════ 시간 브러시 ═════════
   지층을 스타일 하나에 가두지 않고, 모든 스타일에 시간 창을 건다. */
const PLAY_MS = 6000;
function buildBrush() {
  $('#brush').hidden = false;
  $('#btnAllTime').textContent = C.brush.all;
  const cvB = $('#brushCv'), track = $('#brushTrack');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = track.clientWidth || 300, h = 26;
  cvB.width = w * dpr; cvB.height = h * dpr;
  cvB.style.width = w + 'px'; cvB.style.height = h + 'px';
  const c2 = cvB.getContext('2d');
  c2.setTransform(dpr, 0, 0, dpr, 0, 0);
  c2.clearRect(0, 0, w, h);

  const { t0, t1 } = S.km.stats, B = 64;
  const bins = new Array(B).fill(0);
  S.km.nodes.forEach(n => {
    const i = Math.min(B - 1, Math.max(0, Math.floor(((n.ts - t0) / ((t1 - t0) || 1)) * B)));
    bins[i]++;
  });
  const mx = Math.max(1, ...bins), bw = w / B;
  c2.fillStyle = 'rgba(255,255,255,.22)';
  bins.forEach((v, i) => {
    const bh = Math.max(1, (v / mx) * (h - 4));
    c2.fillRect(i * bw + .5, h - bh, Math.max(1, bw - 1), bh);
  });

  let dragS = null;
  const pos = e => {
    const r = track.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };
  track.onpointerdown = e => {
    dragS = { a: pos(e), moved: 0 };
    try { track.setPointerCapture(e.pointerId); } catch (_) {}
  };
  track.onpointermove = e => {
    if (!dragS) return;
    dragS.moved++;
    const b = pos(e), lo = Math.min(dragS.a, b), hi = Math.max(dragS.a, b);
    setRange(t0 + (t1 - t0) * lo, t0 + (t1 - t0) * hi);
  };
  track.onpointerup = () => {
    if (dragS && dragS.moved < 2) askAll();
    dragS = null;
  };
  syncBrush();
}
function setRange(a, b) {
  S.timeRange = (b - a) < (S.km.stats.t1 - S.km.stats.t0) * 0.002 ? null : [a, b];
  S.km._terrain = null;
  syncBrush(); buildPanel();
}
function syncBrush() {
  if (!S.km) return;
  const { t0, t1 } = S.km.stats, span = (t1 - t0) || 1;
  const r = S.timeRange || [t0, t1];
  const sel = $('#brushSel');
  sel.style.left = (((r[0] - t0) / span) * 100) + '%';
  sel.style.width = (((r[1] - r[0]) / span) * 100) + '%';
  sel.classList.toggle('full', !S.timeRange);
  const d = t => new Date(t).toISOString().slice(0, 7);
  $('#brushL').textContent = d(r[0]);
  $('#brushR').textContent = d(r[1]);
  $('#btnAllTime').setAttribute('aria-pressed', String(!S.timeRange));
}

/* 재생 — 지도가 시간순으로 자란다 */
let playStart = 0;
function tickPlay() {
  const { t0, t1 } = S.km.stats;
  const p = Math.min(1, (performance.now() - playStart) / PLAY_MS);
  S.timeRange = [t0, t0 + (t1 - t0) * p];
  S.km._terrain = null;
  syncBrush();
  if (p >= 1) stopPlay();
}
function startPlay() {
  if (S.playing) { stopPlay(); return; }
  S.playing = true; playStart = performance.now();
  $('#btnPlay').textContent = '■';
  $('#btnPlay').setAttribute('aria-pressed', 'true');
}
function stopPlay() {
  S.playing = false;
  $('#btnPlay').textContent = '▶';
  $('#btnPlay').setAttribute('aria-pressed', 'false');
  if (S.recording) stopRec();
  setTimeout(() => { if (!S.playing) { S.timeRange = null; syncBrush(); buildPanel(); } }, 700);
}
$('#btnPlay').onclick = startPlay;

/* 영상 저장 — 캔버스 스트림을 그대로 녹화. 지원 여부는 브라우저마다 다르다. */
let rec = null, recChunks = [];
$('#btnRec').onclick = () => {
  if (S.recording) { stopRec(); return; }
  const canv = $('#graph');
  if (!canv.captureStream || typeof MediaRecorder === 'undefined') { toast(C.toastRecFail, 3200); return; }
  let mime = '';
  for (const m of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { mime = m; break; }
  }
  try {
    rec = new MediaRecorder(canv.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 6e6 } : undefined);
  } catch (_) { toast(C.toastRecFail, 3200); return; }
  recChunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
  rec.onstop = () => {
    const blob = new Blob(recChunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    download(url, 'kmap_' + S.style + '.webm');
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(C.toastRecDone);
  };
  rec.start();
  S.recording = true;
  $('#btnRec').classList.add('on');
  $('#btnRec').setAttribute('aria-pressed', 'true');
  toast(C.toastRecOn, 3000);
  S.timeRange = [S.km.stats.t0, S.km.stats.t0];
  startPlay();
};
function stopRec() {
  if (rec && rec.state !== 'inactive') rec.stop();
  S.recording = false;
  $('#btnRec').classList.remove('on');
  $('#btnRec').setAttribute('aria-pressed', 'false');
}
$('#btnAllTime').onclick = askAll;

/* ═════════ 레일과 서랍 ═════════ */
let openTab = null;
function setTab(tab) {
  openTab = (openTab === tab) ? null : tab;
  $('#drawer').hidden = !openTab;
  $('.stage').setAttribute('data-drawer', openTab ? 'on' : 'off');
  invalidateAvoid();
  [...$('#rail').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === openTab)));
  document.querySelectorAll('.dsec').forEach(sec => { sec.hidden = sec.dataset.sec !== openTab; });
}
[...$('#rail').children].forEach(b => { b.onclick = () => setTab(b.dataset.tab); });
$('#drawerX').onclick = () => setTab(openTab);

/* ═════════ 조작 ═════════ */
const cv = $('#graph');
let drag = null;
cv.addEventListener('pointerdown', e => {
  drag = { x: e.clientX, y: e.clientY, px: S.panx, py: S.pany, moved: 0 };
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
});
cv.addEventListener('pointermove', e => {
  if (!drag) return;
  drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
  S.panx = drag.px + (e.clientX - drag.x);
  S.pany = drag.py + (e.clientY - drag.y);
  if (S.style === 'terrain') S.km._terrain = null;
});
cv.addEventListener('pointerup', e => {
  if (drag && drag.moved < 4 && S.km) {
    const r = cv.getBoundingClientRect();
    select(KMR.pick(S.km, S.style, { w: r.width, h: r.height }, S, e.clientX - r.left, e.clientY - r.top));
  }
  drag = null;
});
cv.addEventListener('wheel', e => {
  e.preventDefault();
  S.zoom = Math.max(0.4, Math.min(6, S.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
  if (S.style === 'terrain') S.km._terrain = null;
}, { passive: false });

/* 핀치 줌 — 폰에서 휠이 없다 */
let pinch = null;
cv.addEventListener('touchstart', e => {
  if (e.touches.length === 2) {
    drag = null;
    pinch = { d: touchDist(e), z: S.zoom };
  }
}, { passive: true });
cv.addEventListener('touchmove', e => {
  if (pinch && e.touches.length === 2) {
    e.preventDefault();
    S.zoom = Math.max(0.4, Math.min(6, pinch.z * (touchDist(e) / (pinch.d || 1))));
    if (S.style === 'terrain') S.km._terrain = null;
  }
}, { passive: false });
cv.addEventListener('touchend', () => { pinch = null; }, { passive: true });
function touchDist(e) {
  const a = e.touches[0], b = e.touches[1];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function select(n) {
  S.sel = n;
  if (!n) { $('#selBody').innerHTML = '<p class="note">' + C.selEmpty + '</p>'; return; }
  if (openTab !== 'sel') setTab('sel');
  const nb = S.km.edges.filter(e => e.s === n.id || e.t === n.id)
    .sort((a, b) => b.w - a.w).slice(0, 6)
    .map(e => '· ' + S.km.nodes[e.s === n.id ? e.t : e.s].label + ' <span class="dim">(' + C.rule[e.rule] + ')</span>');
  $('#selBody').innerHTML =
    '<div class="t"></div><dl>' +
    '<dt>' + C.selPath + '</dt><dd class="p"></dd>' +
    '<dt>' + C.selKind + '</dt><dd>' + C.kind[n.kind] + ' · ' + (n.ext || '—') + '</dd>' +
    '<dt>' + C.selTime + '</dt><dd>' + new Date(n.ts).toLocaleString() + '</dd>' +
    '<dt>' + C.selDeg + '</dt><dd>' + n.deg + '</dd>' +
    '<dt>' + C.selCluster + '</dt><dd>' + (S.km.clusters[n.cluster] ? S.km.clusters[n.cluster].label : '—') + '</dd></dl>' +
    '<p class="note">' + nb.join('<br>') + '</p>';
  $('#selBody .t').textContent = n.label;
  $('#selBody .p').textContent = n.path;
}

/* ═════════ 포스터 내보내기 ═════════ */
function buildRatios() {
  const row = $('#ratios'); row.innerHTML = '';
  KMR.POSTERS.forEach(p => {
    const b = document.createElement('button');
    b.className = 'ratio';
    const box = document.createElement('span');
    box.className = 'ratio-box';
    const rw = 14, rh = Math.round(rw * p.h / p.w);
    box.style.width = (p.h > p.w ? Math.round(rh * p.w / p.h) : rw) + 'px';
    box.style.height = (p.h > p.w ? rh : Math.round(rw * p.h / p.w)) + 'px';
    b.appendChild(box);
    b.appendChild(document.createTextNode(C.poster[p.key]));
    b.onclick = () => savePoster(p.key);
    row.appendChild(b);
  });
}
function savePoster(presetKey) {
  const km = S.km, mode = KMR.byKey(S.style).mode;
  const vc = visibleCounts();
  const legend = Object.keys(KM.KIND_META)
    .filter(k => S.kindOn.has(k) && km.nodes.some(n => n.kind === k))
    .map(k => ({ label: C.kind[k], n: km.nodes.filter(n => n.kind === k).length, color: KMR.PAL[mode][k], shape: 'circle' }));
  const out = KMR.poster(km, S.style, presetKey, {
    title: S.setLabel,
    caption: C.poster.caption(vc.nodes, vc.edges, km.clusters.length),
    legend, kindOn: S.kindOn, ruleOn: S.ruleOn, clusterOnly: S.clusterOnly,
    timeRange: S.timeRange, focus: S.focus, focusKey: S.focusKey,
  });
  download(out.toDataURL('image/png'), 'kmap_' + S.style + '_' + presetKey + '.png');
  toast(C.toastPoster(C.poster[presetKey]));
}
$('#btnPack').onclick = () => {
  download('data:text/markdown;charset=utf-8,' + encodeURIComponent(KM.contextPack(S.km, S.setLabel, 20)), 'kmap_context.md');
  toast(C.toastPack);
};
$('#btnPro').onclick = () => toast(C.toastPro, 3200);
function download(href, name) {
  const a = document.createElement('a');
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}

/* ═════════ 기타 ═════════ */
$('#btnBack').onclick = () => {
  setTab(openTab); $('#app').hidden = true; $('#landing').hidden = false;
  S.km = null; S.live = null;
  const notes = MANIFEST.find(x => x.key === 'notes') || MANIFEST[0];
  if (notes) fetch('samples/' + notes.file + '?v=38').then(r => r.json()).then(d => startHero(d.files));
};
$('#btnTheme').onclick = () => {
  const cur = document.documentElement.getAttribute('data-theme');
  document.documentElement.setAttribute('data-theme', cur === 'light' ? 'dark' : 'light');
  if (S.km) { buildPanel(); buildFilters(); }
};
let toastT = null;
function toast(msg, ms) {
  const el = $('#toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.hidden = true; }, ms || 2400);
}
addEventListener('resize', () => { if (S.km) S.km._terrain = null; invalidateAvoid(); });

/* 자동 실행 훅 — 헤드리스 검수용
   ?run=notes&style=terrain&t=6000&stages=N&theme=light&rules=link,sim&kinds=doc&cluster=0&poster=story */
if (q.get('theme')) document.documentElement.setAttribute('data-theme', q.get('theme'));
if (q.get('run')) {
  const wait = setInterval(() => {
    if (!MANIFEST.length) return;
    clearInterval(wait);
    loadSample(MANIFEST.find(x => x.key === q.get('run')) || MANIFEST[0]);
    setTimeout(() => {
      if (!S.km || S.building) return;
      if (q.get('rules')) S.ruleOn = new Set(q.get('rules').split(','));
      if (q.get('kinds')) S.kindOn = new Set(q.get('kinds').split(','));
      if (q.get('cluster')) S.clusterOnly = +q.get('cluster');
      if (q.get('style')) setStyle(q.get('style'));
      if (q.get('ask')) { ({hub:askHub,orphan:askOrphan,busy:askBusy,all:askAll}[q.get('ask')] || askAll)(); markAsk(q.get('ask')); }
      S.km._terrain = null;
      buildFilters(); buildPanel();
      if (q.get('poster')) {
        const out = document.createElement('div');
        out.id = 'posterPreview';
        out.appendChild(posterPreview(q.get('poster')));
        document.body.appendChild(out);
      }
    }, +(q.get('t') || 2500));
  }, 60);
}
/* 검수용 미리보기 — 실제 저장과 같은 캔버스를 화면에 띄운다 */
function posterPreview(presetKey) {
  const km = S.km, mode = KMR.byKey(S.style).mode, vc = visibleCounts();
  const legend = Object.keys(KM.KIND_META)
    .filter(k => S.kindOn.has(k) && km.nodes.some(n => n.kind === k))
    .map(k => ({ label: C.kind[k], n: km.nodes.filter(n => n.kind === k).length, color: KMR.PAL[mode][k], shape: 'circle' }));
  return KMR.poster(km, S.style, presetKey, {
    title: S.setLabel,
    caption: C.poster.caption(vc.nodes, vc.edges, km.clusters.length),
    legend, kindOn: S.kindOn, ruleOn: S.ruleOn, clusterOnly: S.clusterOnly,
    timeRange: S.timeRange, focus: S.focus, focusKey: S.focusKey,
  });
}
window.__KMAP = S;
})();
