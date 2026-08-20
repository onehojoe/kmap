/* KMAP render — 스타일 프리셋 5종 + 포스터 내보내기 (Canvas 2D, 의존성 0)
 *
 * ★좌표는 화면비에 맞춰 계산한다.
 *   월드 폭은 1000 고정, 높이는 그리는 영역의 비율을 따른다(레이아웃 캐시 키에 높이가 들어간다).
 *   그래서 같은 데이터가 가로 화면에서도, 9:16 포스터 안에서도 여백 없이 채워진다.
 *
 * 색 규약(검증됨): 카테고리 색은 3개가 상한. 그 이상은 형태로 구분한다.
 *   다크  #1a1a19 — #3987e5 / #d95926 / #199e70   (all-pairs PASS, CVD ΔE 9.4)
 *   라이트 #fcfcfb — #2a78d6 / #eb6834 / #1baf7a  (all-pairs PASS, CVD ΔE 9.2)
 * 무리(군집)는 색이 아니라 '자리'로 전한다.
 */
(function (global) {
'use strict';

const BASE_W = 1000;

const PAL = {
  dark:  { surface:'#1a1a19', plane:'#0d0d0d', card:'#151514', ink:'#ffffff', ink2:'#c3c2b7', muted:'#898781',
           doc:'#3987e5', image:'#d95926', other:'#199e70' },
  light: { surface:'#fcfcfb', plane:'#f9f9f7', card:'#ffffff', ink:'#0b0b0b', ink2:'#52514e', muted:'#898781',
           doc:'#2a78d6', image:'#eb6834', other:'#1baf7a' },
};
/* 시퀀셜 블루 100→700 : 연속량(밀도) 전용. 카테고리 색으로 쓰지 않는다. */
const SEQ = ['#cde2fb','#9ec5f4','#6da7ec','#3987e5','#256abf','#184f95','#0d366b'];

const STYLES = [
  { key:'constellation', layout:'force',  mode:'dark'  },
  { key:'terrain',       layout:'pca',    mode:'dark'  },
  { key:'mycelium',      layout:'force',  mode:'dark'  },
  { key:'circuit',       layout:'dag',    mode:'dark'  },
  { key:'strata',        layout:'strata', mode:'light' },
  { key:'dandelion',     layout:'dandelion', mode:'dark' },
];

/* 민들레 전용 다색 팔레트 (문서화된 8슬롯 순서).
 * ★색 상한 3 규약의 예외이고, 근거는 이것이다 —
 *   이 레이아웃에서 무리는 '위치'로 이미 완전히 분리된다(민들레 하나 = 무리 하나).
 *   따라서 색은 중복 부호화이지 유일 채널이 아니다. 인접쌍 기준으로 이 8슬롯은 검증을 통과한다.
 *   (all-pairs 기준으로는 통과하지 못하므로, 파일 '종류'는 이 스타일에서도 형태로 구분한다.) */
const HUE8 = ['#3987e5','#d95926','#199e70','#c98500','#d55181','#008300','#9085e9','#e66767'];
const byKey = k => STYLES.find(s => s.key === k) || STYLES[0];

/* 포스팅 규격 — 세로가 기본이다 */
const POSTERS = [
  { key:'story',  w:1080, h:1920, top:0.150, bot:0.150 },  // 스토리·릴스·쇼츠·틱톡
  { key:'feed',   w:1080, h:1350, top:0.150, bot:0.150 },  // 인스타 피드 최대 높이
  { key:'faces',  w:1080, h:1350, grid:true },             // ★다섯 얼굴 — 한 폴더를 5스타일로
  { key:'square', w:1080, h:1080, top:0.150, bot:0.155 },  // 정사각
  { key:'wide',   w:1920, h:1080, top:0.150, bot:0.150 },  // X · 블로그 · 썸네일
];

/* ───────── 월드(화면비) ───────── */
function worldFor(rect) {
  const h = Math.round((BASE_W * rect.h / rect.w) / 40) * 40;
  return { W: BASE_W, H: Math.max(320, Math.min(2400, h)) };
}
const lkey = (layout, WH) => layout + '@' + WH.H;

/* ───────── 레이아웃 캐시 ───────── */
function ensure(km, styleKey, WH, live) {
  const st = byKey(styleKey), key = lkey(st.layout, WH);
  km.layouts = km.layouts || {};
  if (km.layouts[key]) return km.layouts[key];

  const n = km.nodes;
  const entry = { buf: new Float32Array(n.length * 2), meta: {}, WH };
  km.layouts[key] = entry;

  // 화면 캔버스의 힘기반은 앱이 매 프레임 돌린다(점진 렌더의 실체). 여기서는 자리만 만든다.
  // 썸네일·포스터는 live가 아니므로 즉시 수렴시켜 채운다.
  if (st.layout === 'force' && live) return entry;

  const save = n.map(v => [v.x, v.y]);
  if (st.layout === 'force') {
    const f = new KM.Force(n, km.edges, WH.W, WH.H);
    for (let i = 0; i < 320 && f.step(); i++);
    fitClamped(n, WH);
  } else if (st.layout === 'pca') {
    if (km.vecs) KM.layoutPCA(n, km.vecs, WH.W, WH.H);
    else { const f = new KM.Force(n, km.edges, WH.W, WH.H); for (let i = 0; i < 220 && f.step(); i++); fitClamped(n, WH); }
  } else if (st.layout === 'dag') {
    entry.meta.layers = KM.layoutDag(n, WH.W, WH.H);
  } else if (st.layout === 'strata') {
    entry.meta.strata = KM.layoutStrata(n, km.clusters, WH.W, WH.H);
  } else if (st.layout === 'dandelion') {
    entry.meta.dan = KM.layoutDandelion(n, km.edges, km.clusters, WH.W, WH.H);
  }
  n.forEach((v, i) => { entry.buf[i * 2] = v.x; entry.buf[i * 2 + 1] = v.y; });
  n.forEach((v, i) => { v.x = save[i][0]; v.y = save[i][1]; });
  return entry;
}
/* 3~97 백분위로 맞추고 밖은 가장자리로 — 고립 노드 하나가 화면을 지배하지 못하게 */
function fitClamped(nodes, WH) {
  const q = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
  const xs = nodes.map(n => n.x).sort((a, b) => a - b);
  const ys = nodes.map(n => n.y).sort((a, b) => a - b);
  const x0 = q(xs, 0.03), x1 = q(xs, 0.97), y0 = q(ys, 0.03), y1 = q(ys, 0.97);
  const P = 0.08;
  /* 균등 배율이면 가로 프레임에서 양옆이 크게 비고, 완전 비균등이면 덩어리가 눌려 보인다.
     비율 1.5배까지만 늘려 채운다 — 왜곡은 눈치채지 못하고 여백만 줄어드는 구간. */
  let sx = (WH.W * (1 - 2 * P)) / ((x1 - x0) || 1);
  let sy = (WH.H * (1 - 2 * P)) / ((y1 - y0) || 1);
  const base = Math.min(sx, sy);
  sx = Math.min(sx, base * 1.5); sy = Math.min(sy, base * 1.5);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const mx = WH.W * 0.02, my = WH.H * 0.02;
  nodes.forEach(n => {
    n.x = Math.max(mx, Math.min(WH.W - mx, WH.W / 2 + (n.x - cx) * sx));
    n.y = Math.max(my, Math.min(WH.H - my, WH.H / 2 + (n.y - cy) * sy));
  });
}
function invalidate(km) { km.layouts = {}; km._terrain = null; }

/* ───────── 뷰 변환 ───────── */
function makeView(rect, opts, WH) {
  const z = (opts && opts.zoom) || 1;
  const s = Math.min(rect.w / WH.W, rect.h / WH.H) * z;
  return {
    s, w: rect.w, h: rect.h,
    ox: rect.w / 2 - (WH.W / 2) * s + ((opts && opts.panx) || 0),
    oy: rect.h / 2 - (WH.H / 2) * s + ((opts && opts.pany) || 0),
    X(x) { return x * this.s + this.ox; },
    Y(y) { return y * this.s + this.oy; },
  };
}

function visibility(km, o) {
  const kindOn = o.kindOn, ruleOn = o.ruleOn, cl = o.clusterOnly;
  const tr = o.timeRange, fc = o.focus;      // 시간 브러시 · 질문 버튼의 초점
  const nv = km.nodes.map(n =>
    (!kindOn || kindOn.has(n.kind)) &&
    (cl == null || n.cluster === cl) &&
    (!tr || (n.ts >= tr[0] && n.ts <= tr[1])) &&
    (!fc || fc(n)));
  const ev = km.edges.map(e => (!ruleOn || ruleOn.has(e.rule)) && nv[e.s] && nv[e.t]);
  return { nv, ev };
}

function shape(ctx, sh, x, y, r) {
  ctx.beginPath();
  if (sh === 'square') ctx.rect(x - r, y - r, r * 2, r * 2);
  else if (sh === 'tri') { ctx.moveTo(x, y - r * 1.15); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); }
  else if (sh === 'diamond') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.2, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r * 1.2, y); ctx.closePath(); }
  else ctx.arc(x, y, r, 0, 6.2832);
}
const nodeR = (n, s) => (2.0 + Math.min(4.4, Math.sqrt(n.deg) * 1.15)) * Math.max(0.55, Math.min(1.6, s));

/* ══════════ 1. 성좌 ══════════ */
function drawConstellation(ctx, km, v, rect, o, P) {
  const lm = P === PAL.light, L = o.L;
  ctx.fillStyle = P.surface; ctx.fillRect(0, 0, rect.w, rect.h);
  const g = ctx.createRadialGradient(rect.w / 2, rect.h * 0.46, 0, rect.w / 2, rect.h * 0.46, Math.max(rect.w, rect.h) * 0.72);
  g.addColorStop(0, lm ? 'rgba(42,120,214,0.05)' : 'rgba(57,135,229,0.055)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, rect.w, rect.h);

  const { nv, ev } = visibility(km, o);
  const drift = o.reduceMotion ? 0 : 1;
  const dx = i => drift * Math.sin(o.t * 0.00045 + i * 0.7) * 1.6 * v.s;
  const dy = i => drift * Math.cos(o.t * 0.00038 + i * 1.1) * 1.6 * v.s;

  ctx.lineCap = 'round';
  km.edges.forEach((e, i) => {
    if (!ev[i]) return;
    ctx.strokeStyle = lm ? 'rgba(11,11,11,' + (0.06 + e.w * 0.20).toFixed(3) + ')'
                         : 'rgba(255,255,255,' + (0.055 + e.w * 0.20).toFixed(3) + ')';
    ctx.lineWidth = (0.4 + e.w * 0.9) * Math.max(0.5, v.s);
    ctx.beginPath();
    ctx.moveTo(v.X(L[e.s * 2]) + dx(e.s), v.Y(L[e.s * 2 + 1]) + dy(e.s));
    ctx.lineTo(v.X(L[e.t * 2]) + dx(e.t), v.Y(L[e.t * 2 + 1]) + dy(e.t));
    ctx.stroke();
  });

  if (!lm) {                                   // 가산 합성은 다크에서만 (라이트에선 흰색으로 탄다)
    ctx.globalCompositeOperation = 'lighter';
    km.nodes.forEach((n, i) => {
      if (!nv[i]) return;
      const x = v.X(L[i * 2]) + dx(i), y = v.Y(L[i * 2 + 1]) + dy(i), r = nodeR(n, v.s);
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r * 4.2);
      gg.addColorStop(0, P[n.kind] + 'cc'); gg.addColorStop(0.42, P[n.kind] + '33'); gg.addColorStop(1, P[n.kind] + '00');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r * 4.2, 0, 6.2832); ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
  }
  km.nodes.forEach((n, i) => {
    if (!nv[i]) return;
    const x = v.X(L[i * 2]) + dx(i), y = v.Y(L[i * 2 + 1]) + dy(i), r = nodeR(n, v.s);
    if (lm) { ctx.strokeStyle = P.surface; ctx.lineWidth = 2; shape(ctx, n.shape, x, y, r * 0.82); ctx.stroke(); }
    ctx.fillStyle = P[n.kind]; shape(ctx, n.shape, x, y, r * 0.72); ctx.fill();
    if (!lm) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(x - r * 0.18, y - r * 0.18, r * 0.24, 0, 6.2832); ctx.fill();
    }
  });
  labelHubs(ctx, km, v, nv, o, lm ? 'rgba(11,11,11,0.72)' : 'rgba(255,255,255,0.78)');
}

/* ══════════ 2. 지형 ══════════ */
function drawTerrain(ctx, km, v, rect, o, P) {
  const L = o.L, { nv } = visibility(km, o);
  const key = [rect.w, rect.h, (o.zoom || 1).toFixed(2), o.panx | 0, o.pany | 0,
               [...(o.kindOn || [])].join(''), o.clusterOnly,
               o.timeRange ? o.timeRange.join('~') : '', o.focusKey || ''].join('|');
  if (!km._terrain || km._terrain.key !== key) km._terrain = { key, canvas: buildTerrain(km, v, rect, nv, L) };
  ctx.fillStyle = P.surface; ctx.fillRect(0, 0, rect.w, rect.h);
  ctx.drawImage(km._terrain.canvas, 0, 0, rect.w, rect.h);

  km.nodes.forEach((n, i) => {
    if (!nv[i]) return;
    ctx.fillStyle = P[n.kind];
    shape(ctx, n.shape, v.X(L[i * 2]), v.Y(L[i * 2 + 1]), Math.max(1.1, nodeR(n, v.s) * 0.52)); ctx.fill();
  });
  clusterLabels(ctx, km, v, L, nv, o, '#ffffff', 'rgba(26,26,25,0.82)');
}
function buildTerrain(km, v, rect, nv, L) {
  const GW = 176, GH = Math.max(40, Math.round(176 * rect.h / rect.w));
  const f = new Float32Array(GW * GH);
  const R = Math.max(7, Math.round(GW * 0.062));
  km.nodes.forEach((n, i) => {
    if (!nv[i]) return;
    const gx = (v.X(L[i * 2]) / rect.w) * GW, gy = (v.Y(L[i * 2 + 1]) / rect.h) * GH;
    const x0 = Math.max(0, Math.floor(gx - R)), x1 = Math.min(GW - 1, Math.ceil(gx + R));
    const y0 = Math.max(0, Math.floor(gy - R)), y1 = Math.min(GH - 1, Math.ceil(gy + R));
    const wgt = 1 + Math.min(2.2, n.deg * 0.13);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d2 = (x - gx) * (x - gx) + (y - gy) * (y - gy);
      if (d2 > R * R) continue;
      f[y * GW + x] += wgt * Math.exp(-d2 / (R * R * 0.30));
    }
  });
  let mx = 0; for (let i = 0; i < f.length; i++) if (f[i] > mx) mx = f[i];
  mx = mx || 1;

  const LV = SEQ.length;
  const off = document.createElement('canvas');
  off.width = GW; off.height = GH;
  const octx = off.getContext('2d'), img = octx.createImageData(GW, GH);
  for (let i = 0; i < f.length; i++) {
    const t = f[i] / mx, hex = SEQ[Math.min(LV - 1, Math.floor(t * LV))];
    img.data[i * 4] = parseInt(hex.slice(1, 3), 16);
    img.data[i * 4 + 1] = parseInt(hex.slice(3, 5), 16);
    img.data[i * 4 + 2] = parseInt(hex.slice(5, 7), 16);
    img.data[i * 4 + 3] = t < 0.045 ? 0 : Math.min(235, 46 + t * 210);
  }
  octx.putImageData(img, 0, 0);

  const out = document.createElement('canvas');
  out.width = rect.w; out.height = rect.h;
  const c = out.getContext('2d');
  c.imageSmoothingEnabled = true;
  c.globalAlpha = 0.92; c.drawImage(off, 0, 0, rect.w, rect.h); c.globalAlpha = 1;

  const sx = rect.w / (GW - 1), sy = rect.h / (GH - 1);
  c.lineWidth = 1; c.lineJoin = 'round';
  for (let lv = 1; lv < LV; lv++) {
    const iso = (lv / LV) * mx;
    c.strokeStyle = 'rgba(255,255,255,' + (0.05 + lv * 0.028).toFixed(3) + ')';
    c.beginPath();
    for (let y = 0; y < GH - 1; y++) for (let x = 0; x < GW - 1; x++) {
      const a = f[y * GW + x], b = f[y * GW + x + 1], d = f[(y + 1) * GW + x + 1], e2 = f[(y + 1) * GW + x];
      const idx = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (d > iso ? 2 : 0) | (e2 > iso ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const ip = (v1, v2) => (iso - v1) / ((v2 - v1) || 1e-6);
      const T = [x + ip(a, b), y], Rr = [x + 1, y + ip(b, d)], B = [x + ip(e2, d), y + 1], Lf = [x, y + ip(a, e2)];
      const seg = { 1:[Lf,B], 2:[B,Rr], 3:[Lf,Rr], 4:[T,Rr], 5:[T,Lf], 6:[T,B], 7:[T,Lf],
                    8:[T,Lf], 9:[T,B], 10:[T,Rr], 11:[T,Rr], 12:[Lf,Rr], 13:[B,Rr], 14:[Lf,B] }[idx];
      if (!seg) continue;
      c.moveTo(seg[0][0] * sx, seg[0][1] * sy);
      c.lineTo(seg[1][0] * sx, seg[1][1] * sy);
    }
    c.stroke();
  }
  return out;
}

/* ══════════ 3. 균사체 ══════════ */
function drawMycelium(ctx, km, v, rect, o, P) {
  const L = o.L;
  ctx.fillStyle = P.surface; ctx.fillRect(0, 0, rect.w, rect.h);
  ctx.fillStyle = 'rgba(217,89,38,0.030)'; ctx.fillRect(0, 0, rect.w, rect.h);
  const { nv, ev } = visibility(km, o);
  const p = o.reduceMotion ? 1 : (o.growth == null ? 1 : o.growth);

  ctx.lineCap = 'round';
  km.edges.forEach((e, i) => {
    if (!ev[i]) return;
    const x1 = v.X(L[e.s * 2]), y1 = v.Y(L[e.s * 2 + 1]);
    const x2 = v.X(L[e.t * 2]), y2 = v.Y(L[e.t * 2 + 1]);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const nx = -(y2 - y1), ny = (x2 - x1);
    const len = Math.sqrt(nx * nx + ny * ny) || 1;
    const bend = ((i % 11) - 5) * 0.055;
    const cx = mx + (nx / len) * len * bend, cy = my + (ny / len) * len * bend;
    const tp = Math.max(0, Math.min(1, (p - (i % 17) / 60) * 1.7));
    if (tp <= 0) return;
    ctx.strokeStyle = 'rgba(217,89,38,' + (0.12 + e.w * 0.34).toFixed(3) + ')';
    ctx.lineWidth = (0.5 + e.w * 1.7) * Math.max(0.5, v.s);
    ctx.beginPath(); ctx.moveTo(x1, y1);
    if (tp >= 1) ctx.quadraticCurveTo(cx, cy, x2, y2);
    else for (let k = 1; k <= 12; k++) {
      const u = (k / 12) * tp, iu = 1 - u;
      ctx.lineTo(iu * iu * x1 + 2 * iu * u * cx + u * u * x2, iu * iu * y1 + 2 * iu * u * cy + u * u * y2);
    }
    ctx.stroke();
  });
  km.nodes.forEach((n, i) => {
    if (!nv[i]) return;
    const x = v.X(L[i * 2]), y = v.Y(L[i * 2 + 1]), r = nodeR(n, v.s) * (0.4 + 0.6 * p);
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
    gg.addColorStop(0, 'rgba(237,161,0,0.42)'); gg.addColorStop(1, 'rgba(237,161,0,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, 6.2832); ctx.fill();
    ctx.fillStyle = P[n.kind]; shape(ctx, n.shape, x, y, r * 0.78); ctx.fill();
  });
  labelHubs(ctx, km, v, nv, o, 'rgba(255,236,214,0.8)');
}

/* ══════════ 4. 회로 ══════════ */
function drawCircuit(ctx, km, v, rect, o, P) {
  const L = o.L, WH = o.WH;
  ctx.fillStyle = P.surface; ctx.fillRect(0, 0, rect.w, rect.h);
  const { nv, ev } = visibility(km, o);
  const layers = (o.meta && o.meta.layers) || [];
  const fs = Math.max(9, 10 * Math.min(2, rect.w / 900));

  ctx.font = '500 ' + fs + 'px system-ui, sans-serif'; ctx.textBaseline = 'middle';
  layers.forEach((lab, r) => {
    const y = v.Y(WH.H * 0.1 + ((WH.H - WH.H * 0.2) / Math.max(1, layers.length - 1)) * r);
    ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rect.w, y); ctx.stroke();
    ctx.fillStyle = P.muted;
    const llab = String(lab).replace(/^\d+[_\s]/, '');
    ctx.fillText(llab, shiftPastChrome(10, y - fs * 1.1, ctx.measureText(llab).width, fs, o.avoid), y - fs * 1.1);
  });

  const path = (x1, y1, x2, y2) => { const my = (y1 + y2) / 2; return [[x1, y1], [x1, my], [x2, my], [x2, y2]]; };
  km.edges.forEach((e, i) => {
    if (!ev[i]) return;
    const pts = path(v.X(L[e.s * 2]), v.Y(L[e.s * 2 + 1]), v.X(L[e.t * 2]), v.Y(L[e.t * 2 + 1]));
    ctx.strokeStyle = e.rule === 'link' ? 'rgba(57,135,229,0.55)' : 'rgba(25,158,112,0.32)';
    ctx.lineWidth = (0.6 + e.w * 0.8) * Math.max(0.5, v.s);
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.stroke();
  });
  if (!o.reduceMotion) {
    ctx.fillStyle = '#3987e5';
    km.edges.forEach((e, i) => {
      if (!ev[i] || i % 3) return;
      const pts = path(v.X(L[e.s * 2]), v.Y(L[e.s * 2 + 1]), v.X(L[e.t * 2]), v.Y(L[e.t * 2 + 1]));
      let total = 0; const seg = [];
      for (let k = 1; k < pts.length; k++) { const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); seg.push(d); total += d; }
      if (!total) return;
      let u = ((o.t * 0.00013 + (i % 29) / 29) % 1) * total;
      for (let k = 0; k < seg.length; k++) {
        if (u <= seg[k]) {
          const fr = seg[k] ? u / seg[k] : 0;
          ctx.beginPath();
          ctx.arc(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * fr, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * fr,
                  1.7 * Math.max(0.6, v.s), 0, 6.2832);
          ctx.fill(); break;
        }
        u -= seg[k];
      }
    });
  }
  km.nodes.forEach((n, i) => {
    if (!nv[i]) return;
    const r = nodeR(n, v.s);
    ctx.fillStyle = '#101010'; ctx.strokeStyle = P[n.kind]; ctx.lineWidth = 1.2;
    shape(ctx, n.shape, v.X(L[i * 2]), v.Y(L[i * 2 + 1]), r * 0.9); ctx.fill(); ctx.stroke();
  });
  labelHubs(ctx, km, v, nv, o, 'rgba(255,255,255,0.72)');
}

/* ══════════ 5. 지층 ══════════ */
let NOISE = null;
function noiseTile() {
  if (NOISE) return NOISE;
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const x = c.getContext('2d'), d = x.createImageData(96, 96);
  let seed = 7;
  for (let i = 0; i < 96 * 96; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = 128 + ((seed >> 16) % 26) - 13;
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = n;
    d.data[i * 4 + 3] = 12;
  }
  x.putImageData(d, 0, 0); NOISE = c; return c;
}
function drawStrata(ctx, km, v, rect, o, P) {
  const L = o.L, WH = o.WH;
  ctx.fillStyle = P.surface; ctx.fillRect(0, 0, rect.w, rect.h);
  ctx.fillStyle = ctx.createPattern(noiseTile(), 'repeat'); ctx.fillRect(0, 0, rect.w, rect.h);
  const { nv, ev } = visibility(km, o);
  const st = (o.meta && o.meta.strata) || {};
  const fs = Math.max(9, 10 * Math.min(2, rect.w / 900));

  ctx.font = '500 ' + fs + 'px system-ui, sans-serif'; ctx.textBaseline = 'middle';
  const months = [];
  for (let t = st.t0; t <= st.t1 + 2.7e9; t = new Date(new Date(t).setMonth(new Date(t).getMonth() + 1)).getTime()) {
    months.push(t); if (months.length > 40) break;
  }
  months.forEach((t, i) => {
    const y0 = v.Y(WH.H * 0.08 + ((t - st.t0) / ((st.t1 - st.t0) || 1)) * WH.H * 0.84);
    const t2 = months[i + 1] || st.t1;
    const y1 = v.Y(WH.H * 0.08 + ((t2 - st.t0) / ((st.t1 - st.t0) || 1)) * WH.H * 0.84);
    if (i % 2 === 0) { ctx.fillStyle = 'rgba(11,11,11,0.030)'; ctx.fillRect(0, y0, rect.w, y1 - y0); }
    ctx.strokeStyle = 'rgba(11,11,11,0.07)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y0 + 0.5); ctx.lineTo(rect.w, y0 + 0.5); ctx.stroke();
    ctx.fillStyle = P.muted;
    const mlab = new Date(t).toISOString().slice(0, 7);
    ctx.fillText(mlab, shiftPastChrome(9, y0 + fs, ctx.measureText(mlab).width, fs, o.avoid), y0 + fs);
  });
  km.edges.forEach((e, i) => {
    if (!ev[i]) return;
    const x1 = v.X(L[e.s * 2]), y1 = v.Y(L[e.s * 2 + 1]);
    const x2 = v.X(L[e.t * 2]), y2 = v.Y(L[e.t * 2 + 1]);
    const bow = Math.min(120, Math.abs(y2 - y1) * 0.42 + 14);
    ctx.strokeStyle = 'rgba(11,11,11,' + (0.018 + e.w * 0.065).toFixed(3) + ')';
    ctx.lineWidth = 0.5 + e.w * 0.5;
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + bow * ((i % 2) ? 1 : -1), (y1 + y2) / 2, x2, y2);
    ctx.stroke();
  });
  km.nodes.forEach((n, i) => {
    if (!nv[i]) return;
    ctx.fillStyle = P[n.kind];
    shape(ctx, n.shape, v.X(L[i * 2]), v.Y(L[i * 2 + 1]), Math.max(1.4, nodeR(n, v.s) * 0.62)); ctx.fill();
  });
  clusterLabels(ctx, km, v, L, nv, o, '#0b0b0b', 'rgba(252,252,251,0.86)');
}

/* ══════════ 6. 고리와 격자 ══════════
   원본(RADIUM)의 분류 논리를 따른다 —
   이음이 넉넉한 것은 바깥에 방사형 민들레로, 빈약한 것은 중앙에 격자로 줄 세운다.
   위치가 '이음의 두께'를 나르고, 색이 '무리'를 나른다. */
let HEX = null;
function hexTile() {
  if (HEX) return HEX;
  const R = 26, w = Math.round(3 * R), h = Math.round(Math.sqrt(3) * R);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(255,255,255,0.022)'; x.lineWidth = 1;
  const hex = (cx, cy) => {
    x.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
      i ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.closePath(); x.stroke();
  };
  [[0,0],[w,0],[0,h],[w,h],[w/2,h/2],[w/2,-h/2],[w/2,h*1.5]].forEach(p => hex(p[0], p[1]));
  HEX = c; return c;
}

function drawDandelion(ctx, km, v, rect, o, P) {
  const L = o.L, D = o.meta && o.meta.dan;
  ctx.fillStyle = P.plane; ctx.fillRect(0, 0, rect.w, rect.h);
  ctx.fillStyle = ctx.createPattern(hexTile(), 'repeat');
  ctx.fillRect(0, 0, rect.w, rect.h);
  if (!D) return;
  const { nv } = visibility(km, o);
  const par = D.parent, isHub = D.isHub, grid = D.inGrid;
  const hue = i => HUE8[km.nodes[i].cluster % HUE8.length];
  const k = Math.max(0.35, Math.min(2.2, v.s));
  const X = i => v.X(L[i * 2]), Y = i => v.Y(L[i * 2 + 1]);

  /* ── 바깥 고리 ── */
  // 뭉치끼리의 실 — 전체가 하나로 읽히게 한다
  ctx.lineWidth = Math.max(0.4, 0.5 * k);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.beginPath();
  km.edges.forEach(e => {
    const a = par[e.s], b = par[e.t];
    if (a < 0 || b < 0 || a === b || !nv[e.s] || !nv[e.t]) return;
    if (o.ruleOn && !o.ruleOn.has(e.rule)) return;
    ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b));
  });
  ctx.stroke();

  // 스포크
  ctx.lineCap = 'round';
  km.nodes.forEach((n, i) => {
    if (grid[i] || isHub[i] || !nv[i] || par[i] < 0) return;
    ctx.strokeStyle = hue(i) + '70';
    ctx.lineWidth = Math.max(0.4, 0.7 * k);
    ctx.beginPath(); ctx.moveTo(X(par[i]), Y(par[i])); ctx.lineTo(X(i), Y(i)); ctx.stroke();
  });
  // 잎
  km.nodes.forEach((n, i) => {
    if (grid[i] || isHub[i] || !nv[i]) return;
    ctx.fillStyle = hue(i);
    shape(ctx, n.shape, X(i), Y(i), Math.max(0.9, 1.45 * k)); ctx.fill();
  });

  /* ── 중앙 격자 ── 짧은 사슬로 줄 세운다. 발광 없음 = 조용한 영역 */
  ctx.lineWidth = Math.max(0.5, 0.85 * k);
  (D.chains || []).forEach(ch => {
    for (let j = 1; j < ch.length; j++) {
      if (!nv[ch[j]] || !nv[ch[j - 1]]) continue;
      ctx.strokeStyle = hue(ch[j]) + '99';
      ctx.beginPath(); ctx.moveTo(X(ch[j - 1]), Y(ch[j - 1])); ctx.lineTo(X(ch[j]), Y(ch[j])); ctx.stroke();
    }
  });
  km.nodes.forEach((n, i) => {
    if (!grid[i] || !nv[i]) return;
    ctx.fillStyle = hue(i);
    shape(ctx, n.shape, X(i), Y(i), Math.max(1.0, 1.7 * k)); ctx.fill();
  });

  /* ── 허브 — 발광 + 심지 ── */
  ctx.globalCompositeOperation = 'lighter';
  D.hubs.forEach(i => {
    if (!nv[i]) return;
    const r = (3.0 + Math.min(3.2, Math.sqrt(km.nodes[i].deg) * 0.85)) * k;
    const g = ctx.createRadialGradient(X(i), Y(i), 0, X(i), Y(i), r * 5);
    const c0 = hue(i);
    g.addColorStop(0, c0 + 'dd'); g.addColorStop(0.35, c0 + '44'); g.addColorStop(1, c0 + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(i), Y(i), r * 5, 0, 6.2832); ctx.fill();
  });
  ctx.globalCompositeOperation = 'source-over';
  D.hubs.forEach(i => {
    if (!nv[i]) return;
    const r = (2.4 + Math.min(2.8, Math.sqrt(km.nodes[i].deg) * 0.75)) * k;
    ctx.fillStyle = hue(i); ctx.beginPath(); ctx.arc(X(i), Y(i), r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(X(i) - r * 0.2, Y(i) - r * 0.2, r * 0.34, 0, 6.2832); ctx.fill();
  });
  /* 라벨 없음 — 이 스타일의 값어치는 형태의 밀도이고, 글자가 그걸 깬다 */
}

/* ───────── 라벨 ───────── */
/* 사각형 b가 목록 중 하나라도 겹치나 — 라벨끼리, 그리고 크롬 자리와의 충돌 판정 */
function hits(b, list) {
  return list.some(o => !(b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]));
}
/* 축 라벨(시간·단계 눈금)은 버릴 수 없다 — 가려지면 크롬 오른쪽으로 비켜 앉힌다 */
function shiftPastChrome(x, y, w, fs, avoid) {
  let nx = x;
  for (let k = 0; k < 4; k++) {
    const b = [nx - 2, y - fs, nx + w + 2, y + fs];
    const hit = (avoid || []).find(o => !(b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]));
    if (!hit) break;
    nx = hit[2] + 8;
  }
  return nx;
}
function labelHubs(ctx, km, v, nv, o, color) {
  if (o.hideLabels || v.s < 0.5) return;
  const L = o.L, fs = Math.max(9.5, 10.5 * Math.min(2, v.s));
  const cap = o.maxLabels || (v.s > 1.2 ? 22 : 12);
  const hubs = km.nodes.filter((n, i) => nv[i]).sort((a, b) => b.deg - a.deg).slice(0, cap * 2);
  ctx.font = '500 ' + fs + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  const boxes = [];                       // 겹치는 라벨은 버린다 — 포스터에서 글자가 뭉개지는 걸 막는다
  const avoid = o.avoid || [];            // 크롬(질문 알약·HUD·레일·브러시…)이 앉은 자리도 피한다
  let drawn = 0;
  for (const n of hubs) {
    if (drawn >= cap) break;
    const i = n.id;
    const txt = n.label.length > 16 ? n.label.slice(0, 15) + '…' : n.label;
    const w = ctx.measureText(txt).width;
    const x = v.X(L[i * 2]), y = v.Y(L[i * 2 + 1]) - nodeR(n, v.s) * 1.9;
    const b = [x - w / 2 - 3, y - fs, x + w / 2 + 3, y + 3];
    if (b[0] < 2 || b[1] < 2 || b[2] > v.w - 2 || b[3] > v.h - 2) continue;  // 가장자리에서 잘린 라벨은 버린다
    if (hits(b, boxes) || hits(b, avoid)) continue;
    boxes.push(b);
    ctx.fillStyle = color; ctx.fillText(txt, x, y);
    drawn++;
  }
  ctx.textAlign = 'left';
}
function clusterLabels(ctx, km, v, L, nv, o, color, halo) {
  if (o.hideLabels || !km.clusters || v.s < 0.35) return;
  const fs = Math.max(11, 12 * Math.min(2, v.s));
  ctx.font = '600 ' + fs + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  km.clusters.slice(0, 12).forEach(c => {
    const mem = c.members.filter(i => nv[i]);
    if (mem.length < 3) return;
    let sx = 0, sy = 0;
    mem.forEach(i => { sx += L[i * 2]; sy += L[i * 2 + 1]; });
    const x = v.X(sx / mem.length), y = v.Y(sy / mem.length);
    const t = c.label + ' ' + mem.length, wdt = ctx.measureText(t).width;
    const b = [x - wdt / 2 - fs * 0.5, y - fs * 0.78, x + wdt / 2 + fs * 0.5, y + fs * 0.78];
    if (hits(b, o.avoid || [])) return;
    ctx.fillStyle = halo; ctx.fillRect(x - wdt / 2 - fs * 0.5, y - fs * 0.78, wdt + fs, fs * 1.56);
    ctx.fillStyle = color; ctx.fillText(t, x, y);
  });
  ctx.textAlign = 'left';
}

/* ───────── 진입점 ───────── */
const DRAW = { constellation: drawConstellation, terrain: drawTerrain, mycelium: drawMycelium,
               circuit: drawCircuit, strata: drawStrata, dandelion: drawDandelion };

function draw(ctx, km, styleKey, rect, opts) {
  const st = byKey(styleKey);
  const P = PAL[(opts && opts.mode) || st.mode];
  const WH = (opts && opts.WH) || worldFor(rect);
  const entry = ensure(km, styleKey, WH, opts && opts.live);
  const o = Object.assign({ t: 0, zoom: 1, panx: 0, pany: 0, style: styleKey }, opts,
                          { L: entry.buf, meta: entry.meta, WH });
  const v = makeView(rect, o, WH);
  ctx.save();
  ctx.clearRect(0, 0, rect.w, rect.h);
  DRAW[st.key](ctx, km, v, rect, o, P);
  ctx.restore();
  return v;
}
function pick(km, styleKey, rect, opts, mx, my) {
  const WH = worldFor(rect), entry = km.layouts && km.layouts[lkey(byKey(styleKey).layout, WH)];
  if (!entry) return null;
  const v = makeView(rect, opts, WH), L = entry.buf;
  let best = null, bd = 18 * 18;
  km.nodes.forEach((n, i) => {
    const dx = v.X(L[i * 2]) - mx, dy = v.Y(L[i * 2 + 1]) - my;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = n; }
  });
  return best;
}

/* ══════════ 포스터 내보내기 ══════════
   세로 규격이 기본. 그래프는 가운데를 꽉 채우고, 위아래 여백은 비워두는 게 아니라
   제목·수치·범례가 앉는 자리로 쓴다(= 스크린샷이 아니라 한 장의 포스터). */
function poster(km, styleKey, presetKey, opts) {
  const p = POSTERS.find(x => x.key === presetKey) || POSTERS[0];
  if (p.grid) return posterFaces(km, p, opts || {});
  const st = byKey(styleKey), P = PAL[st.mode];
  const o = opts || {};
  const k = Math.min(p.w, p.h) / 1080;                    // 타이포 스케일(짧은 변 기준 — 가로 규격에서 제목이 넘치지 않게)

  const topH = Math.round(p.h * p.top), botH = Math.round(p.h * p.bot);
  const gw = p.w, gh = p.h - topH - botH;

  const gcv = document.createElement('canvas');
  gcv.width = gw; gcv.height = gh;
  draw(gcv.getContext('2d'), km, styleKey, { w: gw, h: gh }, {
    t: 0, zoom: 1, kindOn: o.kindOn, ruleOn: o.ruleOn, clusterOnly: o.clusterOnly,
    growth: 1, reduceMotion: true, maxLabels: 14,
  });

  const cv = document.createElement('canvas');
  cv.width = p.w; cv.height = p.h;
  const c = cv.getContext('2d');
  c.fillStyle = P.surface; c.fillRect(0, 0, p.w, p.h);
  c.drawImage(gcv, 0, topH);

  // 그래프와 여백의 경계를 지운다
  const fade = Math.round(p.h * 0.055);
  let g1 = c.createLinearGradient(0, topH, 0, topH + fade);
  g1.addColorStop(0, P.surface); g1.addColorStop(1, hexA(P.surface, 0));
  c.fillStyle = g1; c.fillRect(0, topH, p.w, fade);
  let g2 = c.createLinearGradient(0, p.h - botH - fade, 0, p.h - botH);
  g2.addColorStop(0, hexA(P.surface, 0)); g2.addColorStop(1, P.surface);
  c.fillStyle = g2; c.fillRect(0, p.h - botH - fade, p.w, fade);

  const C = global.COPY, pad = Math.round(64 * k);
  const sty = (C && C.style[styleKey]) || { label: styleKey, sub: '' };

  // ── 위: 제목
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillStyle = P.muted;
  c.font = '600 ' + (20 * k) + 'px system-ui, sans-serif';
  c.fillText(sty.label.toUpperCase() + '  ·  ' + sty.sub, pad, Math.round(topH * 0.44));
  c.fillStyle = P.ink;
  c.font = '650 ' + (56 * k) + 'px system-ui, sans-serif';
  c.fillText(fit(c, o.title || '', p.w - pad * 2), pad, Math.round(topH * 0.78));

  // ── 아래: 수치 · 범례 · 브랜드
  const by = p.h - botH;
  c.fillStyle = P.ink2;
  c.font = '500 ' + (26 * k) + 'px system-ui, sans-serif';
  c.fillText(o.caption || '', pad, by + Math.round(botH * 0.34));

  let lx = pad;
  const ly = by + Math.round(botH * 0.66);
  (o.legend || []).forEach(item => {
    c.fillStyle = item.color;
    shape(c, item.shape || 'circle', lx + 7 * k, ly - 5 * k, 7 * k); c.fill();
    c.fillStyle = P.muted;
    c.font = '500 ' + (21 * k) + 'px system-ui, sans-serif';
    c.fillText(item.label + ' ' + item.n, lx + 24 * k, ly);
    lx += c.measureText(item.label + ' ' + item.n).width + 56 * k;
  });

  c.textAlign = 'right';
  c.fillStyle = P.muted;
  c.font = '600 ' + (22 * k) + 'px system-ui, sans-serif';
  c.fillText('KMAP', p.w - pad, by + Math.round(botH * 0.34));
  c.font = '400 ' + (17 * k) + 'px system-ui, sans-serif';
  c.fillText((C && C.poster.madeWith) || '', p.w - pad, ly);
  c.textAlign = 'left';
  return cv;
}
/* ★다섯 얼굴 — 같은 데이터를 5스타일로 나란히. 첫 칸은 제목·수치.
   "하나의 폴더, 다섯 개의 그림"이 이 제품의 한 줄 설명이다. */
function posterFaces(km, p, o) {
  const C = global.COPY, P = PAL.dark, k = p.w / 1080;
  const pad = Math.round(26 * k), gap = Math.round(14 * k);
  const cw = Math.floor((p.w - pad * 2 - gap) / 2);
  const ch = Math.floor((p.h - pad * 2 - gap * 2) / 3);

  const cv = document.createElement('canvas');
  cv.width = p.w; cv.height = p.h;
  const c = cv.getContext('2d');
  c.fillStyle = P.plane; c.fillRect(0, 0, p.w, p.h);

  const cells = [];
  for (let r = 0; r < 3; r++) for (let col = 0; col < 2; col++)
    cells.push({ x: pad + col * (cw + gap), y: pad + r * (ch + gap) });

  const round = (x, y, w, h, r) => {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r); c.closePath();
  };

  // 0번 칸 = 제목
  const t0 = cells[0];
  round(t0.x, t0.y, cw, ch, 14 * k); c.fillStyle = P.card || '#151514'; c.fill();
  c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 1; c.stroke();
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillStyle = P.ink;
  c.font = '650 ' + (34 * k) + 'px system-ui, sans-serif';
  const lines = (C && C.poster.facesTitle || '').split('\n');
  lines.forEach((ln, i) => c.fillText(ln, t0.x + 22 * k, t0.y + (52 + i * 42) * k));
  c.fillStyle = P.ink2;
  c.font = '600 ' + (22 * k) + 'px system-ui, sans-serif';
  c.fillText(fit(c, o.title || '', cw - 44 * k), t0.x + 22 * k, t0.y + ch - 62 * k);
  c.fillStyle = P.muted;
  c.font = '400 ' + (17 * k) + 'px system-ui, sans-serif';
  c.fillText(o.caption || '', t0.x + 22 * k, t0.y + ch - 36 * k);
  c.font = '600 ' + (16 * k) + 'px system-ui, sans-serif';
  c.fillText('KMAP', t0.x + 22 * k, t0.y + ch - 14 * k);

  // 1~5번 칸 = 스타일
  STYLES.forEach((st, i) => {
    const cell = cells[i + 1];
    if (!cell) return;
    const g = document.createElement('canvas');
    g.width = cw; g.height = ch;
    draw(g.getContext('2d'), km, st.key, { w: cw, h: ch }, {
      t: 0, zoom: 1, kindOn: o.kindOn, ruleOn: o.ruleOn, clusterOnly: o.clusterOnly,
      timeRange: o.timeRange, focus: o.focus, focusKey: o.focusKey,
      growth: 1, reduceMotion: true, hideLabels: true,
    });
    c.save();
    round(cell.x, cell.y, cw, ch, 14 * k); c.clip();
    c.drawImage(g, cell.x, cell.y);
    c.restore();
    round(cell.x, cell.y, cw, ch, 14 * k);
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1; c.stroke();

    const lab = (C && C.style[st.key]) || { label: st.key, sub: '' };
    const lh = Math.round(40 * k);
    const grad = c.createLinearGradient(0, cell.y + ch - lh * 2, 0, cell.y + ch);
    const base = PAL[st.mode].surface;
    grad.addColorStop(0, hexA(base, 0)); grad.addColorStop(1, hexA(base, .92));
    c.save(); round(cell.x, cell.y, cw, ch, 14 * k); c.clip();
    c.fillStyle = grad; c.fillRect(cell.x, cell.y + ch - lh * 2, cw, lh * 2);
    c.restore();
    c.fillStyle = PAL[st.mode].ink;
    c.font = '600 ' + (19 * k) + 'px system-ui, sans-serif';
    const labW = c.measureText(lab.label).width;            // 폰트를 바꾸기 전에 잰다
    c.fillText(lab.label, cell.x + 16 * k, cell.y + ch - 20 * k);
    c.fillStyle = PAL[st.mode].muted;
    c.font = '400 ' + (14 * k) + 'px system-ui, sans-serif';
    c.fillText(lab.sub, cell.x + 16 * k + labW + 12 * k, cell.y + ch - 20 * k);
  });
  return cv;
}

function fit(c, text, maxW) {
  if (c.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 2 && c.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}
function hexA(hex, a) {
  return 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';
}

global.KMR = { STYLES, POSTERS, PAL, SEQ, HUE8, draw, pick, poster, ensure, invalidate, byKey, makeView, worldFor, lkey };
})(window);
