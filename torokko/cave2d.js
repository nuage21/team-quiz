// 坑道の背景を canvas の2Dで描く（2026/12/08 Ryotaさん「パソコンでも ちゃんと出るように、漢字ふりがなクイズと同じ作り方で」）。
// 3D（cave3d.js）は Windows のパソコンだと準備に30秒ほどかかり、その間は平面の絵が出ていた。
// そこで、3D が すぐ用意できない端末ではこちらを使う（index.html の initCave）。iPad・スマホは今までどおり 3D。
// 見た目は 3D に寄せる（12/08 2回目）：四角い木の枠が並ぶ坑道。壁と天井はでこぼこの岩、床は砂利。セピアの色
//   描き方：壁・床・天井を奥行きの細い帯に分け、帯ごとに岩・砂利の模様（はじめに一度だけ作る）を貼って、光の強さで暗くする
// 動き・時間は 3D と同じ：run（まっすぐ走る）→ approach（分かれ道へ。2.1秒で曲がり始め、4.8秒で光の中へ）
// → reveal（正解：道が続く／まちがい：1.25秒で崖のふち、1.1秒で溶岩へ落ちる）。treasure（全問正解の宝の部屋）
window.Cave2D = (function () {
  const V = 8, NEAR = 0.3, VIEW = 46, FS = 2.2; // FS：木の枠の間隔
  const LIGHT_MS = 4808, CURVE_MS = 2125, EDGE_MS = 1250, FALL_MS = 1100;
  const TW = 2.05, TH = 2.9, PIN = 1.72, POUT = 2.0, BEAM = 2.5; // 坑道の半分の幅・天井の高さ・柱の内側と外側・梁の下の高さ
  const AX = 2.3; // 分かれ道の先の2本の坑道の中心（左右）
  const LAVA_Y = -14;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  function hash(a, b) { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  // ---- 模様（はじめに一度だけ作る） ----
  function texture(w, h, paint) { const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d"), w, h); return c; }
  // つなぎ目が見えないよう、はみ出した分は反対側にも描く
  function wrapDraw(x, w, h, cx, cy, r, fn) { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const X = cx + dx, Y = cy + dy; if (X + r < 0 || X - r > w || Y + r < 0 || Y - r > h) continue; fn(X, Y); } }
  // 繰り返しても つなぎ目が出ない なめらかな乱れ（P：繰り返しの格子の数）
  function pnoise(x, y, P, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const h = (a, b) => hash((((a % P) + P) % P) + seed * 977, (((b % P) + P) % P) + seed * 131);
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(x, y, P, seed, oct) { let s = 0, amp = 0.5, n = 0; for (let o = 0; o < oct; o++) { s += amp * pnoise(x, y, P, seed + o); n += amp; x *= 2; y *= 2; P *= 2; amp *= 0.5; } return s / n; }
  function pixels(w, h, fn) { return texture(w, h, (x) => { const img = x.createImageData(w, h); fn(img.data); x.putImageData(img, 0, 0); }); }
  const ROCK = texture(512, 512, (x, w, h) => {
    x.fillStyle = "#4a3c2e"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1300; i++) { // でこぼこの岩：左上から光が当たったこぶ
      const cx = Math.random() * w, cy = Math.random() * h, r = 6 + Math.random() * 26, tone = 0.7 + Math.random() * 0.55;
      wrapDraw(x, w, h, cx, cy, r, (X, Y) => {
        const g = x.createRadialGradient(X - r * 0.35, Y - r * 0.35, r * 0.1, X, Y, r);
        g.addColorStop(0, `rgb(${168 * tone | 0},${146 * tone | 0},${116 * tone | 0})`); g.addColorStop(0.55, `rgb(${112 * tone | 0},${94 * tone | 0},${72 * tone | 0})`); g.addColorStop(1, "rgba(28,22,16,.9)");
        x.fillStyle = g; x.beginPath(); x.ellipse(X, Y, r * (0.8 + Math.random() * 0.6), r * (0.45 + Math.random() * 0.4), Math.random() * 3, 0, 7); x.fill();
      });
    }
    for (let i = 0; i < 2600; i++) { // 細かいざらつき（明るい粒と暗い穴）
      const cx = Math.random() * w, cy = Math.random() * h, r = 0.8 + Math.random() * 2.2;
      x.fillStyle = Math.random() < 0.5 ? `rgba(200,180,150,${0.15 + Math.random() * 0.25})` : `rgba(10,6,3,${0.25 + Math.random() * 0.35})`; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    }
    for (let i = 0; i < 110; i++) { // 岩のひび（下側に明るい縁）
      let px = Math.random() * w, py = Math.random() * h; const pts = [[px, py]];
      for (let k = 0; k < 6; k++) { px += (Math.random() - 0.5) * 34; py += Math.random() * 20; pts.push([px, py]); }
      const lw = 1 + Math.random() * 1.8;
      for (const [col, oy] of [["rgba(190,165,130,.25)", lw * 0.8], ["rgba(12,8,4,.7)", 0]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); pts.forEach((p, n) => (n ? x.lineTo(p[0], p[1] + oy) : x.moveTo(p[0], p[1] + oy))); x.stroke(); }
    }
    const d = x.getImageData(0, 0, w, h); // 大きなむら（湿って黒いところ・乾いて白っぽいところ）と細かい粒
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 4, m = 0.72 + 0.56 * fbm((i / w) * 4, (j / h) * 4, 4, 5, 4), n = (Math.random() - 0.5) * 26; for (let c = 0; c < 3; c++) d.data[k + c] = d.data[k + c] * m + n; }
    x.putImageData(d, 0, 0);
  });
  const GRAVEL = texture(512, 512, (x, w, h) => {
    x.fillStyle = "#3e352b"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { // 砂利：一粒ずつ、上が明るく下に影
      const cx = Math.random() * w, cy = Math.random() * h, r = 1.2 + Math.random() * 4, t = 0.5 + Math.random() * 0.85, rot = Math.random() * 3;
      wrapDraw(x, w, h, cx, cy, r, (X, Y) => {
        x.fillStyle = "rgba(0,0,0,.4)"; x.beginPath(); x.ellipse(X + r * 0.25, Y + r * 0.45, r, r * 0.7, rot, 0, 7); x.fill();
        const g = x.createRadialGradient(X - r * 0.3, Y - r * 0.35, r * 0.1, X, Y, r);
        g.addColorStop(0, `rgb(${170 * t | 0},${152 * t | 0},${126 * t | 0})`); g.addColorStop(1, `rgb(${84 * t | 0},${72 * t | 0},${58 * t | 0})`);
        x.fillStyle = g; x.beginPath(); x.ellipse(X, Y, r, r * 0.7, rot, 0, 7); x.fill();
      });
    }
  });
  const WOODT = texture(64, 256, (x, w, h) => {
    x.fillStyle = "#7a5f40"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { const px = Math.random() * w; x.strokeStyle = `rgba(${Math.random() < 0.5 ? "40,28,16" : "170,140,100"},${0.15 + Math.random() * 0.3})`; x.lineWidth = 0.6 + Math.random() * 2; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + 4, h * 0.3, px - 4, h * 0.7, px, h); x.stroke(); }
    for (let i = 0; i < 4; i++) { const y = Math.random() * h; x.fillStyle = "rgba(40,26,14,.55)"; x.beginPath(); x.ellipse(w / 2 + (Math.random() - 0.5) * 20, y, 4, 8, 0, 0, 7); x.fill(); }
    const e = x.createLinearGradient(0, 0, w, 0); e.addColorStop(0, "rgba(20,12,6,.75)"); e.addColorStop(0.16, "rgba(255,220,170,.12)"); e.addColorStop(0.5, "rgba(0,0,0,0)"); e.addColorStop(0.85, "rgba(0,0,0,.15)"); e.addColorStop(1, "rgba(20,12,6,.8)");
    x.fillStyle = e; x.fillRect(0, 0, w, h); // 角の丸みと影
    for (const y of [26, 222]) { // 鉄の帯とボルト
      x.fillStyle = "#2d2925"; x.fillRect(0, y, w, 14); x.fillStyle = "rgba(160,150,140,.35)"; x.fillRect(0, y, w, 2);
      for (const bx of [16, 48]) { x.fillStyle = "#18140f"; x.beginPath(); x.arc(bx, y + 7, 4, 0, 7); x.fill(); x.fillStyle = "rgba(200,190,175,.5)"; x.beginPath(); x.arc(bx - 1, y + 6, 1.5, 0, 7); x.fill(); }
    }
  });
  // 枕木：横向きの木目。古くて割れている
  const TIET = texture(256, 128, (x, w, h) => {
    x.fillStyle = "#5e4630"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { const py = Math.random() * h; x.strokeStyle = `rgba(${Math.random() < 0.55 ? "30,20,10" : "150,120,85"},${0.15 + Math.random() * 0.35})`; x.lineWidth = 0.6 + Math.random() * 1.6; x.beginPath(); x.moveTo(0, py); x.bezierCurveTo(w * 0.3, py + 3, w * 0.7, py - 3, w, py); x.stroke(); }
    for (let i = 0; i < 10; i++) { const py = Math.random() * h, px = Math.random() * w; x.strokeStyle = "rgba(15,9,4,.8)"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 30 + Math.random() * 50, py + (Math.random() - 0.5) * 4); x.stroke(); }
  });
  // 溶岩：黒く固まりかけた板と、そのすきまで光る溶けた岩、黄色く光る筋（3D の作りに合わせる）
  const LAVA = pixels(256, 256, (D) => {
    const N = 4, S = 256, hg = new Float32Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) hg[j * S + i] = fbm((i / S) * N, (j / S) * N, N, 11, 5);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const k = j * S + i, hh = hg[k];
      const gx = hg[j * S + ((i + 1) % S)] - hg[j * S + ((i + S - 1) % S)], gy = hg[((j + 1) % S) * S + i] - hg[((j + S - 1) % S) * S + i];
      const shade = clamp(0.8 - (gx * 0.6 + gy * 0.8) * 14, 0.25, 1.7); // 左上からの光で、板の起伏を見せる
      const hot = 1 - smooth((hh - 0.33) / 0.1); // 低いところは溶けて明るい（ほとんどは黒く固まりかけた板）
      const vn = fbm((i / S) * N * 2, (j / S) * N * 2, N * 2, 23, 3), vein = Math.max(0, 1 - Math.abs(vn - 0.5) / 0.035) * (1 - hot * 0.6);
      const cr = [70 * shade, 13 * shade, 5 * shade], mo = [255, 80 + 110 * (1 - hh), 14];
      D[k * 4] = clamp(cr[0] + (mo[0] - cr[0]) * hot + 255 * vein, 0, 255);
      D[k * 4 + 1] = clamp(cr[1] + (mo[1] - cr[1]) * hot + 170 * vein, 0, 255);
      D[k * 4 + 2] = clamp(cr[2] + (mo[2] - cr[2]) * hot + 40 * vein, 0, 255);
      D[k * 4 + 3] = 255;
    }
  });
  // 溶岩の上をゆっくり流れる、光の筋（重ねて明るくする）
  const LAVA2 = pixels(256, 256, (D) => {
    const S = 256;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const k = (j * S + i) * 4, n = fbm((i / S) * 6, (j / S) * 6, 6, 41, 3), a = Math.max(0, 1 - Math.abs(n - 0.5) / 0.05);
      D[k] = 255; D[k + 1] = 150 + 80 * a; D[k + 2] = 40; D[k + 3] = 230 * a * a;
    }
  });
  // ランタン：鉄の枠と取っ手、光るガラス
  const LANT = texture(40, 72, (x) => {
    x.strokeStyle = "#2a1d12"; x.lineWidth = 3; x.beginPath(); x.arc(20, 12, 8, Math.PI, 0); x.stroke();
    x.fillStyle = "#3a2817"; x.beginPath(); x.moveTo(7, 22); x.lineTo(33, 22); x.lineTo(26, 13); x.lineTo(14, 13); x.closePath(); x.fill();
    const g = x.createRadialGradient(20, 42, 2, 20, 42, 17); g.addColorStop(0, "#fffbe6"); g.addColorStop(0.35, "#ffd884"); g.addColorStop(1, "#b8621a");
    x.fillStyle = g; x.fillRect(10, 22, 20, 36);
    x.strokeStyle = "#24180e"; x.lineWidth = 3; x.strokeRect(10, 22, 20, 36); x.beginPath(); x.moveTo(20, 22); x.lineTo(20, 58); x.moveTo(10, 40); x.lineTo(30, 40); x.stroke();
    x.fillStyle = "#3a2817"; x.fillRect(6, 58, 28, 7); x.fillStyle = "rgba(255,200,120,.35)"; x.fillRect(6, 58, 28, 2);
  });
  // 角の暗がり：壁は床と天井の近くを、床と天井は壁の近くを暗くする
  const AOV = texture(1, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(0,0,0,.6)"); g.addColorStop(0.3, "rgba(0,0,0,0)"); g.addColorStop(0.72, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.7)"); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const AOH = texture(128, 1, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "rgba(0,0,0,.65)"); g.addColorStop(0.22, "rgba(0,0,0,0)"); g.addColorStop(0.78, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.65)"); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  // フィルムのような細かい粒（3D と同じ）
  // 宝の部屋の石積みの壁（切り石を互い違いに積む）と、床の敷石
  const STONE = texture(512, 512, (x, w, h) => {
    x.fillStyle = "#241b13"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) {
      const y = r * 64; let bx = -Math.random() * 80;
      while (bx < w) {
        const bw = 90 + Math.random() * 80, t = 0.72 + Math.random() * 0.42;
        for (const X of [bx, bx - w, bx + w]) {
          const g = x.createLinearGradient(0, y, 0, y + 64); g.addColorStop(0, `rgb(${158 * t | 0},${134 * t | 0},${100 * t | 0})`); g.addColorStop(1, `rgb(${98 * t | 0},${80 * t | 0},${58 * t | 0})`);
          x.fillStyle = g; x.fillRect(X + 3, y + 3, bw - 6, 58);
          x.fillStyle = "rgba(255,235,200,.2)"; x.fillRect(X + 3, y + 3, bw - 6, 3); x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(X + 3, y + 56, bw - 6, 5);
        }
        bx += bw;
      }
    }
    x.globalCompositeOperation = "multiply"; x.globalAlpha = 0.6; x.drawImage(ROCK, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
  });
  const TILE = texture(512, 512, (x, w, h) => {
    x.fillStyle = "#1a130c"; x.fillRect(0, 0, w, h);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const t = 0.7 + Math.random() * 0.38, X = i * 128, Y = j * 128, g = x.createLinearGradient(X, Y, X + 128, Y + 128);
      g.addColorStop(0, `rgb(${150 * t | 0},${124 * t | 0},${92 * t | 0})`); g.addColorStop(1, `rgb(${100 * t | 0},${80 * t | 0},${58 * t | 0})`);
      x.fillStyle = g; x.fillRect(X + 3, Y + 3, 122, 122); x.fillStyle = "rgba(255,240,210,.18)"; x.fillRect(X + 3, Y + 3, 122, 3);
    }
    x.globalCompositeOperation = "multiply"; x.globalAlpha = 0.45; x.drawImage(ROCK, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
  });
  const GRAIN = pixels(128, 128, (D) => { for (let i = 0; i < D.length; i += 4) { const v = Math.random() * 255; D[i] = D[i + 1] = D[i + 2] = v; D[i + 3] = 255; } });

  function init(canvas) {
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return null;
    const cam = { x: 0, y: 1.45, z: 0, yaw: 0, pitch: 0, roll: 0 };
    let W = 0, H = 0, f = 1, cx = 0, hy = 0, now = 0, last = 0, CW = 4; // CW：壁を描く縦の列の幅
    let mode = "tunnel", cruise = false, anim = null;
    let zF = 0, zEnd = 0, side = 1, portalGlow = 0, endLight = 0, white = 0, whiteFrom = 0;
    let tre = 0, fallK = -1; // fallK：溶岩へ落ちる進み（0〜1）。落ちていないときは -1
    let glows = [], endPt = null, endRect = null; // endPt：坑道の先の光の、画面での位置
    let quality = 1, slow = 0; // 重いパソコンでは描く細かさを落とす（3D と同じ考え方）
    const dust = [];
    for (let i = 0; i < 60; i++) dust.push({ x: 0, y: 0, z: -1e9, s: Math.random() });

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25) * quality;
      const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      W = w; H = h; f = Math.max(H * 0.9, W * 0.52); cx = W / 2; CW = Math.max(2, Math.round(W / 480));
    }
    const SX = (x, z) => cx + ((x - cam.x) / (z - cam.z) - cam.yaw) * f;
    const SY = (y, z) => hy - ((y - cam.y) / (z - cam.z)) * f;
    const P = (x, y, z) => [SX(x, z), SY(y, z)];

    // ---- 光 ----
    const flick = (i) => 0.84 + 0.16 * Math.sin(now / 90 + i * 1.7) * Math.sin(now / 53 + i * 2.3);
    // ランタンは2つおきの枠に、左右かわりばんこ。ax はその坑道の中心
    const lampOf = (k) => (k % 2 === 0 ? ((k / 2) & 1 ? 1 : -1) : 0);
    function lightAt(ax, x, y, z, zLo, zHi) {
      const zr = z - cam.z;
      let L = 0.07;
      const k0 = Math.round(z / FS);
      for (let k = k0 - 3; k <= k0 + 3; k++) {
        const s = lampOf(k), lz = k * FS; if (!s || lz < zLo || lz > zHi) continue;
        const d2 = (x - (ax + s * (PIN - 0.1))) ** 2 + (y - 2.05) ** 2 + (z - lz) ** 2;
        L += (2.3 * flick(k)) / (1 + d2 * 0.55);
      }
      if (mode === "fork") for (const [lx, lz] of [[0, zF - 0.1], [-AX - TW + 0.15, zF - 3.5], [AX + TW - 0.15, zF - 3.5]]) { const d2 = (x - lx) ** 2 + (y - 2.1) ** 2 + (z - lz) ** 2; L += (2.6 * flick(lz + lx)) / (1 + d2 * 0.4); }
      if (zr > 0) L += 0.75 * Math.exp(-zr * 0.1) * Math.max(0, 1 - Math.abs(x - cam.x) * 0.35) * (y < 0.8 ? 1 : 0.35); // 前照灯
      if (mode === "side" && endLight > 0) L += (endLight * 3.5) / (1 + Math.max(0, zEnd - z) * 0.35);
      if (mode === "cliff") L += 0.6 / (1 + Math.max(0, zEnd - z) * 0.35); // 崖の下の溶岩の照り返し
      return L * Math.exp(-Math.max(0, zr) * 0.06);
    }
    // 明るさ L で暗くする（L>1 は暖かい色を足す）
    function lit(x0, y0, w, h, L, warm) {
      if (L < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, L)})`; ctx.fillRect(x0, y0, w, h); }
      else if (L > 1) { ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = warm ? `rgba(255,120,40,${Math.min(0.5, (L - 1) * 0.3)})` : `rgba(255,190,120,${Math.min(0.45, (L - 1) * 0.22)})`; ctx.fillRect(x0, y0, w, h); ctx.globalCompositeOperation = "source-over"; }
    }
    function poly(pts, fill) {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    }
    const rgb = (c, L) => `rgb(${clamp(c[0] * L, 0, 255) | 0},${clamp(c[1] * L, 0, 255) | 0},${clamp(c[2] * L, 0, 255) | 0})`;
    const TIE = [96, 74, 52], STEEL = [175, 170, 165], WOOD = [122, 96, 66];
    const u = (z, per, tw) => { const a = (((z / per) % 1) + 1) % 1; return a * tw; };

    // 線路の中心。分かれ道では左右2本に分かれ、それぞれの坑道へ入る
    function tracks(z) {
      if (mode === "fork" && z > zF - 9) { const k = AX * smooth((z - (zF - 9)) / 9); return [-k, k]; }
      if (mode === "fork" || mode === "tunnel") return [0];
      return [side ? AX : -AX];
    }
    // 分かれ道の手前は、2本分の広さまで広がる
    function halfW(z, ax) { return mode === "fork" && ax === 0 ? TW + (AX + TW - TW) * smooth((z - (zF - 8)) / 7) : TW; }

    // ---- 坑道1本を描く（奥から手前へ）。ax：中心、z0〜z1：描く範囲 ----
    function tunnel(ax, z0, z1, frames) {
      const zn = Math.max(z0, cam.z + NEAR);
      if (z1 <= zn) return;
      // 帯の境目：手前ほど細かく
      const zs = [], TIES = [], RAILS = [];
      for (let z = zn; z < z1; z += 0.05 + 0.06 * (z - cam.z)) zs.push(z);
      zs.push(z1);
      const lampLo = z0 - 0.01, lampHi = mode === "fork" && ax === 0 ? Math.min(z1, zF - 8) : z1 + 0.01;
      // 壁のゆるいでこぼこ（なめらかに変わる）と、帯の境目ごとの壁の明るさ（先にまとめて求める）
      const wob = (z, s) => 0.07 * Math.sin(z * 1.3 + s) + 0.05 * Math.sin(z * 3.7 + s * 2.1);
      const LW = [[], []];
      for (const z of zs) { const w = halfW(z, ax); LW[0].push(lightAt(ax, ax - w + 0.2, 1.3, z, lampLo, lampHi)); LW[1].push(lightAt(ax, ax + w - 0.2, 1.3, z, lampLo, lampHi)); }
      for (let i = zs.length - 2; i >= 0; i--) {
        const za = zs[i], zb = zs[i + 1], zm = (za + zb) / 2;
        const w = halfW(zm, ax), wl = ax - w - wob(zm, 0), wr = ax + w + wob(zm, 5);
        const yT = SY(TH, zm), yB = SY(0, zm), yTa = SY(TH, za), yBa = SY(0, za), yTb = SY(TH, zb), yBb = SY(0, zb);
        // 床（砂利）
        const xl = SX(wl, za), xr = SX(wr, za);
        let v0 = u(zb, 4.1, 512), dv = Math.max(1, ((zb - za) / 4.1) * 512); if (v0 + dv > 512) dv = 512 - v0;
        ctx.drawImage(GRAVEL, 0, v0, 512, Math.max(1, dv), xl, yBb, xr - xl, yBa - yBb + 1);
        lit(xl, yBb, xr - xl, yBa - yBb + 1, lightAt(ax, ax, 0, zm, lampLo, lampHi));
        ctx.drawImage(AOH, xl, yBb, xr - xl, yBa - yBb + 1);
        // 天井（岩）
        ctx.drawImage(ROCK, 0, v0, 512, Math.max(1, dv), xl, yTa, xr - xl, yTb - yTa + 1);
        lit(xl, yTa, xr - xl, yTb - yTa + 1, lightAt(ax, ax, TH, zm, lampLo, lampHi) * 0.7);
        ctx.drawImage(AOH, xl, yTa, xr - xl, yTb - yTa + 1);
        // 左右の壁（岩）。画面の細い縦の列ごとに、その列の奥行きでの高さと模様の位置を求めて貼る（帯の境目で模様がずれない）
        for (const [wx, k] of [[wl, 0], [wr, 1]]) {
          // 帯の両端は、となりの帯と同じ位置にする（すきまから後ろが見えないように）
          const wxz = (z) => (k ? ax + halfW(z, ax) + wob(z, 5) : ax - halfW(z, ax) - wob(z, 0));
          const xa = SX(wxz(za), za), xb = SX(wxz(zb), zb), x0 = Math.min(xa, xb) - 0.5, x1 = Math.max(xa, xb) + 0.5;
          if (x1 < -W * 0.1 || x0 > W * 1.1) continue;
          const La = LW[k][i], Lb = LW[k][i + 1];
          for (let c = Math.floor(x0 / CW); c * CW < x1; c++) {
            const xc = Math.max(x0, Math.min(x1, (c + 0.5) * CW)), den = (xc - cx) / f + cam.yaw;
            let z = Math.abs(den) < 1e-4 ? zb : cam.z + (wx - cam.x) / den; z = clamp(z, za, zb);
            const yt = SY(TH, z), yb = SY(0, z), hh = yb - yt, L = La + ((Lb - La) * (z - za)) / (zb - za || 1);
            ctx.drawImage(ROCK, Math.min(511, u(z, 3.2, 512)), 0, 1, 512, c * CW, yt, CW + 0.6, hh);
            lit(c * CW, yt, CW + 0.6, hh, L);
            ctx.drawImage(AOV, c * CW, yt, CW + 0.6, hh);
          }
        }
        // 枕木と線路（あとでまとめて描く：枕木を全部描いてからレール。レールが枕木の下にかくれないように）
        for (const c0 of tracks(zm)) {
          if (Math.abs(c0 - ax) > w + 0.5) continue;
          for (let s = Math.ceil(za / 0.62); s * 0.62 < zb; s++) TIES.push([trackAt(c0, s * 0.62), s * 0.62, s]);
          RAILS.push([trackAt(c0, za), trackAt(c0, zb), za, zb]);
        }
        // 木の枠
        if (frames) for (let k = Math.ceil(za / FS); k * FS < zb; k++) frame(ax, k, lampLo, lampHi);
      }
      for (const [c, z, s] of TIES) tie(ax, c, z, s, lampLo, lampHi);
      for (const [ra, rb, za, zb] of RAILS) for (const off of [-0.5, 0.5]) rail(ax, ra + off, rb + off, za, zb, lampLo, lampHi);
    }
    // 枕木1本：上の面と手前の面に木目。レールを留める鉄の板
    function tie(ax, c, z, s, lo, hi) {
      const zr = z - cam.z; if (zr < NEAR + 0.02) return;
      const ze = z + 0.22, T = 0.1, L = lightAt(ax, c, 0, z, lo, hi) * (1.2 + 0.4 * hash(s, 3));
      const yt = SY(T, ze), yf = SY(T, z), yb = SY(0, z);
      if (zr > 16) { poly([P(c - 0.8, T, z), P(c + 0.8, T, z), P(c + 0.8, T, ze), P(c - 0.8, T, ze)], rgb(TIE, L * 0.9)); return; }
      const v = ((hash(s, 5) * 95) | 0) + 0.5, sl = (hash(s, 6) - 0.5) * 0.08; // 1本ずつ少し向きと長さが違う
      const xl = c - 0.8 + sl, xr = c + 0.8 + sl;
      poly([P(xl - 0.04, 0.005, ze), P(xr + 0.04, 0.005, ze), P(xr + 0.06, 0.005, ze + 0.1), P(xl - 0.06, 0.005, ze + 0.1)], "rgba(0,0,0,.45)"); // 奥に落ちる影
      ctx.save(); poly([P(xl, T, z), P(xr, T, z), P(xr, T, ze), P(xl, T, ze)], "#000"); ctx.clip();
      const x0 = SX(xl, z), x1 = SX(xr, z);
      ctx.drawImage(TIET, 0, v, 256, 24, x0, yt, x1 - x0, yf - yt + 1); lit(x0, yt, x1 - x0, yf - yt + 1, L);
      ctx.restore();
      ctx.drawImage(TIET, 0, v + 24, 256, 8, x0, yf, x1 - x0, yb - yf + 0.5); lit(x0, yf, x1 - x0, yb - yf + 0.5, L * 0.45);
      ctx.fillStyle = `rgba(255,220,170,${clamp(0.12 * L, 0, 0.3)})`; ctx.fillRect(x0, yf - 1, x1 - x0, Math.max(1, (yb - yf) * 0.25)); // 角に当たる光
      for (const off of [-0.5, 0.5]) { // 留め金
        const rx = c + off;
        poly([P(rx - 0.11, T + 0.006, z + 0.03), P(rx + 0.11, T + 0.006, z + 0.03), P(rx + 0.11, T + 0.006, ze - 0.03), P(rx - 0.11, T + 0.006, ze - 0.03)], rgb([70, 64, 58], L * 0.9));
      }
    }
    // レール1区間：鉄の頭（上の面は光る）と、カメラから見える側面、下の広がった足
    function rail(ax, ra, rb, za, zb, lo, hi) {
      if (zb - cam.z < NEAR) return;
      za = Math.max(za, cam.z + NEAR);
      const hw = 0.036, top = 0.25, base = 0.1, zm = (za + zb) / 2, rm = (ra + rb) / 2;
      const L = lightAt(ax, rm, top, zm, lo, hi), sd = rm > cam.x ? -1 : 1;
      const q = (x0, y0, x1, y1, col) => poly([P(ra + x0, y0, za), P(ra + x1, y1, za), P(rb + x1, y1, zb), P(rb + x0, y0, zb)], col);
      q(-0.085, base + 0.012, 0.085, base + 0.012, rgb([58, 46, 38], L * 0.75)); // 下の広がった足
      q(sd * 0.085, base + 0.012, sd * 0.016, base + 0.03, rgb([40, 32, 26], L * 0.6)); // 足の斜めの面
      q(sd * 0.014, base + 0.03, sd * 0.014, top - 0.05, rgb([70, 54, 42], L * 0.55)); // 細い胴（さびた色）
      q(sd * hw, top - 0.05, sd * hw, top, rgb([120, 104, 90], L * 0.7)); // 頭の側面
      const sh = Math.min(2.8, L * 0.35 + L * L * 0.5); // 光が当たるところほど強く光る鉄
      q(-hw, top, hw, top, rgb([120, 114, 108], sh * 0.85)); // 頭の上の面
      q(-hw * 0.35, top + 0.001, hw * 0.35, top + 0.001, rgb([235, 228, 215], sh * 0.75)); // まん中の光る筋
    }
    // 分かれ道で2本に分かれる線路：z の位置での中心
    function trackAt(c0, z) { if (mode !== "fork" || c0 === 0 || z <= zF - 9) return c0; const k = AX * smooth((z - (zF - 9)) / 9); return Math.sign(c0) * k; }

    // 木の枠：左右の柱と梁。2つおきにランタン
    function frame(ax, k, lo, hi) {
      const z = k * FS, zr = z - cam.z, d = 0.26;
      if (zr < NEAR + 0.05) return;
      if (mode === "fork" && ax === 0 && z > zF - 8) return;
      const L = lightAt(ax, ax, 1.4, z, lo, hi);
      for (const s of [-1, 1]) {
        const xi = ax + s * PIN, xo = ax + s * POUT;
        // 内側の面（奥行き）
        poly([P(xi, 0, z), P(xi, BEAM, z), P(xi, BEAM, z + d), P(xi, 0, z + d)], rgb(WOOD, L * 0.8));
        // 手前の面（模様を貼る）
        const x0 = Math.min(SX(xi, z), SX(xo, z)), ww = Math.abs(SX(xo, z) - SX(xi, z)), y0 = SY(BEAM + 0.3, z), hh = SY(0, z) - y0;
        ctx.drawImage(WOODT, 0, 0, 64, 256, x0, y0, ww, hh); lit(x0, y0, ww, hh, L * 0.95);
        const lamp = lampOf(k);
        if (lamp === s && lightOn(ax, z)) { // 柱にかけたランタン
          const p = P(xi - s * 0.05, 2.05, z - 0.02), sz = (0.1 * f) / zr;
          ctx.drawImage(LANT, p[0] - sz * 1.1, p[1] - sz * 2.2, sz * 2.2, sz * 4);
          glows.push([p[0], p[1], (2.4 * f) / zr, 0.7 * flick(k) * Math.exp(-zr * 0.03)]);
        }
      }
      // 梁（下の面と手前の面）
      poly([P(ax - POUT, BEAM, z), P(ax + POUT, BEAM, z), P(ax + POUT, BEAM, z + d), P(ax - POUT, BEAM, z + d)], rgb(WOOD, L * 0.45));
      const x0 = SX(ax - POUT, z), x1 = SX(ax + POUT, z), y0 = SY(BEAM + 0.3, z), y1 = SY(BEAM, z);
      ctx.save(); ctx.translate(x0, y1); ctx.rotate(-Math.PI / 2); ctx.drawImage(WOODT, 0, 0, 64, 256, 0, 0, y1 - y0, x1 - x0); ctx.restore();
      lit(x0, y0, x1 - x0, y1 - y0, L);
    }
    // ランタン1つ（分かれ道の広場用）
    function lamp(x, y, z, i) {
      const zr = z - cam.z; if (zr < NEAR) return;
      const p = P(x, y, z), sz = (0.1 * f) / zr;
      ctx.drawImage(LANT, p[0] - sz * 1.1, p[1] - sz * 2.2, sz * 2.2, sz * 4);
      glows.push([p[0], p[1], (2.6 * f) / zr, 0.75 * flick(i) * Math.exp(-zr * 0.03)]);
    }
    const lightOn = (ax, z) => !((mode === "side" || mode === "cliff") && z > zEnd - 0.5);

    // ---- 場面 ----
    function cavern() {
      // 崖の向こうの大きな空洞。奥の岩壁と、下の溶岩
      // 奥の岩壁：上は暗がり、下ほど溶岩の光で赤く照らされる
      const rp = ctx.createPattern(ROCK, "repeat"), sc = H / 640; rp.setTransform(new DOMMatrix([sc, 0, 0, sc, -cam.yaw * f * 0.3, 0]));
      ctx.fillStyle = rp; ctx.fillRect(-W * 0.3, -H * 0.3, W * 1.6, H * 1.6);
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(4,2,1,.93)"); g.addColorStop(0.45, "rgba(30,8,2,.78)"); g.addColorStop(0.75, "rgba(110,28,4,.5)"); g.addColorStop(1, "rgba(200,60,10,.35)");
      ctx.fillStyle = g; ctx.fillRect(-W * 0.3, -H * 0.3, W * 1.6, H * 1.6);
      ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = "rgb(255,150,110)"; ctx.fillRect(-W * 0.3, -H * 0.3, W * 1.6, H * 1.6); ctx.globalCompositeOperation = "source-over";
      const z0 = Math.max(zEnd + 0.5, cam.z + NEAR), far = cam.z + 200;
      // 溶岩の面：奥から手前へ細い帯に分け、帯ごとに模様を遠近に合わせて貼る。
      // 模様は2枚：固まりかけた板の溶岩（ゆっくり流れる）と、その上を別の向きに流れる光の筋
      const pat = ctx.createPattern(LAVA, "repeat"), pat2 = ctx.createPattern(LAVA2, "repeat"), tt = now / 1000;
      const layers = [[pat, 26 / 256, 0.12 * tt, 0.2 * tt, "source-over", 1], [pat2, 61 / 256, -0.25 * tt, 0.45 * tt, "lighter", 0.55 + 0.2 * Math.sin(now / 900)]];
      for (let zb = far; zb > z0;) {
        const za = Math.max(z0, zb - (0.05 + (zb - cam.z) * 0.022) / quality), zm = (za + zb) / 2, zr = zm - cam.z;
        const ya = SY(LAVA_Y, za), yb = SY(LAVA_Y, zb);
        if (ya > -H * 0.3 && yb < H * 1.3) {
          for (const [p, T, ox, oz, comp, al] of layers) {
            const sa = (T * f) / zr, e = cx + ((ox - cam.x) / zr - cam.yaw) * f;
            const d = (ya - yb) / ((za - zb) / T), fy = ya - (d * (za - oz)) / T;
            p.setTransform(new DOMMatrix([sa, 0, 0, d, e, fy]));
            ctx.globalCompositeOperation = comp; ctx.globalAlpha = al; ctx.fillStyle = p; ctx.fillRect(-W * 0.3, yb, W * 1.6, ya - yb + 1);
          }
          ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
          const fog = 1 - Math.exp(-zr * 0.014); // 遠くは熱でかすむ
          if (fog > 0.02) { ctx.fillStyle = `rgba(200,70,14,${fog * 0.85})`; ctx.fillRect(-W * 0.3, yb, W * 1.6, ya - yb + 1); }
        }
        zb = za;
      }
      const hz = ctx.createLinearGradient(0, 0, 0, H); hz.addColorStop(0, "rgba(255,90,20,0)"); hz.addColorStop(0.6, "rgba(255,120,30,.12)"); hz.addColorStop(1, "rgba(255,170,60,.3)");
      ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = hz; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
    }
    // 分かれ道の先の2本の坑道。入口の形に切り抜いて描き、間の岩の柱と、入口の上の岩を描く
    function forkAhead() {
      if (zF - cam.z < NEAR) return;
      for (const s of [-1, 1]) {
        const ax = s * AX, x0 = SX(ax - TW, zF), x1 = SX(ax + TW, zF), y0 = SY(TH, zF), y1 = SY(0, zF);
        ctx.save(); ctx.beginPath(); ctx.rect(Math.min(x0, x1), y0, Math.abs(x1 - x0), y1 - y0); ctx.clip();
        ctx.fillStyle = "#000"; ctx.fillRect(Math.min(x0, x1), y0, Math.abs(x1 - x0), y1 - y0);
        tunnel(ax, zF, zF + 30, true);
        // 選んだ側の奥は光る
        const g = (s > 0 ? 1 : 0) === side ? portalGlow : 0;
        if (g > 0) { const c = P(ax, 1.3, zF + 30), r = Math.abs(x1 - x0) * (0.4 + g); const gr = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r); gr.addColorStop(0, `rgba(255,248,220,${g})`); gr.addColorStop(0.35, `rgba(255,200,120,${g * 0.5})`); gr.addColorStop(1, "rgba(255,160,60,0)"); ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = gr; ctx.fillRect(c[0] - r, c[1] - r, r * 2, r * 2); ctx.globalCompositeOperation = "source-over"; }
        ctx.restore();
      }
      // 間の岩の柱（正面）と、入口の上の岩
      const L = lightAt(0, 0, 1.4, zF - 0.3, zF - 3, zF + 3);
      const xa = SX(-AX + TW, zF), xb = SX(AX - TW, zF), yT = SY(TH + 0.6, zF), yB = SY(0, zF);
      ctx.drawImage(ROCK, 40, 0, 50, 256, xa, SY(TH, zF), xb - xa, yB - SY(TH, zF)); lit(xa, SY(TH, zF), xb - xa, yB - SY(TH, zF), L * 0.8);
      lamp(0, 2.1, zF - 0.1, 50);
    }
    function sideEnd() {
      // 坑道の先の光（正解でもまちがいでも、ここで光に突っ込む）
      if (zEnd - cam.z < NEAR) return;
      const ax = side ? AX : -AX, x0 = SX(ax - TW, zEnd), x1 = SX(ax + TW, zEnd), y0 = SY(TH, zEnd), y1 = SY(0, zEnd), e = endLight;
      const c = P(ax, 1.3, zEnd); endPt = c; endRect = null;
      ctx.fillStyle = "#0b0704"; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      if (e > 0) { // 出口の光：まん中は白く、ふちは金色
        const r = Math.max(x1 - x0, y1 - y0) * 0.8, g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r);
        g.addColorStop(0, `rgba(255,253,240,${e})`); g.addColorStop(0.3, `rgba(255,232,175,${e})`); g.addColorStop(1, `rgba(214,138,60,${e * 0.9})`);
        ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        // 出口の向こうの地面（光の中に、少し暗い地面と、奥へ続くレールの影）
        const gy = ctx.createLinearGradient(0, c[1], 0, y1); gy.addColorStop(0, `rgba(200,140,70,0)`); gy.addColorStop(1, `rgba(150,95,40,${0.55 * e})`);
        ctx.fillStyle = gy; ctx.fillRect(x0, c[1], x1 - x0, y1 - c[1]);
        ctx.strokeStyle = `rgba(90,55,25,${0.6 * e})`; ctx.lineWidth = Math.max(1, (0.06 * f) / (zEnd - cam.z));
        for (const off of [-0.5, 0.5]) { const p = P(ax + off, 0.2, zEnd); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(c[0] + (p[0] - c[0]) * 0.08, c[1] + (y1 - c[1]) * 0.06); ctx.stroke(); }
        endRect = [x0, y0, x1, y1];
      }
      const r = (5 * f) / Math.max(0.6, zEnd - cam.z) * (1 + e);
      glows.push({ grad: [c[0], c[1], r, e] });
    }

    // 光の中へ：まぶしい光から放射状に伸びる筋と、横に伸びる光の帯（のっぺりした白一色にしない）
    function drawRays(x, y, e) {
      if (e <= 0.01) return;
      const R = Math.max(W, H) * 1.3, g = ctx.createRadialGradient(x, y, 0, x, y, R);
      g.addColorStop(0, "rgba(255,248,225,1)"); g.addColorStop(0.1, "rgba(255,228,170,.6)"); g.addColorStop(0.45, "rgba(255,190,110,.15)"); g.addColorStop(1, "rgba(255,170,80,0)");
      ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = g;
      const N = 28;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + hash(i, 1) * 0.25 + (now / 14000) * (i & 1 ? 1 : -0.7), wd = 0.02 + hash(i, 2) * 0.06;
        ctx.globalAlpha = clamp(e * (0.08 + 0.2 * hash(i, 3)) * (0.55 + 0.45 * Math.sin(now / (420 + 380 * hash(i, 4)) + i * 2.1)), 0, 1);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - wd) * R, y + Math.sin(a - wd) * R); ctx.lineTo(x + Math.cos(a + wd) * R, y + Math.sin(a + wd) * R); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = clamp(e * 0.55, 0, 1); ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.04);
      const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.7); hg.addColorStop(0, "rgba(255,244,215,1)"); hg.addColorStop(0.4, "rgba(255,205,130,.35)"); hg.addColorStop(1, "rgba(255,180,100,0)");
      ctx.fillStyle = hg; ctx.fillRect(-W * 0.7, -W * 0.7, W * 1.4, W * 1.4); ctx.restore();
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    }
    function drawDust(run, ax) {
      for (const m of dust) {
        if (m.z < cam.z + 0.6 || m.z > cam.z + 36) { m.z = cam.z + 3 + Math.random() * 28; m.x = cam.x + (Math.random() - 0.5) * 3.4; m.y = 0.3 + Math.random() * 2.3; }
        const zr = m.z - cam.z, p = P(m.x, m.y, m.z), L = clamp(lightAt(ax, m.x, m.y, m.z, -1e9, 1e9) * 0.8, 0, 1);
        const sz = Math.max(0.5, (0.01 * f) / zr);
        ctx.strokeStyle = ctx.fillStyle = `rgba(255,${(200 + 40 * m.s) | 0},150,${0.3 * L})`;
        if (run && zr > 0.8) { const q = P(m.x, m.y, m.z - 0.3); ctx.lineWidth = sz; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
        else { ctx.beginPath(); ctx.arc(p[0], p[1], sz, 0, 7); ctx.fill(); }
      }
    }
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

    // ---- 宝の部屋（全問正解）（12/09 作り直し：Ryotaさん「最後のお宝の間だけ しょぼい」） ----
    // 石の広間を奥へ進む。左右に たいまつの柱が並び、奥の金の扉が左右に開くと、金貨の山・宝石・王冠・宝箱が光の中に見える
    const TR = { hw: 4.4, h: 6.6, zD: 16, dw: 1.9, dh: 3.4 }; // 広間の半分の幅・高さ、扉までの奥行き、扉の半分の幅・まっすぐな部分の高さ
    let tz0 = 0, TREAS = null;
    const SPARK = [];
    for (let i = 0; i < 60; i++) SPARK.push({ u: 0.06 + Math.random() * 0.88, v: 0.35 + Math.random() * 0.6, t: Math.random() * 7 });
    // 扉の奥の宝（はじめて宝の部屋に来たときに一度だけ描いておく）。幅 6、高さ 2.6 ぶん。1 = 200 画素
    function makeTreasure() {
      return texture(1200, 520, (x, w, h) => {
        const mounds = [[300, 250, 250], [900, 270, 280], [600, 330, 380]]; // 中心・半分の幅・高さ（画素）
        const inMound = (px, py) => mounds.some(([cx, rw, rh]) => ((px - cx) / rw) ** 2 + ((py - h) / rh) ** 2 < 1);
        for (const [cx, rw, rh] of mounds) { // 山の下地
          const g = x.createLinearGradient(0, h - rh, 0, h); g.addColorStop(0, "#f7c94a"); g.addColorStop(1, "#7a4a0c");
          x.fillStyle = g; x.beginPath(); x.ellipse(cx, h, rw, rh, 0, Math.PI, 0); x.fill();
        }
        const coins = [];
        for (let i = 0; i < 2600; i++) { const px = Math.random() * w, py = h - Math.random() * 400; if (inMound(px, py)) coins.push([px, py]); }
        coins.sort((a, b) => a[1] - b[1]);
        for (const [px, py] of coins) { // 金貨を1枚ずつ。下（手前）ほどあとに描く
          const rx = 11 + Math.random() * 5, ry = rx * (0.35 + Math.random() * 0.35), rot = (Math.random() - 0.5) * 0.8, t = 0.75 + Math.random() * 0.35;
          x.save(); x.translate(px, py); x.rotate(rot);
          x.fillStyle = "#6b4208"; x.beginPath(); x.ellipse(0, 2, rx, ry, 0, 0, 7); x.fill();
          const g = x.createLinearGradient(-rx, -ry, rx, ry); g.addColorStop(0, `rgb(255,${246 * t | 0},${170 * t | 0})`); g.addColorStop(0.5, `rgb(${236 * t | 0},${170 * t | 0},${40 * t | 0})`); g.addColorStop(1, `rgb(${150 * t | 0},${96 * t | 0},20)`);
          x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, 7); x.fill();
          x.strokeStyle = "rgba(120,72,8,.8)"; x.lineWidth = 1.2; x.beginPath(); x.ellipse(0, 0, rx * 0.68, ry * 0.68, 0, 0, 7); x.stroke();
          x.restore();
        }
        const gem = (px, py, r, col) => { // 宝石：面ごとに明るさを変える
          const pts = [[0, -r], [r * 0.8, -r * 0.2], [r * 0.5, r * 0.8], [-r * 0.5, r * 0.8], [-r * 0.8, -r * 0.2]];
          for (let k = 0; k < 5; k++) { const a = pts[k], b = pts[(k + 1) % 5], l = 0.55 + 0.45 * Math.cos(k * 1.3);
            x.fillStyle = `rgb(${col[0] * l | 0},${col[1] * l | 0},${col[2] * l | 0})`; x.beginPath(); x.moveTo(px, py); x.lineTo(px + a[0], py + a[1]); x.lineTo(px + b[0], py + b[1]); x.closePath(); x.fill(); }
          x.fillStyle = "rgba(255,255,255,.85)"; x.beginPath(); x.ellipse(px - r * 0.25, py - r * 0.4, r * 0.22, r * 0.12, -0.5, 0, 7); x.fill();
        };
        const cols = [[230, 30, 50], [40, 110, 240], [30, 190, 90], [170, 60, 220]];
        for (let i = 0; i < 34; i++) { const px = 80 + Math.random() * 1040, py = h - 20 - Math.random() * 330; if (inMound(px, py + 10)) gem(px, py, 9 + Math.random() * 9, cols[i % 4]); }
        // 王冠（まん中の山の上）
        x.save(); x.translate(600, h - 330);
        const cg = x.createLinearGradient(0, -90, 0, 10); cg.addColorStop(0, "#fff3b0"); cg.addColorStop(0.5, "#e9b23a"); cg.addColorStop(1, "#8a5a10");
        x.fillStyle = cg; x.beginPath(); x.moveTo(-70, 10); x.lineTo(-80, -70); x.lineTo(-40, -30); x.lineTo(0, -95); x.lineTo(40, -30); x.lineTo(80, -70); x.lineTo(70, 10); x.closePath(); x.fill();
        x.strokeStyle = "#6b4208"; x.lineWidth = 4; x.stroke();
        x.fillStyle = "#c98a1c"; x.fillRect(-72, -8, 144, 18);
        for (const [gx, c] of [[-40, 0], [0, 1], [40, 2]]) gem(gx, 1, 9, cols[c]);
        for (const px of [-80, 0, 80]) { x.fillStyle = "#fff6d0"; x.beginPath(); x.arc(px, px ? -72 : -97, 7, 0, 7); x.fill(); }
        x.restore();
        // 宝箱（手前のまん中。ふたが開いて中が光る）
        x.save(); x.translate(600, h - 30);
        const glow = x.createRadialGradient(0, -110, 5, 0, -110, 170); glow.addColorStop(0, "rgba(255,250,210,.95)"); glow.addColorStop(1, "rgba(255,200,80,0)");
        x.fillStyle = glow; x.fillRect(-200, -290, 400, 300);
        x.fillStyle = "#3a200c"; x.beginPath(); x.moveTo(-120, -110); x.lineTo(-105, -205); x.lineTo(105, -205); x.lineTo(120, -110); x.closePath(); x.fill(); // ふた（うしろへ開く）
        x.fillStyle = "#c89030"; x.fillRect(-112, -205, 224, 14);
        x.fillStyle = "#fff0a0"; x.beginPath(); x.ellipse(0, -112, 112, 22, 0, 0, 7); x.fill(); // 中の金貨
        const bg = x.createLinearGradient(0, -110, 0, 0); bg.addColorStop(0, "#7a4a1c"); bg.addColorStop(1, "#3c2010");
        x.fillStyle = bg; x.fillRect(-120, -110, 240, 110);
        x.strokeStyle = "rgba(20,10,4,.6)"; x.lineWidth = 3; for (let y = -80; y < 0; y += 30) { x.beginPath(); x.moveTo(-118, y); x.lineTo(118, y); x.stroke(); }
        const gb = x.createLinearGradient(-120, 0, 120, 0); gb.addColorStop(0, "#8a5a10"); gb.addColorStop(0.5, "#ffe07a"); gb.addColorStop(1, "#8a5a10");
        x.fillStyle = gb; for (const bx of [-110, -10, 90]) x.fillRect(bx, -110, 20, 110); x.fillRect(-120, -114, 240, 12);
        x.fillStyle = "#2a1606"; x.fillRect(-12, -80, 24, 30); x.fillStyle = "#ffe07a"; x.beginPath(); x.arc(0, -70, 6, 0, 7); x.fill();
        x.restore();
      });
    }
    function treasureLight(x, y, z, open) {
      let L = 0.12;
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const pz = tz0 + 3 + i * 3.2, d2 = (x - s * (TR.hw - 1.0)) ** 2 + (y - 2.7) ** 2 + (z - pz) ** 2; L += (2.2 * flick(i * 2 + s)) / (1 + d2 * 0.35); }
      const zd = tz0 + TR.zD; L += (open * 3.2) / (1 + ((zd - z) ** 2) * 0.05 + x * x * 0.08);
      return L * Math.exp(-Math.max(0, z - cam.z) * 0.03);
    }
    // 床・天井：奥から手前へ細い帯に分け、帯ごとに模様を遠近に合わせて貼る
    function planeT(pat, T, y, z0, z1, Lf) {
      for (let zb = z1; zb > z0;) {
        const za = Math.max(z0, zb - (0.04 + (zb - cam.z) * 0.03) / quality), zm = (za + zb) / 2, zr = zm - cam.z;
        const ya = SY(y, za), yb = SY(y, zb), y0 = Math.min(ya, yb), hh = Math.abs(ya - yb) + 1;
        const sa = (T * f) / zr, e = cx + ((0 - cam.x) / zr - cam.yaw) * f, d = (ya - yb) / ((za - zb) / T), fy = ya - (d * za) / T;
        pat.setTransform(new DOMMatrix([sa, 0, 0, d, e, fy]));
        const x0 = SX(-TR.hw, za), x1 = SX(TR.hw, za);
        ctx.fillStyle = pat; ctx.fillRect(x0, y0, x1 - x0, hh); lit(x0, y0, x1 - x0, hh, Lf(zm));
        zb = za;
      }
    }
    // 左右の壁：画面の縦の列ごとに奥行きを求めて貼る（坑道の壁と同じ作り）
    function wallT(wx, z0, z1, open) {
      z0 = Math.max(z0, cam.z + NEAR);
      const xa = SX(wx, z0), xb = SX(wx, z1), x0 = Math.max(-W * 0.1, Math.min(xa, xb)), x1 = Math.min(W * 1.1, Math.max(xa, xb));
      for (let c = Math.floor(x0 / CW); c * CW < x1; c++) {
        const den = ((c + 0.5) * CW - cx) / f + cam.yaw; if (Math.abs(den) < 1e-4) continue;
        const z = clamp(cam.z + (wx - cam.x) / den, z0, z1), yt = SY(TR.h, z), yb = SY(0, z);
        ctx.drawImage(STONE, Math.min(511, u(z, 3, 512)), 0, 1, 512, c * CW, yt, CW + 0.6, yb - yt);
        lit(c * CW, yt, CW + 0.6, yb - yt, treasureLight(wx, 2.4, z, open) * 0.9);
        ctx.drawImage(AOV, c * CW, yt, CW + 0.6, yb - yt);
      }
    }
    // 柱：手前の面と内側の面。上と下に飾りの帯。内側に たいまつ
    function pillarT(s, pz, i, open) {
      const xi = s * (TR.hw - 0.9), xo = s * TR.hw, zf = pz - 0.45, zk = pz + 0.45;
      if (zf - cam.z < 0.6) return;
      const L = Math.min(1.6, treasureLight(xi, 2.4, zf, open) * 0.8);
      // 内側の面（奥行き）
      ctx.save(); poly([P(xi, 0, zf), P(xi, TR.h, zf), P(xi, TR.h, zk), P(xi, 0, zk)], "#000"); ctx.clip();
      const ia = SX(xi, zf), ib = SX(xi, zk);
      ctx.drawImage(STONE, 0, 0, 90, 512, Math.min(ia, ib), SY(TR.h, zf), Math.abs(ib - ia) + 1, SY(0, zf) - SY(TR.h, zf));
      lit(Math.min(ia, ib), SY(TR.h, zf), Math.abs(ib - ia) + 1, SY(0, zf) - SY(TR.h, zf), L * 0.75);
      ctx.restore();
      // 手前の面
      const x0 = Math.min(SX(xi, zf), SX(xo, zf)), ww = Math.abs(SX(xo, zf) - SX(xi, zf)), yt = SY(TR.h, zf), yb = SY(0, zf), hh = yb - yt;
      ctx.drawImage(STONE, 100 + i * 60, 0, 120, 512, x0, yt, ww, hh); lit(x0, yt, ww, hh, L);
      const sh = ctx.createLinearGradient(x0, 0, x0 + ww, 0); sh.addColorStop(0, s < 0 ? "rgba(0,0,0,.45)" : "rgba(255,220,160,.12)"); sh.addColorStop(1, s < 0 ? "rgba(255,220,160,.12)" : "rgba(0,0,0,.45)");
      ctx.fillStyle = sh; ctx.fillRect(x0, yt, ww, hh); // 角の丸み
      for (const [y0, y1] of [[0, 0.45], [TR.h - 0.7, TR.h - 0.45]]) { // 台座と柱頭
        const a = SY(y1, zf), b = SY(y0, zf), g = ctx.createLinearGradient(0, a, 0, b); g.addColorStop(0, rgb([190, 160, 112], Math.min(1.2, L * 0.55))); g.addColorStop(1, rgb([80, 62, 42], Math.min(1.2, L * 0.55)));
        ctx.fillStyle = g; ctx.fillRect(x0 - ww * 0.08, a, ww * 1.16, b - a);
      }
      // たいまつ
      const zr = pz - cam.z, p = P(xi - s * 0.08, 2.7, pz), sz = (0.12 * f) / zr, fl = flick(i * 2 + s);
      ctx.fillStyle = "#1e140a"; ctx.fillRect(p[0] - sz * 0.35, p[1], sz * 0.7, sz * 2.4); ctx.fillRect(p[0] - sz * 0.8, p[1] - sz * 0.2, sz * 1.6, sz * 0.5);
      ctx.globalCompositeOperation = "lighter";
      for (const [k, col] of [[1, "rgba(255,120,20,.85)"], [0.65, "rgba(255,200,80,.9)"], [0.35, "rgba(255,250,220,.95)"]]) {
        const hf = sz * 2.6 * k * (0.85 + 0.3 * fl), wf = sz * 0.9 * k, sw = Math.sin(now / 120 + i) * sz * 0.2 * k;
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(p[0] - wf, p[1]); ctx.quadraticCurveTo(p[0] - wf, p[1] - hf * 0.6, p[0] + sw, p[1] - hf); ctx.quadraticCurveTo(p[0] + wf, p[1] - hf * 0.6, p[0] + wf, p[1]); ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      glows.push([p[0], p[1] - sz, (2.6 * f) / zr, 0.75 * fl]);
    }
    function archPath(s, open) { // 扉の形（下の左右の角から上の半円まで）
      const zd = tz0 + TR.zD, c = P(0, TR.dh, zd), r = TR.dw * s;
      ctx.beginPath(); ctx.moveTo(c[0] - r, SY(0, zd)); ctx.lineTo(c[0] - r, c[1]); ctx.arc(c[0], c[1], r, Math.PI, 0); ctx.lineTo(c[0] + r, SY(0, zd)); ctx.closePath();
      return c;
    }
    function drawTreasure() {
      if (!TREAS) TREAS = makeTreasure();
      const t = (now - tre) / 1000, open = smooth((t - 0.5) / 2.3), zd = tz0 + TR.zD;
      cam.z = tz0 + 10.8 * (1 - Math.pow(1 - clamp(t / 8, 0, 1), 2)); cam.x = 0; cam.y = 1.6; cam.yaw = cam.pitch = cam.roll = 0; hy = H * 0.5;
      const zr = zd - cam.z, s = f / zr;
      const stone = ctx.createPattern(STONE, "repeat"), tile = ctx.createPattern(TILE, "repeat");
      // 天井・床・左右の壁
      planeT(stone, 3 / 512, TR.h, cam.z + NEAR, zd, (z) => treasureLight(0, TR.h, z, open) * 0.45);
      planeT(tile, 4 / 512, 0, cam.z + NEAR, zd, (z) => treasureLight(0, 0, z, open));
      wallT(-TR.hw, cam.z, zd, open); wallT(TR.hw, cam.z, zd, open);
      // 奥の壁（石積み）
      const bl = SX(-TR.hw, zd), br = SX(TR.hw, zd), bt = SY(TR.h, zd), bb = SY(0, zd);
      stone.setTransform(new DOMMatrix([(3 / 512) * s, 0, 0, (3 / 512) * s, cx, bb])); ctx.fillStyle = stone; ctx.fillRect(bl, bt, br - bl, bb - bt);
      lit(bl, bt, br - bl, bb - bt, treasureLight(0, 2, zd, 0) * 0.8 + open * 0.6);
      // 扉の奥：光と宝
      ctx.save(); const dc = archPath(s, open); ctx.clip();
      const r = TR.dw * s, top = dc[1] - r;
      const lg = ctx.createRadialGradient(dc[0], dc[1], 0, dc[0], dc[1], r * 2.4); lg.addColorStop(0, "#fff8dc"); lg.addColorStop(0.4, "#ffcf63"); lg.addColorStop(1, "#a8601a");
      ctx.fillStyle = lg; ctx.fillRect(dc[0] - r, top, r * 2, bb - top);
      const zc = zd + 1.2, a = P(-2.6, 2.6 * 0.87, zc), b = P(2.6, -0.15, zc);
      ctx.drawImage(TREAS, a[0], a[1], b[0] - a[0], b[1] - a[1]);
      ctx.globalCompositeOperation = "lighter"; // きらめき
      for (const g of SPARK) {
        const k = Math.max(0, Math.sin(now / 260 + g.t * 3)); if (k < 0.45) continue;
        const px = a[0] + (b[0] - a[0]) * g.u, py = a[1] + (b[1] - a[1]) * g.v, q = (b[0] - a[0]) * 0.012 * k;
        ctx.fillStyle = `rgba(255,255,235,${k})`;
        ctx.beginPath(); ctx.moveTo(px, py - q * 2); ctx.lineTo(px + q * 0.3, py); ctx.lineTo(px, py + q * 2); ctx.lineTo(px - q * 0.3, py); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(px - q * 2, py); ctx.lineTo(px, py + q * 0.3); ctx.lineTo(px + q * 2, py); ctx.lineTo(px, py - q * 0.3); ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      // 扉（左右に すべって、壁の中に入る）
      for (const sd of [-1, 1]) {
        ctx.save(); ctx.translate(sd * open * r * 1.02, 0);
        const x0 = sd < 0 ? dc[0] - r : dc[0], x1 = sd < 0 ? dc[0] : dc[0] + r;
        const dg = ctx.createLinearGradient(x0, 0, x1, 0); dg.addColorStop(0, "#6b4410"); dg.addColorStop(0.45, "#f0c050"); dg.addColorStop(1, "#7a4c12");
        ctx.fillStyle = dg; ctx.fillRect(x0, top, r, bb - top);
        ctx.strokeStyle = "rgba(60,32,4,.9)"; ctx.lineWidth = Math.max(1, s * 0.05);
        for (let k = 0; k < 3; k++) { // 浮き彫りの板
          const py = dc[1] + (bb - dc[1]) * (0.08 + k * 0.31), ph = (bb - dc[1]) * 0.24;
          ctx.strokeStyle = "rgba(60,32,4,.85)"; ctx.strokeRect(x0 + r * 0.14, py, r * 0.72, ph);
          ctx.strokeStyle = "rgba(255,240,180,.55)"; ctx.strokeRect(x0 + r * 0.14 + 2, py + 2, r * 0.72, ph);
        }
        ctx.fillStyle = "#4a2c06"; for (let k = 0; k < 9; k++) { const py = top + r * 0.5 + ((bb - top - r * 0.6) * k) / 8; for (const px of [x0 + r * 0.06, x1 - r * 0.06]) { ctx.beginPath(); ctx.arc(px, py, s * 0.035, 0, 7); ctx.fill(); } }
        ctx.restore();
      }
      // 紋章（閉じているあいだ、扉の合わせ目に）
      if (open < 1) {
        ctx.globalAlpha = 1 - open; const er = s * 0.42, ey = dc[1] + s * 0.4;
        ctx.fillStyle = "#ffe48a"; ctx.beginPath(); ctx.arc(dc[0], ey, er, 0, 7); ctx.fill();
        ctx.fillStyle = "#a8701a"; ctx.beginPath(); ctx.arc(dc[0], ey, er * 0.75, 0, 7); ctx.fill();
        ctx.fillStyle = "#ffe48a"; for (let i = 0; i < 8; i++) { const an = (i / 8) * Math.PI * 2 + now / 2000; ctx.beginPath(); ctx.moveTo(dc[0] + Math.cos(an) * er * 0.25, ey + Math.sin(an) * er * 0.25); ctx.lineTo(dc[0] + Math.cos(an + 0.2) * er * 0.68, ey + Math.sin(an + 0.2) * er * 0.68); ctx.lineTo(dc[0] + Math.cos(an - 0.2) * er * 0.68, ey + Math.sin(an - 0.2) * er * 0.68); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      // 扉のまわりの金の飾り枠
      archPath(s, open); const fg = ctx.createLinearGradient(0, top, 0, bb); fg.addColorStop(0, "#fff0a0"); fg.addColorStop(0.5, "#c8901e"); fg.addColorStop(1, "#6b4208");
      ctx.strokeStyle = fg; ctx.lineWidth = s * 0.22; ctx.stroke(); ctx.strokeStyle = "rgba(40,20,2,.8)"; ctx.lineWidth = s * 0.04; ctx.stroke();
      // 柱（奥から手前へ）
      for (let i = 3; i >= 0; i--) for (const sd of [-1, 1]) pillarT(sd, tz0 + 3 + i * 3.2, i, open);
      // 扉からあふれる光：床に落ちる光だまりと、光の筋
      if (open > 0) {
        const pc = P(0, 0, zd - 1.6), pr = s * 3.2;
        ctx.save(); ctx.translate(pc[0], pc[1]); ctx.scale(1, 0.28);
        const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, pr); pg.addColorStop(0, `rgba(255,225,150,${0.35 * open})`); pg.addColorStop(1, "rgba(255,190,90,0)");
        ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = pg; ctx.fillRect(-pr, -pr, pr * 2, pr * 2); ctx.restore();
        ctx.globalCompositeOperation = "source-over";
        endPt = [dc[0], dc[1] + r * 0.3];
      } else endPt = null;
    }

    // ---- 動き ----
    function step(dt) {
      const run = cruise || !!anim;
      if (cruise && !anim) cam.z += V * dt;
      if (anim && anim.type === "approach") {
        const t = (now - anim.t0) / 1000;
        cam.z = anim.z0 + V * Math.min(t, LIGHT_MS / 1000);
        portalGlow = 0.6 * smooth((t - 1.4) / 1.6);
        const s = side ? 1 : -1, uu = (cam.z - (zF - 9)) / 9;
        cam.x = s * AX * smooth(uu);
        const du = uu > 0 && uu < 1 ? 6 * uu * (1 - uu) : 0;
        cam.yaw = (s * AX * du / 9) * 0.6;
        cam.roll = s * 0.06 * Math.sin(Math.PI * clamp(uu, 0, 1));
        if (cam.z >= zF && mode === "fork") { mode = "side"; zEnd = zF + 13; }
        if (mode === "side") endLight = smooth((t - 3.1) / 1.6);
        white = smooth((t - 4.2) / 0.6) * 0.9;
        if (t > LIGHT_MS / 1000) anim = null;
      } else if (anim && anim.type === "edge") {
        const t = (now - anim.t0) / 1000;
        if (t < EDGE_MS / 1000) { cam.z = anim.z0 + V * t; cam.pitch = -0.16 * smooth(t / (EDGE_MS / 1000)); }
        else {
          const uu = Math.min(t - EDGE_MS / 1000, FALL_MS / 1000);
          cam.z = anim.z0 + V * (EDGE_MS / 1000 + uu); cam.y = 1.3 - 0.5 * 8.2 * uu * uu;
          const k = uu / (FALL_MS / 1000); fallK = k; cam.pitch = -0.16 - 0.7 * k; cam.roll = (side ? 1 : -1) * 0.12 * k;
          if (t > (EDGE_MS + FALL_MS) / 1000 + 0.05) { anim.done(); anim = null; }
        }
      }
      if (whiteFrom) white = Math.max(0, 1 - (now - whiteFrom) / 500);
      return run;
    }

    function draw(run, dt) {
      resize();
      const bob = run && fallK < 0 ? 0.014 * Math.sin(now / 60) : 0.006 * Math.sin(now / 900);
      if (fallK < 0) cam.y = (mode === "cliff" ? 1.3 : 1.45) + bob;
      hy = H * 0.5 + cam.pitch * f;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
      const roll = cam.roll + (run ? 0.006 * Math.sin(now / 1300) : 0);
      ctx.translate(W / 2, H / 2); ctx.rotate(roll); ctx.scale(1.05, 1.05); ctx.translate(-W / 2, -H / 2);
      glows = [];
      const ax = mode === "side" || mode === "cliff" ? (side ? AX : -AX) : 0;
      if (mode === "treasure") drawTreasure();
      else if (mode === "cliff") cavern();
      if (mode === "fork") { forkAhead(); tunnel(0, cam.z, zF, true); lamp(-AX - TW + 0.15, 2.1, zF - 3.5, 51); lamp(AX + TW - 0.15, 2.1, zF - 3.5, 52); }
      else if (mode === "side") { sideEnd(); tunnel(ax, cam.z, zEnd, true); }
      else if (mode === "cliff") tunnel(ax, cam.z, zEnd, true);
      else if (mode !== "treasure") tunnel(0, cam.z, cam.z + VIEW, true);
      // ランタン・光は重ねて明るく
      ctx.globalCompositeOperation = "lighter";
      for (const g of glows) {
        const [x, y, r, a] = g.grad || g; if (a <= 0.01) continue;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
        if (g.grad) { gr.addColorStop(0, `rgba(255,252,235,${a})`); gr.addColorStop(1, "rgba(255,200,120,0)"); }
        else { gr.addColorStop(0, `rgba(255,200,120,${a})`); gr.addColorStop(0.3, `rgba(255,150,60,${a * 0.35})`); gr.addColorStop(1, "rgba(255,120,40,0)"); }
        ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = "source-over";
      if (mode !== "treasure") drawDust(run, ax);
      if (mode === "side" && endRect) { // 出口のふちからあふれる光（ぼかしの代わりに、少しずつ大きい四角を重ねる。手前の柱や壁にもかかる）
        const [x0, y0, x1, y1] = endRect; ctx.globalCompositeOperation = "lighter";
        for (const [k, a] of [[0.04, 0.22], [0.1, 0.14], [0.2, 0.08], [0.35, 0.05]]) {
          const dx = (x1 - x0) * k, dy = (y1 - y0) * k; ctx.fillStyle = `rgba(255,215,150,${a * endLight})`; ctx.fillRect(x0 - dx, y0 - dy, x1 - x0 + dx * 2, y1 - y0 + dy * 2);
        }
        ctx.globalCompositeOperation = "source-over";
      }
      if (mode === "side" && endPt) drawRays(endPt[0], endPt[1], endLight * 0.9);
      if (mode === "treasure" && endPt) drawRays(endPt[0], endPt[1], smooth(((now - tre) / 1000 - 0.5) / 2.3) * 0.75);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (mode === "cliff") { drawEmbers(dt); if (fallK > 0) { ctx.fillStyle = `rgba(255,90,10,${0.4 * fallK})`; ctx.fillRect(0, 0, W, H); } }
      // セピアの色合いと、まわりの暗さ（3D と同じ）
      ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = mode === "cliff" ? "rgb(255,215,190)" : "rgb(255,236,205)"; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
      const vg = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.3, W / 2, H * 0.5, Math.max(W, H) * 0.75);
      vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.7)"); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      if (white > 0) { // 光の中：まん中ほど白く、まわりは金色。その上に光の筋
        const [x, y] = endPt || [W / 2, H / 2], g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(W, H) * 0.95);
        g.addColorStop(0, `rgba(255,254,248,${Math.min(1, white * 1.1)})`); g.addColorStop(0.35, `rgba(255,240,208,${white})`); g.addColorStop(1, `rgba(236,180,105,${white * 0.92})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        drawRays(x, y, white * 0.7);
      }
      if (quality >= 0.9) { // 細かい粒
        const gp = ctx.createPattern(GRAIN, "repeat"); gp.setTransform(new DOMMatrix([1, 0, 0, 1, (Math.random() * 128) | 0, (Math.random() * 128) | 0]));
        ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.07; ctx.fillStyle = gp; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      }
    }

    function frameLoop(t) {
      requestAnimationFrame(frameLoop);
      if (api.stopped || document.hidden || !canvas.offsetWidth) { last = t; return; }
      const dt = Math.min(0.1, (t - (last || t)) / 1000); last = t; now = t;
      if (dt > 0.045) { if (++slow > 12 && quality > 0.6) { quality = Math.max(0.6, quality - 0.1); slow = 0; } } else slow = Math.max(0, slow - 1);
      const run = step(dt);
      draw(run, dt);
    }

    const api = {
      ok: true, ready: Promise.resolve(true), treasureOk: true, stopped: false, kind: "2d",
      LIGHT_MS, CURVE_MS, EDGE_MS, FALL_MS,
      stop() { api.stopped = true; },
      reset() { endPt = null; endRect = null; anim = null; cruise = false; mode = "tunnel"; cam.x = 0; cam.y = 1.45; cam.yaw = cam.pitch = cam.roll = 0; portalGlow = endLight = 0; white = 0; whiteFrom = 0; embers.length = 0; fallK = -1; },
      run() { anim = null; cruise = true; if (mode !== "tunnel") { mode = "tunnel"; cam.x = 0; } },
      approach(s) {
        api.reset(); side = s ? 1 : 0;
        zF = Math.ceil((cam.z + 26) / (FS * 2)) * FS * 2; // 分かれ道の入口の枠にランタンが来るように
        anim = { type: "approach", t0: performance.now(), z0: zF - 26 };
        cam.z = anim.z0; mode = "fork";
        return new Promise((res) => setTimeout(res, LIGHT_MS));
      },
      reveal(s, ok) {
        side = s ? 1 : 0; whiteFrom = performance.now(); white = 1; endLight = 0; endPt = null;
        cam.x = 0; cam.yaw = 0; cam.roll = 0;
        if (ok) { anim = null; mode = "tunnel"; cruise = true; return Promise.resolve(); }
        mode = "cliff"; cruise = false; cam.x = side ? AX : -AX; zEnd = cam.z + 10;
        return new Promise((res) => { anim = { type: "edge", t0: performance.now(), z0: cam.z, done: res }; });
      },
      treasure() { anim = null; cruise = false; mode = "treasure"; tre = performance.now(); tz0 = cam.z; cam.x = cam.yaw = cam.pitch = cam.roll = 0; fallK = -1; endPt = null; white = 0; whiteFrom = 0; return true; },
      _cam: cam,
    };
    setTimeout(() => { if (!TREAS) TREAS = makeTreasure(); }, 4000); // 宝の絵は、ゲームの途中で前もって作っておく（宝の部屋に入った瞬間に止まらないよう）
    requestAnimationFrame(frameLoop);
    return api;
  }
  return { init };
})();
