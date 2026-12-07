// 効果音の部品（チームクイズ共通。gomoji-bakudan・relay-bakudan・torokko・quiz-gassen の lib/ に同じものを置く）
// 音声ファイルは使わず、Web Audio で合成する。漢字ふりがなクイズで作った部品（金管・鐘・ティンパニ・爆発）を共通にしたもの
// 2026-12-07 作り直し（Ryotaさん「他のゲームの効果音もこだわりたい」）
// 使い方：Synth.correct() など。鳴らす・鳴らさない（会場の画面がつながっているときの消音）は呼ぶ側で決める
(function () {
  let fx = null, nb = null;
  // 音の入れ物は各アプリの audio()（同じ AudioContext）を使う
  const A = () => (typeof window.audio === "function" ? window.audio() : null);
  function bus() {
    const a = A(); if (!a) return null;
    if (fx && fx.context === a) return fx;
    const comp = a.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
    const out = a.createGain(); out.gain.value = 0.8;
    const dry = a.createGain();
    const rev = a.createConvolver(), wet = a.createGain(); wet.gain.value = 0.3;
    const len = Math.floor(a.sampleRate * 1.8), ir = a.createBuffer(2, len, a.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    rev.buffer = ir;
    // 最後に、大きすぎる山だけを丸めて割れないようにする（0.6 まではそのまま、それより上をゆるく丸めて 0.8 で頭打ち）
    const lim = a.createWaveShaper(), lc = new Float32Array(4096); for (let i = 0; i < 4096; i++) { const x = (i / 4095) * 2 - 1, ax = Math.abs(x); lc[i] = ax < 0.6 ? x : Math.sign(x) * (0.6 + 0.2 * Math.tanh((ax - 0.6) / 0.2)); } lim.curve = lc;
    dry.connect(comp); dry.connect(rev); rev.connect(wet).connect(comp); comp.connect(out).connect(lim).connect(a.destination);
    fx = dry; return fx;
  }
  function noiseBuf(a) {
    if (!nb || nb.sampleRate !== a.sampleRate) { const n = a.sampleRate * 3; nb = a.createBuffer(1, n, a.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
    return nb;
  }
  const dist = (k) => { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return c; };
  function env(gn, t, vol, atk, dur) { gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + atk); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  // 雑音を filter に通す（f0→f1 に動かす）
  function nz(when, dur, type, f0, f1, vol, atk = 0.005, q = 1) {
    const a = A(), b = bus(); if (!a || !b) return;
    const t = a.currentTime + when, s = a.createBufferSource(); s.buffer = noiseBuf(a);
    const f = a.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gn = a.createGain(); env(gn, t, vol, atk, dur);
    s.connect(f).connect(gn).connect(b); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  // 音の高さを f0→f1 にすべらせる1音
  function osc(when, dur, type, f0, f1, vol, atk = 0.004) {
    const a = A(), b = bus(); if (!a || !b) return;
    const t = a.currentTime + when, o = a.createOscillator(), gn = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(gn, t, vol, atk, dur); o.connect(gn).connect(b); o.start(t); o.stop(t + dur + 0.05);
  }
  const sub = (when, dur, f0, f1, vol) => osc(when, dur, "sine", f0, f1, vol);
  // 爆発・衝撃
  function impact(when, size, vol = 1) {
    nz(when, 0.12, "highpass", 2500, 800, 0.9 * vol);
    nz(when, 0.5 * size, "lowpass", 3000, 150, 1.1 * vol);
    nz(when, 1.6 * size, "lowpass", 600, 40, 1.2 * vol, 0.02);
    sub(when, 0.9 * size, 130, 28, 1.2 * vol);
    const a = A(), b = bus(); if (!a || !b) return;
    const t = a.currentTime + when, o = a.createOscillator(), gn = a.createGain(), sh = a.createWaveShaper();
    sh.curve = dist(60); o.type = "triangle"; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.5);
    env(gn, t, 0.5 * vol, 0.004, 0.5); o.connect(sh).connect(gn).connect(b); o.start(t); o.stop(t + 0.55);
  }
  // 金管：ずらしたのこぎり波3本。出だしでフィルターが開く
  function brass(when, f, dur, vol, bright = 1) {
    const a = A(), b = bus(); if (!a || !b) return;
    const t = a.currentTime + when, lp = a.createBiquadFilter(), gn = a.createGain();
    lp.type = "lowpass"; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.exponentialRampToValueAtTime(Math.min(9000, f * 7 * bright), t + 0.07); lp.frequency.exponentialRampToValueAtTime(Math.min(6000, f * 3), t + dur + 0.2);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + 0.03); gn.gain.setValueAtTime(vol, t + Math.max(0.04, dur - 0.1)); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
    for (const k of [1, 1.006, 0.994]) {
      const o = a.createOscillator(); o.type = "sawtooth";
      o.frequency.setValueAtTime(f * k * 0.97, t); o.frequency.exponentialRampToValueAtTime(f * k, t + 0.05);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.35);
    }
    lp.connect(gn).connect(b);
  }
  const chord = (when, fs, dur, vol, bright) => fs.forEach((f) => brass(when, f, dur, vol, bright));
  // 鐘：きらっと鳴って長く残る
  function bell(when, f, vol, dur = 1.4) {
    const a = A(), b = bus(); if (!a || !b) return;
    const t = a.currentTime + when;
    [[1, 1], [2.76, 0.4], [5.4, 0.2], [8.9, 0.08]].forEach(([m, v], i) => {
      const o = a.createOscillator(), gn = a.createGain(); o.type = "sine"; o.frequency.value = f * m;
      env(gn, t, vol * v, 0.003, dur / (i + 1)); o.connect(gn).connect(b); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  // 木琴（マリンバ）：コロッとした短い音
  function mallet(when, f, vol, dur = 0.5) { osc(when, dur, "sine", f, f, vol, 0.002); osc(when, dur * 0.25, "sine", f * 3.98, f * 3.98, vol * 0.25, 0.001); osc(when, dur * 0.4, "triangle", f * 2, f * 2, vol * 0.15, 0.002); }
  const cymbal = (when, dur, vol) => { nz(when, dur, "highpass", 8000, 5000, vol, 0.004, 0.7); nz(when, 0.35, "bandpass", 4500, 2500, vol * 0.7, 0.002, 0.8); };
  const timp = (when, f, vol) => { sub(when, 0.9, f * 1.5, f, vol); nz(when, 0.3, "lowpass", 900, 150, vol * 0.6, 0.003); };
  const snare = (when, vol) => { nz(when, 0.14, "bandpass", 2200, 1500, vol, 0.002, 0.9); osc(when, 0.08, "triangle", 240, 160, vol * 0.5, 0.002); };
  // 太いブザー（ひずませた低い音）
  function buzzer(when, dur, f, vol) {
    const a = A(), b = bus(); if (!a || !b) return;
    const t = a.currentTime + when, sh = a.createWaveShaper(), lp = a.createBiquadFilter(), gn = a.createGain();
    sh.curve = dist(8); lp.type = "lowpass"; lp.frequency.value = 1800;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + 0.015); gn.gain.setValueAtTime(vol, t + dur - 0.05); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [k, ty] of [[1, "sawtooth"], [1.01, "square"], [0.5, "square"]]) { const o = a.createOscillator(); o.type = ty; o.frequency.value = f * k; o.connect(sh); o.start(t); o.stop(t + dur + 0.05); }
    sh.connect(lp).connect(gn).connect(b);
  }

  const S = {
    // 残り秒数のカチッ。急ぐとき（残り5秒）は高くして、低い鼓動を足す
    tick(hurry) {
      nz(0, 0.03, "bandpass", hurry ? 3200 : 2400, hurry ? 3000 : 2200, hurry ? 0.8 : 0.7, 0.001, 3);
      osc(0, 0.06, "sine", hurry ? 1760 : 1320, hurry ? 1760 : 1320, hurry ? 0.2 : 0.18, 0.001);
      if (hurry) { sub(0, 0.18, 70, 45, 0.45); sub(0.16, 0.16, 62, 42, 0.3); }
    },
    // ドラムロール（dur 秒）→ 最後にシンバルとティンパニで「ジャン」
    drumroll(dur = 1, crash = true) {
      const n = Math.round(dur / 0.045);
      for (let i = 0; i < n; i++) snare(i * 0.045, 0.12 + 0.35 * (i / n));
      sub(0, dur, 50, 70, 0.25);
      if (crash) { cymbal(dur, 1.8, 0.4); timp(dur, 55, 0.9); }
    },
    // 正解（1つ当たり）：キラッと上がる2音
    ding(vol = 1) { bell(0, 1319, 0.14 * vol, 0.9); bell(0.08, 1976, 0.12 * vol, 1.1); nz(0, 0.4, "bandpass", 4000, 9000, 0.12 * vol, 0.1, 2); },
    // 正解（クイズの「ピンポーン」）：高い鐘から下の鐘へ、明るい和音を添える
    correct() {
      bell(0, 1568, 0.2, 0.8); bell(0.24, 1245, 0.2, 1.6);
      chord(0.24, [523, 659, 784], 0.5, 0.05, 1.2);
      nz(0.24, 0.8, "bandpass", 5000, 9000, 0.14, 0.2, 2);
    },
    // まちがい（やり直せる）：短い「ブブッ」
    wrong() { buzzer(0, 0.14, 98, 0.22); buzzer(0.2, 0.34, 92, 0.22); },
    // 失敗の「ブーーッ」
    fail() { buzzer(0, 0.9, 82, 0.26); sub(0, 0.9, 60, 40, 0.4); },
    // 判定待ち：コン・コンと鳴って、ふわっと張りつめる音
    hold() { mallet(0, 880, 0.25, 0.4); mallet(0.18, 659, 0.25, 0.5); osc(0.1, 1.2, "triangle", 330, 349, 0.05, 0.3); osc(0.1, 1.2, "triangle", 494, 523, 0.04, 0.3); },
    // カードをめくる「パタッ」
    flip(i = 0) { nz(0, 0.05, "highpass", 3000, 1500, 0.35, 0.001); osc(0.01, 0.12, "triangle", 500 + i * 70, 900 + i * 90, 0.12, 0.003); },
    // 答えが届いた・問題が出た「ポコッ」（何度も鳴るので小さめ）
    pop(vol = 1) { mallet(0, 1046, 0.3 * vol, 0.25); osc(0, 0.06, "sine", 1600, 700, 0.1 * vol, 0.001); },
    // 大爆発
    boom() { impact(0, 1.8, 1.1); nz(0.1, 2.2, "lowpass", 500, 50, 0.9, 0.1); for (let i = 0; i < 6; i++) nz(0.25 + Math.random() * 0.9, 0.04, "highpass", 2500, 2000, 0.3); },
    // 開始の「ゴーン」：低い鐘とティンパニ、シンバルがふくらむ
    gong() { timp(0, 49, 0.9); bell(0, 98, 0.5, 4); bell(0, 196, 0.2, 3); nz(0, 2.5, "bandpass", 600, 300, 0.25, 0.4, 1.5); cymbal(0.02, 2.4, 0.18); },
    // 締め切り：「ジャン・ジャン」
    stop() { timp(0, 62, 0.8); chord(0, [196, 247, 294], 0.22, 0.07, 0.8); cymbal(0, 0.5, 0.2); timp(0.3, 46, 0.9); chord(0.3, [147, 185, 220], 0.5, 0.07, 0.8); },
    // 答えの発表：上がる鐘と明るい和音
    reveal() { [784, 988, 1175, 1568].forEach((f, i) => bell(i * 0.07, f, 0.12, 1.2)); chord(0.25, [392, 494, 587, 784], 0.6, 0.06, 1.1); cymbal(0.25, 1.2, 0.18); },
    // ファンファーレ。big で長く豪華に
    fanfare(big) {
      [392, 523, 659, 784].forEach((f, i) => brass(i * 0.1, f, 0.09, 0.12, 1.2));
      if (!big) { timp(0.4, 65, 0.9); cymbal(0.4, 2, 0.35); chord(0.4, [262, 330, 392, 523, 659], 1.4, 0.075, 1.2); [1047, 1319, 1568].forEach((f, i) => bell(0.42 + i * 0.06, f, 0.12, 1.6)); return; }
      timp(0.4, 52, 0.9); chord(0.4, [262, 330, 392, 523], 0.32, 0.075, 1.1);
      chord(0.75, [262, 330, 392, 523], 0.14, 0.07, 1.1);
      timp(0.92, 58, 0.9); chord(0.92, [294, 370, 440, 587], 0.32, 0.075, 1.1);
      timp(1.3, 65, 1); cymbal(1.3, 3, 0.4); chord(1.3, [131, 262, 330, 392, 523, 659], 2.4, 0.07, 1.2);
      [1047, 1319, 1568, 2093, 2637].forEach((f, i) => bell(1.32 + i * 0.07, f, 0.11, 2));
    },
    // そのほかの部品（アプリ独自の音を作るとき用）
    nz, osc, sub, impact, brass, chord, bell, mallet, cymbal, timp, snare, buzzer,
  };
  window.Synth = S;
})();
