// =====================================================================
// 1台のスマホを何人かで回して使う（6本で共通。直すときは6つとも同じにする。2026-12-28）
// 1台の中に「答える人」を何人も持ち、画面に出す人（P の中身）を入れかえる。
// 2人目からの通信は { t: "sub", k: 何人目, m: 本文 } で包む。部屋の親はこれを別のスマホと同じに扱うので、
// 席・判定・採点は本体のまま動く。index.html の起動の直前で shareInit() を呼ぶ。
// =====================================================================
let shareReady = false;
function shareInit(app) {
  if (shareReady) return; shareReady = true;
  const QUIZ = app === "quiz-gassen", TURN = { "relay-bakudan": "turn", "kanji-furigana": "ans", "kanji-tegaki": "ans" }[app]; // 1人ずつ順番に答える3本
  const MAX = QUIZ ? 10 : 5, KEEP = 3 * 3600e3, SAVE = `share-${ID_PREFIX}`, NAMES = `share-names-${typeof SCHOOL === "undefined" ? "" : SCHOOL.id}`, SOLO = `share-solo-${ID_PREFIX}`;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const no = (p) => (QUIZ ? "" : `${p.seat + 1}番 `);

  // ---------- 部屋の親：1本のつながりを、人数分に分けて受け取る ----------
  const hostIn = hostReceive, hostOut = hostDrop;
  const hintTime = () => {
    const sel = $(QUIZ ? "optLimit" : "optTime"); if (!sel) return;
    let el = $("shHint");
    if (!el) { el = document.createElement("p"); el.id = "shHint"; el.className = QUIZ ? "note" : "r-note"; el.innerHTML = '<span class="w">1台を回して使う人がいます。</span><span class="w">時間は長めがおすすめです。</span>'; sel.parentElement.after(el); }
    const conns = QUIZ ? [...H.conns.values()] : H.seats.map((s) => s.conn);
    el.hidden = !conns.some((c) => c && c.sub);
  };
  const leave = (conn) => {
    if (H.phase !== "lobby") return;
    if (QUIZ) {
      const cid = conn.cid; if (!cid || H.conns.get(cid) !== conn || playing()) return;
      H.conns.delete(cid); delete H.members[cid]; conn.cid = ""; save(); refreshHost(); return;
    }
    const s = H.seats[conn.seat]; if (!s || s.conn !== conn) return;
    s.name = ""; s.cid = ""; hostOut(conn); conn.seat = undefined;
  };
  hostReceive = function (conn, m) {
    if (m && m.t === "sub") {
      const k = Number(m.k); if (!(k >= 1 && k < MAX) || conn.isView) return;
      const line = conn, subs = line.subs || (line.subs = {}); // line＝本物のつながり
      const v = subs[k] || (subs[k] = { sub: k, local: line.local, dead: false, get open() { return !this.dead && line.open; }, send(x) { if (line.open) line.send({ t: "sub", k, m: x }); }, close() { this.dead = true; } });
      v.dead = false; m = m.m; conn = v;
      if (!m || typeof m !== "object" || m.t === "view" || m.t === "sub") return;
      if (!QUIZ && Room.hubReceive(v, m)) return;
    }
    if (m && m.t === "leave") leave(conn); else hostIn(conn, m);
    hintTime();
  };
  hostDrop = function (conn) {
    hostOut(conn);
    for (const v of Object.values(conn.subs || {})) { v.dead = true; hostOut(v); }
    hintTime();
  };

  // ---------- 答える側 ----------
  const SHARED = new Set(["peer", "conn", "room", "timer", "ro", "seats", "fails", "n", "local"]); // 端末で1つのもの。ほかは人ごとに持つ
  const EMPTY = () => ({ seat: -1, team: -1, state: null, pending: null, lastKey: "", lastWrongN: 0, lastOutcomeKey: "", pad: [], lastBox: 0, joined: false, changing: false, joinT: null });
  let lastSeats = null, baseCid = "", people = [], cur = null, editing = false, solo = false, wantSolo = false, typed = false, qKey = "", evalT = null, moveT = null;
  const isLocal = () => (QUIZ ? P.local : Room.local);
  const isIn = (p) => (QUIZ ? !!(p === cur ? P.joined || P.state : p.joined || p.state) : p.at > 0);
  const inList = () => people.filter(isIn).sort((a, b) => (QUIZ ? a.k - b.k : a.seat - b.seat));
  const nameBox = () => $(isLocal() ? (QUIZ ? "hName" : "rMyName") : "pName");
  const cidOf = (k) => (k ? `${baseCid}-${k}` : baseCid);
  const newPerson = (k) => ({ k, cid: cidOf(k), name: "", seat: -1, team: -1, at: 0, state: null, own: Object.assign(EMPTY(), { cid: cidOf(k) }) });
  const sync = () => { if (cur) { cur.state = P.state; cur.team = P.team; } };
  const persist = () => {
    sync(); const list = inList();
    write(SAVE, { room: P.room, at: Date.now(), people: list.map(({ k, name, seat, team }) => ({ k, name, seat, team })) });
    const names = read(NAMES) || []; list.forEach((p, i) => { names[i] = p.name; }); write(NAMES, names);
  };

  // 送る：だれの分かを付ける
  function route(m) {
    const p = (m.cid && people.find((x) => x.cid === m.cid)) || cur;
    if (!p) return m;
    if (m.t === "join") {
      p.name = m.name; if (QUIZ) { p.team = m.team; p.joined = true; p.again = false; } else p.seat = m.seat;
      if (p === cur) editing = false;
      if (QUIZ) people.filter((x) => x.again && x !== p).forEach((x) => { x.again = false; setTimeout(() => rejoin(x, m.team), 0); });
    }
    return p.k ? { t: "sub", k: p.k, m } : m;
  }
  function rejoin(p, team) {
    if (!P.conn || !P.conn.open) return;
    if (QUIZ) { P.conn.send({ t: "join", cid: p.cid, team: team ?? p.team, name: p.name }); if (p !== cur && p.own.pending) rawSend(p, p.own.pending); }
    else if (p.seat >= 0) P.conn.send({ t: "join", seat: p.seat, name: p.name, cid: p.cid });
  }
  const rawSend = (p, m) => { const c = P.conn; if (c && c.open) (c.raw || c.send)(p.k ? { t: "sub", k: p.k, m } : m); };
  const connect = Peer.prototype.connect;
  Peer.prototype.connect = function (...a) {
    const c = connect.apply(this, a), raw = c.send.bind(c);
    c.raw = raw;
    c.send = (m) => { if (m && m.t === "view") c.isView = true; return raw(c.isView ? m : route(m)); };
    // つなぎ直したとき、画面に出ていない人も席に戻す
    c.on("open", () => setTimeout(() => { if (!c.isView && P.conn === c) people.filter((p) => p !== cur && isIn(p)).forEach((p) => rejoin(p)); }, 0));
    return c;
  };

  // 画面に出す人を入れかえる
  function swap(p) {
    if (cur === p) return;
    if (cur) { for (const k of Object.keys(P)) if (!SHARED.has(k)) cur.own[k] = P[k]; cur.state = P.state; cur.team = P.team; }
    cur = p; Object.assign(P, EMPTY(), p.own, { state: p.state, seat: p.seat, team: p.team, cid: p.cid });
    if (QUIZ) { P.lastKey = ""; P.joined = !!(p.joined || p.state); }
    nameBox().value = p.name;
  }
  // 受け取ってから時間がたった画面は、残り時間を引いて出す
  function fresh(p) {
    const s = p.state; if (!s) return null;
    const gone = Date.now() - p.at, t = Object.assign({}, s);
    if (t.remainMs && !t.paused) t.remainMs = Math.max(0, t.remainMs - gone);
    if (t.autoMs) t.autoMs = Math.max(1, t.autoMs - gone);
    p.at = Date.now(); return t;
  }
  function front(p) {
    if (cur === p) return;
    swap(p); $("pBody").innerHTML = "";
    const s = fresh(p); if (s) playerIn(s);
    draw();
    if (app === "gomoji-bakudan") placeMiniBoxes(); // 入力の窓の高さが同じだと、回答台の位置が測り直されない
  }

  const playerIn = playerReceive;
  playerReceive = function (m) {
    if (!m || typeof m !== "object") return;
    let k = 0; if (m.t === "sub") { k = m.k; m = m.m; if (!m) return; }
    const p = people.find((x) => x.k === k);
    if (m.t === "lobby") { lastSeats = m.seats || null; playerIn(m); draw(); return; }
    if (!p) return;
    if (m.t === "state") {
      const first = !p.at;
      Object.assign(p, { state: m, at: Date.now(), name: m.name, joined: true }); p[QUIZ ? "team" : "seat"] = QUIZ ? m.team : m.seat;
      clearTimeout(p.own.joinT);
      if (first) { persist(); if (solo && m.phase === "lobby" && p === cur) setTimeout(() => { if (cur === p && !card.hidden) add(); }, 0); } // 1台で遊ぶとき：続けて次の人を登録できるようにする
      if (m.phase !== "lobby") {
        editing = false;
        if (!cur.at) { const d = cur; swap(p); people = people.filter((x) => x !== d || isIn(x)); } // 足している途中で始まったら、やめて遊ぶ
      }
      if (p === cur) { if (editing) P.state = m; else playerIn(m); }
      else if (p.own.pending && (m.phase !== "question" || m.qi !== p.own.pending.qi || m.my !== null)) p.own.pending = null;
      persistSoon(); turnTo(m);
      clearTimeout(evalT); evalT = setTimeout(evaluate, 60);
      draw(); return;
    }
    if (m.t === "repick") {
      p.team = -1; p.state = null; p.joined = false; p.again = true;
      const t = people.find((x) => x !== p && isIn(x) && !x.again && x.team >= 0 && x.team < m.n);
      if (t) { p.again = false; rejoin(p, t.team); return; }
      if (p === cur) playerIn(m);
      draw(); return;
    }
    if (p === cur) { playerIn(m); if (m.t === "taken" && p.state) P.seat = p.seat = p.state.seat; }
    draw();
  };
  let perT = null; const persistSoon = () => { clearTimeout(perT); perT = setTimeout(persist, 300); };

  // 順番に答える3本：番の人へ自動で切りかえて、名前を大きく出す
  function turnTo(m) {
    if (!TURN || !m.owner || !["ready", "launch", "intro", "answering", "miss"].includes(m.phase)) return;
    const seat = m.owner[m[TURN]], list = inList(); if (list.length < 2) return;
    const p = list.find((x) => x.seat === seat); if (!p) return;
    const key = `${m.qNo}-${m[TURN]}-${seat}`;
    front(p);
    if (qKey !== key && (m.phase === "answering" || m.phase === "miss")) { const same = qKey.split("-")[2] === String(seat) && !TURN_NEW(key); qKey = key; if (!same) banner(p); }
  }
  // 同じ人が続けて答えるときは、名前を出し直さない
  const TURN_NEW = (key) => app === "relay-bakudan" && qKey.split("-")[0] !== key.split("-")[0];
  function banner(p) {
    const b = $("shBan"); b.innerHTML = `${esc(no(p))}${esc(p.name)}<small>さんの番</small>`;
    b.className = ""; void b.offsetWidth; b.className = "on";
  }

  // みんなが答える3本：1人答えるたびに、次の人へわたす画面を出す
  const doneOf = (s) => (!s ? true : QUIZ ? s.my !== null && s.my !== undefined : app === "torokko" ? s.myVote !== null : !(s.mine || []).some(([, c]) => !c));
  const asking = (s) => s && s.phase === (QUIZ ? "question" : "answering");
  function evaluate() {
    const list = inList();
    if (QUIZ) revealAll(list);
    if (TURN || list.length < 2) return;
    const s = cur.state || P.state;
    if (!asking(s)) { qKey = ""; clearTimeout(moveT); gate(null); return; }
    const key = String(QUIZ ? s.qi : s.qNo || s.stage), next = list.find((p) => asking(p.state) && !doneOf(p.state));
    if (qKey !== key) { qKey = key; list.forEach((p) => { p.was = doneOf(p.state); }); if (next) { front(next); gate(next); } return; }
    if (!cur.was && doneOf(cur.state)) {
      cur.was = true; clearTimeout(moveT);
      if (next) moveT = setTimeout(() => { const n = inList().find((p) => asking(p.state) && !doneOf(p.state)); if (n && asking(cur.state)) { front(n); gate(n); } }, 600);
    }
  }
  let gateT = null;
  function gate(p) {
    const g = $("shGate"); clearInterval(gateT);
    if (!p) { g.className = ""; return; }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $("shGateName").textContent = no(p) + p.name; g.className = "on";
    const end = Date.now() + ((p.state && p.state.remainMs) || 0) - (Date.now() - p.at);
    const tick = () => { $("shGateSec").textContent = Math.max(0, Math.ceil((end - Date.now()) / 1000)); };
    tick(); gateT = setInterval(tick, 200);
  }
  // クイズ合戦の正解発表：この端末の全員の⭕❌を並べる
  function revealAll(list) {
    if (list.length < 2 || !P.state || P.state.phase !== "reveal") return;
    const el = document.querySelector("#pBody .presult"); if (!el) return;
    el.className = "presult shres"; el.removeAttribute("style");
    el.innerHTML = list.map((p) => { const s = p.state || {}; return `<div><span>${esc(p.name)}</span><b>${s.phase !== "reveal" ? "" : s.myOk ? "⭕" : s.answered ? "❌" : "無回答"}</b></div>`; }).join("");
  }

  // ---------- 画面 ----------
  const css = document.createElement("style");
  css.textContent = `
#shBar { display: none; }
body.sh-many :is(.myseat:not(#shBar), #pNameShow, #btnChangeTeam) { display: none !important; }
body.sh-on #shBar { display: flex; align-items: center; gap: 4px; max-width: calc(100vw - 88px); box-sizing: border-box; font-size: 15px !important; padding: 4px 5px !important; }
body.sh-on.sh-local #shBar { max-width: calc(100vw - 122px); }
body.sh-on.sh-local #rFabQr { display: none; } /* QRはメニューの中からも出せる。名札の場所を空ける */
#shBar button { all: unset; box-sizing: border-box; flex: none; min-width: 32px; height: 34px; padding: 0 5px; border-radius: 99px; text-align: center; font: 800 15px/34px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; color: #fff; background: rgba(255,255,255,.2); white-space: nowrap; cursor: pointer; }
#shBar button.now { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; background: #ffd23f; color: #2a1d00; padding: 0 10px; }
#shBar button.done:not(.now) { background: #1f9d57; }
#p-play > #shBar.shflow, body.sh-on #shBar.shflow { max-width: 100%; flex-wrap: wrap; justify-content: center; }
.shcard { width: 100%; max-width: 440px; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: rgba(6,12,36,.86); border: 2px solid rgba(255,255,255,.2); color: #fff; font-family: "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; font-weight: 800; }
#rMeBox .shcard, #hMeBox .shcard { background: rgba(255,255,255,.07); max-width: none; }
.shcard[hidden] { display: none; }
.shcard > b { font-size: 15px; font-weight: 800; }
.shcard .row1 { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 6px 0 12px; border-radius: 12px; background: rgba(255,255,255,.1); }
.shcard .row1.now { box-shadow: inset 0 0 0 2px #ffd23f; }
.shcard .row1 span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 17px; }
.shcard button, #shJoin button { all: unset; box-sizing: border-box; text-align: center; white-space: nowrap; cursor: pointer; font: 800 15px/1.2 "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; }
body .r-screen .shcard .row1 button, .shcard .row1 button { flex: none; width: auto !important; padding: 7px 14px !important; border-radius: 99px !important; font-size: 14px !important; background: rgba(255,255,255,.18) !important; color: #fff !important; box-shadow: none !important; text-shadow: none; }
body .r-screen .shcard .add, .shcard .add { width: 100% !important; padding: 12px !important; border-radius: 99px !important; font-size: 16px !important; background: transparent !important; color: #ffe27a !important; box-shadow: inset 0 0 0 2px #ffd23f !important; text-shadow: none; }
#shJoin { display: flex; gap: 12px; justify-content: center; }
#shJoin:empty { display: none; }
#shJoin button { padding: 10px 22px; border-radius: 99px; color: #fff; background: rgba(255,255,255,.18); border: 2px solid rgba(255,255,255,.4); }
#shGate { display: none; position: fixed; inset: 0; z-index: 40; background: radial-gradient(#22348c, #070b24); color: #fff; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center; font-family: "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif; font-weight: 800; }
#shGate.on { display: flex; }
#shGate p { margin: 0; font-size: 19px; }
#shGateName { font: 400 40px/1.3 "Dela Gothic One", "Hiragino Sans", sans-serif; color: #ffd23f; max-width: 100%; overflow-wrap: anywhere; }
#shGateSec { font: 400 34px/1 "Dela Gothic One", sans-serif; }
#shGate button { all: unset; box-sizing: border-box; cursor: pointer; margin-top: 8px; width: min(300px, 80vw); padding: 18px; border-radius: 99px; font: 400 26px/1.2 "Dela Gothic One", "Hiragino Sans", sans-serif; color: #2a1d00; background: linear-gradient(#fff6b8, #ffd23f 45%, #f0a500); box-shadow: inset 0 2px 0 rgba(255,255,255,.8), 0 4px 0 #8a5a00; text-align: center; }
#shBan { position: fixed; left: 50%; top: calc(6px + env(safe-area-inset-top)); z-index: 60; pointer-events: none; opacity: 0; transform: translateX(-50%); width: max-content; max-width: 96vw; box-sizing: border-box; padding: 5px 20px; border-radius: 99px; background: #ffd23f; color: #2a1d00; font: 400 24px/1.4 "Dela Gothic One", "Hiragino Sans", sans-serif; text-align: center; white-space: nowrap; box-shadow: 0 0 0 4px #8a5a00, 0 8px 20px rgba(0,0,0,.5); }
#shBan small { font: 800 15px/1.4 "M PLUS Rounded 1c", sans-serif; margin-left: 5px; }
#shBan.on { animation: shBan 2s ease-out; }
@keyframes shBan { 0% { opacity: 0; scale: .7; } 12% { opacity: 1; scale: 1.06; } 20%, 80% { opacity: 1; scale: 1; } 100% { opacity: 0; } }
body.sh-solo #r-lobby .r-card:is(:has(#rCode), :has(#rSeatsTitle)), body.sh-solo #h-lobby .card2:is(:has(#hCode), :has(#hMemTitle)), body.sh-solo #shHint { display: none; }
body .r-screen button#rRoleSolo, .phone #btnRoleSolo { background: linear-gradient(135deg, #2fc46b, #0b7a45) !important; box-shadow: inset 0 2px 0 rgba(255,255,255,.45), 0 4px 0 #064d2b, 0 8px 16px rgba(0,0,0,.35) !important; }
body .r-screen button#rRoleSolo::before, .phone #btnRoleSolo::before { content: "📱"; }
.shres { display: flex; flex-direction: column; gap: 6px; width: 100%; max-width: 320px; font-size: 22px !important; }
.shres div { display: flex; justify-content: space-between; gap: 12px; } .shres span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .shres b { flex: none; }
`;
  document.head.append(css);
  const el = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; };
  const bar = el(`<div id="shBar" class="${QUIZ ? "shflow" : "myseat"}"></div>`), card = el('<div class="shcard" id="shCard" hidden></div>'), joinRow = el('<div id="shJoin"></div>');
  document.body.append(el('<div id="shGate"><p>つぎの人にわたしてください</p><div id="shGateName"></div><div><span id="shGateSec"></span> 秒</div><button id="shGo">答える</button></div>'), el('<div id="shBan"></div>'));
  $("pBody").before(bar); $("pBody").after(card); $("p-join").append(joinRow);
  $("shGo").addEventListener("click", () => gate(null));

  const setHtml = (e, h) => { if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } };
  function draw() {
    if (!cur) return;
    sync();
    const list = inList(), s = P.state, lobby = isLocal() ? (QUIZ ? H.phase === "lobby" : Room.phase === "lobby") : !!s && s.phase === "lobby";
    document.body.classList.toggle("sh-on", list.length > 1 && !lobby);
    document.body.classList.toggle("sh-many", list.length > 1);
    document.body.classList.toggle("sh-local", isLocal());
    setHtml(bar, list.map((p) => { const d = asking(p.state) && !TURN && doneOf(p.state); return `<button data-k="${p.k}" class="${p === cur ? "now" : ""} ${d ? "done" : ""}">${QUIZ ? esc(p.name) : p === cur ? p.seat + 1 + " " + esc(p.name) : d ? "" : p.seat + 1}${d && (QUIZ || p !== cur) ? (QUIZ ? " ✔" : "✔") : ""}</button>`; }).join(""));
    // ロビー：この端末で答える人の一覧。1人目が入ってから出す
    if (isLocal()) { const box = $(QUIZ ? "hMeBox" : "rMeBox"); if (card.parentElement !== box) box.append(card); }
    card.hidden = !lobby || !list.length || (QUIZ && playing());
    setHtml(card, `<b>${solo ? `遊ぶ人（${list.length}人）` : "このスマホで答える人"}</b>${list.map((p) => `<div class="row1 ${isLocal() && p === cur ? "now" : ""}"><span>${esc(no(p))}${esc(p.name)}</span>${isLocal() && p === cur ? (list.length > 1 ? `<button data-x="${p.k}">外す</button>` : "") : `<button data-k="${p.k}">直す</button>`}</div>`).join("")}${list.length < MAX && isIn(cur) ? `<button class="add">＋ もう1人足す</button>` : ""}`);
    setHtml(joinRow, isLocal() || !list.length || (cur.at && !editing) ? "" : `<button class="back">やめる</button>${editing && list.length > 1 ? `<button data-x="${cur.k}">外す</button>` : ""}`);
  }
  function openForm(msg) {
    if (isLocal()) {
      if (QUIZ) { $("hTeam").value = String(P.team); renderHubLobby(); } else { $("rMySeat").value = String(P.seat >= 0 ? P.seat : solo ? H.seats.findIndex((x) => !x.conn) : -1); Room.renderLobby(); }
    } else {
      if (QUIZ) renderJoin(); else renderPSeats(lastSeats || P.seats || null);
      show("p-join"); $("pJoinMsg").textContent = msg;
    }
    draw();
    if (!cur.name) nameBox().focus();
  }
  function add() {
    if (inList().length >= MAX) return;
    let k = 0; while (people.some((p) => p.k === k)) k++;
    const p = newPerson(k), names = read(NAMES) || [], n = inList().length, used = people.map((x) => x.name);
    if (names[n] && !used.includes(names[n])) p.name = names[n];
    if (QUIZ) p.team = P.team;
    people.push(p); swap(p); typed = false;
    openForm(QUIZ ? `${n + 1}人目のなまえを入れてください` : `${n + 1}人目のなまえを入れて、番号をえらんでください`);
  }
  function back() { // 足すのをやめる・直すのをやめる
    editing = false; if (QUIZ) P.changing = false;
    if (!isIn(cur) || !cur.at) { const d = cur; const to = inList().find((p) => p !== d); if (!to) return; swap(to); people = people.filter((p) => p !== d); }
    const s = fresh(cur); if (s) playerIn(s);
    if (isLocal()) openForm(""); else draw();
  }
  function edit(k) {
    const p = people.find((x) => x.k === k); if (!p) return;
    const d = cur; if (d !== p) { swap(p); if (!d.at) people = people.filter((x) => x !== d); }
    if (!isLocal()) { editing = true; if (QUIZ) P.changing = true; }
    openForm("なまえや番号を直せます".replace("番号", QUIZ ? "チーム" : "番号"));
  }
  function remove(k) {
    const p = people.find((x) => x.k === k), rest = inList().filter((x) => x !== p); if (!p || !rest.length) return;
    rawSend(p, { t: "leave" });
    if (cur === p) swap(rest[0]);
    people = people.filter((x) => x !== p); persist(); back();
  }
  const act = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.x !== undefined) remove(Number(b.dataset.x));
    else if (b.classList.contains("add")) add();
    else if (b.classList.contains("back")) back();
    else if (b.dataset.k !== undefined) edit(Number(b.dataset.k));
  };
  card.addEventListener("click", act); joinRow.addEventListener("click", act);
  bar.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { clearTimeout(moveT); front(people.find((p) => p.k === Number(b.dataset.k))); } });
  if (QUIZ) document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#btnStart") && cur && !isIn(cur) && inList().length && !typed) back(); }, true);

  // 始まり：前に入った部屋なら、同じ人たちで戻る。新しい部屋なら、前のなまえだけ入れておく
  function begin() {
    baseCid = P.cid;
    if (wantSolo) { wantSolo = false; write(SOLO, P.room); }
    solo = !QUIZ && isLocal() && read(SOLO) === P.room;
    document.body.classList.toggle("sh-solo", solo);
    const s = read(SAVE), ok = s && s.room === P.room && Date.now() - s.at < KEEP && Array.isArray(s.people) && s.people.length;
    people = ok ? s.people.map((x) => { const p = newPerson(x.k); return Object.assign(p, { name: x.name, seat: x.seat, team: x.team ?? -1, joined: true, at: 1 }); }) : [newPerson(0)];
    cur = people[0];
    if (ok) {
      Object.assign(P, { cid: cur.cid, seat: cur.seat, team: cur.team, joined: true }); nameBox().value = cur.name;
      if (isLocal()) people.forEach((p) => rejoin(p));
      else if (QUIZ) renderJoin(); else renderPSeats(null);
    } else {
      const n = (read(NAMES) || [])[0]; if (n) nameBox().value = n;
      cur.name = nameBox().value; if (QUIZ) cur.team = P.team;
      if (!QUIZ && P.seat >= 0) cur.seat = P.seat;
    }
    if (solo) soloLobby(!ok);
    draw();
  }
  // 「1台でみんなで遊ぶ」：入口のボタンと、なまえを続けて登録するロビー
  function soloLobby(fresh) {
    $(QUIZ ? "hMeBox" : "rMeBox").querySelector("h3").textContent = "遊ぶ人を登録";
    if (!fresh) return;
    const t = { "gomoji-bakudan": "90", "relay-bakudan": "60", torokko: "60", "quiz-gassen": "90" }[app], sel = $(QUIZ ? "optLimit" : "optTime"); // 回す分だけ長くしておく
    if (t && sel) { sel.value = t; if (QUIZ) H.limit = Number(t); }
    if (QUIZ && P.team < 0) P.team = 0;
    setTimeout(() => { if (cur && !cur.at) openForm(""); }, 0);
  }
  document.addEventListener("DOMContentLoaded", () => {
    const player = $(QUIZ ? "btnRolePlayer" : "rRolePlayer"), join = $(QUIZ ? "btnHubJoin" : "rMyJoin"), go = $(QUIZ ? "btnStart" : "rStart");
    if (QUIZ || !player || !join || !go) return; // クイズ合戦はチームで競うので、1台では遊びにくい（2026-12-28 Ryotaさん）
    const b = document.createElement("button"); b.id = QUIZ ? "btnRoleSolo" : "rRoleSolo"; b.className = player.className;
    b.innerHTML = '1台でみんなで遊ぶ<small><span class="w">なまえを人数分登録して、</span><span class="w">1台を順番に</span><span class="w">回します。</span></small>';
    player.after(b);
    b.addEventListener("click", () => { wantSolo = true; player.click(); });
    for (const id of QUIZ ? ["btnRoleMc", "btnRolePlayer"] : ["rRoleMc", "rRolePlayer"]) $(id).addEventListener("click", (e) => { if (e.isTrusted) wantSolo = false; }, true);
    // 登録のボタンの文字（本体は「参加する」と書く）
    const label = () => { if (solo && join.textContent === "参加する") join.textContent = "この人を登録"; };
    new MutationObserver(label).observe(join, { childList: true, characterData: true, subtree: true }); label();
    nameBoxOf().addEventListener("input", () => { typed = true; });
    // なまえを入れたまま「スタート」を押したら、その人も登録してから始める
    go.addEventListener("click", (e) => {
      if (!solo || !cur || cur.at || !typed || !nameBox().value.trim()) return;
      e.stopImmediatePropagation(); typed = false; join.click(); setTimeout(() => go.click(), 400);
    }, true);
  });
  const nameBoxOf = () => $(QUIZ ? "hName" : "rMyName");
  const start = playerStart;
  playerStart = function (...a) { start(...a); begin(); };
  const wrapConn = (c) => { const raw = c.send; c.raw = raw; c.send = (m) => raw(route(m)); return c; };
  if (QUIZ) { const f = localPlayerStart; localPlayerStart = function () { f(); wrapConn(P.conn); begin(); }; }
  else { const f = localPlayerInit; localPlayerInit = function (c) { f(wrapConn(c)); begin(); }; }
}
