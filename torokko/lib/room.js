// =====================================================================
// 部屋のしくみ（5人で遊ぶ3本で共通：5文字完成クイズ・リレーバクダン・トロッコ分かれ道）
// 2026/12/05 作り直し。3本の lib/ に同じファイルを置く（直すときは3つとも同じにする）。
//
// ・部屋を作ったスマホが「部屋の親」になり、進行と判定をする。
//   役目は2つから選ぶ：司会をする（自分は答えない・進行は手で）／自分も答える（司会なし・自動で進む）
// ・会場の大きな画面は「映すだけ」。部屋の親から届く進行をそのまま再生する。無くても遊べる。
// ・司会なしのときは、少し待つと自動で次へ進む。参加者のスマホの「次へ」などで待たずに進められる。
// =====================================================================
(function () {
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const params = new URLSearchParams(location.search);
const clone = (m) => JSON.parse(JSON.stringify(m));

const CSS = `
.r-screen { overflow-y: auto !important; justify-content: flex-start !important; padding: 24px 16px 40px !important; gap: 14px !important; font-size: 16px; -webkit-user-select: text; user-select: text; }
.r-screen > * { width: 100%; max-width: 520px; }
.r-screen h1.r-title { font-size: 32px !important; margin: 0; text-align: center; line-height: 1.3; }
.r-screen .r-sub { color: var(--muted); font-size: 15px; text-align: center; line-height: 1.6; margin: 0; }
.r-card { background: var(--panel); border-radius: 16px; padding: 16px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 2px 10px rgba(0,0,0,.18); }
.r-card h3 { margin: 0; font-size: 17px; color: var(--text); }
.r-card > b { font-size: 19px; }
.r-note { font-size: 14px; color: var(--muted); line-height: 1.6; margin: 0; }
.r-err { color: var(--ng); font-size: 15px; font-weight: bold; }
.r-screen button, .r-dlgbox button, .r-acts button, .r-fab button { font: inherit; font-weight: bold; font-size: 18px !important; padding: 12px 20px !important; border-radius: 12px !important; border: none; background: var(--accent); color: var(--bg); box-shadow: none !important; cursor: pointer; transform: none !important; }
.r-screen button.ghost, .r-dlgbox button.ghost, .r-acts button.ghost, .r-fab button { background: transparent; color: var(--text); border: 2px solid var(--muted) !important; }
.r-screen button.small, .r-fab button { font-size: 13px !important; padding: 6px 12px !important; border-radius: 10px !important; }
.r-screen button.wide { width: 100%; }
.r-screen button:disabled { opacity: .4; }
.r-role { text-align: left; display: flex; flex-direction: column; gap: 4px; width: 100%; }
.r-role small { font-size: 14px; font-weight: normal; line-height: 1.5; }
.r-line { display: flex; gap: 8px; width: 100%; }
.r-line input { flex: 1; min-width: 0; }
.r-screen input[type=text], .r-screen select { font: inherit !important; font-size: 17px !important; padding: 10px 12px !important; border-radius: 10px !important; border: 2px solid var(--muted) !important; background: #fff !important; color: #222 !important; width: auto !important; height: auto !important; text-align: left !important; }
.r-field { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.r-field > span { flex: none; }
.r-field select, .r-field input { flex: 1; max-width: 66%; }
.r-code { font-size: 40px; font-weight: 900; letter-spacing: .15em; color: var(--accent); text-align: center; line-height: 1.1; }
.r-qr { background: #fff; padding: 10px; border-radius: 12px; line-height: 0; align-self: center; width: auto !important; }
.r-qr img { width: 200px; height: 200px; image-rendering: pixelated; }
.r-seats { display: flex; flex-direction: column; gap: 6px; }
.r-seats div { display: flex; gap: 10px; align-items: center; font-size: 16px; }
.r-seats b { flex: none; width: 2.2em; height: 2.2em; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: var(--bg); }
.r-seats .off { color: var(--muted); }
/* 司会の画面：残り時間は、下へスクロールしても上に残す。だれが送った・まちがえたかは行の色でも分かるようにする（12/22 Ryotaさん） */
#r-mc .r-time { position: sticky; top: -8px; z-index: 5; display: flex; align-items: center; gap: 12px; padding: 6px 16px; border-radius: 14px; background: #0a1440; border: 2px solid var(--accent); color: #fff; font-weight: bold; }
#r-mc .r-time[hidden] { display: none; }
#r-mc .r-time strong { flex: none; min-width: 1.3em; text-align: center; font-size: 38px; line-height: 1.1; color: var(--accent); font-variant-numeric: tabular-nums; }
#r-mc .r-time i { flex: 1; height: 10px; border-radius: 5px; background: rgba(255,255,255,.18); overflow: hidden; }
#r-mc .r-time i u { display: block; height: 100%; background: var(--accent); }
#r-mc .r-time.hurry { border-color: #ff5a5a; background: #4a0d1c; }
#r-mc .r-time.hurry strong { color: #ff9a9a; }
#r-mc .r-time.hurry u { background: #ff5a5a; }
#r-mc .r-card { padding: 12px 14px; gap: 8px; }
#r-mc { gap: 10px !important; padding-top: 14px !important; }
#r-mc.seats-first #rMcInfo { order: 1; }
#r-mc.seats-first #rMcInfo ~ :not(.r-card) { order: 2; }
#r-mc .r-seats { gap: 2px; }
#r-mc .r-seats div { padding: 3px 8px 5px; border-radius: 12px; }
#r-mc .r-seats b { width: 1.9em; height: 1.9em; }
#r-mc .r-seats .r-note { flex: 1; white-space: pre-line; text-align: right; line-height: 1.4; }
#r-mc .r-seats .wait .r-note { color: #ffd98a; }
#r-mc .r-seats .sent .r-note, #r-mc .r-seats .ok .r-note { color: #8ff0b0; }
#r-mc .r-seats .ng { background: rgba(255,60,80,.28); box-shadow: inset 0 0 0 2px #ff6b7a; }
#r-mc .r-seats .ng .r-note { color: #fff; font-weight: bold; }
/* スマホ画面は中身が長いとき上下が切れて「次へ」が押せなかった（12/05 Ryotaさん）。スクロールでき、長いときは上から並べる */
.p-screen { overflow-y: auto !important; justify-content: center; justify-content: safe center !important; padding-bottom: calc(4vh + env(safe-area-inset-bottom)) !important; }
/* iPad の Safari は、画面をなぞるとページ全体がゴムのように上下へのびて戻る。大画面がそのたびに動いていた（12/07 Ryotaさん）。
   ページ全体はのびないようにし、中でスクロールする画面（入口・スマホ・長いロビー）も、はしでページ全体を引っぱらない */
html, body { overscroll-behavior: none; }
.screen { overscroll-behavior: contain; }
/* 部屋の親のスマホは裏で会場の画面の進行も動かしている。会場の画面（#host-game）を表示していないときは、
   会場用の大きな文字（GAME OVER・正解！）と紙吹雪を出さない。スマホの文字と重なっていた（12/06 Ryotaさん） */
body:not(:has(#host-game.active)) #overlay, body:not(:has(#host-game.active)) .confetti { display: none !important; }
.r-acts { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; width: 100%; }
.r-auto { font-size: 15px; color: var(--muted); text-align: center; line-height: 1.5; }
.r-dlg { position: fixed; inset: 0; z-index: 60; background: rgba(0,0,0,.6); display: none; align-items: center; justify-content: center; padding: 20px; }
.r-dlg.show { display: flex; }
.r-dlgbox { background: var(--panel); color: var(--text); border-radius: 16px; padding: 20px; max-width: 420px; width: 100%; display: flex; flex-direction: column; gap: 14px; font-size: 17px; line-height: 1.6; text-align: center; white-space: pre-line; box-shadow: 0 10px 40px rgba(0,0,0,.4); }
.r-dlgbox .r-btns { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
.r-dlgbox .r-qr img { width: 240px; height: 240px; }
.r-fab { position: fixed; top: 8px; right: 8px; z-index: 40; display: none; gap: 6px; }
.r-fab.show { display: flex; }
.r-fab button { background: var(--panel); }
body { word-break: auto-phrase; text-wrap: balance; }

/* ===== 入口・ロビー・司会・席えらびの見た目（2026-12-06 作り直し。3本共通）=====
   クイズ番組のオープニングのような紺と金。番組のロゴ・セットは写さない。
   背景は暗い紺の無地（12/07「光の筋はいらない。落ち着いたスタイリッシュな背景に」で、光の筋とスポットライトをやめた）。
   文の途中で折り返さないよう、言葉のまとまりを .w で包む（iPhone の Safari は word-break: auto-phrase に対応していない） */
.w { display: inline-block; }
body .r-screen, body #p-join.screen {
  --panel: rgba(8,18,66,.84); --text: #fff; --muted: #b9c6f2; --accent: #ffd23f; --bg: #0a1440; --ng: #ff7a7a;
  color: #fff; font-family: "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif;
  background: radial-gradient(ellipse 120% 70% at 50% 0%, #16215a 0%, #0c1442 45%, #070b24 100%);
  background-color: #070b24; z-index: 20 !important;
}
/* 看板（ゲームの名前） */
.r-sign { position: relative; text-align: center; padding: 18px 16px 16px; border-radius: 22px; margin-top: 6px;
  background: linear-gradient(#1b2f9e, #0d1a63); box-shadow: 0 0 0 4px #ffd23f, 0 0 0 7px #8a5a00, 0 0 0 9px #ffe58a, 0 14px 30px rgba(0,0,0,.5), 0 0 40px rgba(255,210,63,.3); }
/* 看板のまわりの電球（点滅）は 12/07 Ryotaさん「チカチカさせなくていい」でやめた。金のふちだけ残す */
.r-emo { font-size: 44px; line-height: 1; filter: drop-shadow(0 4px 0 rgba(0,0,0,.35)); }
body .r-screen h1.r-title, body #p-join h1 { font-family: "Dela Gothic One", "Hiragino Sans", sans-serif !important; font-weight: 400 !important; letter-spacing: .02em; line-height: 1.2;
  font-size: clamp(28px, 8.6vw, 44px) !important; white-space: nowrap; margin: 6px 0 4px;
  background: linear-gradient(180deg, #fff6b8 0%, #ffd23f 48%, #ff9f1a 52%, #c98a00 100%); -webkit-background-clip: text; background-clip: text; color: transparent;
  -webkit-text-stroke: 1px #5a3300; filter: drop-shadow(0 3px 0 #5a3300) drop-shadow(0 0 14px rgba(255,200,60,.5)); }
.r-sign .r-sub { color: #fff !important; font-weight: 800; font-size: 15px !important; line-height: 1.6 !important; margin-top: 6px !important; }
/* カード */
body .r-card { background: var(--panel); border: 2px solid rgba(255,255,255,.16); border-radius: 20px; padding: 16px; box-shadow: 0 10px 24px rgba(0,0,0,.35); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
body .r-card > b, body .r-card h3 { font-family: "Dela Gothic One", "Hiragino Sans", sans-serif; font-weight: 400; font-size: 20px; color: #fff; letter-spacing: .04em; display: flex; align-items: center; gap: 8px; }
body .r-card > b::before, body .r-card h3::before { content: ""; width: 8px; height: 1.1em; border-radius: 4px; background: linear-gradient(#fff6b8, #ffd23f 50%, #c98a00); box-shadow: 0 0 8px rgba(255,210,63,.7); }
body .r-card h3 { font-size: 17px; flex-wrap: wrap; }
.r-h3s { font-family: "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; font-size: 12px; font-weight: 800; color: #2a1d00; background: #ffd23f; border-radius: 99px; padding: 1px 10px; white-space: nowrap; }
body .r-note { color: var(--muted); }
/* ボタン：金色のふっくらしたボタン */
body .r-screen button, body .r-dlgbox button, body .r-acts button { font-family: "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; font-weight: 800;
  background: linear-gradient(#fff6b8, #ffd23f 45%, #f0a500) !important; color: #2a1d00 !important; border-radius: 99px !important;
  box-shadow: inset 0 2px 0 rgba(255,255,255,.8), 0 4px 0 #8a5a00, 0 8px 16px rgba(0,0,0,.35) !important; text-shadow: 0 1px 0 rgba(255,255,255,.6); }
body .r-screen button:active, body .r-dlgbox button:active, body .r-acts button:active { transform: translateY(3px) !important; box-shadow: inset 0 2px 0 rgba(255,255,255,.8), 0 1px 0 #8a5a00 !important; }
body .r-screen button.ghost, body .r-dlgbox button.ghost, body .r-acts button.ghost { background: rgba(255,255,255,.08) !important; color: #fff !important; border: 2px solid rgba(255,255,255,.55) !important; box-shadow: none !important; text-shadow: none; }
body .r-acts button.ok { background: linear-gradient(#7fe0a8, #27ae60) !important; color: #fff !important; box-shadow: inset 0 2px 0 rgba(255,255,255,.5), 0 4px 0 #136b39 !important; text-shadow: 0 1px 0 rgba(0,0,0,.3); }
body .r-acts button.ng { background: linear-gradient(#ff9a9a, #e5484d) !important; color: #fff !important; box-shadow: inset 0 2px 0 rgba(255,255,255,.5), 0 4px 0 #8e1a1f !important; text-shadow: 0 1px 0 rgba(0,0,0,.3); }
body .r-screen button#rStart { font-family: "Dela Gothic One", sans-serif !important; font-weight: 400; font-size: 26px !important; padding: 16px !important; letter-spacing: .2em; animation: r-pulse 1.6s ease-in-out infinite; }
/* 役目をえらぶ2つの大きなパネル */
body .r-screen button.r-role { border-radius: 18px !important; padding: 14px 16px 14px 64px !important; position: relative; text-align: left; color: #fff !important; text-shadow: 0 2px 0 rgba(0,0,0,.3);
  font-family: "Dela Gothic One", sans-serif; font-weight: 400; font-size: 21px !important; }
body .r-screen button.r-role::before { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-size: 22px;
  background: radial-gradient(circle at 35% 30%, #fff, #dfe5f5); box-shadow: 0 3px 0 rgba(0,0,0,.25); }
body .r-screen button#rRoleMc { background: linear-gradient(135deg, #ff6b4a, #c2182b) !important; box-shadow: inset 0 2px 0 rgba(255,255,255,.45), 0 4px 0 #6e0d18, 0 8px 16px rgba(0,0,0,.35) !important; }
body .r-screen button#rRoleMc::before { content: "🎤"; }
body .r-screen button#rRolePlayer { background: linear-gradient(135deg, #4f8bff, #1636a8) !important; box-shadow: inset 0 2px 0 rgba(255,255,255,.45), 0 4px 0 #0b1f66, 0 8px 16px rgba(0,0,0,.35) !important; }
body .r-screen button#rRolePlayer::before { content: "🙋🏻"; }
body .r-screen .r-role small { font-family: "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; font-weight: 800; font-size: 13px !important; color: rgba(255,255,255,.92); }
/* 入力欄 */
body .r-screen input[type=text], body .r-screen select, body #p-join input[type=text] { border: 3px solid #ffd23f !important; border-radius: 14px !important; background: #fff !important; color: #1b2238 !important; font-weight: 800; box-shadow: inset 0 2px 4px rgba(0,0,0,.15); }
/* 部屋番号とQR */
body .r-code { font-family: "Dela Gothic One", sans-serif; font-weight: 400; color: #ffe066; background: #070d26; border-radius: 14px; padding: 6px 0; align-self: center; width: 70%;
  box-shadow: inset 0 0 0 3px #4a5f9f, 0 0 0 4px #c9d1e0; text-shadow: 0 0 14px rgba(255,220,80,.8); }
body .r-qr { box-shadow: 0 0 0 4px #ffd23f, 0 0 0 7px #8a5a00, 0 10px 20px rgba(0,0,0,.4); }
body .r-seats b { background: linear-gradient(#fff6b8, #ffd23f 50%, #f0a500); color: #2a1d00; box-shadow: 0 2px 0 #8a5a00; font-family: "Dela Gothic One", sans-serif; font-weight: 400; }
body .r-seats .off b { background: rgba(255,255,255,.15); color: #b9c6f2; box-shadow: none; }
/* 確認の窓 */
body .r-dlgbox { background: linear-gradient(#1b2f9e, #0d1a63); color: #fff; border-radius: 20px; box-shadow: 0 0 0 4px #ffd23f, 0 0 0 7px #8a5a00, 0 20px 50px rgba(0,0,0,.6); font-weight: 800; }
body .r-dlgbox .r-note { color: #c9d4f0; }
/* 右上の QR・メニュー */
body .r-fab button { background: rgba(6,12,36,.85) !important; color: #fff !important; border: 2px solid rgba(255,210,63,.8) !important; border-radius: 99px !important; font-weight: 800; }
/* 部屋の親の「参加する」：押したら薄く → 入れたら緑に変わって弾む（下の説明文で知らせない。12/07） */
body #rMyJoin.wait { opacity: .65; }
body #rMe:empty { display: none; }
body #rMyJoin small { display: block; font-size: 14px; opacity: .95; margin-top: 2px; }
body #rMyJoin.joined { background: linear-gradient(#6ff0a0, #19a957) !important; color: #fff !important; text-shadow: 0 1px 0 rgba(0,60,20,.5); box-shadow: 0 0 0 3px #fff, 0 0 18px rgba(70,240,140,.85) !important; animation: meJoined .55s cubic-bezier(.2,1.6,.4,1); }
@keyframes meJoined { 0% { scale: .82; } 60% { scale: 1.08; } 100% { scale: 1; } }
/* iPad などの全画面：左上の✖の下から並べる */
body.fs-touch .screen { padding-top: 72px !important; }
/* 席えらび（参加する人のスマホ） */
body #p-join.screen { padding: calc(28px + env(safe-area-inset-top)) 18px 30px !important; gap: 16px !important; }
body #p-join .msg { color: #fff; font-weight: 800; }
body #p-join .sub { color: #c9d4f0; font-weight: 800; }
body #p-join .pseats button { font-family: "Dela Gothic One", sans-serif; font-weight: 400; color: #2a1d00; border: none; border-radius: 16px;
  background: linear-gradient(#fff6b8, #ffd23f 45%, #f0a500); box-shadow: inset 0 2px 0 rgba(255,255,255,.8), 0 4px 0 #8a5a00, 0 8px 14px rgba(0,0,0,.35); }
body #p-join .pseats button small { font-family: "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; font-weight: 800; color: #5a3300; }
body #p-join .pseats button:disabled { opacity: 1; background: rgba(255,255,255,.12); color: rgba(255,255,255,.45); box-shadow: none; }
body #p-join .pseats button:disabled small { color: rgba(255,255,255,.6); }
.r-back { align-self: center; width: auto !important; color: #c9d4f0; font-weight: 800; font-size: 14px; text-decoration: none; padding: 6px 14px; border-radius: 99px; border: 2px solid rgba(255,255,255,.3); }
@keyframes r-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.03); } }
`;

// ---------------------------------------------------------------------
// 画面の中に出す確認・お知らせの窓（ブラウザ標準の alert / confirm は使わない）
// ---------------------------------------------------------------------
function uiDialog(html, buttons) {
  return new Promise((resolve) => {
    $("rDlgBody").innerHTML = html;
    const box = $("rDlgBtns"); box.innerHTML = "";
    buttons.forEach(([label, value, cls]) => {
      const b = document.createElement("button"); b.textContent = label; if (cls) b.className = cls;
      b.addEventListener("click", () => { $("rDlg").classList.remove("show"); resolve(value); });
      box.appendChild(b);
    });
    $("rDlg").classList.add("show");
  });
}
window.uiDialog = uiDialog;
window.uiAlert = (text) => uiDialog(esc(text), [["OK", true]]);
window.uiConfirm = (text, ok = "はい", cancel = "やめる") => uiDialog(esc(text), [[cancel, false, "ghost"], [ok, true]]);

// 画面を消さない（部屋の親と会場の画面。画面が消えて眠ると、全員の接続が切れるため）
const WL = { lock: null, want: false };
async function keepAwake() {
  WL.want = true;
  try { if ("wakeLock" in navigator && !WL.lock) { WL.lock = await navigator.wakeLock.request("screen"); WL.lock.addEventListener("release", () => { WL.lock = null; }); } } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (WL.want && document.visibilityState === "visible") keepAwake(); });

// 全画面の後始末（2026-12-06）：iPad の Safari で全画面のまま「戻る」と、戻った先のページで
// スクロールも押すこともできなくなった（Ryotaさんの報告）。ページを離れるときに全画面を必ず解き、
// 「戻る」「進む」で残っていたページが出てきたときは、切れた接続を持たないよう読み込み直す
function exitFullscreen() {
  try { const d = document; if (d.fullscreenElement || d.webkitFullscreenElement) { const f = d.exitFullscreen || d.webkitExitFullscreen; if (f) { const p = f.call(d); if (p && p.catch) p.catch(() => {}); } } } catch (e) {}
}
addEventListener("pagehide", exitFullscreen);
addEventListener("pageshow", (e) => { if (e.persisted) { exitFullscreen(); location.reload(); } });
// 指で触る端末（iPad・スマホ）では、映すときに自動で全画面にしない
// 指で触る端末（iPad など）で映したときは、自動の全画面のかわりに「全画面にする」ボタンを出す（2026-12-07）。
// 押せば全画面になり、全画面のあいだは隠れる。全画面の仕組みがない端末（iPhone）では出さない
// iPad などの全画面では、左上に端末の「✖（全画面をやめる）」が重なる。そのあいだは画面の中身を下げる（2026-12-07）
function fsTouchMark() { document.body.classList.toggle("fs-touch", isTouchDevice() && !!(document.fullscreenElement || document.webkitFullscreenElement)); }
document.addEventListener("fullscreenchange", fsTouchMark); document.addEventListener("webkitfullscreenchange", fsTouchMark);
function fullBtn() {
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req || document.getElementById("btnFull") || document.getElementById("rFull")) return;
  const b = document.createElement("button"); b.id = "rFull"; b.type = "button"; b.textContent = "⛶ 全画面にする";
  b.style.cssText = "position:fixed;top:10px;right:10px;z-index:45;font:800 16px 'M PLUS Rounded 1c',sans-serif;padding:10px 18px;border-radius:99px;border:2px solid rgba(255,210,63,.9);background:rgba(6,12,36,.85);color:#fff;cursor:pointer";
  b.addEventListener("click", () => { try { const p = req.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) {} });
  const upd = () => { b.style.display = document.fullscreenElement || document.webkitFullscreenElement ? "none" : ""; };
  document.addEventListener("fullscreenchange", upd); document.addEventListener("webkitfullscreenchange", upd);
  document.body.appendChild(b);
}
function isTouchDevice() { return navigator.maxTouchPoints > 0 || "ontouchstart" in window; }

function peerOptions() {
  const o = { debug: 1 };
  if (params.get("ph")) { o.host = params.get("ph"); o.port = Number(params.get("pp") || 443); o.secure = params.get("ps") !== "0"; o.path = params.get("pt") || "/"; }
  return o;
}
function serverQuery() { return ["ph", "pp", "ps", "pt"].filter((k) => params.get(k)).map((k) => `&${k}=${encodeURIComponent(params.get(k))}`).join(""); }
function baseUrl() { return `${location.origin}${location.pathname}`; }
function joinUrl(room) { return `${baseUrl()}?room=${room}${serverQuery()}`; }
function qrImg(url, cell) { const qr = qrcode(0, "M"); qr.addData(url); qr.make(); return qr.createImgTag(cell, 0); }

const R = window.Room = {
  app: null, hub: false, view: false, mini: false, local: false, role: "", auto: false, code: "",
  peer: null, views: new Set(), localConn: null, tries: 0,
  acts: [], actKey: 0, autoTimer: null, autoAt: 0, phase: "lobby",
  joinUrl, qrImg, peerOptions, serverQuery, keepAwake,
};

// 会場の大きな画面の台数（答える人のスマホに小さく映している分は数えない）
R.venueCount = () => [...R.views].filter((c) => !c.mini).length;
// 効果音を鳴らすか。会場の画面がつながっていればその画面だけ、なければ部屋の親のスマホだけ。答える人のスマホは鳴らさない
R.mute = () => R.mini || (R.hub && R.venueCount() > 0);

// ---------------------------------------------------------------------
// 画面（はじめ・部屋の親のロビー・司会の画面）を差しこむ
// ---------------------------------------------------------------------
R.init = function (app) {
  R.app = app;
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  if (!document.querySelector("link[data-r-font]")) {
    const lk = document.createElement("link"); lk.rel = "stylesheet"; lk.dataset.rFont = "1";
    lk.href = "https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=M+PLUS+Rounded+1c:wght@500;800&display=swap";
    document.head.appendChild(lk);
  }
  // ゲームの名前の先頭の絵文字は、金色の文字とは分けて出す
  const m = String(app.title).match(/^(\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)\s*/u); // 肌の色（✍🏻 など）も絵文字に含める
  const emo = m ? m[1] : "", name = m ? app.title.slice(m[0].length) : app.title;
  const wrap = document.createElement("div");
  wrap.innerHTML = `
<section class="screen r-screen" id="r-home">
  <div class="r-sign">${emo ? `<div class="r-emo">${emo}</div>` : ""}<h1 class="r-title">${esc(name)}</h1><p class="r-sub">${app.desc}</p></div>
  <div class="r-card"><b>部屋を作る</b>
    <p class="r-note"><span class="w">部屋を作る人が</span><span class="w">1人だけ押します。</span></p>
    <button class="r-role" id="rRoleMc">自分が司会をする<small><span class="w">あなたは答えません。</span><span class="w">問題を出して、</span><span class="w">進めます。</span></small></button>
    <button class="r-role" id="rRolePlayer">自分も一緒に答える<small><span class="w">司会なし。</span><span class="w">問題は自動で進み、</span><span class="w">誰でも「次へ」を</span><span class="w">押せます。</span></small></button></div>
  <div class="r-card"><b>部屋に参加する</b>
    <p class="r-note"><span class="w">ふつうはQRコードを</span><span class="w">カメラで読むだけ。</span><span class="w">読めないときは、</span><span class="w">部屋番号（4けた）を</span><span class="w">入れます。</span></p>
    <div class="r-line"><input type="text" id="rJoinNo" inputmode="numeric" maxlength="4" placeholder="部屋番号"><button id="rJoin">参加</button></div></div>
  <div class="r-card"><b>大きな画面に映す</b>
    <p class="r-note"><span class="w">大画面やパソコン、</span><span class="w">タブレットで開きます。</span><span class="w">部屋番号を入れると</span><span class="w">映るだけで、</span><span class="w">操作はいりません。</span><span class="w">無くても遊べます。</span></p>
    <div class="r-line"><input type="text" id="rViewNo" inputmode="numeric" maxlength="4" placeholder="部屋番号"><button class="ghost" id="rView">映す</button></div></div>
  <div class="r-err" id="rHomeMsg"></div>
  <a class="r-back" href="../">◀ ゲームの一覧へ</a>
</section>
<section class="screen r-screen" id="r-lobby">
  <div class="r-sign">${emo ? `<div class="r-emo">${emo}</div>` : ""}<h1 class="r-title">${esc(name)}</h1></div>
  <div class="r-card">
    <div class="r-sub">部屋番号</div><div class="r-code" id="rCode">----</div>
    <div class="r-qr" id="rQr"></div>
    <p class="r-note" style="text-align:center"><span class="w">参加する人は、</span><span class="w">このQRコードを</span><span class="w">スマホのカメラで</span><span class="w">読みます。</span></p>
    <button class="ghost small" id="rCopy" style="align-self:center"><span class="w">参加用のリンクをコピー</span><span class="w">（LINEなどで送る）</span></button>
  </div>
  <div class="r-card" id="rMeBox">
    <h3>あなたの番号となまえ</h3>
    <div class="r-field"><span>番号</span><select id="rMySeat"></select></div>
    <div class="r-field"><span>なまえ</span><input type="text" id="rMyName" maxlength="10" placeholder="10文字まで" autocomplete="off"></div>
    <button id="rMyJoin">参加する</button>
    <p class="r-note" id="rMe"></p>
  </div>
  <div class="r-card"><h3>設定</h3>${app.settingsHtml}</div>
  <div class="r-card"><h3 id="rSeatsTitle">回答者</h3><div class="r-seats" id="rSeats"></div></div>
  <div class="r-err" id="rMsg"></div>
  <button class="wide" id="rStart">スタート</button>
  <div class="r-card"><h3>大きな画面に映す<small class="r-h3s">無くてもOK</small></h3>
    <p class="r-note"><span class="w">映したい大画面やパソコンで</span><span class="w">このページを開き、</span><span class="w">「大きな画面に映す」に</span><span class="w">部屋番号 <b id="rCode2"></b> を</span><span class="w">入れます。</span><span class="w">映すだけなので、</span><span class="w">その画面は操作しません。</span></p>
    <p class="r-note" id="rViews"></p></div>
  <p class="r-note"><span class="w">このスマホが部屋の親です。</span><span class="w">遊び終わるまで、</span><span class="w">この画面を</span><span class="w">開いたままにしてください。</span></p>
  <button class="ghost small" id="rClose">部屋を閉じる</button>
</section>
<section class="screen r-screen" id="r-mc">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="color:var(--accent)">司会の画面</b><span id="rMcRoom"></span><button class="ghost small" id="rMcQr">QRを出す</button></div>
  <div class="r-time" id="rMcTime" hidden><span id="rMcTimeLb">残り</span><strong id="rMcSec"></strong><i><u id="rMcBar"></u></i></div>
  <div class="r-card"><div id="rMcStatus" style="font-weight:bold;font-size:18px"></div><p class="r-note" id="rMcGuide"></p><div class="r-acts" id="rMcActs"></div><div class="r-auto" id="rMcCount"></div></div>
  <div class="r-card" id="rMcInfo"></div>
  <div class="r-card"><h3>回答者</h3><div class="r-seats" id="rMcSeats"></div></div>
  <button class="ghost small" id="rMcLobby">ロビーへ戻る（中断）</button>
  <p class="r-note"><span class="w">このスマホが部屋の親です。</span><span class="w">遊び終わるまで、</span><span class="w">この画面を</span><span class="w">開いたままにしてください。</span></p>
</section>
<div class="r-dlg" id="rDlg"><div class="r-dlgbox"><div id="rDlgBody"></div><div class="r-btns" id="rDlgBtns"></div></div></div>
<div class="r-fab" id="rFab"><button id="rFabQr">QR</button><button id="rFabMenu">メニュー</button></div>`;
  while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

  // 作りかけの部屋があれば、押したボタンに関係なくその続きを開く
  const make = (role) => { const s = loadHub(); if (s) R.makeRoom(s.role, s.code); else R.makeRoom(role); };
  $("rRoleMc").addEventListener("click", () => make("mc"));
  $("rRolePlayer").addEventListener("click", () => make("player"));
  $("rJoin").addEventListener("click", () => { const r = $("rJoinNo").value.trim(); if (/^\d{4}$/.test(r)) location.search = `?room=${r}${serverQuery()}`; else $("rHomeMsg").textContent = "部屋番号は4けたの数字です"; });
  $("rView").addEventListener("click", () => { const r = $("rViewNo").value.trim(); if (/^\d{4}$/.test(r)) R.viewStart(r); else $("rHomeMsg").textContent = "部屋番号は4けたの数字です"; });
  $("rStart").addEventListener("click", () => { $("rMsg").textContent = ""; app.start(false); });
  $("rCopy").addEventListener("click", async () => {
    const url = joinUrl(R.code);
    try { await navigator.clipboard.writeText(url); $("rMsg").textContent = "参加用のリンクをコピーしました"; }
    catch (e) { uiDialog(`参加用のリンク<br><input type="text" readonly value="${esc(url)}" style="width:100%;font-size:14px;padding:8px" onclick="this.select()">`, [["閉じる", true]]); }
  });
  $("rClose").addEventListener("click", async () => {
    if (!(await uiConfirm("部屋を閉じて、はじめの画面に戻りますか？\n参加している人の接続も切れます。", "閉じる"))) return;
    sessionStorage.removeItem(app.prefix + "hub"); location.href = baseUrl() + (serverQuery() ? "?" + serverQuery().slice(1) : "");
  });
  $("rMyJoin").addEventListener("click", myJoin);
  ["change", "input"].forEach((ev) => { $("rMySeat").addEventListener(ev, meBtn); $("rMyName").addEventListener(ev, meBtn); });
  $("rMyName").addEventListener("keydown", (e) => { if (e.key === "Enter") myJoin(); });
  $("rMcQr").addEventListener("click", () => R.showQr());
  $("rMcLobby").addEventListener("click", async () => { if (await uiConfirm("ゲームを中断して、ロビーへ戻りますか？", "戻る")) R.run("lobby"); });
  $("rFabQr").addEventListener("click", () => R.showQr());
  $("rFabMenu").addEventListener("click", hubMenu);
  // 参加者のスマホと部屋の親が答えるときだけ、右上に「QR」「メニュー」を出す
  setInterval(() => {
    const act = document.querySelector(".screen.active");
    const on = !!act && act.id === "p-play" && (!R.view || R.mini);
    $("rFab").classList.toggle("show", on);
    $("rFabMenu").style.display = R.local ? "" : "none";
  }, 400);
};

function show(id) { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id)); }
function loadHub() { try { return JSON.parse(sessionStorage.getItem(R.app.prefix + "hub") || "null"); } catch (e) { return null; } }

R.showQr = function (room) {
  const code = room || R.code || (R.app.myRoom ? R.app.myRoom() : "");
  return uiDialog(`<div>部屋番号 <b style="color:var(--accent);font-size:28px;letter-spacing:.1em">${esc(code)}</b></div><div class="r-qr">${qrImg(joinUrl(code), 5)}</div><div class="r-note">参加する人は、このQRコードをスマホのカメラで読みます</div>`, [["閉じる", true]]);
};
async function hubMenu() {
  const items = [["参加用のQRを出す", "qr", "ghost"]];
  if (R.phase !== "lobby") items.push(["ロビーへ戻る（中断）", "lobby", "ghost"]);
  items.push(["閉じる", "", ""]);
  const v = await uiDialog("メニュー（部屋を作った人だけに出ます）", items);
  if (v === "qr") R.showQr();
  else if (v === "lobby") { if (await uiConfirm("ゲームを中断して、ロビーへ戻りますか？", "戻る")) R.run("lobby"); }
}

// 起動：URLに部屋番号があれば参加者、部屋の親のつづきがあればロビーへ、なければはじめの画面
R.boot = function (playerStart) {
  const room = params.get("room");
  if (room && /^\d{4}$/.test(room) && params.get("view") !== "1") { playerStart(room); return; }
  if (room && params.get("view") === "1") { show("r-home"); $("rViewNo").value = room; $("rHomeMsg").textContent = "「映す」を押すと、この画面に映ります"; return; }
  const s = loadHub();
  if (s) { R.makeRoom(s.role, s.code); return; }
  show("r-home");
};

// ---------------------------------------------------------------------
// 部屋の親
// ---------------------------------------------------------------------
R.makeRoom = function (role, code) {
  R.hub = true; R.role = role; R.auto = role === "player";
  R.code = code || String(Math.floor(1000 + Math.random() * 9000));
  try { R.app.audio && R.app.audio(); } catch (e) {}
  keepAwake();
  sessionStorage.setItem(R.app.prefix + "hub", JSON.stringify({ code: R.code, role }));
  $("rCode").textContent = $("rCode2").textContent = $("rMcRoom").textContent = R.code;
  $("rMeBox").style.display = R.local || R.auto ? "" : "none";
  R.app.hubInit(R.code);
  openPeer();
  if (R.auto) localPlayer();
  R.showLobby();
};

function openPeer() {
  $("rMsg").textContent = "部屋を準備しています…";
  $("rQr").innerHTML = qrImg(joinUrl(R.code), 4); // QRは番号だけで作れるので、すぐ出す
  const peer = new Peer(R.app.prefix + R.code, peerOptions());
  R.peer = peer;
  peer.on("open", () => {
    R.tries = 0; $("rMsg").textContent = "";
    $("rQr").innerHTML = qrImg(joinUrl(R.code), 4);
  });
  peer.on("connection", (conn) => {
    conn.on("data", (m) => { if (!R.hubReceive(conn, m)) R.app.hostReceive(conn, m); });
    conn.on("open", () => R.app.onConnOpen && R.app.onConnOpen(conn));
    conn.on("close", () => R.hubDrop(conn));
    conn.on("error", () => R.hubDrop(conn));
  });
  peer.on("disconnected", () => { if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 2000); });
  peer.on("error", (err) => {
    if (err.type === "unavailable-id") {
      // 再読み込みの直後は前の接続が残っていることがある。少し待って同じ番号で取り直し、だめなら番号を変える
      peer.destroy(); R.tries++;
      if (R.tries > 4) { R.tries = 0; R.code = String(Math.floor(1000 + Math.random() * 9000)); sessionStorage.setItem(R.app.prefix + "hub", JSON.stringify({ code: R.code, role: R.role })); $("rCode").textContent = $("rCode2").textContent = $("rMcRoom").textContent = R.code; R.app.hubInit(R.code); }
      $("rMsg").textContent = "部屋番号を取り直しています…";
      setTimeout(openPeer, 3000);
    } else if (["network", "server-error", "socket-error", "socket-closed"].includes(err.type)) {
      $("rMsg").textContent = "通信サーバーにつながりません。電波を確かめてください（自動でつなぎ直します）";
    }
  });
}

// 部屋の親が自分も答えるときは、同じ端末の中で直接やりとりする
function localPlayer() {
  R.local = true;
  const hubSide = { open: true, local: true, send: (m) => setTimeout(() => R.app.playerReceive(clone(m)), 0), close() {} };
  R.localConn = hubSide;
  R.app.localPlayerInit({ open: true, send: (m) => setTimeout(() => { if (!R.hubReceive(hubSide, m)) R.app.hostReceive(hubSide, clone(m)); }, 0) });
  if (R.app.onConnOpen) R.app.onConnOpen(hubSide);
}
function myJoin() {
  const seat = Number($("rMySeat").value), name = $("rMyName").value.trim().slice(0, 10);
  if (!(seat >= 0)) { $("rMsg").textContent = "あなたの番号を選んでください"; return; }
  if (!name) { $("rMsg").textContent = "あなたのなまえを入れてください"; $("rMyName").focus(); return; }
  $("rMsg").textContent = "";
  R.myPending = true; meBtn(); clearTimeout(R.myPendingT);
  R.myPendingT = setTimeout(() => { R.myPending = false; meBtn(); }, 4000);
  R.app.localJoin(seat, name);
}
// 「参加する」ボタンの見た目：入れたら緑の「✅ ○番で参加中」、書き換えたら「この内容に変える」
function meBtn() {
  const b = $("rMyJoin"); if (!b || !R.app) return;
  const seats = R.app.seatList(), ms = R.app.mySeat ? R.app.mySeat() : -1, me = ms >= 0 && seats[ms] && seats[ms].taken ? ms : -1;
  const seat = Number($("rMySeat").value), name = $("rMyName").value.trim().slice(0, 10);
  if (me >= 0) R.myPending = false;
  let cls = "", txt = "参加する", sub = "";
  if (me >= 0 && seat === me && name === seats[me].name) { cls = "joined"; txt = "✅ 参加中"; sub = `${me + 1}番・${seats[me].name}`; }
  else if (R.myPending) { cls = "wait"; txt = "参加しています…"; }
  else if (me >= 0) txt = "この内容に変える";
  if (b.className !== cls) b.className = cls;
  const html = sub ? `${esc(txt)}<small>${esc(sub)}</small>` : esc(txt);
  if (b.dataset.h !== html) { b.dataset.h = html; b.innerHTML = html; }
}

R.hubReceive = function (conn, m) {
  if (!m || typeof m !== "object") return true;
  if (m.t === "view") { conn.isView = true; conn.mini = !!m.mini; R.views.add(conn); conn.send({ t: "init", s: R.app.snapshot() }); R.refresh(); return true; }
  if (conn.isView) return true;
  if (m.t === "act") {
    if (Number(m.key) !== R.actKey) return true;
    const a = R.acts[Number(m.i)];
    if (a && (R.auto ? (a[4] || {}).any : false) && (a[4] || {}).except !== conn.seat) runAct(a);
    return true;
  }
  return false;
};
R.hubDrop = function (conn) {
  if (conn.isView) { R.views.delete(conn); R.refresh(); return; }
  R.app.hostDrop(conn);
};

// 進行を1つ進める。会場の画面にも同じ進行を送り、そちらでも同じ動きを再生する
R.run = function (name, ...args) {
  if (!R.hub) return;
  clearTimeout(R.autoTimer); R.autoAt = 0;
  const s = R.app.snapshot();
  R.app.acts[name](...args);
  for (const c of R.views) if (c.open) c.send({ t: "cmd", name, args, s });
};
// 進行は変わらず、答えなどが増えたとき
R.sync = function () {
  if (!R.hub) return;
  if (R.views.size) { const s = R.app.snapshot(); for (const c of R.views) if (c.open) c.send({ t: "cmd", name: null, args: [], s }); }
  R.refresh();
};

// いま押せるボタン。[表示名, 見た目, 進行の名前, [引数], { auto: 自動で進むまでのミリ秒, any: 司会なしのとき誰でも押せる, except: 押せない番号 }]
R.setActions = function (list, phase) {
  if (R.view) return;
  R.acts = list || []; R.actKey++; R.phase = phase || R.phase;
  clearTimeout(R.autoTimer); R.autoAt = 0;
  if (R.auto) {
    const a = R.acts.find((x) => (x[4] || {}).auto);
    if (a) {
      const k = R.actKey, ms = a[4].auto;
      R.autoAt = Date.now() + ms;
      R.autoTimer = setTimeout(() => { if (k === R.actKey) runAct(a); }, ms);
    }
  }
  R.refresh();
};
function runAct(a) { R.actKey++; R.run(a[2], ...(a[3] || [])); }

// 参加者のスマホへ送る、押せるボタンと自動で進むまでの残り
R.stateExtra = function (seat) {
  const acts = R.auto ? R.acts.map((a, i) => ({ label: a[0], cls: a[1], i, o: a[4] || {} })).filter((a) => a.o.any && a.o.except !== seat).map(({ label, cls, i }) => ({ label, cls, i })) : [];
  return { acts, actKey: R.actKey, autoMs: R.autoAt ? Math.max(0, R.autoAt - Date.now()) : 0, auto: R.auto };
};
// 参加者のスマホ：ボタンと残り秒を出す
R.actsHtml = function (s) {
  if (!s.auto) return "";
  return `${s.autoMs ? `<div class="r-auto" id="rAuto"></div>` : ""}${s.acts && s.acts.length ? `<div class="r-acts">${s.acts.map((a) => `<button class="${esc(a.cls)}" data-i="${a.i}">${esc(a.label)}</button>`).join("")}</div>` : ""}`;
};
let autoTick = null;
R.bindActs = function (s, sendFn) {
  document.querySelectorAll(".r-acts button[data-i]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".r-acts button[data-i]").forEach((x) => { x.disabled = true; });
    sendFn({ t: "act", key: s.actKey, i: Number(b.dataset.i) });
  }));
  clearInterval(autoTick);
  if (s.autoMs) {
    const end = Date.now() + s.autoMs;
    const tick = () => { const el = $("rAuto"); if (!el) { clearInterval(autoTick); return; } const sec = Math.max(0, Math.ceil((end - Date.now()) / 1000)); el.textContent = `あと${sec}秒で自動で進みます${s.acts && s.acts.length ? "。待たずに進むなら下のボタン" : ""}`; };
    tick(); autoTick = setInterval(tick, 250);
  }
};

// 画面の切りかえ（会場の画面・司会・自分も答える部屋の親で、出す画面がちがう）
R.showLobby = function () {
  if (R.mini) return;
  R.phase = "lobby";
  if (R.view) { show("host-lobby"); R.app.displayLobby(); return; }
  if (R.hub) { show("r-lobby"); R.renderLobby(); }
};
R.showGame = function (screenId) {
  if (R.mini) return;
  if (R.view) { show(screenId || "host-game"); return; }
  if (R.hub && R.role === "mc") { show("r-mc"); R.renderMc(); }
};
R.refresh = function () {
  if (!R.hub) return;
  if (R.phase === "lobby") R.renderLobby(); else if (R.role === "mc") R.renderMc();
};

R.renderLobby = function () {
  if (!R.hub || !$("r-lobby")) return;
  const seats = R.app.seatList();
  const n = seats.filter((s) => s.taken).length;
  $("rSeatsTitle").textContent = `回答者（${n} / ${seats.length}人）`;
  $("rSeats").innerHTML = seats.map((s, i) => `<div><b>${i + 1}</b><span class="${s.taken ? "" : "off"}">${s.taken ? esc(s.name) : s.name ? "（切断）" + esc(s.name) : "あき"}</span><span class="r-note">${esc(R.app.seatHint(i))}</span></div>`).join("");
  $("rViews").textContent = R.venueCount() ? `✅ 会場の画面が${R.venueCount()}台つながっています。` : "会場の画面は、まだつながっていません。";
  if (R.auto) {
    const ms = R.app.mySeat ? R.app.mySeat() : -1, me = ms >= 0 && seats[ms] && seats[ms].taken ? ms : -1;
    const sel = $("rMySeat"), cur = sel.value;
    sel.innerHTML = `<option value="-1">▼ 番号を選ぶ</option>` + seats.map((s, i) => `<option value="${i}" ${s.taken && i !== me ? "disabled" : ""}>${i + 1}番（${esc(R.app.seatHint(i))}）${s.taken && i !== me ? "：" + esc(s.name) : ""}</option>`).join("");
    sel.value = me >= 0 && cur === "-1" ? String(me) : cur || "-1";
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) sel.value = "-1";
    $("rMe").textContent = ""; meBtn();
  }
  if (R.app.lobbyExtra) R.app.lobbyExtra();
};
R.lobbyMsg = (t) => { $("rMsg").textContent = t; };

R.renderMc = function () {
  if (!(R.hub && R.role === "mc")) return;
  $("rMcStatus").textContent = R.app.phaseText();
  $("rMcGuide").textContent = R.app.guide();
  $("rMcActs").innerHTML = "";
  R.acts.forEach((a) => { const b = document.createElement("button"); b.textContent = a[0]; if (a[1]) b.className = a[1]; b.addEventListener("click", () => { if (R.acts.includes(a)) runAct(a); }); $("rMcActs").appendChild(b); });
  $("rMcInfo").innerHTML = R.app.mcInfo();
  const seats = R.app.seatList();
  $("r-mc").classList.toggle("seats-first", !!R.app.seatsFirst);
  mcTime(); if (!R.mcTimer) R.mcTimer = setInterval(mcTime, 200);
  $("rMcSeats").innerHTML = seats.map((s, i) => `<div class="${R.app.seatMark ? R.app.seatMark(i) : ""}"><b>${i + 1}</b><span class="${s.taken ? "" : "off"}">${s.taken ? esc(s.name) : s.name ? "（切断）" + esc(s.name) : "あき"}</span><span class="r-note">${esc(R.app.seatState ? R.app.seatState(i) : "")}</span></div>`).join("");
  $("rMcLobby").style.display = R.phase === "lobby" ? "none" : "";
};

// 司会の画面の残り時間。アプリの timeLeft() が { ms, total, paused } を返す間だけ出す
function mcTime() {
  const box = $("rMcTime"), t = R.app.timeLeft ? R.app.timeLeft() : null;
  box.hidden = !t;
  if (!t) return;
  const sec = Math.max(0, Math.ceil(t.ms / 1000));
  $("rMcTimeLb").textContent = t.paused ? "停止中" : "残り";
  $("rMcSec").textContent = sec;
  $("rMcBar").style.width = Math.max(0, Math.min(100, (t.ms / t.total) * 100)) + "%";
  box.classList.toggle("hurry", sec <= 5);
}

// ---------------------------------------------------------------------
// 会場の画面（映すだけ）
// ---------------------------------------------------------------------
const V = { peer: null, conn: null, room: "" };
R.viewStart = function (room) {
  R.view = true; R.code = room; V.room = room;
  try { R.app.audio && R.app.audio(); } catch (e) {}
  keepAwake();
  if (!isTouchDevice()) try { const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen; if (req) { const p = req.call(el); if (p && p.catch) p.catch(() => {}); } } catch (e) {}
  else fullBtn();
  R.app.viewPrepare(room);
  show("host-lobby");
  R.app.viewMsg("部屋につないでいます…");
  V.peer = new Peer(undefined, peerOptions());
  V.peer.on("open", viewConnect);
  V.peer.on("error", (err) => { if (err.type === "peer-unavailable") { R.app.viewMsg(`部屋 ${room} が見つかりません。部屋を作ったスマホが開いているか確かめてください（自動でもう一度ためします）`); setTimeout(viewConnect, 4000); } });
  V.peer.on("disconnected", () => { if (!V.peer.destroyed) setTimeout(() => { try { V.peer.reconnect(); } catch (e) {} }, 2000); });
};
function viewConnect() {
  if (V.conn && V.conn.open) return;
  const conn = V.peer.connect(R.app.prefix + V.room, { reliable: true }); V.conn = conn;
  conn.on("open", () => { R.app.viewMsg(""); conn.send({ t: "view" }); });
  conn.on("data", (m) => {
    if (!m || typeof m !== "object") return;
    if (m.t === "init") { R.app.apply(m.s); R.app.viewInit(m.s); }
    else if (m.t === "cmd") { R.app.apply(m.s); if (m.name) R.app.acts[m.name](...(m.args || [])); else if (R.app.onSync) R.app.onSync(); }
  });
  conn.on("close", () => { if (V.conn !== conn) return; R.app.viewMsg("部屋との接続が切れました。つなぎ直しています…"); setTimeout(viewConnect, 2000); });
  setTimeout(() => { if (V.conn === conn && !conn.open) { try { conn.close(); } catch (e) {} V.conn = null; viewConnect(); } }, 8000);
}

// ---------------------------------------------------------------------
// 答える人のスマホにも、会場の画面と同じ場面を上に小さく映す（R.app.miniScene のアプリだけ。2026/12/06）
// 会場の画面と同じ進行を受け取って再生する。音は鳴らさない（R.mute）。答える操作は今までどおり下の画面で
// ---------------------------------------------------------------------
const M = { conn: null };
R.miniStart = function (peer, room) {
  if (!R.app.miniScene || R.hub || R.mini) return;
  R.view = true; R.mini = true;
  if (R.app.miniPrepare) R.app.miniPrepare(room);
  const connect = () => {
    if (M.conn && M.conn.open) return;
    const conn = peer.connect(R.app.prefix + room, { reliable: true }); M.conn = conn;
    conn.on("open", () => conn.send({ t: "view", mini: true }));
    conn.on("data", (m) => {
      if (!m || typeof m !== "object") return;
      try {
        if (m.t === "init") { R.app.apply(m.s); R.app.viewInit(m.s); }
        else if (m.t === "cmd") { R.app.apply(m.s); if (m.name) R.app.acts[m.name](...(m.args || [])); else if (R.app.onSync) R.app.onSync(); }
      } catch (e) { console.warn(e); }
    });
    conn.on("close", () => { if (M.conn === conn) setTimeout(connect, 3000); });
    setTimeout(() => { if (M.conn === conn && !conn.open) { try { conn.close(); } catch (e) {} M.conn = null; connect(); } }, 8000);
  };
  connect();
};
})();
