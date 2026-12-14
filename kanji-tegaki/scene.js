// =====================================================================
// 漢字手書きクイズの背景・ボス・攻撃（canvas で描く）。世界は「墨の異界」（2026-12-14 Ryotaさん決定）
// 出陣 → 竹林 → 古寺 → 雲の上の城 → 墨の渦（ラスボス）。絵はすべてここで一から描く（番組のセットや既存のキャラは写さない）
// 使い方：const sc = Scene.init(canvas, { visible: () => true, top: () => 0 })
//   sc.restage(n)  0 出陣・1 竹林・2 古寺・3 雲の上の城・4 墨の渦（ボスが出てくる動きも始まる）
//   sc.charge(v)   出陣前のため（0〜1。朱の円相を描き足す）
//   sc.count(n)    数字（3・2・1 を「三・二・一」として筆で書く。0 で消す）
//   sc.warp(on)    出陣（極太の払い3本が紙を墨でぬりつぶす）
//   sc.attack(v)   ボスが読みを撃つ構え
//   sc.fire(x, y, done, track, glyph)  書いた字（glyph：canvas）が金色に光って下から飛び、着いたら斬って done()
//   sc.splat(x, y) 墨が画面にべったり付く（時間切れ）
//   sc.defeat()    ボスを倒したときの墨と金の爆発
//   sc.shake()     画面のゆれ
// =====================================================================
(function () {
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;

function init(cv, opt) {
  if (!cv || !cv.getContext) return null;
  const g = cv.getContext("2d");
  let W = 0, H = 0, U = 1;
  const S = {
    stage: 0, stageT: 0, warp: 0, warpT: -1, charge: 0, attack: 0, attackTo: 0,
    defeatT: -1, shakeT: -1, shakeK: 1, lungeT: -1, lungeHit: false,
    shots: [], booms: [], smoke: [], splats: [], leaves: [], slashes: [],
    last: performance.now(), t: 0, flashT: -1, flashA: 0, flashCol: "255,250,240",
  };
  function resize() {
    // 細かさは1.5倍まで（iPad の Safari がメモリ不足で読み込み直すのを避ける。ふりがなクイズと同じ）
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); U = Math.min(W, H) / 100;
  }
  addEventListener("resize", resize); resize();

  function glowDot(x, y, r, col, a) {
    if (!(r > 0) || a <= 0) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(" + col + "," + a + ")"); gr.addColorStop(1, "rgba(" + col + ",0)");
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // ---- なめらかな乱れ模様（ノイズ）。背景の下地は1回だけ作って引き伸ばす ----
  function makeNoise(seed) {
    let s = seed * 9301 + 49297; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    const P = new Uint8Array(512); for (let i = 0; i < 512; i++) P[i] = p[i & 255];
    const gr = (h, x, y) => ((h & 1) ? x : -x) + ((h & 2) ? y : -y), fd = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), X = xi & 255, Y = yi & 255; x -= xi; y -= yi;
      const u = fd(x), v = fd(y), a = P[X] + Y, b = P[X + 1] + Y;
      return lerp(lerp(gr(P[a], x, y), gr(P[b], x - 1, y), u), lerp(gr(P[a + 1], x, y - 1), gr(P[b + 1], x - 1, y - 1), u), v);
    };
  }
  const N1 = makeNoise(7), N2 = makeNoise(23), N3 = makeNoise(61);
  const fbm = (n, x, y, o = 5) => { let s = 0, a = 0.55, f = 1; for (let i = 0; i < o; i++) { s += a * n(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };
  const sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const ramp = (t, st) => { for (let i = 1; i < st.length; i++) if (t <= st[i][0]) return mixc(st[i - 1][1], st[i][1], (t - st[i - 1][0]) / (st[i][0] - st[i - 1][0] || 1)); return st[st.length - 1][1]; };
  const TEX = {};
  function texture(key, fn, px) {
    const k = key + ":" + Math.round(W) + "x" + Math.round(H);
    if (TEX[key] && TEX[key].k === k) return TEX[key].c;
    const as = W / H, w = Math.max(64, Math.round(Math.sqrt((px || 64000) * as))), h = Math.max(36, Math.round(w / as));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"), im = x.createImageData(w, h), d = im.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4, p = fn(i / w, j / h, as);
      d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = p[3] === undefined ? 255 : p[3];
    }
    x.putImageData(im, 0, 0);
    const old = TEX[key]; if (old && old.c) old.c.width = old.c.height = 0; // 古い絵のメモリをすぐ手放す
    TEX[key] = { k, c }; return c;
  }
  const drawTex = (c) => { g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, W, H); };
  function vignette(a) {
    const R = Math.hypot(W, H) / 2, vg = g.createRadialGradient(W / 2, H * 0.45, R * 0.35, W / 2, H * 0.45, R);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0," + a + ")");
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }
  // 和紙のすじ（ごく薄く全体に重ねる）
  function paperGrain() {
    const c = texture("paper", (u, v, as) => { const n = fbm(N3, u * 60 * as, v * 6, 3) * 0.5 + fbm(N2, u * 8 * as, v * 80, 2) * 0.3; const a = Math.max(0, n) * 40; return [255, 245, 225, a]; }, 90000);
    g.save(); g.globalAlpha = 0.5; drawTex(c); g.restore();
  }

  // ------------------------------------------------------------------
  // 背景
  // ------------------------------------------------------------------
  // ---- 筆の一画（出陣の数字・円相・払いで使う） ----
  // pts（[x,y] の並び）に沿って、芯をぬり、そのまわりに毛先の細い線を重ねる。毛先はところどころ切れて「かすれ」になる
  // p：書けた割合（0〜1）、w：筆の太さ、seed：かすれの出方。o.harai：最後を細く払う（無ければ止める）、o.dry：かすれの多さ
  function brush(pts, w, p, col, seed, o = {}) {
    const n = pts.length; if (p <= 0 || n < 2) return;
    const L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const tot = L[n - 1] || 1, upto = tot * Math.min(1, p), nx = [], ny = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      nx.push(-dy / l); ny.push(dx / l);
    }
    const inn = o.inn || 0.1, dry = o.dry === undefined ? 0.35 : o.dry, A = o.a === undefined ? 1 : o.a;
    const prof = (s) => (s < inn ? 0.62 + 0.38 * Math.sin((s / inn) * Math.PI / 2) : 1) *
      (o.harai ? 1 - sst(0.45, 1, s) * 0.88 : (1 - Math.sin(Math.PI * s) * 0.2) * (1 + sst(0.75, 1, s) * 0.25));
    g.save(); g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = col; g.fillStyle = col;
    // 芯：にじみ（影）を付けてぬる
    const lf = [], rt = [];
    for (let i = 0; i < n && L[i] <= upto; i++) {
      const sc = L[i] / tot, hw = w * 0.34 * prof(sc) * (1 - sst(0.35, 1, sc) * Math.min(0.85, dry * 1.6)) * (1 + N1(sc * 9 + seed * 3.1, seed) * 0.16);
      lf.push([pts[i][0] + nx[i] * hw, pts[i][1] + ny[i] * hw]); rt.push([pts[i][0] - nx[i] * hw, pts[i][1] - ny[i] * hw]);
    }
    if (lf.length > 1) {
      g.globalAlpha = A; g.shadowColor = o.bleed || "rgba(20,12,8,.45)"; g.shadowBlur = w * 0.12;
      g.beginPath(); g.moveTo(lf[0][0], lf[0][1]); for (const q of lf) g.lineTo(q[0], q[1]);
      for (let i = rt.length - 1; i >= 0; i--) g.lineTo(rt[i][0], rt[i][1]); g.closePath(); g.fill();
      g.beginPath(); g.arc(pts[0][0], pts[0][1], w * 0.34 * prof(0), 0, TAU); g.fill();
      if (!o.harai && p >= 1) { const e = pts[n - 1]; g.beginPath(); g.arc(e[0], e[1], w * 0.3, 0, TAU); g.fill(); } // 止めた所の丸み
      g.shadowBlur = 0;
    }
    // 毛先：外側ほど薄く、よく切れる。書き終わりに近いほど墨が足りずにかすれる
    const NB = o.nb || 26;
    g.lineWidth = Math.max(0.8, (w / NB) * 2.6);
    for (let b = 0; b < NB; b++) {
      const off = b / (NB - 1) - 0.5, edge = Math.abs(off) * 2;
      g.globalAlpha = A * (0.78 + 0.22 * (1 - edge));
      g.beginPath(); let pen = false;
      for (let i = 0; i < n && L[i] <= upto; i++) {
        const s = L[i] / tot;
        const kk = N3(b * 1.37 + seed * 11.3, s * 3.2 + seed) * 0.5 + 0.5;
        const thr = 1.05 - edge * 0.45 - s * dry - (o.harai ? sst(0.6, 1, s) * 0.3 : 0);
        if (kk > thr) { pen = false; continue; }
        const hw = w * 0.44 * prof(s) * (1 + N1(b * 0.9 + seed, s * 3) * 0.18) * (1 + N1(s * 9 + seed * 3.1, seed) * 0.16);
        const x = pts[i][0] + nx[i] * off * 2 * hw, y = pts[i][1] + ny[i] * off * 2 * hw;
        if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }
  // 2次曲線の点の並び
  const qpts = (x0, y0, x1, y1, x2, y2, m) => Array.from({ length: m + 1 }, (_, i) => { const t = i / m, u = 1 - t; return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]; });
  // 墨のしぶき（seed で毎回同じ形）
  function spatter(x, y, r, dir, k, col, seed) {
    let s = seed * 7919 + 13; const rr = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    g.save(); g.fillStyle = col;
    for (let i = 0; i < 14; i++) {
      const a = dir + (rr() - 0.5) * 1.6, d = r * (0.3 + rr() * 1.4) * k, sz = r * (0.02 + rr() * 0.07) * (1 - d / (r * 2.2));
      if (sz <= 0) continue;
      g.globalAlpha = 0.85; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, sz, 0, TAU); g.fill();
    }
    g.restore();
  }

  // 0 出陣：生成りの和紙。朱の円相を数えるたびに描き足し、その中に「三・二・一」を墨の筆で書く。
  // 出陣で極太の払いが3本走り、紙を墨でぬりつぶす（12/14「筆感が欲しい、もっとカッコよく」で作り直した）
  const NUM = { 3: [[-0.42, 0.9], [0, 0.72], [0.46, 1.36]], 2: [[-0.26, 0.86], [0.3, 1.34]], 1: [[0.02, 1.5]] };
  function bg0() {
    drawTex(texture("s0p", (u, v, as) => {
      const n = fbm(N1, u * 4 * as, v * 4), f = fbm(N3, u * 90 * as, v * 9, 2) * 0.6 + fbm(N2, u * 10 * as, v * 120, 2) * 0.4;
      const e = Math.hypot((u - 0.5) * 1.3, v - 0.47), dk = sst(0.35, 0.85, e);
      const d = n * 16 + f * 12;
      return [234 + d - dk * 60, 224 + d - dk * 64, 202 + d * 0.8 - dk * 70];
    }, 90000));
    const cx = W / 2, cy = H * 0.45, R = Math.min(W, H) * 0.3;
    // 円相（朱）：ためた分だけ、0.55秒かけて描き足す
    const ck = S.warp ? 1 : lerp(S.chargeFrom || 0, S.charge, sst(0, 1, (S.t - (S.chargeT || 0)) / 0.55));
    if (ck > 0) {
      const a0 = -Math.PI * 0.62, pts = [];
      for (let i = 0; i <= 64; i++) { const a = a0 + TAU * 0.93 * (i / 64); const r = R * (1 + 0.025 * Math.sin(a * 2 + 1)); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      brush(pts, R * 0.15, ck, "#b3301c", 3, { harai: true, dry: 0.55, bleed: "rgba(120,20,10,.35)", inn: 0.06 });
    }
    // 数字：三・二・一。1画 0.13 秒で、上から順に書く
    if (S.num && NUM[S.num]) {
      const lt = S.t - S.numT, w = R * 0.24;
      NUM[S.num].forEach(([dy, len], j) => {
        const p = sst(0, 1, (lt - j * 0.15) / 0.13); if (p <= 0) return;
        const y = cy + dy * R, x0 = cx - (len * R) / 2, x1 = cx + (len * R) / 2;
        const pts = [[x0 - w * 0.2, y - w * 0.32], ...qpts(x0, y + w * 0.02, cx, y - R * 0.09, x1, y - R * 0.05, 30)];
        brush(pts, w, p, "#17120e", S.num * 5 + j, { dry: 0.3 });
        if (p > 0.05) spatter(x0 - w * 0.2, y - w * 0.3, w, Math.PI * 1.15, Math.min(1, p * 4), "#17120e", S.num * 3 + j);
      });
    }
    if (S.warp) {
      // 出陣：太い払いが左上から右下へ5本、すき間なく重なる。しぶきを飛ばしながら紙を墨でぬりつぶす
      const d = S.t - S.warpT, bw = Math.max(W, H) * 0.36;
      [0, 1, 2, 3, 4].map((j) => [-0.42 + j * 0.36, 0.2 + j * 0.36]).forEach(([y0, y1], j) => {
        const p = sst(0, 1, (d - 0.42 - j * 0.09) / 0.22); if (p <= 0) return;
        const pts = qpts(-W * 0.25, H * y0, W * 0.45, H * (y0 + y1) / 2 - H * 0.12, W * 1.3, H * y1, 40);
        brush(pts, bw, p, "#0b0908", 40 + j, { harai: true, dry: 0.4, nb: 36, inn: 0.05 });
        const q = pts[Math.min(40, Math.round(p * 40))];
        if (p < 1) spatter(q[0], q[1], bw * 0.45, 0.5, 1, "#0b0908", 70 + j + Math.floor(d * 20));
      });
      const f = sst(1.0, 1.25, d);
      if (f > 0) { g.save(); g.globalAlpha = f; g.fillStyle = "#0b0908"; g.fillRect(-W, -H, W * 3, H * 3); g.restore(); }
    }
    vignette(0.35);
  }

  // 1 竹林：月夜の竹林。霧が流れ、手前の竹ほど暗い。笹の葉が舞う
  const BAMBOO = [];
  { let s = 5; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let layer = 0; layer < 3; layer++) for (let i = 0; i < [16, 11, 7][layer]; i++) BAMBOO.push({ x: r(), w: [0.006, 0.012, 0.024][layer] * (0.7 + r() * 0.6), l: layer, ph: r() * TAU, lean: (r() - 0.5) * 0.06 }); }
  function bamboo(b) {
    const x0 = b.x * W, sway = Math.sin(S.t * 0.5 + b.ph) * U * (0.3 + b.l * 0.4), w = b.w * Math.max(W, H);
    const col = ["rgba(70,84,96,.55)", "rgba(28,36,40,.85)", "rgba(6,9,10,1)"][b.l];
    g.fillStyle = col; g.strokeStyle = col;
    const top = x0 + b.lean * H + sway;
    g.beginPath(); g.moveTo(x0 - w / 2, H); g.lineTo(top - w / 2, -U * 2); g.lineTo(top + w / 2, -U * 2); g.lineTo(x0 + w / 2, H); g.closePath(); g.fill();
    // 節
    g.fillStyle = ["rgba(150,170,180,.35)", "rgba(80,100,104,.5)", "rgba(40,52,50,.8)"][b.l];
    const seg = H * (0.1 + b.l * 0.05);
    for (let y = H - seg * 0.6; y > 0; y -= seg) { const xx = lerp(x0, top, 1 - y / H); g.fillRect(xx - w * 0.62, y, w * 1.24, Math.max(1, U * 0.18 * (b.l + 1))); }
    // 月の光が当たる側のふち
    if (b.l < 2) { g.strokeStyle = "rgba(190,210,230," + (0.12 + b.l * 0.05) + ")"; g.lineWidth = Math.max(1, w * 0.12); g.beginPath(); g.moveTo(x0 + w * 0.4, H); g.lineTo(top + w * 0.4, 0); g.stroke(); }
    // 笹の葉（上の方に少し）
    if (b.l > 0) { g.fillStyle = col; for (let k = 0; k < 4; k++) { const y = H * (0.08 + k * 0.13), xx = lerp(x0, top, 1 - y / H), dir = k % 2 ? 1 : -1;
      g.beginPath(); g.moveTo(xx, y); g.quadraticCurveTo(xx + dir * U * 4 * (b.l + 1), y + U * 0.5 + sway * 0.3, xx + dir * U * 7 * (b.l + 1), y + U * 2.5 * (b.l + 1)); g.quadraticCurveTo(xx + dir * U * 3 * (b.l + 1), y + U * 2 * (b.l + 1), xx, y + U * 0.4); g.fill(); } }
  }
  function bg1() {
    drawTex(texture("s1", (u, v, as) => {
      const n = fbm(N1, u * 2.2 * as, v * 3.2);
      let c = ramp(v, [[0, [18, 24, 40]], [0.5, [44, 56, 72]], [0.8, [70, 82, 94]], [1, [36, 42, 48]]]);
      c = mixc(c, [120, 134, 150], sst(0.0, 0.6, n) * 0.35 * (1 - v));
      const dm = Math.hypot((u - 0.7) * as, v - 0.2); c = mixc(c, [210, 220, 230], Math.max(0, 0.5 - dm) * 1.2);
      return c;
    }));
    // 月
    const mx = W * 0.7, my = H * 0.2, mr = Math.min(W, H) * 0.08;
    glowDot(mx, my, mr * 4, "200,215,235", 0.25);
    g.fillStyle = "rgba(236,238,228,.95)"; g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.fill();
    g.fillStyle = "rgba(180,184,176,.35)"; for (const [dx, dy, r] of [[-0.3, -0.2, 0.25], [0.25, 0.15, 0.18], [0.05, 0.4, 0.12]]) { g.beginPath(); g.arc(mx + dx * mr, my + dy * mr, r * mr, 0, TAU); g.fill(); }
    BAMBOO.filter((b) => b.l === 0).forEach(bamboo);
    mist(0.62, "150,165,180", 0.35, 0.03);
    BAMBOO.filter((b) => b.l === 1).forEach(bamboo);
    mist(0.8, "120,135,150", 0.3, 0.05);
    leavesFx("rgba(30,40,36,.85)", 0.6);
    BAMBOO.filter((b) => b.l === 2).forEach(bamboo);
    vignette(0.6);
  }
  // 横に流れる霧の帯
  function mist(y, col, a, sp) {
    const c = texture("mist", (u, v, as) => { const n = fbm(N2, u * 4 * as, v * 3, 4); const m = sst(-0.1, 0.5, n) * sst(0, 0.35, v) * sst(1, 0.6, v) * sst(0, 0.2, u) * sst(1, 0.8, u); return [255, 255, 255, Math.round(m * 255)]; }, 30000);
    const TW = W * 0.85, off = ((S.t * sp) % 1) * TW, h = H * 0.35;
    g.save(); g.globalAlpha = a; g.filter = "none";
    g.globalCompositeOperation = "source-over";
    for (let dx = -off - TW; dx < W; dx += TW) g.drawImage(c, dx, H * y - h / 2, W, h);
    g.restore();
  }
  // 舞う葉（竹林は笹、古寺はもみじ）
  function leavesFx(col, rate) {
    if (Math.random() < rate * 0.05) S.leaves.push({ x: rnd(-0.1, 1.1) * W, y: -U * 3, vx: rnd(-2, 4) * U, vy: rnd(4, 9) * U, r: rnd(0, TAU), vr: rnd(-3, 3), s: rnd(0.8, 1.6) * U, col });
    const dt = S.dt;
    S.leaves = S.leaves.filter((l) => {
      l.x += (l.vx + Math.sin(S.t * 2 + l.r) * U * 3) * dt; l.y += l.vy * dt; l.r += l.vr * dt;
      g.save(); g.translate(l.x, l.y); g.rotate(l.r); g.fillStyle = l.col;
      g.beginPath(); g.ellipse(0, 0, l.s * 1.8, l.s * 0.55, 0, 0, TAU); g.fill(); g.restore();
      return l.y < H + U * 5;
    });
  }

  // 2 古寺：夕暮れの山寺。墨の山なみ、大きな屋根、石灯籠のあかり、もみじが舞う
  function bg2() {
    drawTex(texture("s2", (u, v, as) => {
      const n = fbm(N1, u * 2.5 * as + 9, v * 3);
      let c = ramp(v, [[0, [40, 30, 44]], [0.35, [120, 70, 60]], [0.55, [196, 120, 74]], [0.62, [90, 60, 56]], [1, [22, 18, 20]]]);
      c = mixc(c, [30, 22, 26], sst(0.05, 0.55, n) * 0.55 * (1 - sst(0.5, 0.6, v)));
      const ds = Math.hypot((u - 0.32) * as, v - 0.5); c = mixc(c, [255, 190, 110], Math.max(0, 0.22 - ds) * 2.2);
      // 墨の山なみ（遠いほど薄い）
      for (const [base, amp, f, col, sd] of [[0.56, 0.1, 5, [70, 50, 56], 1], [0.63, 0.12, 3.4, [42, 30, 36], 4], [0.72, 0.1, 2.6, [20, 15, 18], 8]]) {
        const ridge = base - amp * (0.5 + 0.5 * fbm(N3, u * f * as + sd, sd, 3) * 1.6);
        if (v > ridge) c = mixc(c, col, sst(ridge, ridge + 0.01, v));
      }
      return c;
    }));
    glowDot(W * 0.32, H * 0.5, Math.min(W, H) * 0.25, "255,170,90", 0.2);
    // お寺の屋根（右下に大きく。反った軒と瓦の線）
    temple(W * 0.86, H * 0.78, Math.min(W, H) * 0.55, 1);
    temple(W * 0.1, H * 0.86, Math.min(W, H) * 0.32, -1);
    // 石灯籠のあかり
    for (const [x, y, s] of [[0.24, 0.9, 1], [0.7, 0.93, 1.2]]) lantern(W * x, H * y, U * 5 * s);
    leavesFx("rgba(200,50,30,.9)", 0.5);
    vignette(0.62);
  }
  function temple(x, y, s, dir) {
    g.save(); g.translate(x, y); g.scale(dir, 1);
    g.fillStyle = "#0b0809";
    // 屋根：反り上がった軒
    g.beginPath(); g.moveTo(-s * 0.75, -s * 0.12); g.quadraticCurveTo(-s * 0.4, -s * 0.16, -s * 0.2, -s * 0.38); g.lineTo(s * 0.25, -s * 0.38); g.quadraticCurveTo(s * 0.45, -s * 0.16, s * 0.8, -s * 0.13);
    g.quadraticCurveTo(s * 0.5, -s * 0.07, s * 0.4, -s * 0.06); g.lineTo(-s * 0.4, -s * 0.06); g.quadraticCurveTo(-s * 0.5, -s * 0.07, -s * 0.75, -s * 0.12); g.fill();
    g.fillRect(-s * 0.34, -s * 0.07, s * 0.68, s * 0.5);
    // 瓦の線
    g.strokeStyle = "rgba(160,110,90,.25)"; g.lineWidth = Math.max(1, s * 0.004);
    for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(i * s * 0.05, -s * 0.37); g.lineTo(i * s * 0.08, -s * 0.08); g.stroke(); }
    // 夕日が当たる屋根のふち
    g.strokeStyle = "rgba(255,170,100,.35)"; g.lineWidth = Math.max(1, s * 0.006);
    g.beginPath(); g.moveTo(-s * 0.75, -s * 0.12); g.quadraticCurveTo(-s * 0.4, -s * 0.16, -s * 0.2, -s * 0.38); g.lineTo(s * 0.25, -s * 0.38); g.stroke();
    // 柱のあいだから漏れるあかり
    g.globalCompositeOperation = "lighter";
    for (let i = -2; i <= 2; i++) { g.fillStyle = "rgba(255,150,70,.18)"; g.fillRect(i * s * 0.12 - s * 0.04, -s * 0.03, s * 0.08, s * 0.3); }
    g.restore();
  }
  function lantern(x, y, s) {
    g.fillStyle = "#0a0808";
    g.beginPath(); g.moveTo(x - s * 0.9, y - s * 1.6); g.lineTo(x, y - s * 2.1); g.lineTo(x + s * 0.9, y - s * 1.6); g.closePath(); g.fill();
    g.fillRect(x - s * 0.5, y - s * 1.6, s, s * 0.8); g.fillRect(x - s * 0.2, y - s * 0.8, s * 0.4, s * 1.2); g.fillRect(x - s * 0.6, y + s * 0.3, s * 1.2, s * 0.3);
    const f = 0.8 + 0.2 * Math.sin(S.t * 7 + x) * Math.sin(S.t * 3.1);
    g.save(); g.globalCompositeOperation = "lighter";
    g.fillStyle = "rgba(255,170,80," + 0.8 * f + ")"; g.fillRect(x - s * 0.3, y - s * 1.45, s * 0.6, s * 0.5);
    glowDot(x, y - s * 1.2, s * 5, "255,150,60", 0.3 * f); g.restore();
  }

  // 3 雲の上の城：夕焼けの雲海。遠くの峰に城、金色の日が沈む
  function bg3() {
    drawTex(texture("s3", (u, v, as) => {
      let c = ramp(v, [[0, [30, 26, 52]], [0.3, [110, 70, 90]], [0.48, [235, 150, 80]], [0.56, [255, 214, 140]], [0.6, [180, 120, 110]], [1, [60, 46, 66]]]);
      const n = fbm(N1, u * 3 * as, v * 5);
      if (v < 0.5) c = mixc(c, [70, 44, 60], sst(0.1, 0.5, n) * 0.6 * (1 - v * 1.5));
      // 雲海（下半分）：もこもこの上の面が日に照らされる
      if (v > 0.56) {
        const m = fbm(N2, u * 4 * as, v * 9, 5), top = 0.6 + 0.05 * m;
        if (v > top) { const lit = sst(0.2, -0.3, fbm(N3, u * 6 * as, v * 14, 3)) * (1 - (v - top) * 1.6); c = mixc([70, 54, 80], [255, 200, 150], Math.max(0, lit)); }
      }
      return c;
    }));
    // 沈む日
    const sx = W * 0.5, sy = H * 0.56;
    glowDot(sx, sy, Math.min(W, H) * 0.6, "255,190,100", 0.35);
    g.fillStyle = "rgba(255,236,190,.95)"; g.beginPath(); g.arc(sx, sy, Math.min(W, H) * 0.07, Math.PI, 0); g.fill();
    // 遠い峰と城（右）
    const s = Math.min(W, H) * 0.5, cx = W * 0.82, cy = H * 0.6;
    g.fillStyle = "#1a1220"; g.beginPath(); g.moveTo(cx - s * 0.7, cy + s * 0.05); g.quadraticCurveTo(cx - s * 0.2, cy - s * 0.25, cx, cy - s * 0.27); g.quadraticCurveTo(cx + s * 0.25, cy - s * 0.25, cx + s * 0.8, cy + s * 0.05); g.fill();
    castle(cx, cy - s * 0.26, s * 0.42);
    // 流れる雲のすじ
    mist(0.6, "255,220,190", 0.25, 0.015);
    mist(0.82, "255,210,180", 0.3, 0.03);
    vignette(0.5);
  }
  function castle(x, y, s) {
    g.save(); g.translate(x, y); g.fillStyle = "#120c16";
    // 石垣
    g.beginPath(); g.moveTo(-s * 0.5, 0); g.quadraticCurveTo(-s * 0.42, -s * 0.12, -s * 0.36, -s * 0.22); g.lineTo(s * 0.36, -s * 0.22); g.quadraticCurveTo(s * 0.42, -s * 0.12, s * 0.5, 0); g.fill();
    // 天守（3層の屋根）
    const tier = (yy, w, h) => { g.fillRect(-w * 0.36, yy - h, w * 0.72, h); g.beginPath(); g.moveTo(-w * 0.62, yy - h * 0.95); g.quadraticCurveTo(-w * 0.3, yy - h * 1.05, -w * 0.18, yy - h * 1.45); g.lineTo(w * 0.18, yy - h * 1.45); g.quadraticCurveTo(w * 0.3, yy - h * 1.05, w * 0.62, yy - h * 0.95); g.fill(); };
    tier(-s * 0.22, s * 0.62, s * 0.14); tier(-s * 0.42, s * 0.46, s * 0.12); tier(-s * 0.6, s * 0.32, s * 0.11);
    // しゃちほこの光る点・窓のあかり
    g.globalCompositeOperation = "lighter";
    for (const [wx, wy] of [[-0.12, -0.28], [0, -0.28], [0.12, -0.28], [-0.06, -0.48], [0.06, -0.48]]) { g.fillStyle = "rgba(255,180,90,.7)"; g.fillRect(wx * s - s * 0.02, wy * s, s * 0.04, s * 0.04); }
    glowDot(0, -s * 0.78, s * 0.08, "255,215,120", 0.8);
    g.restore();
  }

  // 4 墨の渦：赤い月の前で、墨が大きく渦を巻く（ラスボス）
  function bg4() {
    const sw = texture("s4", (u, v, as) => {
      const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y), a = Math.atan2(y, x);
      const n = fbm(N1, Math.cos(a + r * 7) * 2 + r * 3, Math.sin(a + r * 7) * 2, 5);
      let c = ramp(sst(-0.5, 0.6, n), [[0, [4, 3, 5]], [0.5, [26, 12, 16]], [0.8, [70, 20, 24]], [1, [140, 30, 30]]]);
      c = mixc(c, [6, 4, 6], sst(0.45, 0.9, r));
      return c;
    });
    // 渦をゆっくり回す
    g.save(); g.translate(W / 2, H * 0.45); g.rotate(S.t * 0.04); const D = Math.hypot(W, H) * 1.05; g.drawImage(sw, -D / 2, -D / 2, D, D); g.restore();
    // 赤い月
    const mr = Math.min(W, H) * 0.2;
    glowDot(W / 2, H * 0.4, mr * 3, "200,20,20", 0.35);
    g.fillStyle = "rgba(150,14,18,.75)"; g.beginPath(); g.arc(W / 2, H * 0.4, mr, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,80,60,.5)"; g.lineWidth = U * 0.3; g.stroke();
    // 赤い稲妻（ときどき）
    if (S.bolt > 0) { g.save(); g.globalAlpha = S.bolt; g.strokeStyle = "rgba(255,90,70,.9)"; g.lineWidth = U * 0.4; g.shadowColor = "#ff3020"; g.shadowBlur = U * 3; g.beginPath(); let x = S.boltX, y = 0; g.moveTo(x, y); while (y < H * 0.6) { x += rnd(-1, 1) * U * 4; y += U * rnd(3, 6); g.lineTo(x, y); } g.stroke(); g.restore(); g.fillStyle = "rgba(255,60,40," + 0.12 * S.bolt + ")"; g.fillRect(0, 0, W, H); }
    // 上から垂れる墨
    g.fillStyle = "#050305";
    for (let i = 0; i < 9; i++) { const x = W * (i + 0.5) / 9 + Math.sin(i * 7.3) * U * 4, len = H * (0.05 + 0.08 * (0.5 + 0.5 * Math.sin(S.t * 0.4 + i * 2.1))), w = U * (1.2 + (i % 3)); g.beginPath(); g.moveTo(x - w, 0); g.lineTo(x - w * 0.5, len); g.arc(x, len, w * 0.6, Math.PI, 0, true); g.lineTo(x + w, 0); g.fill(); }
    vignette(0.75);
  }

  // ------------------------------------------------------------------
  // ボス（AI の絵 bosses/n.jpg があれば使う。なければ墨の影で描く）
  // ------------------------------------------------------------------
  // mx, my：絵の中の、読みが出てくる場所（絵の中心から、絵の幅を1とした割合）
  // eyes：目の位置（同じ割合）。待っている間ずっと光らせ、撃つ前に強く光る（2026-12-14 Ryotaさん「みんな直立だから動きが欲しい」）
  const IMG = {
    1: { mx: -0.01, my: -0.07, eyes: [[-0.045, -0.105], [0.022, -0.11]] },
    2: { mx: 0, my: -0.06, eyes: [[-0.049, -0.156], [0.043, -0.158]] },
    3: { mx: 0, my: -0.175, eyes: [[-0.03, -0.227], [0.029, -0.227]] },
    4: { mx: 0, my: -0.06, eyes: [[-0.038, -0.128], [0.034, -0.124]] },
  };
  // 待っている間の動き（絵は傾けない。動かすのは位置と大きさだけ）。dx, dy は絵の大きさに対する割合、sx, sy は伸び縮み
  //   1 筆の付喪神：火のように左右へゆらめく  2 墨の大入道：重く息をする  3 からくり武者：カクッ、カクッと歯車のように動く  4 大魔神：宙に浮いて上下する
  // どのボスも、ときどき前へぐっと迫ってくる（大きくなって戻る）
  function idle(n) {
    const t = S.t, st = t - S.stageT;
    let dx = 0, dy = 0, sx = 1, sy = 1;
    if (n === 1) { dx = Math.sin(t * 1.3) * 0.022 + Math.sin(t * 3.7) * 0.004; dy = Math.sin(t * 2.6) * 0.006; sy = 1 + Math.sin(t * 2.6 + 1) * 0.012; }
    else if (n === 2) { const b = Math.sin(t * 1.25); sy = 1 + b * 0.028; sx = 1 - b * 0.008; dy = -b * 0.012; dx = Math.sin(t * 0.45) * 0.012; }
    else if (n === 3) {
      // 0.6秒ごとに次の位置へすばやく移って止まる（からくりらしいカクカクした動き）
      const k = Math.floor(t / 0.6), u = Math.min(1, (t / 0.6 - k) * 5), sm = u * u * (3 - 2 * u);
      const pos = (i) => [[0, 0], [0.012, -0.006], [0.012, 0.004], [-0.004, -0.008], [-0.014, 0], [-0.006, 0.006]][((i % 6) + 6) % 6];
      const a0 = pos(k - 1), a1 = pos(k); dx = lerp(a0[0], a1[0], sm); dy = lerp(a0[1], a1[1], sm);
      if (u < 1 && u > 0.6) dy += 0.003; // 止まるときの小さな反動
    }
    else if (n === 4) { dy = Math.sin(t * 0.9) * 0.028; sx = sy = 1 + Math.sin(t * 0.9 + 1.2) * 0.014; dx = Math.sin(t * 0.37) * 0.01; }
    // ときどき迫る：7〜10秒に1回、1.2秒かけて 6% 大きくなって戻る
    const per = 7 + n, ph = ((st + n * 1.7) % per) / 1.2;
    if (st > 2 && ph < 1) { const z = Math.sin(ph * Math.PI) * 0.06; sx += z; sy += z; dy += z * 0.15; }
    return { dx, dy, sx, sy };
  }
  // 絵を読み、ふちをぼかした canvas にして done(c) に渡す。無ければ何もしない
  function loadBoss(file, done) {
    const im = new Image();
    im.onload = () => {
      const N = 900, c = document.createElement("canvas"); c.width = c.height = N;
      const x = c.getContext("2d"); x.drawImage(im, 0, 0, N, N);
      x.globalCompositeOperation = "destination-in";
      const rg = x.createRadialGradient(N / 2, N / 2, N * 0.16, N / 2, N / 2, N * 0.5);
      rg.addColorStop(0, "rgba(0,0,0,1)"); rg.addColorStop(0.45, "rgba(0,0,0,.8)"); rg.addColorStop(0.75, "rgba(0,0,0,.35)"); rg.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = rg; x.fillRect(0, 0, N, N);
      done(c); im.src = "";
    };
    im.onerror = () => {};
    im.src = "bosses/" + file;
  }
  // 立ち姿（n.jpg）・攻撃の絵（n-atk.jpg）・やられの絵（n-hit.jpg）。攻撃とやられは、あれば撃つとき・倒したときだけ切り替える（2026-12-14）
  for (const n of Object.keys(IMG)) {
    loadBoss(n + ".jpg", (c) => (IMG[n].c = c));
    loadBoss(n + "-atk.jpg", (c) => (IMG[n].atk = c));
    loadBoss(n + "-hit.jpg", (c) => (IMG[n].hit = c));
  }
  // ボスごとの攻撃。wind：ためる秒数（読みはこの秒数だけ遅れて出る）。col：光の色
  const ATK = {
    1: { wind: 0.3, shake: 1, col: "255,80,60", pose: [{ k: 0.95, ly: -0.03 }, { k: 1.22 }] },
    2: { wind: 0.4, shake: 1.3, col: "255,150,70", pose: [{ k: 0.94 }, { k: 1.2 }] },
    3: { wind: 0.45, shake: 1.3, col: "120,200,255", jit: true, pose: [{ k: 0.96, ly: -0.02 }, { k: 1.18 }] },
    4: { wind: 0.65, shake: 2.4, col: "255,40,40", pose: [{ k: 0.97 }, { k: 1.16 }] },
  };
  // ボスのまわりの細かい動き（g はボスの中心に移した状態）
  //   1 毛先から火の粉が上がる  2 体のふちから墨のもやがにじみ出る  3 両肩から蒸気がシュッと噴く  4 赤い火の粉と墨のすじが渦へ吸われる
  function idleFx(n, D, v) {
    const dt = S.dt, wx = (x) => x, P = S.bossFx || (S.bossFx = []);
    const add = (o) => { if (P.length < 160) P.push(o); };
    if (n === 1 && Math.random() < dt * 22) add({ x: rnd(-0.18, 0.15) * D, y: rnd(-0.38, -0.2) * D, vx: rnd(-0.03, 0.03) * D, vy: -rnd(0.08, 0.2) * D, r: D * rnd(0.003, 0.008), life: rnd(0.8, 1.6), t: 0, col: Math.random() < 0.5 ? "255,90,40" : "255,190,90", add: true });
    if (n === 2 && Math.random() < dt * 6) { const s = Math.random() < 0.5 ? -1 : 1; add({ x: s * rnd(0.22, 0.32) * D, y: rnd(-0.15, 0.3) * D, vx: s * rnd(0.02, 0.05) * D, vy: -rnd(0.01, 0.04) * D, r: D * rnd(0.05, 0.09), grow: D * 0.06, life: rnd(2, 3), t: 0, col: "12,10,14", a: 0.45 }); }
    if (n === 3) { S.steamT = (S.steamT || 0) - dt; if (S.steamT < 0) { S.steamT = rnd(1.4, 2.6); const s = Math.random() < 0.5 ? -1 : 1; for (let i = 0; i < 9; i++) add({ x: s * 0.2 * D, y: -0.13 * D, vx: s * rnd(0.05, 0.16) * D, vy: -rnd(0.08, 0.2) * D, r: D * rnd(0.012, 0.025), grow: D * 0.08, life: rnd(0.6, 1.1), t: 0, col: "235,235,240", a: 0.4 }); } }
    if (n === 4 && Math.random() < dt * 18) { const an = rnd(0, TAU), R = D * rnd(0.35, 0.5); add({ x: Math.cos(an) * R, y: Math.sin(an) * R * 0.8, vx: -Math.cos(an + 0.6) * D * 0.12, vy: -Math.sin(an + 0.6) * D * 0.1, r: D * rnd(0.003, 0.007), life: rnd(1, 1.8), t: 0, col: "255,60,40", add: true }); }
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.t += dt; if (p.t > p.life) { P.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; if (p.grow) p.r += p.grow * dt;
      const k = 1 - p.t / p.life;
      if (p.add) { g.globalCompositeOperation = "lighter"; glowDot(p.x, p.y, p.r * 2.6, p.col, 0.9 * k); g.globalCompositeOperation = "source-over"; }
      else glowDot(p.x, p.y, p.r, p.col, (p.a || 0.4) * k * Math.min(1, p.t * 3));
    }
  }
  // 墨の影のボス（絵が無いとき）。輪郭の外に墨がにじみ、目と口が光る
  function inkBoss(n, D, a, lt) {
    const t = S.t, col = ATK[n].col;
    g.save();
    // にじむ墨のかたまり（ノイズで輪郭をゆらす）
    const shape = {
      1: (an) => 0.36 + 0.08 * Math.sin(an * 3 + 1) + (Math.sin(an) < -0.3 ? 0.12 * Math.abs(Math.sin(an * 9 + t)) : 0), // 筆の付喪神：上に毛先が逆立つ
      2: (an) => 0.42 + 0.04 * Math.sin(an * 2), // 大入道：まるい大きな頭
      3: (an) => 0.36 + (Math.sin(an) < -0.5 ? 0.16 * Math.max(0, Math.cos(an * 4)) : 0) + 0.04 * Math.sin(an * 6), // 武者：兜の角
      4: (an) => 0.42 + 0.07 * Math.sin(an * 5 + t * 0.6) + (Math.sin(an) < -0.2 ? 0.1 : 0), // 魔神
    }[n];
    for (let layer = 3; layer >= 0; layer--) {
      g.beginPath();
      for (let i = 0; i <= 64; i++) {
        const an = (i / 64) * TAU, wob = N1(Math.cos(an) * 2 + t * 0.3 + layer, Math.sin(an) * 2 + n) * 0.06;
        const r = D * (shape(an) + wob + layer * 0.025);
        const px = Math.cos(an) * r, py = Math.sin(an) * r * 1.1;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.closePath(); g.fillStyle = layer ? "rgba(8,6,10," + (0.3 - layer * 0.06) + ")" : "#060407"; g.fill();
    }
    // 白い面（付喪神・武者は仮面）
    if (n === 1 || n === 3) { g.fillStyle = n === 1 ? "rgba(230,224,210,.92)" : "rgba(40,36,44,.95)"; g.beginPath(); g.ellipse(0, -D * 0.04, D * 0.16, D * 0.2, 0, 0, TAU); g.fill(); }
    // 目
    const eyeY = -D * 0.08, ex = D * 0.08, ek = 0.7 + 0.3 * a + 0.2 * Math.sin(t * 3);
    g.globalCompositeOperation = "lighter";
    for (const sx of [-1, 1]) { glowDot(sx * ex, eyeY, D * 0.06 * ek, col, 0.9); glowDot(sx * ex, eyeY, D * 0.015, "255,240,220", 1); }
    // 口（読みが出てくる所）
    glowDot(0, D * 0.1, D * (0.06 + 0.08 * a), col, 0.5 + 0.4 * a);
    g.restore();
  }
  const imgSize = (p) => p.s * (W < H ? (S.stage === 4 ? 3.1 : 3.4) : (S.stage === 4 ? 2.5 : 2.9));
  function bossPos() {
    const final = S.stage === 4, tall = W < H;
    const top = Math.max(0, Math.min(H * 0.5, (opt && opt.top && opt.top()) || 0));
    if (top > 0) { const h = H - top; return { x: W / 2, y: top + h * (final ? 0.4 : 0.38), s: Math.min(W, h) * (final ? 0.3 : 0.28) }; }
    return { x: W / 2, y: H * (final ? 0.38 : 0.36), s: Math.min(W, H) * (final ? (tall ? 0.3 : 0.34) : (tall ? 0.27 : 0.3)) };
  }
  function mouth() {
    const p = bossPos(), im = IMG[S.stage];
    if (im && im.c) { const D = imgSize(p), v = idle(S.stage); return [p.x + D * (v.dx + im.mx * v.sx), p.y + D * (v.dy + im.my * v.sy)]; }
    return [p.x, p.y + p.s * 0.3];
  }
  function drawBoss() {
    if (!(S.stage >= 1 && S.stage <= 4)) return;
    const st = S.t - S.stageT, p = bossPos();
    const k = Math.min(1, st / 1.6), e = 1 - Math.pow(1 - k, 3);
    let alpha = e;
    if (S.defeatT >= 0) { const d = S.t - S.defeatT; if (d > 1.6) return; alpha = Math.max(0, 1 - d / 1.6); }
    const bob = Math.sin(S.t * 1.1) * p.s * 0.025;
    const A = ATK[S.stage];
    const lt = S.lungeT >= 0 ? S.t - S.lungeT : 9, T1 = A.wind, T2 = T1 + 0.2;
    const ease = (u) => 1 - Math.pow(1 - u, 3), smooth = (u) => u * u * (3 - 2 * u);
    const REST = { k: 1 }, P0 = A.pose[0], P1 = A.pose[1];
    const mix = (a0, a1, w) => ({ k: lerp(a0.k, a1.k, w), ly: lerp(a0.ly || 0, a1.ly || 0, w) });
    let q = mix(REST, REST, 0), flash = 0, wu = 0;
    if (lt < T1) { wu = lt / T1; q = mix(REST, P0, Math.sin(wu * Math.PI / 2)); }
    else if (lt < T2) { const u = (lt - T1) / 0.2; q = mix(P0, P1, ease(u)); flash = 1 - u * 0.4; }
    else if (lt < T2 + 1) { const u = lt - T2; q = mix(P1, REST, smooth(u)); flash = Math.max(0, 0.6 - u * 1.5); }
    if (lt >= T1 && !S.lungeHit) { S.lungeHit = true; S.shakeT = S.t; S.shakeK = A.shake; if (S.stage === 4) { S.bolt = 1; S.boltX = p.x + rnd(-0.3, 0.3) * W; } }
    g.save(); g.globalAlpha = alpha;
    if (S.defeatT >= 0) { const d = S.t - S.defeatT; g.translate(rnd(-1, 1) * U * 2, rnd(-1, 1) * U * 2); g.filter = "brightness(" + (1 + d * 3) + ")"; }
    const im = IMG[S.stage];
    const D = (im && im.c ? imgSize(p) : p.s * 2.4) * (0.92 + 0.08 * e) * (1 + Math.sin(S.t * 0.7) * 0.01);
    g.translate(p.x, p.y + bob + (1 - e) * p.s * 0.3);
    if (A.jit && lt < T1) g.translate(rnd(-1, 1) * D * 0.008 * wu, rnd(-1, 1) * D * 0.008 * wu);
    const [mx0, my0] = im && im.c ? [D * im.mx, D * im.my] : [0, D * 0.1];
    if (q.k !== 1 || q.ly) { g.translate(mx0, my0 + q.ly * D); g.scale(q.k, q.k); g.translate(-mx0, -my0); }
    const v = idle(S.stage);
    if (S.defeatT < 0) { g.translate(v.dx * D, v.dy * D); g.scale(v.sx, v.sy); }
    // ボスのうしろの気配（大魔神は赤い光が脈打つ、大入道は墨のもや）
    if (S.stage === 4) { g.save(); g.globalCompositeOperation = "lighter"; glowDot(0, -D * 0.1, D * 0.62, "200,20,20", 0.16 + 0.1 * Math.sin(S.t * 1.8)); g.restore(); }
    if (flash > 0) g.filter = "brightness(" + (1 + flash * 0.7) + ")";
    if (im && im.c) {
      const sh = g.createRadialGradient(0, 0, D * 0.2, 0, 0, D * 0.85);
      sh.addColorStop(0, "rgba(4,3,6,.6)"); sh.addColorStop(1, "rgba(4,3,6,0)");
      g.fillStyle = sh; g.beginPath(); g.arc(0, 0, D * 0.85, 0, TAU); g.fill();
      // 攻撃の絵：ために入ったら0.15秒で切り替え、撃ってから0.7秒で戻す。やられの絵：倒したあいだずっと
      let aw = 0;
      if (im.atk && S.defeatT < 0) { if (lt < T1) aw = Math.min(1, lt / 0.15); else if (lt < T2 + 0.5) aw = 1; else aw = Math.max(0, 1 - (lt - T2 - 0.5) / 0.2); }
      const hw = im.hit && S.defeatT >= 0 ? Math.min(1, (S.t - S.defeatT) / 0.1) : 0;
      const ga = g.globalAlpha, top = hw > 0 ? im.hit : im.atk, tw = hw > 0 ? hw : aw;
      S.poseW = tw; // 切り替えた絵では目の位置がちがうので、目の光を消す
      if (tw < 1) g.drawImage(im.c, -D / 2, -D / 2, D, D);
      if (tw > 0) { g.globalAlpha = ga * tw; g.drawImage(top, -D / 2, -D / 2, D, D); g.globalAlpha = ga; }
    } else inkBoss(S.stage, D, S.attack, lt);
    g.filter = "none";
    const a = Math.min(1, S.attack * (0.5 + 0.5 * (lt < T1 ? wu : 1)) + flash * 0.6);
    // 目の光：ふだんはゆっくり明滅、撃つ前（ため）に強く光る。からくり武者はときどきチカッとまたたく
    if (im && im.c && im.eyes) {
      g.save(); g.globalCompositeOperation = "lighter";
      let k = 0.45 + 0.2 * Math.sin(S.t * 2.2) + 0.9 * Math.max(a, lt < T1 ? wu : 0);
      if (S.stage === 3 && (S.t % 2.3) < 0.12) k *= 0.2;
      k *= 1 - (S.poseW || 0);
      for (const [ex, ey] of im.eyes) { glowDot(ex * D, ey * D, D * (0.035 + 0.03 * k), A.col, Math.min(1, 0.55 * k)); glowDot(ex * D, ey * D, D * 0.012, "255,245,230", Math.min(1, 0.5 * k)); }
      g.restore();
    }
    if (S.defeatT < 0) idleFx(S.stage, D, v);
    // 口の光：攻撃の絵があるときは顔が見えるよう弱く
    const mk = im && im.atk ? 0.3 : 1;
    if (a > 0.01) { g.globalCompositeOperation = "lighter"; glowDot(mx0, my0, D * (0.12 + 0.1 * a), A.col, 0.7 * a * mk); }
    g.restore();
    // 撃つ瞬間：墨のしぶきが輪になって広がる
    if (S.defeatT < 0 && lt >= T1 && lt < T1 + 0.8) {
      const u = (lt - T1) / 0.8, [qx, qy] = mouth(), R = Math.max(W, H);
      g.save(); g.strokeStyle = "rgba(10,6,10," + 0.7 * (1 - u) + ")"; g.lineWidth = U * 3 * (1 - u);
      g.beginPath(); g.arc(qx, qy, R * 0.05 + R * 0.6 * (1 - Math.pow(1 - u, 2)), 0, TAU); g.stroke();
      g.globalCompositeOperation = "lighter"; g.strokeStyle = "rgba(" + A.col + "," + 0.5 * (1 - u) + ")"; g.lineWidth = U * 1.2 * (1 - u);
      g.beginPath(); g.arc(qx, qy, R * 0.04 + R * 0.55 * (1 - Math.pow(1 - u, 2)), 0, TAU); g.stroke(); g.restore();
      if (S.stage === 4 && u < 0.3) { g.fillStyle = "rgba(255,230,225," + 0.5 * (1 - u / 0.3) + ")"; g.fillRect(0, 0, W, H); }
    }
  }

  // ------------------------------------------------------------------
  // 書いた字が飛ぶ・斬る・墨の爆発・画面に付く墨
  // ------------------------------------------------------------------
  function toCanvas(p) { if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null; const r = cv.getBoundingClientRect(); return [p[0] - r.left, p[1] - r.top]; }
  function drawFx(dt) {
    // 煙（墨のけむり）
    S.smoke = S.smoke.filter((p) => {
      p.t += dt; p.r += dt * U * (p.grow || 6); p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
      const k = p.t / p.life, a = Math.max(0, (p.a || 0.35) * (1 - k));
      const sg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      sg.addColorStop(0, "rgba(" + p.c + "," + a + ")"); sg.addColorStop(1, "rgba(" + p.c + ",0)");
      g.fillStyle = sg; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
      return p.t < p.life;
    });
    // 書いた字：下から弧をえがいて飛び、金の粉の尾を引く。着いたら斬る
    S.shots = S.shots.filter((m) => {
      m.p += dt / m.dur;
      if (m.track) { const q = toCanvas(m.track()); if (q) { m.x1 = q[0]; m.y1 = q[1]; } }
      const p = Math.min(1, m.p), e = 1 - Math.pow(1 - p, 2.2);
      const qx = lerp(m.x0, m.x1, 0.5) + m.curve * U * 20, qy = Math.min(m.y0, m.y1) - H * 0.12;
      const x = (1 - e) * (1 - e) * m.x0 + 2 * (1 - e) * e * qx + e * e * m.x1, y = (1 - e) * (1 - e) * m.y0 + 2 * (1 - e) * e * qy + e * e * m.y1;
      m.trail.push([x, y]); if (m.trail.length > 18) m.trail.shift();
      for (let i = 0; i < 3; i++) S.smoke.push({ x: x + rnd(-1, 1) * U, y: y + rnd(-1, 1) * U, r: U * rnd(0.3, 0.8), t: 0, life: rnd(0.3, 0.7), c: "255,210,120", vx: rnd(-6, 6) * U, vy: rnd(-2, 6) * U, a: 0.6, grow: 2 });
      g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
      for (let i = 1; i < m.trail.length; i++) { const w = i / m.trail.length, a0 = m.trail[i - 1], b0 = m.trail[i]; g.strokeStyle = "rgba(255,200,90," + 0.5 * w + ")"; g.lineWidth = U * 3.2 * w; g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(b0[0], b0[1]); g.stroke(); }
      glowDot(x, y, U * 12, "255,200,100", 0.55);
      g.restore();
      const s = m.size * (1.15 - 0.45 * e);
      if (m.glyph) { g.save(); g.translate(x, y); g.rotate(m.spin * (1 - e)); g.shadowColor = "#ffcc55"; g.shadowBlur = U * 3; g.drawImage(m.glyph, -s / 2, -s / 2 * m.glyph.height / m.glyph.width, s, s * m.glyph.height / m.glyph.width); g.restore(); }
      if (p >= 1) { slash(m.x1, m.y1, 1); inkBoom(m.x1, m.y1, 1); if (m.done) m.done(); return false; }
      return true;
    });
    // 斬撃の筋（金色の筆の払い）
    S.slashes = S.slashes.filter((s) => {
      s.t += dt; const u = Math.min(1, s.t / 0.16), f = s.t < 0.25 ? 1 : Math.max(0, 1 - (s.t - 0.25) / 0.4);
      g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
      const x0 = s.x - Math.cos(s.a) * s.L, y0 = s.y - Math.sin(s.a) * s.L, x1 = lerp(x0, s.x + Math.cos(s.a) * s.L, u), y1 = lerp(y0, s.y + Math.sin(s.a) * s.L, u);
      for (const [lw, c] of [[U * 6, "255,170,60," + 0.35 * f], [U * 2.4, "255,225,150," + 0.8 * f], [U * 0.8, "255,255,245," + f]]) { g.strokeStyle = "rgba(" + c + ")"; g.lineWidth = lw * s.k; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
      g.restore(); return s.t < 0.7;
    });
    // 爆発：墨のしぶき＋金の火花
    S.booms = S.booms.filter((b) => {
      b.t += dt; const t = b.t;
      g.save(); g.globalCompositeOperation = "lighter";
      if (t < 0.12) glowDot(b.x, b.y, U * 18 * b.k, "255,240,200", 1 - t / 0.12);
      b.sp.forEach((p) => { if (t > p.life) return; const px = p.x, py = p.y; p.vx *= 0.93; p.vy = p.vy * 0.93 + 25 * U * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.globalAlpha = 1 - t / p.life; g.strokeStyle = p.c; g.lineWidth = p.w; g.beginPath(); g.moveTo(px, py); g.lineTo(p.x + (p.x - px) * 1.5, p.y + (p.y - py) * 1.5); g.stroke(); });
      g.restore();
      // 墨の玉：飛び散って尾を引き、重さで落ちる
      b.ink.forEach((p) => { if (t > p.life) return; p.vy += 50 * U * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.globalAlpha = Math.min(1, 2.5 * (1 - t / p.life)); g.fillStyle = "#080508"; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill(); g.beginPath(); g.ellipse(p.x - p.vx * 0.02, p.y - p.vy * 0.02, p.r * 0.6, p.r * 1.6, Math.atan2(p.vy, p.vx) + Math.PI / 2, 0, TAU); g.fill(); });
      g.globalAlpha = 1;
      if (t < 0.5) { const u = t / 0.5; g.strokeStyle = "rgba(10,6,10," + (1 - u) * 0.8 + ")"; g.lineWidth = U * 4 * (1 - u) * b.k; g.beginPath(); g.arc(b.x, b.y, U * (4 + 40 * u) * b.k, 0, TAU); g.stroke(); }
      return t < 1.8;
    });
  }
  function slash(x, y, k) {
    const a0 = rnd(-0.9, -0.5);
    S.slashes.push({ x, y, a: a0, L: U * 22 * k, k, t: 0 }, { x, y, a: a0 + 1.5 + rnd(-0.2, 0.2), L: U * 18 * k, k: k * 0.8, t: -0.08 });
  }
  function inkBoom(x, y, k) {
    const cols = ["#fff6d6", "#ffe08a", "#ffc04d", "#ff9a3c"];
    for (let i = 0; i < 8 * k; i++) S.smoke.push({ x: x + rnd(-4, 4) * U * k, y: y + rnd(-3, 3) * U * k, r: U * rnd(3, 6) * k, t: 0, life: rnd(1.2, 2), c: "14,10,14", vx: rnd(-8, 8) * U * k, vy: rnd(-10, -2) * U, a: 0.6, grow: 7 });
    S.booms.push({ x, y, k, t: 0,
      sp: Array.from({ length: Math.round(70 * k) }, () => { const a = rnd(0, TAU), v = rnd(30, 140) * U * k; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: rnd(0.25, 0.7) * U, c: cols[Math.floor(Math.random() * cols.length)], life: rnd(0.4, 1.1) }; }),
      ink: Array.from({ length: Math.round(22 * k) }, () => { const a = rnd(0, TAU), v = rnd(20, 80) * U * k; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20 * U, r: U * rnd(0.4, 1.4) * k, life: rnd(0.8, 1.5) }; }),
    });
    if (k >= 1.2) { S.flashT = S.t; S.flashA = Math.min(0.5, 0.2 * k); S.flashCol = "255,245,225"; }
  }
  // 画面に付く墨（時間切れ）：大きなしみ＋飛び散り＋下へ垂れるすじ
  function splat(x, y) {
    const R = Math.min(W, H);
    const blobs = Array.from({ length: 14 }, (_, i) => { const a = rnd(0, TAU), d = i ? R * rnd(0.05, 0.3) : 0; return { x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: i ? R * rnd(0.015, 0.06) : R * 0.16 }; });
    const drips = Array.from({ length: 8 }, () => ({ x: x + rnd(-0.18, 0.18) * R, y: y + rnd(0, 0.1) * R, w: R * rnd(0.008, 0.02), len: R * rnd(0.15, 0.45) }));
    const seed = Math.random() * 100;
    S.splats.push({ blobs, drips, seed, t: 0 });
  }
  function drawSplats(dt) {
    S.splats = S.splats.filter((s) => {
      s.t += dt; const a = s.t < 1.9 ? 1 : Math.max(0, 1 - (s.t - 1.9) / 0.8), grow = Math.min(1, s.t / 0.12);
      g.save(); g.globalAlpha = 0.93 * a; g.fillStyle = "#070407";
      for (const b of s.blobs) { g.beginPath(); for (let i = 0; i <= 24; i++) { const an = (i / 24) * TAU, r = b.r * grow * (0.8 + 0.35 * N2(Math.cos(an) * 1.5 + s.seed, Math.sin(an) * 1.5 + b.x * 0.01)); const px = b.x + Math.cos(an) * r, py = b.y + Math.sin(an) * r; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.fill(); }
      g.save(); g.globalCompositeOperation = "source-over"; g.strokeStyle = "rgba(150,30,40,.55)"; g.lineWidth = Math.max(2, s.blobs[0].r * 0.04); g.beginPath(); { const b = s.blobs[0]; for (let i = 0; i <= 24; i++) { const an = (i / 24) * TAU, r = b.r * grow * (0.8 + 0.35 * N2(Math.cos(an) * 1.5 + s.seed, Math.sin(an) * 1.5 + b.x * 0.01)); const px = b.x + Math.cos(an) * r, py = b.y + Math.sin(an) * r; i ? g.lineTo(px, py) : g.moveTo(px, py); } } g.stroke(); g.fillStyle = "rgba(255,255,255,.18)"; g.beginPath(); g.ellipse(s.blobs[0].x - s.blobs[0].r * 0.35, s.blobs[0].y - s.blobs[0].r * 0.4, s.blobs[0].r * 0.25, s.blobs[0].r * 0.1, -0.5, 0, TAU); g.fill(); g.restore();
      for (const d of s.drips) { const l = d.len * Math.min(1, s.t / 1.6); g.fillRect(d.x - d.w / 2, d.y, d.w, l); g.beginPath(); g.arc(d.x, d.y + l, d.w * 0.9, 0, TAU); g.fill(); }
      // 赤いにじみ
      g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.25 * a; glowDot(s.blobs[0].x, s.blobs[0].y, s.blobs[0].r * 2.2, "200,20,30", 0.6);
      g.restore();
      return s.t < 2.7;
    });
  }

  // ------------------------------------------------------------------
  // 毎コマの描画
  // ------------------------------------------------------------------
  S.bolt = 0; S.boltT = 2; S.boltX = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - S.last) / 1000); S.last = now; S.t += dt; S.dt = dt;
    if (opt && opt.visible && !opt.visible()) return;
    if (cv.clientWidth !== W || cv.clientHeight !== H) resize();
    S.attack += (S.attackTo - S.attack) * Math.min(1, dt * 4);
    if (S.stage === 4) { S.boltT -= dt; if (S.boltT < 0) { S.bolt = 1; S.boltX = rnd(0.1, 0.9) * W; S.boltT = rnd(2, 5); } }
    S.bolt = Math.max(0, S.bolt - dt * 3);
    g.save();
    if (S.shakeT >= 0) { const d = S.t - S.shakeT, sk = S.shakeK || 1; if (d < 0.7 * sk) g.translate(rnd(-1, 1) * U * 2.5 * sk * (1 - d / (0.7 * sk)), rnd(-1, 1) * U * 2.5 * sk * (1 - d / (0.7 * sk))); }
    [bg0, bg1, bg2, bg3, bg4][S.stage]();
    drawBoss();
    drawFx(dt);
    paperGrain();
    g.restore();
    drawSplats(dt);
    if (S.flashT >= 0) { const d = S.t - S.flashT; if (d < 0.6) { g.fillStyle = "rgba(" + S.flashCol + "," + S.flashA * (1 - d / 0.6) + ")"; g.fillRect(0, 0, W, H); } }
  }
  requestAnimationFrame(frame);

  return {
    restage(n) { if (S.stage === 0 && n > 0 && S.warp) { S.flashT = S.t; S.flashA = 0.9; S.flashCol = "255,245,230"; } S.stage = n; S.stageT = S.t; S.defeatT = -1; S.warp = 0; S.charge = 0; S.chargeFrom = 0; S.num = 0; S.leaves = []; S.bossFx = []; },
    warp(on) { S.warp = on ? 1 : 0; S.warpT = on ? S.t : -1; if (on) { S.shakeT = S.t; S.shakeK = 1.4; } },
    charge(v) { S.chargeFrom = S.charge; S.charge = v; S.chargeT = S.t; },
    count(n) { S.num = n; S.numT = S.t; if (n) { S.shakeT = S.t; S.shakeK = 0.35; } },
    attack(v) { if (v > 0 && S.attackTo <= 0) { S.lungeT = S.t; S.lungeHit = false; } S.attackTo = v; },
    // 書いた字（glyph）を下の (sx, sy) から (x, y) へ飛ばす。着いたら斬って done()
    fire(x, y, done, track, glyph, from) {
      const t = toCanvas([x, y]); if (!t) { if (done) done(); return; }
      const f = (from && toCanvas(from)) || [W / 2, H * 0.92];
      S.shots.push({ x0: f[0], y0: f[1], x1: t[0], y1: t[1], track, glyph, size: Math.min(W, H) * 0.24, curve: rnd(-1, 1), spin: rnd(-0.4, 0.4), p: 0, dur: 0.55, trail: [], done });
    },
    boom(x, y, k) { inkBoom(x, y, k || 1.4); },
    splat(x, y) { const t = toCanvas([x, y]) || [W / 2, H / 2]; splat(t[0], t[1]); },
    defeat() { if (S.defeatT >= 0) return; S.defeatT = S.t; const p = bossPos(); [0, 0.2, 0.45, 0.75, 1.0].forEach((d, i) => setTimeout(() => { const x = p.x + rnd(-0.5, 0.5) * p.s, y = p.y + rnd(-0.4, 0.4) * p.s; inkBoom(x, y, 1 + i * 0.2); slash(x, y, 1.3); }, d * 1000)); },
    shake() { S.shakeT = S.t; S.shakeK = 1; },
    windup() { return ATK[S.stage] ? ATK[S.stage].wind : 0; },
    mouth,
  };
}
window.Scene = { init };
})();
