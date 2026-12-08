// 坑道の背景を canvas の2Dで描く（2026/12/08 Ryotaさん「パソコンでも ちゃんと出るように、漢字ふりがなクイズと同じ作り方で」）。
// 3D（cave3d.js）は Windows のパソコンだと準備に30秒ほどかかり、その間は平面の絵が出ていた。
// そこで、3D が すぐ用意できない端末ではこちらを使う（index.html の initCave）。iPad・スマホは今までどおり 3D。
// 動き・時間は 3D と同じ：run（まっすぐ走る）→ approach（分かれ道へ。2.1秒で曲がり始め、4.8秒で光の中へ）
// → reveal（正解：道が続く／まちがい：1.25秒で崖のふち、1.1秒で溶岩へ落ちる）。treasure（全問正解の宝の部屋）。
// 絵はすべてここで一から描く。木の坑道を、ランタンとトロッコの前照灯の光で照らす
window.Cave2D = (function () {
  const V = 8, SP = 1.5, FRAME = 4, NEAR = 0.35, VIEW = 50;
  const LIGHT_MS = 4808, CURVE_MS = 2125, EDGE_MS = 1250, FALL_MS = 1100;
  const HALF = [[2.3, 0], [2.65, 1.0], [2.5, 2.2], [1.75, 3.05], [0.6, 3.45]]; // 断面の右半分（床から天井へ）
  const LAVA_Y = -14;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  function hash(a, b) { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  function init(canvas) {
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return null;
    const cam = { x: 0, y: 1.5, z: 0, yaw: 0, pitch: 0, roll: 0 };
    let W = 0, H = 0, f = 1, cx = 0, hy = 0, now = 0, last = 0;
    let mode = "tunnel", cruise = false, anim = null;
    let zF = 0, zEnd = 0, side = 1, portalGlow = 0, endLight = 0, white = 0, whiteFrom = 0;
    let tre = 0, fallK = -1; // fallK：溶岩へ落ちる進み（0〜1）。落ちていないときは -1
    const dust = [];
    for (let i = 0; i < 70; i++) dust.push({ x: 0, y: 0, z: -1e9, s: Math.random() });

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      W = w; H = h; f = Math.max(H * 0.82, W * 0.5); cx = W / 2;
    }
    // 3D の点 → 画面の点。カメラより後ろ（zr が小さい）は呼ぶ側でよける
    function P(x, y, z) { const zr = z - cam.z; return [cx + ((x - cam.x) / zr - cam.yaw) * f, hy - ((y - cam.y) / zr) * f]; }

    // ---- 光 ----
    const flick = (i) => 0.82 + 0.18 * Math.sin(now / 90 + i * 1.7) * Math.sin(now / 53 + i * 2.3);
    const lanternSide = (fi) => (fi & 1 ? 1 : -1);
    function lanternOn(fi) {
      const z = fi * FRAME * SP;
      if (mode === "fork" && z > zF - 10) return false;
      if ((mode === "side" || mode === "cliff") && z > zEnd - 1) return false;
      return true;
    }
    function lightAt(x, y, z) {
      const zr = z - cam.z;
      let L = 0.025;
      const fi0 = Math.floor(z / (FRAME * SP));
      for (let fi = fi0 - 1; fi <= fi0 + 2; fi++) {
        if (!lanternOn(fi)) continue;
        const lx = lanternSide(fi) * 1.6, lz = fi * FRAME * SP + 0.15;
        const d2 = (x - lx) * (x - lx) + (y - 2.5) * (y - 2.5) + (z - lz) * (z - lz);
        L += (2.6 * flick(fi)) / (1 + d2 * 0.7);
      }
      if (mode === "fork") for (const s of [-1, 1]) { const d2 = (x - s * 2.1) * (x - s * 2.1) + (y - 3.2) * (y - 3.2) + (z - zF + 0.6) * (z - zF + 0.6); L += (2.4 * flick(40 + s)) / (1 + d2 * 0.45); }
      if (zr > 0) L += 0.7 * Math.exp(-zr * 0.11) * Math.max(0, 1 - Math.abs(x - cam.x) * 0.3) * (y < 1 ? 1 : 0.3); // 前照灯
      if (mode === "side" && endLight > 0) L += endLight * 3 / (1 + Math.max(0, zEnd - z) * 0.25);
      if (mode === "cliff") L += 0.5 / (1 + Math.max(0, zEnd - z) * 0.3); // 崖の下の溶岩の照り返し
      return L * Math.exp(-Math.max(0, zr) * 0.06);
    }
    function shade(base, L, tint) {
      const r = base[0] * L * (tint ? tint[0] : 1), g = base[1] * L * 0.86 * (tint ? tint[1] : 1), b = base[2] * L * 0.66 * (tint ? tint[2] : 1);
      return `rgb(${clamp(r, 0, 255) | 0},${clamp(g, 0, 255) | 0},${clamp(b, 0, 255) | 0})`;
    }
    const LAVA_TINT = [1.25, 0.7, 0.5];

    // ---- 坑道の形 ----
    function widen(z) { return mode === "fork" ? 1 + 1.0 * smooth((z - (zF - 9)) / 9) : 1; }
    function ring(r, z) {
      const w = widen(z), pts = [];
      for (let i = 0; i < HALF.length; i++) { const jx = i ? (hash(r, i) - 0.5) * 0.4 : 0, jy = i ? (hash(r, i + 9) - 0.5) * 0.3 : 0; pts.push([-(HALF[i][0] + jx) * w, HALF[i][1] + jy]); }
      for (let i = HALF.length - 1; i >= 0; i--) { const jx = i ? (hash(r, i + 20) - 0.5) * 0.4 : 0, jy = i ? (hash(r, i + 29) - 0.5) * 0.3 : 0; pts.push([(HALF[i][0] + jx) * w, HALF[i][1] + jy]); }
      return pts;
    }
    // 線路の中心（分かれ道では左右2本に分かれる）
    function tracks(z) {
      if (mode === "fork" && z > zF - 10) { const k = 2.1 * smooth((z - (zF - 10)) / 10); return [-k, k]; }
      return [0];
    }
    function poly(pts, fill) {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = fill; ctx.lineWidth = 1.2; ctx.stroke();
    }
    const ROCK = [118, 88, 62], FLOOR = [84, 66, 50], WOOD = [118, 74, 38], TIE = [96, 64, 36], STEEL = [118, 116, 122];

    function segment(r, zEndCut) {
      let z1 = r * SP, z2 = (r + 1) * SP;
      if (zEndCut != null && z2 > zEndCut) z2 = zEndCut;
      if (z2 <= cam.z + NEAR) return;
      let A = ring(r, z1), B = ring(r + 1, z2);
      if (z1 < cam.z + NEAR) {
        const zc = cam.z + NEAR, t = (zc - z1) / (z2 - z1);
        A = A.map((a, i) => [a[0] + (B[i][0] - a[0]) * t, a[1] + (B[i][1] - a[1]) * t]); z1 = zc;
      }
      const zm = (z1 + z2) / 2, n = A.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, floor = i === n - 1;
        const mx = (A[i][0] + A[j][0]) / 2, my = (A[i][1] + A[j][1]) / 2;
        const v = floor ? 1 : 0.9 + hash(r, i + 50) * 0.22, base = floor ? FLOOR : ROCK, tint = mode === "cliff" ? LAVA_TINT : null;
        const L = lightAt(mx * 0.85, my, zm) * v, L1 = lightAt(mx * 0.85, my, z1) * v, L2 = lightAt(mx * 0.85, my, z2) * v;
        const q = [P(A[i][0], A[i][1], z1), P(A[j][0], A[j][1], z1), P(B[j][0], B[j][1], z2), P(B[i][0], B[i][1], z2)];
        const g = ctx.createLinearGradient((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2, (q[2][0] + q[3][0]) / 2, (q[2][1] + q[3][1]) / 2);
        g.addColorStop(0, shade(base, L1, tint)); g.addColorStop(1, shade(base, L2, tint));
        poly(q, g);
        // 岩のひび
        if (!floor && hash(r, i + 70) > 0.55) {
          const u = 0.2 + hash(r, i + 80) * 0.6, a = [A[i][0] + (A[j][0] - A[i][0]) * u, A[i][1] + (A[j][1] - A[i][1]) * u], b = [B[i][0] + (B[j][0] - B[i][0]) * (1 - u), B[i][1] + (B[j][1] - B[i][1]) * (1 - u)];
          const p1 = P(a[0], a[1], z1), p2 = P(b[0], b[1], z2);
          ctx.strokeStyle = `rgba(0,0,0,${0.35 * clamp(L, 0, 1)})`; ctx.lineWidth = Math.max(1, (0.04 * f) / (z1 - cam.z)); ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
        }
      }
      // 枕木と線路
      for (const c0 of tracks(zm)) {
        const sgn = Math.sign(c0);
        for (let s = Math.ceil(z1 / 0.75); s * 0.75 < z2; s++) {
          const zs = s * 0.75, ze = Math.min(zs + 0.22, z2), c = sgn ? tracks(zs)[sgn > 0 ? 1 : 0] : 0;
          if (zs < cam.z + NEAR) continue;
          poly([P(c - 0.95, 0.04, zs), P(c + 0.95, 0.04, zs), P(c + 0.95, 0.04, ze), P(c - 0.95, 0.04, ze)], shade(TIE, lightAt(c, 0, zs)));
        }
        for (const off of [-0.55, 0.55]) {
          const steps = 3;
          for (let k = 0; k < steps; k++) {
            const za = z1 + ((z2 - z1) * k) / steps, zb = z1 + ((z2 - z1) * (k + 1)) / steps;
            const ca = sgn ? tracks(za)[sgn > 0 ? 1 : 0] : 0, cb = sgn ? tracks(zb)[sgn > 0 ? 1 : 0] : 0;
            const L = lightAt(ca + off, 0.1, za);
            poly([P(ca + off - 0.05, 0.11, za), P(ca + off + 0.05, 0.11, za), P(cb + off + 0.05, 0.11, zb), P(cb + off - 0.05, 0.11, zb)], shade(STEEL, L * 1.05));
          }
        }
      }
    }
    // 木の枠（柱2本と梁）。ランタンをつるす
    function frame(r) {
      const z = r * SP, zr = z - cam.z;
      if (zr < NEAR + 0.3) return;
      if (mode === "fork" && z > zF - 10) return;
      if ((mode === "side" || mode === "cliff") && z > zEnd - 1) return;
      const L = lightAt(0, 1.5, z), Lin = L * 1.15, d = 0.28;
      for (const s of [-1, 1]) {
        const xo = s * 2.28, xi = s * 2.0;
        poly([P(xi, 0, z), P(xi, 2.9, z), P(xi, 2.9, z + d), P(xi, 0, z + d)], shade(WOOD, Lin * 0.8)); // 内側の面
        poly([P(xo, 0, z), P(xi, 0, z), P(xi, 2.9, z), P(xo, 2.9, z)], shade(WOOD, L)); // 手前の面
        const a = P(xi, 0.05, z), b = P(xi, 2.85, z);
        ctx.strokeStyle = shade([255, 200, 140], L * 0.55); ctx.lineWidth = Math.max(1, (0.03 * f) / zr); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      poly([P(-2.35, 2.85, z), P(2.35, 2.85, z), P(2.35, 2.85, z + d), P(-2.35, 2.85, z + d)], shade(WOOD, L * 0.6)); // 梁の下の面
      poly([P(-2.35, 2.85, z), P(2.35, 2.85, z), P(2.35, 3.12, z), P(-2.35, 3.12, z)], shade(WOOD, L * 0.95));
      const fi = r / FRAME;
      if (lanternOn(fi)) {
        const s = lanternSide(fi), lx = s * 1.6, lz = z + 0.15;
        const top = P(lx, 2.85, lz), bot = P(lx, 2.62, lz), body = P(lx, 2.5, lz), sz = (0.13 * f) / (lz - cam.z);
        ctx.strokeStyle = "rgba(40,30,20,.9)"; ctx.lineWidth = Math.max(1, sz * 0.12); ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(bot[0], bot[1]); ctx.stroke();
        ctx.fillStyle = "#2a1c10"; ctx.fillRect(body[0] - sz, body[1] - sz * 1.3, sz * 2, sz * 2.6);
        ctx.fillStyle = `rgba(255,${(200 + 40 * flick(fi)) | 0},120,${0.75 + 0.25 * flick(fi)})`; ctx.fillRect(body[0] - sz * 0.62, body[1] - sz * 0.9, sz * 1.24, sz * 1.8);
        glows.push([body[0], body[1], (2.6 * f) / (lz - cam.z), 0.75 * flick(fi) * Math.exp(-(lz - cam.z) * 0.03)]);
      }
    }
    let glows = [];
    // 画面のざらつき（フィルムの粒）。一度だけ作る
    const grain = (() => { const g = document.createElement("canvas"); g.width = g.height = 128; const x = g.getContext("2d"), d = x.createImageData(128, 128);
      for (let i = 0; i < d.data.length; i += 4) { const v = (Math.random() * 255) | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
      x.putImageData(d, 0, 0); return ctx.createPattern(g, "repeat"); })();

    // 分かれ道の奥の岩の壁と、左右2つのトンネルの入口
    function forkWall() {
      const r = Math.round(zF / SP), pts = ring(r, zF);
      if (zF - cam.z < NEAR) return;
      poly(pts.map((p) => P(p[0], p[1], zF)), shade(ROCK, lightAt(0, 1.5, zF - 1) * 0.9));
      for (const s of [-1, 1]) {
        const k = s < 0 ? 0 : 1, cxw = s * 2.1, hw = 1.15, top = 2.35;
        const path = [];
        for (let a = 0; a <= 12; a++) { const t = Math.PI - (a / 12) * Math.PI; path.push([cxw + Math.cos(t) * hw, top + Math.sin(t) * hw * 0.75]); }
        const scr = [P(cxw - hw, 0, zF)].concat(path.map((p) => P(p[0], p[1], zF)), [P(cxw + hw, 0, zF)]);
        // 入口の中：暗いトンネル。選んだ側は奥が光る
        const g = k === side ? portalGlow : 0, c = P(cxw, 1.4, zF + 14), rr = Math.abs(scr[0][0] - scr[scr.length - 1][0]);
        ctx.save(); ctx.beginPath(); scr.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.clip();
        ctx.fillStyle = "#070403"; ctx.fill();
        for (let q = 1; q <= 4; q++) { // 奥へ続く木の枠の影
          const zq = zF + q * 2.6; if (zq - cam.z < NEAR) continue;
          const ia = path.map((p) => P(cxw + (p[0] - cxw) * 0.85, p[1] * 0.92, zq));
          ctx.strokeStyle = `rgba(${(70 + 150 * g) | 0},${(45 + 110 * g) | 0},${(25 + 50 * g) | 0},${0.55 - q * 0.1})`; ctx.lineWidth = Math.max(1, (0.14 * f) / (zq - cam.z));
          const b0 = P(cxw - hw * 0.85, 0, zq), b1 = P(cxw + hw * 0.85, 0, zq);
          ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ia.forEach((p) => ctx.lineTo(p[0], p[1])); ctx.lineTo(b1[0], b1[1]); ctx.stroke();
        }
        if (g > 0) { const gr = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], rr * (0.5 + g)); gr.addColorStop(0, `rgba(255,250,225,${g})`); gr.addColorStop(0.4, `rgba(255,205,120,${g * 0.6})`); gr.addColorStop(1, "rgba(255,160,60,0)"); ctx.fillStyle = gr; ctx.fillRect(c[0] - rr * 2, c[1] - rr * 2, rr * 4, rr * 4); }
        ctx.restore();
        // 入口の木の枠
        ctx.strokeStyle = shade(WOOD, lightAt(cxw, 1.5, zF - 0.5)); ctx.lineWidth = Math.max(2, (0.22 * f) / (zF - cam.z)); ctx.lineJoin = "round";
        ctx.beginPath(); scr.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
        // 入口の上のランタン
        const lz = zF - 0.6, body = P(cxw, 3.2, lz), sz = (0.13 * f) / (lz - cam.z);
        if (lz - cam.z > NEAR) {
          ctx.fillStyle = "#2a1c10"; ctx.fillRect(body[0] - sz, body[1] - sz * 1.3, sz * 2, sz * 2.6);
          ctx.fillStyle = `rgba(255,${(200 + 40 * flick(40 + s)) | 0},120,${0.8 + 0.2 * flick(40 + s)})`; ctx.fillRect(body[0] - sz * 0.62, body[1] - sz * 0.9, sz * 1.24, sz * 1.8);
          glows.push([body[0], body[1], (3 * f) / (lz - cam.z), 0.75 * flick(40 + s)]);
        }
      }
    }
    // トンネルの先の光（正解でもまちがいでも、ここで光に突っ込む）
    function endGlow() {
      if (zEnd - cam.z < NEAR) return;
      const r = Math.round(zEnd / SP), pts = ring(r, zEnd), e = endLight;
      poly(pts.map((p) => P(p[0], p[1], zEnd)), `rgb(${(60 + 195 * e) | 0},${(40 + 205 * e) | 0},${(20 + 200 * e) | 0})`);
      const c = P(0, 1.5, zEnd), rr = (6 * f) / Math.max(0.5, zEnd - cam.z);
      const gr = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], rr * (1 + e * 2)); gr.addColorStop(0, `rgba(255,252,235,${e})`); gr.addColorStop(1, "rgba(255,200,120,0)");
      glows.push(gr);
    }

    // 崖の向こう：大きな空洞と、下の溶岩
    function cavern() {
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#080302"); g.addColorStop(0.55, "#3a0d04"); g.addColorStop(1, "#8a2306");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const z0 = Math.max(zEnd + 1, cam.z + NEAR), far = cam.z + 160;
      const a = P(-90, LAVA_Y, z0), b = P(90, LAVA_Y, z0), c = P(90, LAVA_Y, far), d = P(-90, LAVA_Y, far);
      const lg = ctx.createLinearGradient(0, c[1], 0, Math.max(a[1], c[1] + 2));
      lg.addColorStop(0, "#6e1a04"); lg.addColorStop(0.5, "#e2520c"); lg.addColorStop(1, "#ffc040");
      poly([a, b, c, d], lg);
      // 溶岩の上の固まった岩の板。すきまが光る
      const G = 5, vx = (i, j) => [i * G + (hash(i * 13 + 5, j) - 0.5) * G * 0.9, j * G + (hash(i, j * 17 + 3) - 0.5) * G * 0.9];
      const j0 = Math.floor(z0 / G), j1 = Math.floor((cam.z + 120) / G);
      for (let j = j1; j >= j0; j--) {
        for (let i = -18; i < 18; i++) {
          const h1 = hash(i * 31 + 900, j * 7), h2 = hash(i * 5, j * 29 + 11);
          if (h1 < 0.1) continue; // 板の無いところ（溶けた溶岩が見える）
          const c4 = [vx(i, j), vx(i + 1, j), vx(i + 1, j + 1), vx(i, j + 1)];
          const mx = (c4[0][0] + c4[2][0]) / 2, mz = (c4[0][1] + c4[2][1]) / 2, k = 0.8 + h2 * 0.12;
          const pts = c4.map((p) => [mx + (p[0] - mx) * k, mz + (p[1] - mz) * k]);
          if (pts.some((p) => p[1] - cam.z < NEAR)) continue;
          const fog = Math.exp(-(mz - cam.z) * 0.012), hot = 0.5 + 0.5 * Math.sin(now / 500 + h1 * 9);
          poly(pts.map((p) => P(p[0], LAVA_Y, p[1])), `rgb(${(40 + 50 * h2 * hot + 90 * (1 - fog)) | 0},${(12 + 8 * h1 + 25 * (1 - fog)) | 0},${(6 + 6 * (1 - fog)) | 0})`);
        }
      }
      // 立ちのぼる熱のもや
      const hz = ctx.createLinearGradient(0, 0, 0, H); hz.addColorStop(0, "rgba(255,90,20,0)"); hz.addColorStop(0.6, "rgba(255,110,30,.10)"); hz.addColorStop(1, "rgba(255,150,50,.25)");
      ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = hz; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
    }

    function drawDust(run) {
      for (const m of dust) {
        if (m.z < cam.z + 0.6 || m.z > cam.z + 40) { m.z = cam.z + 3 + Math.random() * 30; m.x = cam.x + (Math.random() - 0.5) * 4; m.y = 0.3 + Math.random() * 2.8; }
        if (mode === "fork" && m.z > zF) continue;
        const zr = m.z - cam.z, p = P(m.x, m.y, m.z), L = clamp(lightAt(m.x, m.y, m.z) * 0.9, 0, 1);
        const sz = Math.max(0.5, (0.01 * f) / zr);
        ctx.strokeStyle = ctx.fillStyle = `rgba(255,${(190 + 50 * m.s) | 0},140,${0.35 * L})`;
        if (run && zr > 0.8) { const q = P(m.x, m.y, m.z - 0.3); ctx.lineWidth = sz; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
        else { ctx.beginPath(); ctx.arc(p[0], p[1], sz, 0, 7); ctx.fill(); }
      }
    }
    // 落ちるときの火の粉
    const embers = [];
    function drawEmbers(dt) {
      if (embers.length < 90) embers.push({ x: Math.random(), y: 1.1, v: 0.15 + Math.random() * 0.35, s: 1 + Math.random() * 2.5, w: Math.random() * 6 });
      ctx.globalCompositeOperation = "lighter";
      for (const e of embers) {
        e.y -= e.v * dt; if (e.y < -0.1) { e.y = 1.1; e.x = Math.random(); }
        const x = (e.x + 0.02 * Math.sin(now / 400 + e.w)) * W, y = e.y * H;
        ctx.fillStyle = `rgba(255,${(120 + 80 * Math.sin(e.w + now / 200)) | 0},40,.8)`; ctx.beginPath(); ctx.arc(x, y, e.s * (H / 900), 0, 7); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }

    // 宝の部屋（全問正解）：金の紋章の扉が開き、金貨の山の光の中へ進む
    const GOLD = [];
    for (let i = 0; i < 46; i++) GOLD.push({ x: 400 + Math.random() * 800, y: 520 + Math.random() * 170, t: Math.random() * 7 });
    function drawTreasure() {
      const t = (now - tre) / 1000, door = smooth((t - 0.5) / 2.3), push = 1 + 0.5 * (1 - Math.pow(1 - clamp(t / 7, 0, 1), 2));
      const k = Math.max(W / 1600, H / 900);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k * push, k * push); ctx.translate(-800, -500);
      // 石の広間
      const bg = ctx.createRadialGradient(800, 430, 60, 800, 430, 900); bg.addColorStop(0, "#3b2a18"); bg.addColorStop(1, "#090604");
      ctx.fillStyle = bg; ctx.fillRect(-800, -600, 3200, 2100);
      ctx.fillStyle = "#160e08"; ctx.fillRect(-800, 700, 3200, 900);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { // 柱
        const x = 800 + s * (430 + i * 210), w = 90 - i * 10;
        const pg = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0); pg.addColorStop(0, "#1b130b"); pg.addColorStop(s < 0 ? 0.8 : 0.2, "#6d5236"); pg.addColorStop(1, "#1b130b");
        ctx.fillStyle = pg; ctx.fillRect(x - w / 2, 40 - i * 40, w, 720 + i * 60);
      }
      // 扉の奥の光と宝
      const open = door;
      ctx.save(); ctx.beginPath(); ctx.moveTo(550, 760); ctx.lineTo(550, 330); ctx.arc(800, 330, 250, Math.PI, 0); ctx.lineTo(1050, 760); ctx.closePath(); ctx.clip();
      const lg = ctx.createRadialGradient(800, 420, 10, 800, 420, 520); lg.addColorStop(0, `rgba(255,244,200,${open})`); lg.addColorStop(0.35, `rgba(240,170,60,${open})`); lg.addColorStop(1, `rgba(90,45,10,${open})`);
      ctx.fillStyle = "#0b0703"; ctx.fillRect(500, 60, 600, 720); ctx.fillStyle = lg; ctx.fillRect(500, 60, 600, 720);
      if (open > 0) {
        ctx.globalAlpha = open;
        for (const [x, w, h] of [[640, 230, 120], [940, 260, 140], [800, 320, 90]]) { // 金貨の山
          const mg = ctx.createLinearGradient(0, 760 - h, 0, 760); mg.addColorStop(0, "#ffe27a"); mg.addColorStop(0.35, "#d99a1e"); mg.addColorStop(1, "#5a3206");
          ctx.fillStyle = mg; ctx.beginPath(); ctx.ellipse(x, 760, w / 2, h, 0, Math.PI, 0); ctx.fill();
          ctx.strokeStyle = "rgba(70,35,5,.8)"; ctx.lineWidth = 4; ctx.stroke();
          for (let c = 0; c < 14; c++) { // 山の表面の金貨
            const a = Math.PI + (hash(x, c) * 0.9 + 0.05) * Math.PI, rr = 0.55 + hash(c, x) * 0.4;
            const px = x + Math.cos(a) * (w / 2) * rr, py = 760 + Math.sin(a) * h * rr;
            ctx.fillStyle = "#ffd955"; ctx.beginPath(); ctx.ellipse(px, py, 13, 6, 0, 0, 7); ctx.fill(); ctx.strokeStyle = "#8a5a10"; ctx.lineWidth = 2; ctx.stroke();
          }
        }
        ctx.fillStyle = "#5a3412"; ctx.fillRect(700, 640, 120, 70); ctx.fillStyle = "#e9b43a"; ctx.fillRect(700, 630, 120, 14); ctx.fillRect(752, 640, 16, 70); // 宝箱
        for (const g of GOLD) { // きらめき
          const a = Math.max(0, Math.sin(now / 260 + g.t * 3)); if (a < 0.4) continue;
          const s = 10 * a; ctx.fillStyle = `rgba(255,255,235,${a})`;
          ctx.beginPath(); ctx.moveTo(g.x, g.y - s); ctx.lineTo(g.x + s * 0.25, g.y); ctx.lineTo(g.x, g.y + s); ctx.lineTo(g.x - s * 0.25, g.y); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(g.x - s, g.y); ctx.lineTo(g.x, g.y + s * 0.25); ctx.lineTo(g.x + s, g.y); ctx.lineTo(g.x, g.y - s * 0.25); ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // 扉（左右に開く）
      for (const s of [-1, 1]) {
        const off = s * open * 260;
        ctx.save(); ctx.translate(off, 0);
        ctx.beginPath();
        if (s < 0) { ctx.moveTo(550, 760); ctx.lineTo(550, 330); ctx.arc(800, 330, 250, Math.PI, Math.PI * 1.5); ctx.lineTo(800, 760); }
        else { ctx.moveTo(800, 760); ctx.lineTo(800, 80); ctx.arc(800, 330, 250, Math.PI * 1.5, 0); ctx.lineTo(1050, 760); }
        ctx.closePath();
        const dg = ctx.createLinearGradient(550, 0, 1050, 0); dg.addColorStop(0, "#6b4410"); dg.addColorStop(0.5, "#d9a531"); dg.addColorStop(1, "#6b4410");
        ctx.fillStyle = dg; ctx.fill(); ctx.strokeStyle = "#3a2206"; ctx.lineWidth = 8; ctx.stroke();
        ctx.strokeStyle = "rgba(255,236,160,.5)"; ctx.lineWidth = 3;
        for (let y = 420; y < 760; y += 85) { ctx.beginPath(); ctx.moveTo(s < 0 ? 570 : 820, y); ctx.lineTo(s < 0 ? 780 : 1030, y); ctx.stroke(); }
        ctx.restore();
      }
      // 紋章（閉じているときは扉の合わせ目に）
      ctx.globalAlpha = 1 - open;
      ctx.fillStyle = "#ffe48a"; ctx.beginPath(); ctx.arc(800, 400, 70, 0, 7); ctx.fill();
      ctx.fillStyle = "#a8701a"; ctx.beginPath(); ctx.arc(800, 400, 52, 0, 7); ctx.fill();
      ctx.fillStyle = "#ffe48a"; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + now / 2000; ctx.beginPath(); ctx.moveTo(800 + Math.cos(a) * 18, 400 + Math.sin(a) * 18); ctx.lineTo(800 + Math.cos(a + 0.2) * 48, 400 + Math.sin(a + 0.2) * 48); ctx.lineTo(800 + Math.cos(a - 0.2) * 48, 400 + Math.sin(a - 0.2) * 48); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.restore();
      ctx.restore();
      // 扉のすきまからあふれる光
      if (open > 0) { const fl = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.8); fl.addColorStop(0, `rgba(255,220,140,${0.18 * open})`); fl.addColorStop(1, "rgba(255,200,80,0)"); ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = fl; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over"; }
    }

    // ---- 動き ----
    function step(dt) {
      const run = cruise || !!anim;
      if (cruise && !anim) cam.z += V * dt;
      if (anim && anim.type === "approach") {
        const t = (now - anim.t0) / 1000;
        cam.z = anim.z0 + V * Math.min(t, LIGHT_MS / 1000);
        portalGlow = 0.6 * smooth((t - 1.4) / 1.6);
        if (cam.z < zF) {
          mode = "fork";
          const u = (cam.z - (zF - 10)) / 10, s = side ? 1 : -1;
          cam.x = s * 2.1 * smooth(u);
          const du = u > 0 && u < 1 ? 6 * u * (1 - u) : 0; // smooth の傾き
          cam.yaw = s * 2.1 * du / 10 * 1.4;
          cam.roll = s * 0.07 * Math.sin(Math.PI * clamp(u, 0, 1));
        } else {
          if (mode !== "side") { mode = "side"; zEnd = zF + 13; }
          cam.x = 0; cam.yaw *= 0.85; cam.roll *= 0.85;
          endLight = smooth((t - 3.1) / 1.6);
        }
        white = smooth((t - 4.2) / 0.6) * 0.9;
        if (t > LIGHT_MS / 1000) { anim = null; }
      } else if (anim && anim.type === "edge") {
        const t = (now - anim.t0) / 1000;
        if (t < EDGE_MS / 1000) { cam.z = anim.z0 + V * t; cam.pitch = -0.16 * smooth(t / (EDGE_MS / 1000)); }
        else {
          const u = Math.min(t - EDGE_MS / 1000, FALL_MS / 1000);
          cam.z = anim.z0 + V * (EDGE_MS / 1000 + u); cam.y = 1.35 - 0.5 * 8.2 * u * u;
          const k = u / (FALL_MS / 1000); fallK = k; cam.pitch = -0.16 - 0.7 * k; cam.roll = (side ? 1 : -1) * 0.12 * k;
          if (t > (EDGE_MS + FALL_MS) / 1000 + 0.05) { anim.done(); anim = null; }
        }
      }
      if (white > 0 && whiteFrom) white = Math.max(0, 1 - (now - whiteFrom) / 500);
      return run;
    }

    function draw(run, dt) {
      resize();
      const bob = mode === "cliff" && anim ? 0 : run ? 0.012 * Math.sin(now / 60) : 0.006 * Math.sin(now / 900);
      if (fallK < 0) cam.y = (mode === "cliff" ? 1.35 : 1.5) + bob;
      hy = H * 0.52 + cam.pitch * f;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#050302"; ctx.fillRect(0, 0, W, H);
      if (mode === "treasure") { drawTreasure(); return; }
      const roll = cam.roll + (run ? 0.006 * Math.sin(now / 1300) : 0);
      ctx.translate(W / 2, H / 2); ctx.rotate(roll); ctx.scale(1.04, 1.04); ctx.translate(-W / 2, -H / 2);
      glows = [];
      if (mode === "cliff") cavern();
      const rNear = Math.floor((cam.z + NEAR) / SP) - 1;
      let rFar = Math.floor((cam.z + VIEW) / SP), cut = null;
      if (mode === "fork") { forkWall(); rFar = Math.min(rFar, Math.round(zF / SP) - 1); }
      if (mode === "side") { endGlow(); rFar = Math.min(rFar, Math.round(zEnd / SP) - 1); }
      if (mode === "cliff") { rFar = Math.min(rFar, Math.round(zEnd / SP) - 1); }
      for (let r = rFar; r >= rNear; r--) { segment(r, cut); if (r % FRAME === 0) frame(r); }
      // ランタン・光は重ねて明るく
      ctx.globalCompositeOperation = "lighter";
      for (const g of glows) {
        if (g instanceof CanvasGradient) { ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); continue; }
        const [x, y, r, a] = g; if (a <= 0.01) continue;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,190,110,${a})`); gr.addColorStop(0.35, `rgba(255,140,50,${a * 0.35})`); gr.addColorStop(1, "rgba(255,120,40,0)");
        ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // 前照灯が照らす床
      const hl = ctx.createRadialGradient(W / 2, H * 0.95, 0, W / 2, H * 0.95, H * 0.7); hl.addColorStop(0, "rgba(255,220,160,.16)"); hl.addColorStop(1, "rgba(255,200,120,0)");
      ctx.fillStyle = hl; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
      drawDust(run);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (mode === "cliff") {
        drawEmbers(dt);
        if (fallK > 0) { ctx.fillStyle = `rgba(255,90,10,${0.45 * fallK})`; ctx.fillRect(0, 0, W, H); }
      }
      // まわりを暗く（漢字ふりがなクイズと同じ、奥へ目が行く絵）
      const vg = ctx.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.25, W / 2, H * 0.52, Math.max(W, H) * 0.75);
      vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.85)"); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      if (grain) { ctx.globalAlpha = 0.09; ctx.globalCompositeOperation = "overlay"; ctx.fillStyle = grain; ctx.save(); ctx.translate((Math.random() * 128) | 0, (Math.random() * 128) | 0); ctx.fillRect(-128, -128, W + 256, H + 256); ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
      if (white > 0) { ctx.fillStyle = `rgba(255,250,235,${white})`; ctx.fillRect(0, 0, W, H); }
    }

    function frameLoop(t) {
      requestAnimationFrame(frameLoop);
      if (api.stopped || document.hidden || !canvas.offsetWidth) { last = t; return; }
      const dt = Math.min(0.1, (t - (last || t)) / 1000); last = t; now = t;
      const run = step(dt);
      draw(run, dt);
    }

    const api = {
      ok: true, ready: Promise.resolve(true), treasureOk: true, stopped: false, kind: "2d",
      LIGHT_MS, CURVE_MS, EDGE_MS, FALL_MS,
      stop() { api.stopped = true; },
      reset() { anim = null; cruise = false; mode = "tunnel"; cam.x = 0; cam.y = 1.5; cam.yaw = cam.pitch = cam.roll = 0; portalGlow = endLight = 0; white = 0; whiteFrom = 0; embers.length = 0; fallK = -1; },
      run() { anim = null; cruise = true; if (mode !== "tunnel") { mode = "tunnel"; cam.x = 0; } },
      approach(s) {
        api.reset(); side = s ? 1 : 0;
        zF = Math.ceil((cam.z + 26) / SP) * SP;
        anim = { type: "approach", t0: performance.now(), z0: zF - 26 };
        cam.z = anim.z0; mode = "fork";
        return new Promise((res) => setTimeout(res, LIGHT_MS));
      },
      reveal(s, ok) {
        side = s ? 1 : 0; whiteFrom = performance.now(); white = 1; endLight = 0;
        cam.x = 0; cam.yaw = 0; cam.roll = 0;
        if (ok) { anim = null; mode = "tunnel"; cruise = true; return Promise.resolve(); }
        mode = "cliff"; cruise = false; zEnd = Math.ceil((cam.z + 10) / SP) * SP;
        return new Promise((res) => { anim = { type: "edge", t0: performance.now(), z0: zEnd - 10, done: res }; cam.z = anim.z0; });
      },
      treasure() { anim = null; cruise = false; mode = "treasure"; tre = performance.now(); return true; },
      _cam: cam,
    };
    requestAnimationFrame(frameLoop);
    return api;
  }
  return { init };
})();
