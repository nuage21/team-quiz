// =====================================================================
// 漢字ふりがなクイズの背景・敵・ミサイル（canvas で描く）
// 基地 → 海 → 空 → 宇宙 → ラスボス。絵はすべてここで一から描く（テレビ番組のセットや怪獣は写さない）
// 見た目の方針（2026-12-07 作り直し）：輪郭線とベタ塗りをやめ、暗いシルエット＋背後からのふちの光＋光る目・霧・光の粒で見せる
// 使い方：const sc = Scene.init(canvas, { visible: () => true })
//   sc.restage(n)  0 基地・1 海・2 空・3 宇宙・4 ラスボス（敵が出てくる動きも始まる）
//   sc.warp(on)    基地のトンネルを高速で進む（発進）
//   sc.attack(v)   敵が漢字を撃つ構え（0〜1。目やコアが強く光る）
//   sc.fire(x, y, done)  左右の下からミサイルを撃ち、着いたら done() を呼ぶ
//   sc.crack(x, y) 画面のガラスにひびが入る（時間切れで漢字がぶつかったとき）
//   sc.defeat()    敵を倒したときの爆発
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
    stage: 0, stageT: 0, warp: 0, speed: 0.12, ph: 0, attack: 0, attackTo: 0,
    defeatT: -1, shakeT: -1, lungeT: -1, lungeHit: false, missiles: [], booms: [], smoke: [], cracks: [], bolt: 0, boltT: 2, boltX: 0,
    stars: [], clouds: [], last: performance.now(), t: 0,
    charge: 0, warpT: -1, flashT: -1, flashA: 0, reticles: [], muzzles: [],
  };
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); U = Math.min(W, H) / 100;
  }
  addEventListener("resize", resize); resize();
  const star = (z) => ({ x: rnd(-1, 1), y: rnd(-1, 1), z: z ?? rnd(0.05, 1), tw: rnd(0, TAU) });
  const cloud = (z) => ({ x: rnd(-1.8, 1.8), y: rnd(0.05, 0.9), z: z ?? rnd(0.12, 1), s: rnd(0.7, 1.5) });
  for (let i = 0; i < 260; i++) S.stars.push(star());
  for (let i = 0; i < 34; i++) S.clouds.push(cloud());

  const VX = () => W / 2, VY = () => H * 0.44;

  // 山なみ（なめらかな波を重ねた稜線）
  function ridge(seed, base, amp, col) {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) {
      const u = x / W;
      const n = Math.sin(u * 7.1 + seed) * 0.5 + Math.sin(u * 17.3 + seed * 2.7) * 0.28 + Math.sin(u * 41 + seed * 5.1) * 0.12 + Math.abs(Math.sin(u * 3.3 + seed)) * 0.4;
      g.lineTo(x, base - amp * (0.35 + 0.5 * n));
    }
    g.lineTo(W, H); g.closePath(); g.fill();
  }
  function glowDot(x, y, r, col, a) {
    if (r <= 0 || a <= 0) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // ------------------------------------------------------------------
  // 背景
  // ------------------------------------------------------------------
  // 基地：金属パネルの8角形トンネル。発進前は警告灯が回り、誘導灯が奥から手前へ流れる。発進すると光の筋が飛ぶ
  function bgBase() {
    const cx = VX(), cy = VY(), R = Math.max(W, H), wv = S.warp, ch = S.charge;
    const bg = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.8);
    bg.addColorStop(0, wv ? "#dff4ff" : "#22344d"); bg.addColorStop(0.08, wv ? "#3a6a9a" : "#0d1828"); bg.addColorStop(1, "#010205");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const N = 22, rings = [];
    for (let i = 0; i < N; i++) { const d = ((i + S.ph) % N) / N; rings.push({ d, i, sc: Math.pow(d, 2.3) * R * 1.05 + U * 2 }); }
    rings.sort((a, b) => a.d - b.d);
    const pt = (sc, k) => { const a = (k / 8) * TAU + TAU / 16; return [cx + Math.cos(a) * sc, cy + Math.sin(a) * sc * 0.78]; };
    for (let j = 0; j < rings.length - 1; j++) {
      const A = rings[j], B = rings[j + 1], fog = Math.min(1, B.d * 1.4);
      for (let k = 0; k < 8; k++) {
        const [ax, ay] = pt(A.sc, k), [bx, by] = pt(A.sc, k + 1), [cx2, cy2] = pt(B.sc, k + 1), [dx, dy] = pt(B.sc, k);
        const side = Math.cos((k + 0.5) / 8 * TAU + TAU / 16 + Math.PI / 2);  // 上の面ほど明るい
        const lum = (18 + 26 * (0.5 - side * 0.5) + (B.i % 3 === 0 ? 8 : 0)) * fog;
        g.fillStyle = `rgb(${lum * 0.8 | 0},${lum * 0.95 | 0},${lum * 1.15 | 0})`;
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx2, cy2); g.lineTo(dx, dy); g.closePath(); g.fill();
      }
      // 区画のつなぎ目（光るふち）
      g.strokeStyle = `rgba(120,210,255,${0.08 + B.d * 0.35 + wv * 0.3})`; g.lineWidth = Math.max(0.5, B.d * U * 0.35);
      g.beginPath(); for (let k = 0; k <= 8; k++) { const [px, py] = pt(B.sc, k); k ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke();
      // 床の誘導灯：奥から手前へ流れる（カウントが進むほど速い）
      const chase = (Math.floor(S.t * (4 + ch * 14)) + B.i) % 4 === 0;
      for (const k of [1, 2]) { const [px, py] = pt(B.sc * 0.98, k + 0.5); glowDot(px, py, Math.max(1.5, B.d * U * (chase ? 3.2 : 1.6)), chase ? "255,170,60" : "255,120,40", B.d * (chase ? 1 : 0.35)); }
      // 天井の照明
      if (B.i % 2 === 0) { const [px, py] = pt(B.sc * 0.97, 5.5); glowDot(px, py, Math.max(2, B.d * U * 4), "190,230,255", B.d * 0.7); }
    }
    // 回る警告灯（左右の上）。カウント中だけ
    if (ch > 0 && !wv) {
      for (const [lx, ly, ph] of [[W * 0.12, H * 0.2, 0], [W * 0.88, H * 0.2, Math.PI]]) {
        const an = S.t * 5 + ph, ex = lx + Math.cos(an) * R * 0.6, ey = ly + Math.sin(an) * R * 0.25;
        g.save(); g.globalCompositeOperation = "lighter";
        const lg = g.createLinearGradient(lx, ly, ex, ey); lg.addColorStop(0, `rgba(255,140,30,${0.35 * ch})`); lg.addColorStop(1, "rgba(255,140,30,0)");
        g.fillStyle = lg; g.beginPath(); g.moveTo(lx, ly); g.lineTo(ex - Math.sin(an) * U * 12, ey + Math.cos(an) * U * 12); g.lineTo(ex + Math.sin(an) * U * 12, ey - Math.cos(an) * U * 12); g.closePath(); g.fill();
        glowDot(lx, ly, U * 4, "255,150,40", 0.9 * ch); g.restore();
      }
    }
    // 発進：放射状の光の筋と、奥の出口の光
    if (wv) {
      const wt = S.warpT >= 0 ? S.t - S.warpT : 0;
      g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
      for (const st of S.stars) {
        const z0 = st.z, z1 = Math.min(1.2, st.z + 0.25 + wt * 0.15);
        const x0 = cx + st.x / z0 * U * 6, y0 = cy + st.y / z0 * U * 6, x1 = cx + st.x / z1 * U * 6, y1 = cy + st.y / z1 * U * 6;
        g.strokeStyle = `rgba(200,235,255,${Math.min(0.9, 0.25 / z0)})`; g.lineWidth = Math.max(0.6, U * 0.25 / z0);
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x0, y0); g.stroke();
      }
      glowDot(cx, cy, U * (14 + wt * 40), "235,248,255", Math.min(1, 0.5 + wt * 0.4));
      g.restore();
    }
  }

  function bgSea() {
    const hz = H * 0.52, sx = W * 0.5, sy = hz - H * 0.02;
    let gr = g.createLinearGradient(0, 0, 0, hz);
    gr.addColorStop(0, "#081a33"); gr.addColorStop(0.45, "#28507a"); gr.addColorStop(0.85, "#c98a6a"); gr.addColorStop(1, "#ffcf8f");
    g.fillStyle = gr; g.fillRect(0, 0, W, hz + 1);
    glowDot(sx, sy, Math.max(W, H) * 0.55, "255,200,140", 0.55);
    glowDot(sx, sy, U * 9, "255,250,230", 1);
    // うすい雲の帯
    for (let i = 0; i < 6; i++) {
      const y = hz * (0.18 + i * 0.11), x = ((i * 0.37 + S.t * 0.004 * (1 + i % 2)) % 1.4 - 0.2) * W;
      g.fillStyle = `rgba(255,${190 + i * 8},${150 + i * 10},${0.08 + i * 0.025})`;
      g.beginPath(); g.ellipse(x, y, W * 0.35, U * (1 + i * 0.4), 0, 0, TAU); g.fill();
    }
    ridge(1.3, hz, H * 0.16, "rgba(70,80,110,.55)");
    ridge(4.2, hz, H * 0.09, "rgba(32,42,66,.85)");
    gr = g.createLinearGradient(0, hz - H * 0.06, 0, hz + H * 0.02); gr.addColorStop(0, "rgba(255,210,170,0)"); gr.addColorStop(1, "rgba(255,210,170,.35)");
    g.fillStyle = gr; g.fillRect(0, hz - H * 0.06, W, H * 0.08);
    // 海
    gr = g.createLinearGradient(0, hz, 0, H); gr.addColorStop(0, "#3a5d7e"); gr.addColorStop(0.2, "#173452"); gr.addColorStop(1, "#040c18");
    g.fillStyle = gr; g.fillRect(0, hz, W, H - hz);
    // 手前へ流れるうねり（暗い線）
    for (let i = 0; i < 26; i++) {
      const d = ((i + S.ph * 1.4) % 26) / 26, y = hz + (H - hz) * Math.pow(d, 2.2);
      g.strokeStyle = `rgba(0,8,20,${0.15 + d * 0.35})`; g.lineWidth = Math.max(1, d * U * 1.2);
      g.beginPath();
      for (let x = 0; x <= W; x += W / 30) { const yy = y + Math.sin(x / (W * 0.07) + i * 1.7 + S.t * 1.5) * d * U * 1.4; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
      g.stroke();
    }
    // 太陽の光の道（きらめき）
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 90; i++) {
      const d = ((i * 0.618 + S.t * 0.08) % 1), y = hz + (H - hz) * Math.pow(d, 1.9);
      const spread = (0.02 + d * 0.32) * W, x = sx + Math.sin(i * 12.9898 + Math.floor(S.t * 3 + i)) * spread;
      const a = (0.5 + 0.5 * Math.sin(S.t * 6 + i)) * (1 - d * 0.6) * 0.55;
      g.fillStyle = `rgba(255,214,160,${a})`; g.fillRect(x, y, U * (0.6 + d * 4), Math.max(1, d * U * 0.35));
    }
    g.globalCompositeOperation = "source-over";
  }

  function cloudBlob(x, y, r, a, lit) {
    let gr = g.createRadialGradient(x, y + r * 0.25, 0, x, y + r * 0.2, r);
    gr.addColorStop(0, `rgba(70,84,108,${a})`); gr.addColorStop(1, "rgba(70,84,108,0)");
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    gr = g.createRadialGradient(x - r * 0.2, y - r * 0.35, 0, x, y - r * 0.2, r * 0.75);
    gr.addColorStop(0, `rgba(${lit},${a * 0.8})`); gr.addColorStop(1, `rgba(${lit},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function bgSky() {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#070d1a"); gr.addColorStop(0.5, "#1c2a42"); gr.addColorStop(1, "#4b5c75");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 雲の中の稲光
    if (S.bolt > 0) glowDot(S.boltX, H * 0.6, Math.max(W, H) * 0.5, "170,200,255", S.bolt * 0.45);
    const cx = VX(), cy = VY();
    S.clouds.slice().sort((a, b) => b.z - a.z).forEach((c) => {
      const px = cx + (c.x / c.z) * W * 0.45, py = cy + (c.y / c.z) * H * 0.35, r = (U * 14 * c.s) / c.z;
      const a = Math.min(1, (1 - c.z) * 2) * Math.min(1, c.z * 5);
      if (a > 0.02 && r < Math.max(W, H) * 1.5) cloudBlob(px, py, r, a * 0.85, S.bolt > 0.3 ? "210,225,255" : "150,168,196");
    });
    // 風の線
    g.strokeStyle = "rgba(200,220,255,.12)"; g.lineWidth = 1;
    for (let i = 0; i < 14; i++) { const d = ((i * 0.37 + S.t * 0.6) % 1), y = H * (0.1 + (i % 7) * 0.12), x = i % 2 ? W * (1 - d) : W * d; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (i % 2 ? 1 : -1) * U * 18, y); g.stroke(); }
  }

  function bgSpace(final) {
    const cx = VX(), cy = VY();
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.85);
    if (final) { gr.addColorStop(0, "#2a0710"); gr.addColorStop(0.55, "#110308"); gr.addColorStop(1, "#020003"); }
    else { gr.addColorStop(0, "#0a1430"); gr.addColorStop(1, "#010309"); }
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 星雲（やわらかい色の雲）
    const neb = final ? ["200,30,50", "120,20,90", "255,90,30"] : ["60,90,220", "130,60,200", "30,160,200"];
    for (let i = 0; i < 3; i++) {
      const a = S.t * (final ? 0.12 : 0.03) + i * 2.1, r = U * (30 + i * 8);
      glowDot(cx + Math.cos(a) * r * 1.4, cy + Math.sin(a) * r * 0.7, U * (45 + i * 10), neb[i], final ? 0.28 : 0.16);
    }
    g.lineCap = "round";
    S.stars.forEach((s) => {
      const px = cx + (s.x / s.z) * W * 0.5, py = cy + (s.y / s.z) * H * 0.5;
      const pz = s.z + 0.015 + S.speed * 0.12, qx = cx + (s.x / pz) * W * 0.5, qy = cy + (s.y / pz) * H * 0.5;
      const a = Math.min(1, (1 - s.z) * 1.5) * (0.7 + 0.3 * Math.sin(S.t * 3 + s.tw));
      g.strokeStyle = `rgba(220,235,255,${a})`; g.lineWidth = Math.max(0.6, (1 - s.z) * U * 0.4);
      g.beginPath(); g.moveTo(qx, qy); g.lineTo(px, py); g.stroke();
    });
    if (!final) { // 大きな星（夜の側が暗く、ふちが大気で光る）
      const px = W * 0.02, py = H * 1.45, r = Math.max(W, H) * 0.7;
      const pg = g.createRadialGradient(px + r * 0.45, py - r * 0.55, r * 0.1, px, py, r);
      pg.addColorStop(0, "#3f7fb5"); pg.addColorStop(0.4, "#123459"); pg.addColorStop(0.85, "#06152a"); pg.addColorStop(1, "#020812");
      g.fillStyle = pg; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
      g.save(); g.shadowColor = "rgba(120,200,255,.9)"; g.shadowBlur = U * 5;
      g.strokeStyle = "rgba(140,210,255,.7)"; g.lineWidth = U * 0.6; g.beginPath(); g.arc(px, py, r, -1.45, -0.05); g.stroke(); g.restore();
    }
    if (final && S.bolt > 0) {
      g.save(); g.shadowColor = "#ff6a8a"; g.shadowBlur = U * 4;
      g.strokeStyle = `rgba(255,220,235,${S.bolt})`; g.lineWidth = U * 0.35; g.beginPath();
      let x = S.boltX, y = 0; g.moveTo(x, y);
      while (y < H * 0.65) { x += rnd(-5, 5) * U; y += rnd(3, 7) * U; g.lineTo(x, y); }
      g.stroke(); g.restore();
      g.fillStyle = `rgba(255,120,150,${S.bolt * 0.08})`; g.fillRect(0, 0, W, H);
    }
  }

  // ------------------------------------------------------------------
  // 敵（1 海竜・2 雷の大鷲・3 水晶の巨人・4 魔王）
  // 2026-12-07 作り直し：RPG のモンスター図鑑のようなイラスト。太い輪郭線＋アニメ塗り（影と光の2段）、まがまがしい形と光る目
  // 敵の絵は 1 を顔の幅くらいの大きさとした座標で描く（drawBoss が位置と大きさを合わせる）
  // ------------------------------------------------------------------
  const OL = "#0c0610";
  let SS = 1; // いまの敵の 1 が画面で何ピクセルか（光のにじみの大きさに使う）
  function sm(pts) { // 点のあいだをなめらかにつなぐ（閉じた形）
    const n = pts.length, mid = (i) => [(pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2];
    const p = mid(n - 1); g.moveTo(p[0], p[1]);
    for (let i = 0; i < n; i++) { const q = mid(i); g.quadraticCurveTo(pts[i][0], pts[i][1], q[0], q[1]); }
    g.closePath();
  }
  function poly(pts) { pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
  // アニメ塗り：下と右に影、左上にふちの光、最後に太い輪郭線
  function cel(path, base, dark, light, sh = 0.035, hl = 0.022, lw = 0.022) {
    g.save(); g.beginPath(); path(); g.clip();
    g.fillStyle = dark; g.fillRect(-6, -6, 12, 12);
    g.beginPath(); g.save(); g.translate(-sh, -sh * 1.3); path(); g.restore(); g.fillStyle = base; g.fill();
    if (light) { g.beginPath(); g.rect(-6, -6, 12, 12); g.save(); g.translate(hl, hl * 1.3); path(); g.restore(); g.fillStyle = light; g.fill("evenodd"); }
    g.restore();
    if (lw) { g.beginPath(); path(); g.lineWidth = lw; g.strokeStyle = OL; g.lineJoin = "round"; g.lineCap = "round"; g.stroke(); }
  }
  function ink(path, col, lw) { g.beginPath(); path(); g.strokeStyle = col || OL; g.lineWidth = lw || 0.012; g.lineCap = "round"; g.lineJoin = "round"; g.stroke(); }
  // 光る目（つり上がったレンズ形）
  function eyeGlow(cx, cy, w, h, ang, col, core, k, pupil) {
    g.save(); g.translate(cx, cy); g.rotate(ang);
    glowDot(0, 0, w * 3.2, col, 0.45 + k * 0.45);
    g.shadowColor = `rgb(${col})`; g.shadowBlur = SS * w * (1.4 + k * 1.2);
    g.fillStyle = core; g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(0, -h * 1.7, w, -h * 0.2); g.quadraticCurveTo(0, h * 1.2, -w, 0); g.fill();
    g.shadowBlur = 0;
    if (pupil) { g.fillStyle = "rgba(20,0,0,.85)"; g.beginPath(); g.ellipse(w * 0.05, -h * 0.15, w * 0.12, h * 0.85, 0, 0, TAU); g.fill(); }
    g.restore();
  }
  function leaf(r, tp, w) { // 羽根の形（根元 r から先 tp へ）
    const dx = tp[0] - r[0], dy = tp[1] - r[1], L = Math.hypot(dx, dy), nx = -dy / L * w, ny = dx / L * w, mx = r[0] + dx * 0.45, my = r[1] + dy * 0.45;
    g.moveTo(r[0], r[1]); g.quadraticCurveTo(mx + nx, my + ny, tp[0], tp[1]); g.quadraticCurveTo(mx - nx, my - ny, r[0], r[1]); g.closePath();
  }

  // ---- 1 海竜 ----
  function seaDragon(t, a) {
    const sw = Math.sin(t * 1.2) * 0.03, open = 0.05 + a * 0.09 + Math.sin(t * 2.2) * 0.012;
    const B = "#2b6a63", D = "#12302f", L = "#5fa595", FIN = "#8e1b2b", FIND = "#4a0913", FINL = "#d04556", BONE = "#ddd2b4", BONED = "#857659", BONEL = "#fff7e0";
    // 海から出ている胴（こぶ）と背びれ
    for (const [cx, r] of [[-1.12, 0.3], [1.12, 0.27], [-0.66, 0.17], [0.7, 0.15]]) {
      for (let k = 0; k < 4; k++) {
        const an = Math.PI + 0.55 + k * 0.68, bx = cx + Math.cos(an) * r, by = 0.64 + Math.sin(an) * r, ox = Math.cos(an), oy = Math.sin(an);
        cel(() => poly([[bx - oy * 0.045, by + ox * 0.045], [bx + ox * 0.17 - 0.04, by + oy * 0.17 - 0.03], [bx + oy * 0.045, by - ox * 0.045]]), FIN, FIND, FINL, 0.012, 0.008, 0.014);
      }
      cel(() => { g.arc(cx, 0.66, r, Math.PI, 0); g.arc(cx, 0.66, r - 0.14, 0, Math.PI, true); g.closePath(); }, B, D, L);
      ink(() => { for (let k = 1; k < 5; k++) { const an = Math.PI + k * 0.6; g.moveTo(cx + Math.cos(an) * (r - 0.02), 0.66 + Math.sin(an) * (r - 0.02)); g.lineTo(cx + Math.cos(an) * (r - 0.12), 0.66 + Math.sin(an) * (r - 0.12)); } }, D, 0.01);
    }
    // 首
    cel(() => sm([[-0.21, 0.7], [-0.25, 0.42], [-0.18 + sw, 0.16], [-0.2 + sw, -0.05], [0.2 + sw, -0.05], [0.18 + sw, 0.16], [0.27, 0.42], [0.23, 0.7]]), B, D, L);
    cel(() => sm([[-0.1, 0.7], [-0.12, 0.42], [-0.08 + sw, 0.2], [0.08 + sw, 0.2], [0.12, 0.42], [0.1, 0.7]]), "#c4ab72", "#76633d", "#efe0b0", 0.02, 0.014, 0.014);
    ink(() => { for (let yy = 0.27; yy < 0.66; yy += 0.065) { g.moveTo(-0.11, yy); g.quadraticCurveTo(sw * 0.5, yy + 0.025, 0.11, yy); } }, OL, 0.009);
    g.save(); g.translate(sw, -0.02);
    // ひれのたてがみ
    for (const sd of [-1, 1]) {
      const root = [sd * 0.26, -0.12];
      const tips = [[0.8, -0.56], [0.9, -0.26], [0.8, 0.02], [0.58, 0.22]].map(([px, py], k) => [sd * (px + Math.sin(t * 2 + k) * 0.02), py + Math.cos(t * 2 + k) * 0.015]);
      cel(() => {
        g.moveTo(sd * 0.22, -0.32); g.lineTo(tips[0][0], tips[0][1]);
        for (let k = 1; k < tips.length; k++) { const p = tips[k - 1], q = tips[k]; g.quadraticCurveTo((p[0] + q[0]) * 0.36 + root[0] * 0.28, (p[1] + q[1]) * 0.36 + root[1] * 0.28, q[0], q[1]); }
        g.lineTo(sd * 0.2, 0.12); g.closePath();
      }, FIN, FIND, FINL, 0.03, 0.018);
      ink(() => tips.forEach((p) => { g.moveTo(root[0], root[1]); g.quadraticCurveTo((root[0] + p[0]) / 2, (root[1] + p[1]) / 2 - 0.04, p[0], p[1]); }), FIND, 0.016);
    }
    // 角
    for (const sd of [-1, 1]) {
      cel(() => { g.moveTo(sd * 0.13, -0.3); g.quadraticCurveTo(sd * 0.3, -0.56, sd * 0.52, -0.8); g.quadraticCurveTo(sd * 0.38, -0.5, sd * 0.29, -0.24); g.closePath(); }, BONE, BONED, BONEL, 0.02, 0.012, 0.018);
      ink(() => { for (let k = 0; k < 3; k++) { const q = 0.25 + k * 0.2; g.moveTo(sd * (0.17 + q * 0.2), -0.33 - q * 0.3); g.lineTo(sd * (0.24 + q * 0.2), -0.3 - q * 0.28); } }, BONED, 0.008);
    }
    // 口の中・下あご・牙
    const mo = () => sm([[-0.2, 0.13], [0.2, 0.13], [0.16, 0.2 + open], [-0.16, 0.2 + open]]);
    g.beginPath(); mo(); g.fillStyle = "#2a0508"; g.fill();
    g.save(); g.beginPath(); mo(); g.clip(); glowDot(0, 0.19 + open * 0.5, 0.28, "255,120,40", 0.35 + a * 0.6); g.restore();
    cel(() => sm([[-0.22, 0.17 + open], [0.22, 0.17 + open], [0.15, 0.34 + open], [0, 0.39 + open], [-0.15, 0.34 + open]]), B, D, L, 0.025, 0.015);
    for (const x of [-0.13, -0.05, 0.05, 0.13]) cel(() => poly([[x - 0.022, 0.2 + open], [x, 0.12 + open], [x + 0.022, 0.2 + open]]), BONE, BONED, null, 0.008, 0, 0.01);
    // 頭
    cel(() => sm([[-0.3, -0.3], [0, -0.43], [0.3, -0.3], [0.41, -0.08], [0.31, 0.1], [0.19, 0.2], [-0.19, 0.2], [-0.31, 0.1], [-0.41, -0.08]]), B, D, L);
    for (const [x, len] of [[-0.15, 0.12], [-0.07, 0.07], [0.07, 0.07], [0.15, 0.12]]) cel(() => poly([[x - 0.026, 0.16], [x, 0.16 + len], [x + 0.026, 0.16]]), BONE, BONED, null, 0.01, 0, 0.01);
    // うろこ・鼻の穴・ほお骨
    ink(() => { for (const [x, y] of [[-0.12, -0.3], [0, -0.33], [0.12, -0.3], [-0.06, -0.24], [0.06, -0.24], [-0.27, 0.0], [0.27, 0.0], [-0.24, 0.08], [0.24, 0.08]]) { g.moveTo(x - 0.035, y); g.quadraticCurveTo(x, y + 0.035, x + 0.035, y); } }, D, 0.01);
    g.fillStyle = OL; for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(sd * 0.075, 0.09, 0.03, 0.013, sd * 0.5, 0, TAU); g.fill(); }
    // 目（くぼみ・まゆ・光る目）
    for (const sd of [-1, 1]) {
      g.fillStyle = "#081514"; g.beginPath(); g.ellipse(sd * 0.18, -0.07, 0.11, 0.055, -sd * 0.3, 0, TAU); g.fill();
      eyeGlow(sd * 0.18, -0.07, 0.085, 0.03, -sd * 0.32, "255,190,40", "#fff2a8", a, true);
      cel(() => poly([[sd * 0.04, -0.16], [sd * 0.36, -0.27], [sd * 0.38, -0.16], [sd * 0.08, -0.09]]), "#1c4643", "#0b1f1e", L, 0.015, 0.01, 0.016);
    }
    g.restore();
    // 水面のしぶき
    g.fillStyle = "rgba(220,235,255,.65)";
    for (let i = 0; i < 22; i++) { const px = Math.sin(i * 7.3) * 1.4, py = 0.66 + Math.sin(t * 3 + i) * 0.012; g.beginPath(); g.ellipse(px, py, 0.035 + (i % 3) * 0.02, 0.012, 0, 0, TAU); g.fill(); }
  }

  // ---- 2 雷の大鷲 ----
  function stormEagle(t, a) {
    const flap = Math.sin(t * 1.6) * 0.07, open = a * 0.06;
    const B = "#2a2652", D = "#120f2a", L = "#5a54a2", G = "#d6a21e", GD = "#7a560a", GL = "#ffe27a";
    const elec = (k) => 0.4 + 0.6 * Math.abs(Math.sin(t * 11 + k * 1.7 + Math.sin(t * 27 + k)));
    // しっぽ
    for (let k = -2; k <= 2; k++) cel(() => leaf([0, 0.35], [k * 0.16, 0.95 - Math.abs(k) * 0.08], 0.075), D, "#07061a", B, 0.02, 0.012, 0.016);
    // つばさ
    for (const sd of [-1, 1]) {
      g.save(); g.translate(sd * 0.2, -0.12); g.rotate(-sd * flap);
      for (let k = 8; k >= 0; k--) {
        const u = k / 8, rx = sd * 1.25 * (1 - u * 0.85), ry = -0.48 * (1 - u * 0.85);
        const an = lerp(0.3, 1.45, u), len = lerp(0.62, 0.42, u);
        const tp = [rx + sd * Math.cos(an) * len, ry + Math.sin(an) * len];
        cel(() => leaf([rx, ry], tp, 0.085), k % 2 ? B : "#322d60", D, L, 0.022, 0.014, 0.016);
        ink(() => { g.moveTo(rx, ry); g.lineTo(lerp(rx, tp[0], 0.85), lerp(ry, tp[1], 0.85)); }, D, 0.008);
        glowDot(tp[0], tp[1], 0.07, "140,220,255", 0.55 * elec(k));
      }
      cel(() => sm([[0, -0.1], [sd * 0.55, -0.55], [sd * 1.32, -0.6], [sd * 1.2, -0.36], [sd * 0.6, -0.14], [sd * 0.18, 0.22]]), B, D, L);
      for (let k = 0; k < 7; k++) { const u = k / 6, r = [lerp(sd * 1.15, sd * 0.22, u), lerp(-0.42, 0.08, u)]; cel(() => leaf(r, [r[0] + sd * 0.06, r[1] + 0.22], 0.06), "#3a3470", D, L, 0.015, 0.01, 0.014); }
      // 手首のとげ
      cel(() => { g.moveTo(sd * 1.18, -0.6); g.quadraticCurveTo(sd * 1.3, -0.8, sd * 1.22, -0.95); g.quadraticCurveTo(sd * 1.36, -0.78, sd * 1.3, -0.56); g.closePath(); }, "#cfc3a8", "#6d6350", null, 0.012, 0, 0.014);
      g.restore();
    }
    // 足とかぎ爪
    for (const sd of [-1, 1]) {
      cel(() => sm([[sd * 0.08, 0.38], [sd * 0.18, 0.38], [sd * 0.2, 0.6], [sd * 0.08, 0.6]]), G, GD, GL, 0.015, 0.01, 0.016);
      for (let k = -1; k <= 1; k++) cel(() => { const bx = sd * 0.14 + k * 0.06; g.moveTo(bx - 0.025, 0.6); g.quadraticCurveTo(bx + k * 0.05, 0.66, bx + k * 0.03, 0.76); g.quadraticCurveTo(bx + k * 0.02 + 0.03, 0.66, bx + 0.025, 0.6); g.closePath(); }, "#1b1820", OL, "#4a4552", 0.008, 0.006, 0.012);
    }
    // 胸
    cel(() => sm([[-0.29, -0.12], [0, -0.22], [0.29, -0.12], [0.31, 0.24], [0.15, 0.5], [-0.15, 0.5], [-0.31, 0.24]]), B, D, L);
    ink(() => { for (let r = 0; r < 4; r++) for (let i = -2; i <= 2; i++) { const x = i * 0.1 + (r % 2) * 0.05 - 0.025, y = -0.05 + r * 0.11; if (Math.abs(x) > 0.24 - r * 0.02) continue; g.moveTo(x - 0.045, y); g.quadraticCurveTo(x, y + 0.05, x + 0.045, y); } }, L, 0.012);
    // 首のとげとげの羽
    cel(() => poly([[-0.3, -0.12], [-0.34, -0.26], [-0.22, -0.2], [-0.24, -0.34], [-0.12, -0.24], [0, -0.32], [0.12, -0.24], [0.24, -0.34], [0.22, -0.2], [0.34, -0.26], [0.3, -0.12], [0, -0.08]]), D, "#07061a", B, 0.02, 0.012, 0.018);
    // 頭と雷のとさか
    cel(() => poly([[-0.08, -0.5], [-0.18, -0.8], [-0.07, -0.67], [0, -0.92], [0.07, -0.67], [0.18, -0.8], [0.08, -0.5]]), G, GD, GL, 0.02, 0.012, 0.018);
    cel(() => sm([[-0.2, -0.43], [0, -0.57], [0.2, -0.43], [0.22, -0.29], [0.12, -0.19], [-0.12, -0.19], [-0.22, -0.29]]), B, D, L);
    for (const sd of [-1, 1]) {
      g.fillStyle = "#06051a"; g.beginPath(); g.ellipse(sd * 0.1, -0.37, 0.07, 0.035, -sd * 0.35, 0, TAU); g.fill();
      eyeGlow(sd * 0.1, -0.37, 0.06, 0.022, -sd * 0.38, "120,220,255", "#ffffff", a, false);
      cel(() => poly([[sd * 0.02, -0.43], [sd * 0.22, -0.5], [sd * 0.2, -0.42], [sd * 0.04, -0.37]]), D, "#07061a", null, 0.01, 0, 0.012);
    }
    // くちばし（開くと中が光る）
    cel(() => { g.moveTo(-0.06, -0.2 + open); g.lineTo(0.06, -0.2 + open); g.quadraticCurveTo(0.03, -0.12 + open, 0, -0.1 + open); g.quadraticCurveTo(-0.03, -0.12 + open, -0.06, -0.2 + open); g.closePath(); }, G, GD, GL, 0.01, 0.008, 0.012);
    if (a > 0.05) glowDot(0, -0.19, 0.12 * a + 0.02, "160,230,255", 0.9 * a);
    cel(() => { g.moveTo(-0.09, -0.3); g.lineTo(0.09, -0.3); g.quadraticCurveTo(0.07, -0.18, 0, -0.1); g.quadraticCurveTo(-0.07, -0.18, -0.09, -0.3); g.closePath(); }, G, GD, GL, 0.015, 0.01, 0.016);
    // ときどき翼のあいだを稲妻が走る
    if (Math.sin(t * 2.3) > 0.85) {
      g.save(); g.shadowColor = "#8fdcff"; g.shadowBlur = SS * 0.06; g.strokeStyle = "rgba(220,245,255,.95)"; g.lineWidth = 0.012; g.beginPath();
      let x = -1.3, y = -0.4; g.moveTo(x, y); while (x < 1.3) { x += rnd(0.08, 0.16); y = -0.4 + rnd(-0.12, 0.12); g.lineTo(x, y); } g.stroke(); g.restore();
    }
  }

  // ---- 3 水晶の巨人 ----
  function golem(t, a) {
    const R = "#56515e", RD = "#27232d", RL = "#8f89a0", C = "#8d58ff", CD = "#3c1c8c", CL = "#e6d2ff", br = Math.sin(t * 1.3) * 0.012;
    const crystal = (x, y, ang, len, w) => {
      const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
      g.save(); g.shadowColor = "rgba(170,110,255,.9)"; g.shadowBlur = SS * 0.08;
      cel(() => poly([[x + nx * w, y + ny * w], [x + nx * w + dx * len * 0.72, y + ny * w + dy * len * 0.72], [x + dx * len, y + dy * len], [x - nx * w + dx * len * 0.72, y - ny * w + dy * len * 0.72], [x - nx * w, y - ny * w]]), C, CD, CL, 0.018, 0.014, 0.014);
      g.restore();
      ink(() => { g.moveTo(x, y); g.lineTo(x + dx * len, y + dy * len); }, "rgba(255,255,255,.55)", 0.008);
    };
    // 背中の水晶
    for (const sd of [-1, 1]) [[-2.15, 0.62, 0.09], [-1.85, 0.46, 0.07], [-2.45, 0.38, 0.06], [-1.6, 0.3, 0.05]].forEach(([an, len, w]) => crystal(sd * 0.52, -0.32, sd > 0 ? -Math.PI - an : an, len, w));
    // 腕（上腕・前腕・こぶし）
    for (const sd of [-1, 1]) {
      cel(() => sm([[sd * 0.6, -0.15], [sd * 0.98, -0.1], [sd * 1.04, 0.22], [sd * 0.8, 0.3], [sd * 0.62, 0.15]]), R, RD, RL);
      cel(() => sm([[sd * 0.7, 0.24], [sd * 1.02, 0.22], [sd * 1.06, 0.5], [sd * 0.74, 0.52]]), R, RD, RL);
      cel(() => sm([[sd * 0.66, 0.5], [sd * 1.1, 0.46], [sd * 1.14, 0.74], [sd * 0.9, 0.84], [sd * 0.64, 0.74]]), R, RD, RL);
      ink(() => { for (let k = 0; k < 3; k++) { const x = sd * (0.74 + k * 0.12); g.moveTo(x, 0.56); g.lineTo(x + sd * 0.02, 0.66); } }, RD, 0.014);
      crystal(sd * 0.95, 0.0, sd > 0 ? -0.6 : -Math.PI + 0.6, 0.22, 0.05);
    }
    // 胴
    cel(() => sm([[-0.56, -0.3 - br], [0, -0.42 - br], [0.56, -0.3 - br], [0.62, 0.05], [0.46, 0.56], [0, 0.66], [-0.46, 0.56], [-0.62, 0.05]]), R, RD, RL);
    ink(() => { g.moveTo(-0.5, 0.0); g.lineTo(-0.25, 0.1); g.lineTo(-0.3, 0.4); g.moveTo(0.5, -0.05); g.lineTo(0.28, 0.12); g.lineTo(0.34, 0.45); g.moveTo(-0.2, 0.45); g.lineTo(0, 0.38); g.lineTo(0.2, 0.47); g.moveTo(-0.3, -0.3); g.lineTo(-0.18, -0.15); g.moveTo(0.3, -0.3); g.lineTo(0.18, -0.15); }, RD, 0.016);
    // 中から光るひび
    g.save(); g.shadowColor = "#b080ff"; g.shadowBlur = SS * 0.05;
    ink(() => { g.moveTo(-0.14, 0.2); g.lineTo(-0.26, 0.3); g.lineTo(-0.24, 0.42); g.moveTo(0.14, 0.2); g.lineTo(0.27, 0.28); g.lineTo(0.3, 0.38); g.moveTo(0, 0.25); g.lineTo(0.02, 0.36); }, `rgba(200,160,255,${0.6 + a * 0.4})`, 0.012);
    g.restore();
    // 胸の核（ここから漢字が出る）
    cel(() => { g.arc(0, 0.08, 0.2, 0, TAU); }, RD, "#141118", null, 0.02, 0, 0.022);
    const core = 0.65 + a * 0.35 + Math.sin(t * 4) * 0.08;
    glowDot(0, 0.08, 0.5, "160,110,255", 0.45 * core);
    const cg = g.createRadialGradient(0, 0.08, 0, 0, 0.08, 0.16); cg.addColorStop(0, `rgba(255,255,255,${core})`); cg.addColorStop(0.4, `rgba(200,150,255,${core})`); cg.addColorStop(1, "rgba(110,40,255,0)");
    g.fillStyle = cg; g.beginPath(); g.arc(0, 0.08, 0.16, 0, TAU); g.fill();
    // 肩の岩
    for (const sd of [-1, 1]) cel(() => sm([[sd * 0.3, -0.36], [sd * 0.62, -0.52], [sd * 0.82, -0.32], [sd * 0.76, -0.08], [sd * 0.42, -0.12]]), R, RD, RL);
    // 頭（肩のあいだにうまる）
    cel(() => sm([[-0.18, -0.62 - br], [0.18, -0.62 - br], [0.24, -0.46], [0.16, -0.32], [-0.16, -0.32], [-0.24, -0.46]]), R, RD, RL);
    crystal(-0.08, -0.6 - br, -1.9, 0.24, 0.04); crystal(0.08, -0.6 - br, -1.24, 0.24, 0.04);
    cel(() => poly([[-0.24, -0.5], [0.24, -0.5], [0.2, -0.43], [-0.2, -0.43]]), RD, "#141118", null, 0.01, 0, 0.016);
    for (const sd of [-1, 1]) eyeGlow(sd * 0.09, -0.42, 0.06, 0.016, -sd * 0.18, "200,120,255", "#ffffff", a, false);
    // 浮かぶ岩のかけら
    for (let i = 0; i < 6; i++) { const an = t * 0.5 + i * 1.05, x = Math.cos(an) * 1.25, y = Math.sin(an) * 0.35 + 0.1; cel(() => sm([[x - 0.05, y - 0.02], [x, y - 0.05], [x + 0.05, y - 0.01], [x + 0.02, y + 0.04], [x - 0.04, y + 0.03]]), R, RD, RL, 0.012, 0.008, 0.012); }
  }

  // ---- 4 魔王 ----
  function demonKing(t, a) {
    const SK = "#6a5d7e", SKD = "#30263f", SKL = "#a094ba", CA = "#1f1026", CAD = "#0a040d", CAL = "#43224f", IN = "#7c1024", IND = "#3d0510", INL = "#b52a3e";
    const AR = "#2c2836", ARD = "#121016", ARL = "#5f586e", G = "#c9971c", GD = "#6e4f08", GL = "#ffe07a", BONE = "#d9cdb0", BONED = "#6e624c", BONEL = "#fff6dc";
    const open = 0.04 + a * 0.08 + Math.sin(t * 2) * 0.01;
    // 背後の黒い炎
    for (let i = 0; i < 9; i++) {
      const x = -1.1 + i * 0.275, h = 0.9 + Math.sin(t * 2.4 + i * 1.9) * 0.18 + (i % 2) * 0.25, w = 0.2, sway = Math.sin(t * 3 + i) * 0.08;
      g.save(); g.shadowColor = "rgba(255,30,70,.8)"; g.shadowBlur = SS * 0.08;
      g.beginPath(); g.moveTo(x - w, 0.6); g.quadraticCurveTo(x - w * 0.9, 0.6 - h * 0.6, x + sway, 0.6 - h - 0.3); g.quadraticCurveTo(x + w * 0.9, 0.6 - h * 0.6, x + w, 0.6); g.closePath();
      const fg = g.createLinearGradient(0, -0.7, 0, 0.6); fg.addColorStop(0, "rgba(120,20,60,.0)"); fg.addColorStop(0.4, "rgba(70,10,50,.85)"); fg.addColorStop(1, "rgba(20,2,20,.95)");
      g.fillStyle = fg; g.fill(); g.restore();
    }
    // 高いえり（外側と、赤い裏地）
    const col = [[-0.98, 0.8], [-1.08, -0.12], [-0.86, -0.08], [-0.94, -0.6], [-0.7, -0.42], [-0.62, -0.88], [-0.46, -0.5], [-0.3, -0.62], [0.3, -0.62], [0.46, -0.5], [0.62, -0.88], [0.7, -0.42], [0.94, -0.6], [0.86, -0.08], [1.08, -0.12], [0.98, 0.8]];
    cel(() => poly(col), CA, CAD, CAL, 0.03, 0.02, 0.024);
    cel(() => poly(col.map(([x, y]) => [x * 0.78, y * 0.78 + 0.12])), IN, IND, INL, 0.03, 0.018, 0.016);
    // 胸のよろい
    cel(() => sm([[-0.42, 0.32], [0.42, 0.32], [0.54, 0.95], [-0.54, 0.95]]), AR, ARD, ARL);
    cel(() => poly([[0, 0.42], [0.12, 0.56], [0, 0.72], [-0.12, 0.56]]), G, GD, GL, 0.012, 0.008, 0.014);
    glowDot(0, 0.57, 0.12, "255,40,60", 0.6 + a * 0.3);
    // 肩のよろいととげ
    for (const sd of [-1, 1]) {
      for (let k = 0; k < 3; k++) { const bx = sd * (0.42 + k * 0.13), by = 0.3 - k * 0.02; cel(() => poly([[bx - 0.04, by], [bx + sd * (0.05 + k * 0.03), by - 0.26 + k * 0.05], [bx + 0.04, by]]), BONE, BONED, BONEL, 0.01, 0.008, 0.014); }
      cel(() => sm([[sd * 0.32, 0.34], [sd * 0.6, 0.22], [sd * 0.86, 0.36], [sd * 0.84, 0.6], [sd * 0.42, 0.56]]), AR, ARD, ARL);
      ink(() => { g.moveTo(sd * 0.38, 0.5); g.quadraticCurveTo(sd * 0.62, 0.38, sd * 0.82, 0.48); }, G, 0.018);
    }
    // 首
    cel(() => sm([[-0.12, 0.2], [0.12, 0.2], [0.14, 0.42], [-0.14, 0.42]]), SK, SKD, SKL, 0.02, 0.012, 0.016);
    // 角（大きな角と、横に張り出す角）
    for (const sd of [-1, 1]) {
      cel(() => { g.moveTo(sd * 0.1, -0.34); g.quadraticCurveTo(sd * 0.58, -0.42, sd * 0.62, -0.98); g.quadraticCurveTo(sd * 0.44, -0.58, sd * 0.22, -0.24); g.closePath(); }, BONE, BONED, BONEL, 0.025, 0.014, 0.02);
      ink(() => { for (let k = 0; k < 4; k++) { const q = 0.2 + k * 0.17; g.moveTo(sd * (0.2 + q * 0.36), -0.36 - q * 0.46); g.lineTo(sd * (0.28 + q * 0.32), -0.32 - q * 0.44); } }, BONED, 0.009);
      cel(() => { g.moveTo(sd * 0.24, -0.16); g.quadraticCurveTo(sd * 0.5, -0.12, sd * 0.68, -0.34); g.quadraticCurveTo(sd * 0.52, -0.06, sd * 0.25, -0.04); g.closePath(); }, BONE, BONED, BONEL, 0.015, 0.01, 0.016);
      cel(() => poly([[sd * 0.22, -0.08], [sd * 0.46, -0.26], [sd * 0.25, 0.04]]), SK, SKD, SKL, 0.012, 0.008, 0.016); // とがった耳
    }
    // 顔
    cel(() => sm([[-0.24, -0.4], [0, -0.48], [0.24, -0.4], [0.28, -0.12], [0.2, 0.17], [0.08, 0.34], [0, 0.38], [-0.08, 0.34], [-0.2, 0.17], [-0.28, -0.12]]), SK, SKD, SKL);
    ink(() => { for (const sd of [-1, 1]) { g.moveTo(sd * 0.2, 0.0); g.quadraticCurveTo(sd * 0.15, 0.1, sd * 0.16, 0.18); g.moveTo(sd * 0.05, -0.06); g.lineTo(sd * 0.03, 0.06); } }, SKD, 0.012);
    // 王冠と赤い宝石
    cel(() => poly([[-0.26, -0.31], [-0.24, -0.52], [-0.15, -0.39], [-0.08, -0.6], [0, -0.43], [0.08, -0.6], [0.15, -0.39], [0.24, -0.52], [0.26, -0.31], [0, -0.25]]), G, GD, GL, 0.018, 0.012, 0.018);
    glowDot(0, -0.33, 0.12, "255,30,50", 0.7 + a * 0.3);
    cel(() => poly([[0, -0.39], [0.035, -0.33], [0, -0.28], [-0.035, -0.33]]), "#e0202e", "#6e0410", "#ff9aa2", 0.006, 0.005, 0.008);
    // 目（くぼみ・まゆ・赤く光る目）
    for (const sd of [-1, 1]) {
      g.fillStyle = "#0a0410"; g.beginPath(); poly([[sd * 0.04, -0.17], [sd * 0.24, -0.24], [sd * 0.26, -0.12], [sd * 0.06, -0.08]]); g.fill();
      eyeGlow(sd * 0.15, -0.155, 0.085, 0.024, -sd * 0.3, "255,40,50", "#fff1e8", a, false);
      cel(() => poly([[sd * 0.02, -0.22], [sd * 0.28, -0.32], [sd * 0.28, -0.24], [sd * 0.05, -0.16]]), SKD, "#1a1324", null, 0.01, 0, 0.014);
    }
    // 口（にやりと開き、中が光る。牙）
    const mo = () => sm([[-0.14, 0.17], [0, 0.15], [0.14, 0.17], [0.1, 0.2 + open], [-0.1, 0.2 + open]]);
    g.beginPath(); mo(); g.fillStyle = "#2a0408"; g.fill();
    g.save(); g.beginPath(); mo(); g.clip(); glowDot(0, 0.19 + open * 0.5, 0.2, "255,110,30", 0.5 + a * 0.5); g.restore();
    g.beginPath(); mo(); g.strokeStyle = OL; g.lineWidth = 0.016; g.stroke();
    for (const [x, len] of [[-0.09, 0.07], [-0.04, 0.035], [0.0, 0.03], [0.04, 0.035], [0.09, 0.07]]) cel(() => poly([[x - 0.016, 0.16], [x, 0.16 + len], [x + 0.016, 0.16]]), BONE, BONED, null, 0.006, 0, 0.008);
    for (const x of [-0.06, 0.06]) cel(() => poly([[x - 0.014, 0.2 + open], [x, 0.15 + open], [x + 0.014, 0.2 + open]]), BONE, BONED, null, 0.006, 0, 0.008);
  }

  const BOSS = { 1: seaDragon, 2: stormEagle, 3: golem, 4: demonKing };
  // AIで作った絵（bosses/n.jpg）。ふちを周りの暗さに溶かした絵を一度だけ作っておく。読めなければ上の手描きを使う
  // mx, my：絵の中の口の位置（絵の中心から、絵の幅を1とした割合）
  const IMG = { 1: { mx: 0.125, my: -0.035 }, 2: { mx: 0.055, my: -0.065 }, 3: { mx: 0.05, my: -0.07 }, 4: { mx: 0, my: -0.05 } };
  for (const n of Object.keys(IMG)) {
    const im = new Image();
    im.onload = () => {
      const N = 900, c = document.createElement("canvas"); c.width = c.height = N;
      const x = c.getContext("2d"); x.drawImage(im, 0, 0, N, N);
      x.globalCompositeOperation = "destination-in";
      const rg = x.createRadialGradient(N / 2, N / 2, N * 0.16, N / 2, N / 2, N * 0.5);
      rg.addColorStop(0, "rgba(0,0,0,1)"); rg.addColorStop(0.45, "rgba(0,0,0,.8)"); rg.addColorStop(0.75, "rgba(0,0,0,.35)"); rg.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = rg; x.fillRect(0, 0, N, N);
      IMG[n].c = c;
    };
    im.src = "bosses/" + n + ".jpg";
  }
  // ボスごとの攻撃。wind：ためる秒数（漢字はこの秒数だけ遅れて出る）。pose：[ためた形, 撃った形]
  //   k 大きさ、sx/sy 横・縦の伸び、rot 傾き、ly 上下（絵の幅を1とした割合）。中心は漢字が出る場所
  const ATK = {
    1: { wind: 0.25, shake: 1, col: "120,200,255", pose: [{ k: 0.94, ly: -0.03 }, { k: 1.3 }] },                    // 噛みつく
    2: { wind: 0.35, shake: 1.2, col: "190,170,255", pose: [{ k: 0.98, sx: 0.93, sy: 1.08, ly: -0.05 }, { k: 1.14, sx: 1.12, sy: 0.92, ly: 0.02 }] }, // 羽ばたいて雷
    3: { wind: 0.5, shake: 1.3, col: "205,120,255", jit: true, pose: [{ k: 0.95 }, { k: 1.25 }] },                  // 力をためて放つ
    4: { wind: 0.65, shake: 2.4, col: "255,70,50", eyes: [[-0.014, -0.3], [0.014, -0.3]], pose: [{ k: 0.97 }, { k: 1.16 }] }, // 目が光り、斬撃が×の字に走る（傾けると「よっこいしょ」に見えるのでやめた 12/07）
  };
  // ぎざぎざの稲妻
  function boltLine(x0, y0, x1, y1, w, col) {
    g.save(); g.shadowColor = `rgb(${col})`; g.shadowBlur = U * 3; g.lineJoin = "round";
    const pts = [[x0, y0]], n = 9;
    for (let i = 1; i < n; i++) { const t = i / n; pts.push([lerp(x0, x1, t) + rnd(-1, 1) * U * 3, lerp(y0, y1, t) + rnd(-1, 1) * U * 3]); }
    pts.push([x1, y1]);
    for (const [lw, c] of [[w * 2.2, `rgba(${col},.5)`], [w, "rgba(255,255,255,.95)"]]) {
      g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const pt of pts) g.lineTo(pt[0], pt[1]); g.stroke();
    }
    g.restore();
  }
  // 斬撃の弧（cx,cy を通る。th：通る向き、dir：振る向き、u：0〜1 の進み、al：濃さ）
  function slashArc(cx, cy, r, th, dir, u, al) {
    const ox = cx - Math.cos(th) * r, oy = cy - Math.sin(th) * r, span = 1.0;
    const head = th - dir * span * 0.7 + dir * span * Math.min(1, u * 1.3), tail = head - dir * span * 0.7;
    g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
    const N = 16;
    for (let i = 0; i < N; i++) {
      const t0 = lerp(tail, head, i / N), t1 = lerp(tail, head, (i + 1) / N), w = (i + 1) / N;
      for (const [lw, c] of [[U * 16 * w, `rgba(255,30,20,${0.28 * al * w})`], [U * 8 * w, `rgba(255,90,60,${0.6 * al * w})`], [U * 3.2 * w, `rgba(255,220,200,${0.95 * al * w})`], [U * 1.2 * w, `rgba(255,255,255,${al})`]]) {
        g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(ox, oy, r, Math.min(t0, t1), Math.max(t0, t1)); g.stroke();
      }
    }
    g.restore();
  }
  // 撃つときの光の演出（画面の座標で描く）
  function attackFx(A, lt, T1, wu, p, D) {
    const [qx, qy] = mouth(), R = Math.max(W, H), v = lt - T1;
    const ring = (col, k) => {
      if (v < 0 || v > 0.8) return;
      const u = v / 0.8;
      g.save(); g.globalCompositeOperation = "lighter";
      for (const [d0, w] of [[0, 1], [0.12, 0.6]]) {
        const z = u - d0; if (z <= 0) continue;
        const r = R * 0.05 + R * 0.75 * k * (1 - Math.pow(1 - z, 2));
        g.strokeStyle = `rgba(${col},${0.6 * w * (1 - z)})`; g.lineWidth = U * (2.8 - 2 * z) * w;
        g.beginPath(); g.arc(qx, qy, r, 0, TAU); g.stroke();
      }
      g.restore();
    };
    if (S.stage === 1) ring(A.col, 1);
    if (S.stage === 2) {
      if (v >= 0 && v < 0.45) {
        const al = 1 - v / 0.45; g.save(); g.globalAlpha = al;
        for (const [sx, sy] of [[-0.46, -0.3], [0.46, -0.3], [-0.3, -0.45], [0.3, -0.45]]) boltLine(p.x + D * sx, p.y + D * sy, qx, qy, U * 0.45, A.col);
        g.restore();
      }
      ring(A.col, 0.8);
    }
    if (S.stage === 3) {
      if (v < 0) {  // 光の粒が胸に集まる
        g.save(); g.globalCompositeOperation = "lighter";
        for (let i = 0; i < 22; i++) {
          const an = i * TAU / 22 + S.t * 1.5, rr = D * (0.65 * (1 - wu) + 0.03) * (0.8 + 0.4 * ((i * 7) % 5) / 5);
          glowDot(qx + Math.cos(an) * rr, qy + Math.sin(an) * rr, U * (1 + wu * 1.5), A.col, 0.5 + 0.5 * wu);
        }
        glowDot(qx, qy, D * 0.08 * (0.5 + wu), A.col, 0.6 * wu);
        g.restore();
      }
      ring(A.col, 1);
    }
    if (S.stage === 4) {
      // ためる：足元に赤い魔法陣が広がって回る
      const mcK = v < 0 ? wu : Math.max(0, 1 - v / 1.2);
      if (mcK > 0) {
        const cx = p.x, cy = p.y + D * 0.36, rx = D * 0.5 * (v < 0 ? wu : 1 + v * 0.4), ry = rx * 0.22;
        g.save(); g.globalCompositeOperation = "lighter"; g.shadowColor = "#ff2a2a"; g.shadowBlur = U * 3;
        g.strokeStyle = `rgba(255,60,50,${0.85 * mcK})`; g.lineWidth = U * 0.5;
        for (const k of [1, 0.78]) { g.beginPath(); g.ellipse(cx, cy, rx * k, ry * k, 0, 0, TAU); g.stroke(); }
        for (let i = 0; i < 12; i++) { const an = i * TAU / 12 + S.t * 0.8; g.beginPath(); g.moveTo(cx + Math.cos(an) * rx * 0.78, cy + Math.sin(an) * ry * 0.78); g.lineTo(cx + Math.cos(an + 2.1) * rx * 0.78, cy + Math.sin(an + 2.1) * ry * 0.78); g.stroke(); }
        g.restore();
      }
      // ためる：剣に赤い光が集まる
      if (v < 0) glowDot(qx, qy, D * 0.2 * wu, "255,60,40", 0.7 * wu);
      // 撃つ：斬撃が2本、×の字に走る。画面が白く光り、赤く染まる
      if (v >= 0 && v < 0.9) {
        const r = R * 0.6, d1 = Math.min(1, v / 0.18), d2 = Math.max(0, Math.min(1, (v - 0.12) / 0.18));
        const f1 = v < 0.25 ? 1 : Math.max(0, 1 - (v - 0.25) / 0.45), f2 = v < 0.37 ? 1 : Math.max(0, 1 - (v - 0.37) / 0.4);
        slashArc(qx, qy, r, -Math.PI / 2 - 1.05, -1, d1, f1);
        if (v > 0.12) slashArc(qx, qy, r, -Math.PI / 2 + 1.05, 1, d2, f2);
        if (v < 0.3) { g.fillStyle = `rgba(255,240,235,${0.55 * (1 - v / 0.3)})`; g.fillRect(0, 0, W, H); }
        const vg = g.createRadialGradient(W / 2, H / 2, R * 0.25, W / 2, H / 2, R * 0.75);
        vg.addColorStop(0, "rgba(200,0,20,0)"); vg.addColorStop(1, `rgba(200,0,20,${0.45 * (1 - v / 0.9)})`);
        g.fillStyle = vg; g.fillRect(0, 0, W, H);
      }
      ring(A.col, 1.2);
    }
  }
  const imgSize = (p) => p.s * (W < H ? (S.stage === 4 ? 3.1 : 3.4) : (S.stage === 4 ? 2.5 : 2.9));
  function bossPos() {
    // 縦長の画面（スマホ）では横幅に合わせて少し小さく
    const final = S.stage === 4, tall = W < H;
    // 画面の上に重なる札（スマホの席の札など）があれば、その下の残りに収める
    const top = Math.max(0, Math.min(H * 0.5, (opt && opt.top && opt.top()) || 0));
    if (top > 0) { const h = H - top; return { x: VX(), y: top + h * (final ? 0.47 : 0.45), s: Math.min(W, h) * (final ? 0.32 : 0.3) }; }
    return { x: VX(), y: H * (final ? 0.44 : 0.4), s: Math.min(W, H) * (final ? (tall ? 0.3 : 0.36) : (tall ? 0.27 : 0.32)) };
  }
  // 敵の口（漢字が出てくる場所）。画面の座標
  function mouth() {
    const p = bossPos();
    const im = IMG[S.stage];
    if (im && im.c) { const D = imgSize(p); return [p.x + D * im.mx, p.y + D * im.my]; }
    const dy = { 1: 0.26, 2: -0.17, 3: 0.08, 4: 0.22 }[S.stage] || 0;
    return [p.x, p.y + p.s * dy];
  }
  function drawBoss() {
    const f = BOSS[S.stage]; if (!f) return;
    const st = S.t - S.stageT, p = bossPos();
    const k = Math.min(1, st / 1.6), e = 1 - Math.pow(1 - k, 3);
    let alpha = e;
    const rise = (1 - e) * p.s * (S.stage === 1 ? 1.2 : 0.3);
    if (S.defeatT >= 0) { const d = S.t - S.defeatT; if (d > 1.6) return; alpha = Math.max(0, 1 - d / 1.6); }
    const bob = Math.sin(S.t * 1.1) * p.s * 0.025;
    const sc = p.s * (S.stage === 1 ? 1 : 0.8 + 0.2 * e);
    g.save(); g.globalAlpha = alpha;
    if (S.defeatT >= 0) { const d = S.t - S.defeatT; g.translate(rnd(-1, 1) * U * 2, rnd(-1, 1) * U * 2); g.filter = `brightness(${1 + d * 4})`; }
    const im = IMG[S.stage];
    if (im && im.c) {
      // 絵：ゆっくり近づく（少し拡大）＋上下のゆれ。構えると口が光る
      const D = imgSize(p) * (0.92 + 0.08 * e) * (1 + Math.sin(S.t * 0.7) * 0.01);
      g.translate(p.x, p.y + bob + rise * 0.4);
      // 漢字を撃つ動き（ボスごとに違う）：ためる → 撃つ → 戻る。撃った瞬間に漢字が出る
      const A = ATK[S.stage] || ATK[1];
      const lt = S.lungeT >= 0 ? S.t - S.lungeT : 9, T1 = A.wind, T2 = T1 + 0.2;
      const ease = (u) => 1 - Math.pow(1 - u, 3), smooth = (u) => u * u * (3 - 2 * u);
      const REST = { k: 1 }, P0 = A.pose[0], P1 = A.pose[1];
      const mix = (a0, a1, w) => ({ k: lerp(a0.k, a1.k, w), sx: lerp(a0.sx || 1, a1.sx || 1, w), sy: lerp(a0.sy || 1, a1.sy || 1, w), rot: lerp(a0.rot || 0, a1.rot || 0, w), ly: lerp(a0.ly || 0, a1.ly || 0, w) });
      let q = mix(REST, REST, 0), flash = 0, wu = 0;
      if (lt < T1) { wu = lt / T1; q = mix(REST, P0, Math.sin(wu * Math.PI / 2)); }
      else if (lt < T2) { const u = (lt - T1) / 0.2; q = mix(P0, P1, ease(u)); flash = 1 - u * 0.4; }
      else if (lt < T2 + 1) { const u = lt - T2; q = mix(P1, REST, smooth(u)); flash = Math.max(0, 0.6 - u * 1.5); }
      if (lt >= T1 && !S.lungeHit) {
        S.lungeHit = true; S.shakeT = S.t; S.shakeK = A.shake;
        if (S.stage === 4) { S.bolt = 1; S.boltX = p.x + rnd(-0.3, 0.3) * W; }
      }
      if (A.jit && lt < T1) g.translate(rnd(-1, 1) * D * 0.008 * wu, rnd(-1, 1) * D * 0.008 * wu);
      if (q.k !== 1 || q.sx !== 1 || q.sy !== 1 || q.rot || q.ly) {
        const ax = D * im.mx, ay = D * im.my;
        g.translate(ax, ay + q.ly * D); g.rotate(q.rot); g.scale(q.k * q.sx, q.k * q.sy); g.translate(-ax, -ay);
      }
      if (flash > 0) g.filter = `brightness(${1 + flash * 0.7}) saturate(${1 + flash * 0.4})`;
      // 絵の外側に薄い影を広げ、背景とのさかいめを目立たなくする
      const sh = g.createRadialGradient(0, 0, D * 0.2, 0, 0, D * 0.85);
      sh.addColorStop(0, "rgba(4,6,12,.6)"); sh.addColorStop(1, "rgba(4,6,12,0)");
      g.fillStyle = sh; g.beginPath(); g.arc(0, 0, D * 0.85, 0, TAU); g.fill();
      g.drawImage(im.c, -D / 2, -D / 2, D, D);
      g.filter = "none";
      // 目が光る（ためるほど強く）
      if (A.eyes) { const ek = lt < T1 ? wu : Math.max(0, 1 - (lt - T1) / 1.2); if (ek > 0) { g.save(); g.globalCompositeOperation = "lighter"; for (const [ex, ey] of A.eyes) { glowDot(D * ex, D * ey, D * 0.022 * (0.6 + ek), "255,40,30", ek); glowDot(D * ex, D * ey, D * 0.005, "255,230,200", ek); } g.restore(); } }
      const a = Math.min(1, S.attack * (0.5 + 0.5 * (lt < T1 ? wu : 1)) + flash * 0.6);
      if (a > 0.01) {
        const mx = D * im.mx, my = D * im.my, r = D * (0.12 + 0.1 * a);
        g.globalCompositeOperation = "lighter";
        const rg = g.createRadialGradient(mx, my, 0, mx, my, r);
        rg.addColorStop(0, `rgba(${A.col},${0.75 * a})`); rg.addColorStop(1, `rgba(${A.col},0)`);
        g.fillStyle = rg; g.beginPath(); g.arc(mx, my, r, 0, TAU); g.fill();
      }
      g.restore();
      if (S.defeatT < 0 && lt < T2 + 1.2) attackFx(A, lt, T1, wu, p, D);
      return;
    }
    g.translate(p.x, p.y + bob + rise); g.scale(sc, sc); SS = sc;
    f(S.t, S.attack);
    g.restore();
  }

  // 操縦席の前（暗い計器の枠。ミサイルは左右の下から出る）
  function launchers() { return [[W * 0.08, H * 0.97], [W * 0.92, H * 0.97]]; }
  function drawCockpit() {
    const top = H * 0.9, side = H * 0.78, ch = Math.max(S.charge, S.warp);
    // 窓の上のふち（太い金属の枠が左右の上から斜めに）
    const beam = (x0, x1, y1) => {
      const mg = g.createLinearGradient(x0, 0, x1, y1); mg.addColorStop(0, "#2a3442"); mg.addColorStop(0.5, "#0d1219"); mg.addColorStop(1, "#05070b");
      g.fillStyle = mg; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + (x1 - x0) * 0.35, 0); g.lineTo(x1, y1); g.lineTo(x1 - (x1 - x0) * 0.08, y1 + H * 0.05); g.closePath(); g.fill();
    };
    g.fillStyle = "#06090f";
    g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.13, 0); g.lineTo(W * 0.02, H * 0.3); g.lineTo(0, H * 0.32); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(W, 0); g.lineTo(W * 0.87, 0); g.lineTo(W * 0.98, H * 0.3); g.lineTo(W, H * 0.32); g.closePath(); g.fill();
    g.strokeStyle = "rgba(140,170,200,.35)"; g.lineWidth = Math.max(1, U * 0.2);
    g.beginPath(); g.moveTo(W * 0.13, 0); g.lineTo(W * 0.02, H * 0.3); g.moveTo(W * 0.87, 0); g.lineTo(W * 0.98, H * 0.3); g.stroke();
    // 窓ガラスの映り込み
    const gl = g.createLinearGradient(0, 0, W * 0.5, H * 0.5); gl.addColorStop(0, "rgba(160,200,255,.07)"); gl.addColorStop(0.4, "rgba(160,200,255,0)");
    g.fillStyle = gl; g.fillRect(0, 0, W, H);
    // 計器盤（金属の面と光るふち）
    const dg = g.createLinearGradient(0, side, 0, H); dg.addColorStop(0, "#1c2533"); dg.addColorStop(0.3, "#0d131c"); dg.addColorStop(1, "#04060a");
    g.fillStyle = dg; g.beginPath(); g.moveTo(0, H); g.lineTo(0, side); g.lineTo(W * 0.16, top); g.lineTo(W * 0.84, top); g.lineTo(W, side); g.lineTo(W, H); g.closePath(); g.fill();
    g.save(); g.shadowColor = ch > 0.5 ? "#ff7a3c" : "#5fd8ff"; g.shadowBlur = U * 1.5;
    g.strokeStyle = ch > 0.5 ? "rgba(255,150,90,.9)" : "rgba(110,220,255,.8)"; g.lineWidth = Math.max(1, U * 0.25);
    g.beginPath(); g.moveTo(0, side); g.lineTo(W * 0.16, top); g.lineTo(W * 0.84, top); g.lineTo(W, side); g.stroke(); g.restore();
    // 左右の小さな画面（流れる棒グラフ）
    for (const [x0, dir] of [[W * 0.03, 1], [W * 0.97, -1]]) {
      const w = W * 0.1, h = H * 0.06, x = dir > 0 ? x0 : x0 - w, y = H - h - H * 0.02;
      g.fillStyle = "rgba(10,30,45,.85)"; g.fillRect(x, y, w, h);
      g.strokeStyle = "rgba(110,220,255,.5)"; g.lineWidth = 1; g.strokeRect(x, y, w, h);
      for (let i = 0; i < 8; i++) { const v = 0.3 + 0.6 * Math.abs(Math.sin(S.t * (1.5 + ch * 6) + i * 1.7)); g.fillStyle = i === 7 && ch > 0.5 ? "rgba(255,140,80,.9)" : "rgba(110,220,255,.75)"; g.fillRect(x + w * (0.06 + i * 0.115), y + h * (0.9 - 0.75 * v), w * 0.07, h * 0.75 * v); }
    }
    // 計器の小さな光
    for (let i = 0; i < 12; i++) { const on = (Math.floor(S.t * (2 + ch * 8) + i * 3) % 7) !== 0; g.fillStyle = on ? (i % 4 === 0 || ch > 0.6 ? "rgba(255,120,80,.9)" : "rgba(110,220,255,.7)") : "rgba(110,220,255,.15)"; g.fillRect(W * (0.3 + i * 0.035), top + U * 1.8, U * 1.6, U * 0.4); }
  }

  // ミサイル・煙・爆発・画面のひび
  function drawFx(dt) {
    // 煙（もくもく広がって上がる。出たてはあたたかい色）
    S.smoke = S.smoke.filter((p) => {
      p.t += dt; p.r += dt * U * (p.grow || 6); p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
      const k = p.t / p.life, a = Math.max(0, (p.a || 0.35) * (1 - k));
      const c = p.hot && p.t < 0.15 ? "255,190,130" : p.c;
      const sg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      sg.addColorStop(0, `rgba(${c},${a})`); sg.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = sg; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
      return p.t < p.life;
    });
    // 発射口の光
    S.muzzles = S.muzzles.filter((m) => { m.t += dt; g.save(); g.globalCompositeOperation = "lighter"; glowDot(m.x, m.y, U * 9 * (1 - m.t / 0.25), "255,200,120", 1 - m.t / 0.25); g.restore(); return m.t < 0.25; });
    // 照準：漢字に赤い枠が絞り込まれて「LOCK」
    S.reticles = S.reticles.filter((r) => {
      r.t += dt; const u = Math.min(1, r.t / 0.28), e = 1 - Math.pow(1 - u, 3), al = r.t < 0.6 ? 1 : Math.max(0, 1 - (r.t - 0.6) / 0.3);
      const d = U * lerp(22, 9, e), L = U * 3, rot = (1 - e) * 0.8;
      g.save(); g.translate(r.x, r.y); g.rotate(rot); g.strokeStyle = `rgba(255,60,60,${0.95 * al})`; g.lineWidth = Math.max(1.5, U * 0.4);
      g.shadowColor = "#ff3030"; g.shadowBlur = U * 1.5;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(sx * d, sy * (d - L)); g.lineTo(sx * d, sy * d); g.lineTo(sx * (d - L), sy * d); g.stroke(); }
      g.restore();
      if (u >= 1 && Math.floor(r.t * 14) % 2 === 0) { g.fillStyle = `rgba(255,80,80,${al})`; g.font = `900 ${Math.round(U * 2.4)}px sans-serif`; g.textAlign = "center"; g.fillText("LOCK", r.x, r.y - d - U * 1.2); }
      return r.t < 0.9;
    });
    // ミサイル：加速しながら弧をえがいて飛ぶ。噴射炎・光の尾・煙
    S.missiles = S.missiles.filter((m) => {
      const prev = m.p; m.p += dt / m.dur; if (m.p < 0) return true;
      if (prev < 0) { S.muzzles.push({ x: m.x0, y: m.y0, t: 0 }); for (let i = 0; i < 5; i++) S.smoke.push({ x: m.x0 + rnd(-2, 2) * U, y: m.y0 + rnd(-1, 1) * U, r: U * rnd(1.5, 3), t: 0, life: rnd(0.8, 1.3), c: "150,155,165", vx: rnd(-12, 12) * U, vy: rnd(-6, 2) * U, a: 0.45, hot: true, grow: 9 }); }
      const p = Math.min(1, m.p), e = Math.pow(p, 1.6);
      const qx = m.x0 + m.curve * U * 22, qy = m.y0 - H * 0.18 - m.lift * U;
      const cx = (1 - e) * (1 - e) * m.x0 + 2 * (1 - e) * e * qx + e * e * m.x1, cy = (1 - e) * (1 - e) * m.y0 + 2 * (1 - e) * e * qy + e * e * m.y1;
      const ang = Math.atan2(cy - m.py, cx - m.px); m.px = cx; m.py = cy;
      const sc = 2.3 - 1.45 * e; m.trail.push([cx, cy, sc]); if (m.trail.length > 22) m.trail.shift();
      for (let i = 0; i < 2; i++) S.smoke.push({ x: cx + rnd(-0.6, 0.6) * U, y: cy + rnd(-0.6, 0.6) * U, r: U * rnd(0.6, 1.1) * sc, t: 0, life: rnd(0.7, 1.2), c: "170,175,185", vx: rnd(-3, 3) * U, vy: rnd(-4, 0) * U, a: 0.3, hot: true, grow: 5 });
      g.save(); g.globalCompositeOperation = "lighter"; g.lineCap = "round";
      for (let i = 1; i < m.trail.length; i++) { const w = i / m.trail.length, a = m.trail[i - 1], b = m.trail[i];
        g.strokeStyle = `rgba(255,120,40,${0.35 * w})`; g.lineWidth = U * 1.9 * w * b[2]; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        g.strokeStyle = `rgba(255,240,210,${0.85 * w * w})`; g.lineWidth = U * 0.55 * w * b[2]; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      g.restore();
      g.save(); g.translate(cx, cy); g.rotate(ang); g.scale(sc, sc);
      const fl = U * (3.5 + Math.random() * 1.8);
      g.globalCompositeOperation = "lighter";
      glowDot(-U * 1.8, 0, U * 6, "255,150,60", 0.9); glowDot(-U * 1.6, 0, U * 1.6, "255,255,235", 1);
      const fg = g.createLinearGradient(-U * 1.6, 0, -U * 1.6 - fl, 0); fg.addColorStop(0, "rgba(255,255,240,1)"); fg.addColorStop(0.3, "rgba(255,210,110,.95)"); fg.addColorStop(1, "rgba(255,90,30,0)");
      g.fillStyle = fg; g.beginPath(); g.moveTo(-U * 1.5, -U * 0.42); g.quadraticCurveTo(-U * 1.6 - fl, 0, -U * 1.5, U * 0.42); g.closePath(); g.fill();
      g.globalCompositeOperation = "source-over";
      const bg2 = g.createLinearGradient(0, -U * 0.4, 0, U * 0.4); bg2.addColorStop(0, "#7d8896"); bg2.addColorStop(0.35, "#f1f5f9"); bg2.addColorStop(1, "#4d5662");
      g.fillStyle = "#3a414b"; g.beginPath(); g.moveTo(-U * 1.4, -U * 0.4); g.lineTo(-U * 1.9, -U * 0.95); g.lineTo(-U * 0.9, -U * 0.4); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-U * 1.4, U * 0.4); g.lineTo(-U * 1.9, U * 0.95); g.lineTo(-U * 0.9, U * 0.4); g.closePath(); g.fill();
      g.fillStyle = bg2; g.fillRect(-U * 1.6, -U * 0.36, U * 2.7, U * 0.72);
      g.beginPath(); g.moveTo(U * 1.1, -U * 0.36); g.quadraticCurveTo(U * 2.1, 0, U * 1.1, U * 0.36); g.closePath(); g.fill();
      g.fillStyle = "#c0392b"; g.fillRect(U * 0.55, -U * 0.36, U * 0.22, U * 0.72);
      g.restore();
      if (p >= 1) { boom(m.x1, m.y1, m.k || 0.9); if (m.done) m.done(); return false; }
      return true;
    });
    // 爆発：閃光 → いくつもの火の玉 → 衝撃波 → 火花・破片・残り火
    S.booms = S.booms.filter((b) => {
      b.t += dt; const t = b.t, k = b.k;
      g.save(); g.globalCompositeOperation = "lighter";
      if (t < 0.1) glowDot(b.x, b.y, U * 16 * k, "255,255,255", 1 - t / 0.1);
      for (const f of b.balls) {
        const tt = t - f.d; if (tt < 0 || tt > 0.75) continue;
        const u = tt / 0.75, rr = U * k * f.r * (0.35 + 1.5 * (1 - Math.pow(1 - u, 3))), x = b.x + f.dx * U * k * (0.4 + u), y = b.y + f.dy * U * k * (0.4 + u) - u * U * 3 * k;
        const fg = g.createRadialGradient(x, y, 0, x, y, rr);
        fg.addColorStop(0, `rgba(255,250,225,${Math.max(0, 1 - u * 2.2)})`); fg.addColorStop(0.3, `rgba(255,190,80,${0.9 * (1 - u)})`); fg.addColorStop(0.7, `rgba(230,70,20,${0.6 * (1 - u)})`); fg.addColorStop(1, "rgba(120,20,10,0)");
        g.fillStyle = fg; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      }
      const tw = t - 0.03; if (tw > 0 && tw < 0.6) { const p = tw / 0.6; g.strokeStyle = `rgba(255,235,210,${(1 - p) * 0.8})`; g.lineWidth = (1 - p) * 2.2 * U + 0.5; g.beginPath(); g.arc(b.x, b.y, (0.1 + p) * 50 * U * k, 0, TAU); g.stroke();
        g.strokeStyle = `rgba(255,160,90,${(1 - p) * 0.35})`; g.lineWidth = (1 - p) * 6 * U; g.beginPath(); g.arc(b.x, b.y, (0.05 + p * 0.8) * 50 * U * k, 0, TAU); g.stroke(); }
      b.sp.forEach((p) => { if (t > p.life) return; const px = p.x, py = p.y; p.vx *= 0.94; p.vy = p.vy * 0.94 + 30 * U * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.globalAlpha = 1 - t / p.life; g.strokeStyle = p.c; g.lineWidth = p.w; g.beginPath(); g.moveTo(px, py); g.lineTo(p.x + (p.x - px) * 1.8, p.y + (p.y - py) * 1.8); g.stroke(); });
      b.em.forEach((p) => { if (t > p.life) return; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= U * 4 * dt; g.globalAlpha = (1 - t / p.life) * (0.6 + 0.4 * Math.sin(t * 30 + p.ph)); glowDot(p.x, p.y, U * 0.9, "255,170,70", 1); });
      g.globalAlpha = 1; g.restore();
      // 破片（暗いかけら。ふちが赤く光る）
      b.db.forEach((p) => { if (t > p.life) return; p.vy += 60 * U * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, 2 * (1 - t / p.life)); g.fillStyle = "#1a1412"; g.strokeStyle = "rgba(255,120,50,.8)"; g.lineWidth = Math.max(0.5, U * 0.15);
        g.beginPath(); g.moveTo(-p.s, -p.s * 0.4); g.lineTo(p.s * 0.8, -p.s * 0.7); g.lineTo(p.s * 0.5, p.s * 0.6); g.lineTo(-p.s * 0.6, p.s * 0.5); g.closePath(); g.fill(); g.stroke(); g.restore(); });
      return t < 1.8;
    });
  }
  function boom(x, y, k) {
    const cols = ["#ffffff", "#ffe6b0", "#ffb35a", "#ff7a3c"];
    for (let i = 0; i < 12 * k; i++) S.smoke.push({ x: x + rnd(-4, 4) * U * k, y: y + rnd(-3, 3) * U * k, r: U * rnd(3, 6) * k, t: 0, life: rnd(1.2, 2.2), c: "38,36,40", vx: rnd(-8, 8) * U * k, vy: rnd(-12, -3) * U, a: 0.55, grow: 7 });
    S.booms.push({
      x, y, k, t: 0,
      balls: Array.from({ length: 7 }, (_, i) => ({ dx: i ? rnd(-5, 5) : 0, dy: i ? rnd(-4, 4) : 0, r: i ? rnd(5, 9) : 11, d: i ? rnd(0, 0.12) : 0 })),
      sp: Array.from({ length: Math.round(80 * k) }, () => { const a = rnd(0, TAU), v = rnd(30, 150) * U * k; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: rnd(0.25, 0.8) * U, c: cols[Math.floor(Math.random() * cols.length)], life: rnd(0.4, 1.1) }; }),
      em: Array.from({ length: Math.round(26 * k) }, () => { const a = rnd(0, TAU), v = rnd(4, 22) * U * k; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.9, 1.7), ph: rnd(0, TAU) }; }),
      db: Array.from({ length: Math.round(12 * k) }, () => { const a = rnd(0, TAU), v = rnd(30, 90) * U * k; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30 * U, rot: rnd(0, TAU), vr: rnd(-12, 12), s: U * rnd(0.6, 1.6) * k, life: rnd(0.8, 1.5) }; }),
    });
    if (k >= 1.2) { S.flashT = S.t; S.flashA = Math.min(0.55, 0.22 * k); }
  }
  // ガラスのひび（中心から放射状に、ところどころ枝分かれ）
  function crack(x, y) {
    const lines = [], R = Math.max(W, H);
    for (let i = 0; i < 13; i++) {
      let px = x, py = y, a = (i / 13) * TAU + rnd(-0.2, 0.2); const pts = [[px, py]]; const len = R * rnd(0.25, 0.7);
      for (let d = 0; d < len;) {
        const st = R * rnd(0.025, 0.06); d += st; a += rnd(-0.35, 0.35); px += Math.cos(a) * st; py += Math.sin(a) * st; pts.push([px, py]);
        if (Math.random() < 0.18) { const b = [[px, py]]; let bx = px, by = py, ba = a + rnd(-1, 1); for (let j = 0; j < 4; j++) { bx += Math.cos(ba) * R * 0.03; by += Math.sin(ba) * R * 0.03; ba += rnd(-0.4, 0.4); b.push([bx, by]); } lines.push(b); }
      }
      lines.push(pts);
    }
    const rings = [0.04, 0.09, 0.15].map((r) => R * r * rnd(0.8, 1.2));
    S.cracks.push({ x, y, lines, rings, t: 0 });
  }
  function drawCracks(dt) {
    S.cracks = S.cracks.filter((c) => {
      c.t += dt; const a = c.t < 1.8 ? 1 : Math.max(0, 1 - (c.t - 1.8) / 0.8);
      g.lineCap = "round"; g.lineJoin = "round";
      for (const pass of [0, 1]) {
        g.strokeStyle = pass ? `rgba(255,255,255,${0.85 * a})` : `rgba(0,0,0,${0.45 * a})`; g.lineWidth = pass ? Math.max(1, U * 0.18) : Math.max(2, U * 0.45);
        c.lines.forEach((pts) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke(); });
        c.rings.forEach((r) => { g.beginPath(); for (let k = 0; k <= 14; k++) { const an = (k / 14) * TAU, rr = r * (0.85 + 0.3 * Math.abs(Math.sin(k * 5.7))); const px = c.x + Math.cos(an) * rr, py = c.y + Math.sin(an) * rr; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); });
      }
      glowDot(c.x, c.y, U * 10, "255,255,255", 0.5 * a);
      return c.t < 2.6;
    });
  }

  // ------------------------------------------------------------------
  // 毎コマの描画
  // ------------------------------------------------------------------
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - S.last) / 1000); S.last = now; S.t += dt;
    if (opt && opt.visible && !opt.visible()) return;
    if (cv.clientWidth !== W || cv.clientHeight !== H) resize();
    S.attack += (S.attackTo - S.attack) * Math.min(1, dt * 4);
    const sp = S.stage === 0 ? 0.08 + S.warp * 1.6 : S.stage >= 3 ? 0.22 : 0.18;
    S.speed += (sp - S.speed) * Math.min(1, dt * 2);
    S.ph = (S.ph + dt * S.speed * 8) % 1e6;
    S.stars.forEach((s) => { s.z -= dt * S.speed * 0.9; if (s.z < 0.03) Object.assign(s, star(1)); });
    S.clouds.forEach((c) => { c.z -= dt * S.speed * 0.45; if (c.z < 0.08) Object.assign(c, cloud(1)); });
    if (S.stage === 2 || S.stage === 4) { S.boltT -= dt; if (S.boltT < 0) { S.bolt = 1; S.boltX = rnd(0.1, 0.9) * W; S.boltT = rnd(1.5, 4); } S.bolt = Math.max(0, S.bolt - dt * 3); }
    g.save();
    if (S.shakeT >= 0) { const d = S.t - S.shakeT; const sk = S.shakeK || 1; if (d < 0.7 * sk) g.translate(rnd(-1, 1) * U * 2.5 * sk * (1 - d / (0.7 * sk)), rnd(-1, 1) * U * 2.5 * sk * (1 - d / (0.7 * sk))); }
    if (S.stage === 0 && (S.charge > 0 || S.warp)) { const v = U * (S.warp ? 0.9 : 0.25 * S.charge); g.translate(rnd(-1, 1) * v, rnd(-1, 1) * v); }
    if (S.stage === 0) bgBase(); else if (S.stage === 1) bgSea(); else if (S.stage === 2) bgSky(); else bgSpace(S.stage === 4);
    drawBoss();
    drawFx(dt);
    drawCockpit();
    g.restore();
    drawCracks(dt);
    if (S.flashT >= 0) { const d = S.t - S.flashT; if (d < 0.6) { g.fillStyle = `rgba(255,250,240,${S.flashA * (1 - d / 0.6)})`; g.fillRect(0, 0, W, H); } }
  }
  requestAnimationFrame(frame);

  return {
    restage(n) { if (S.stage === 0 && n > 0 && S.warp) { S.flashT = S.t; S.flashA = 0.95; } S.stage = n; S.stageT = S.t; S.defeatT = -1; S.warp = 0; S.charge = 0; },
    warp(on) { S.warp = on ? 1 : 0; S.warpT = on ? S.t : -1; if (on) { S.shakeT = S.t; S.shakeK = 1.6; } },
    // 発進前のカウント（0〜1）。高いほど機体が震え、警告灯・計器が激しくなる
    charge(v) { S.charge = v; },
    attack(v) { if (v > 0 && S.attackTo <= 0) { S.lungeT = S.t; S.lungeHit = false; } S.attackTo = v; },
    // 左右から6発を時間差で。最初の1発が当たったら done()
    fire(x, y, done) {
      let first = true; const L = launchers();
      S.reticles.push({ x, y, t: 0 });
      for (let i = 0; i < 6; i++) {
        const side = i % 2, k = Math.floor(i / 2), [lx, ly] = L[side], x0 = lx + (side ? -1 : 1) * U * k * 3, y0 = ly - U * k * 1.2, dur = 0.5;
        S.missiles.push({ x0, y0, px: x0, py: y0, x1: x + rnd(-1.5, 1.5) * U, y1: y + rnd(-1.5, 1.5) * U, curve: (side ? 1 : -1) * (0.5 + k * 0.6), lift: rnd(2, 14), p: -(k * 0.08 + side * 0.04) / dur, dur, trail: [], k: i ? 0.6 : 1,
          done: () => { if (first) { first = false; if (done) done(); } } });
      }
    },
    boom(x, y, k) { boom(x, y, k || 1.4); },
    crack(x, y) { crack(x, y); },
    defeat() { if (S.defeatT >= 0) return; S.defeatT = S.t; const p = bossPos(); [0, 0.2, 0.45, 0.75, 1.0].forEach((d, i) => setTimeout(() => boom(p.x + rnd(-0.5, 0.5) * p.s, p.y + rnd(-0.4, 0.4) * p.s, 1 + i * 0.2), d * 1000)); },
    shake() { S.shakeT = S.t; S.shakeK = 1; },
    windup() { const im = IMG[S.stage]; return im && im.c && ATK[S.stage] ? ATK[S.stage].wind : 0; },
    mouth,
  };
}
window.Scene = { init };
})();
