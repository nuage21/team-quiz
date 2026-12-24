// =====================================================================
// 直接つながらないスマホを、中継でつなぐ（6本で共通。直すときは6つとも同じにする。2026/12/22）
// 4Gと別の回線など、組み合わせによってはスマホどうしが直接つながれない。PeerJS の無料の中継は無くなっていた。
// まず直接つなぎ、2.5秒でつながらなければ中継（apps/team-quiz-relay）へ切り替える。
// 部屋を探す無料サーバー（0.peerjs.com）の返事が2秒無いときも、待たずに中継でつなぐ。
// Peer を差し替えるので、アプリ側の書き方は今までと同じ（peerjs.min.js のすぐ後に読む）。
// =====================================================================
(function () {
  const local = new URLSearchParams(location.search).get("relay") || "";
  const BASE = /^ws:\/\/(localhost|127\.0\.0\.1):\d+$/.test(local) ? local : "wss://team-quiz-relay.nuage21.workers.dev";
  const Base = window.Peer;
  if (!Base || !window.WebSocket) return;
  let wait = 2500; // 一度中継でつながったら、次（小さな画面・つなぎ直し）はすぐ中継も使う

  const emitter = () => { const h = {}; return { on(n, f) { (h[n] = h[n] || []).push(f); return this; }, emit(n, v) { (h[n] || []).slice().forEach((f) => f(v)); } }; };
  // 生きているかの確認。返事が無ければ切って、つなぎ直しに任せる
  const beat = (ws) => { let miss = 0; const t = setInterval(() => { if (ws.readyState > 1) { clearInterval(t); ws.dead && ws.dead(); return; } if (ws.readyState === 1) { if (++miss > 3) { clearInterval(t); ws.close(); ws.dead && ws.dead(); return; } ws.send("ping"); } }, 15000); ws.alive = () => { miss = 0; }; ws.stop = () => clearInterval(t); };

  // 参加者の側：直接と中継のうち、先につながった方だけを使う
  function dual(direct, id, ms) {
    const c = Object.assign(emitter(), { open: false, peer: id, via: "" });
    let ws = null, done = false, timer = null;
    const win = (via) => { c.via = via; c.open = true; clearTimeout(timer); };
    const end = () => { if (done) return; done = true; clearTimeout(timer); const was = c.open; c.open = false; if (was) c.emit("close"); };
    if (direct) {
      direct.on("open", () => { if (done || c.via) { direct.close(); return; } win("direct"); if (ws) ws.close(); c.emit("open"); });
      direct.on("data", (m) => { if (c.via === "direct" && !done) c.emit("data", m); });
      direct.on("close", () => { if (c.via === "direct") end(); });
      direct.on("error", (e) => { if (c.via === "direct") c.emit("error", e); });
    }
    const born = Date.now();
    const viaRelay = () => {
      if (done || c.via) return;
      ws = new WebSocket(`${BASE}/r/${id}`); beat(ws);
      ws.onmessage = (e) => {
        ws.alive();
        if (e.data === "pong") return;
        if (e.data.startsWith("!no")) { ws.close(); return; } // 部屋がまだ無い・満員。アプリのつなぎ直しに任せる
        if (e.data === "!open") {
          if (done || c.via) { ws.close(); return; }
          win("relay"); wait = 300; try { direct && direct.close(); } catch (x) {}
          c.emit("open"); return;
        }
        if (c.via === "relay" && !done) c.emit("data", JSON.parse(e.data));
      };
      // 部屋の親がまだ中継につながっていないときは、少し待って試し直す（8秒でアプリ側がつなぎ直す）
      const lost = () => { ws.stop(); if (c.via === "relay") end(); else if (!done && !c.via && Date.now() - born < 7000) { clearTimeout(timer); timer = setTimeout(viaRelay, 1000); } };
      ws.dead = ws.onclose = lost;
    };
    timer = setTimeout(viaRelay, ms);
    c.send = (m) => { if (!c.open) return; if (c.via === "direct") direct.send(m); else if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    c.close = () => { const v = c.via; if (direct && v !== "relay") try { direct.close(); } catch (e) {} if (ws) ws.close(); end(); };
    return c;
  }

  // 部屋の親の側：中継から来た人も、直接つながった人と同じ形で渡す
  function hostRelay(peer, id) {
    const KEY = "relay-key-" + id, key = sessionStorage.getItem(KEY) || Math.random().toString(36).slice(2, 12).padEnd(10, "0") + Math.random().toString(36).slice(2, 8);
    sessionStorage.setItem(KEY, key);
    let ws = null, stop = false, back = 2000;
    const conns = new Map();
    const drop = (cid) => { const c = conns.get(cid); if (!c) return; conns.delete(cid); c.open = false; c.emit("close"); };
    const open = () => {
      if (stop) return;
      const w = (ws = new WebSocket(`${BASE}/r/${id}?host=${key}`)); let over = false;
      const lost = () => { if (over) return; over = true; w.stop(); [...conns.keys()].forEach(drop); if (!stop) { setTimeout(open, back); back = Math.min(back * 2, 30000); } };
      beat(w); w.dead = lost; w.onclose = lost;
      w.onmessage = (e) => {
        const d = e.data;
        if (d.startsWith("!no")) { w.close(); lost(); return; }
        w.alive(); back = 2000;
        if (d === "pong") return;
        const cid = d.slice(1, 9);
        if (d[0] === "o") {
          const c = Object.assign(emitter(), { open: true, peer: cid, via: "relay" });
          c.send = (m) => { if (c.open && w.readyState === 1) w.send(`m${cid}|${JSON.stringify(m)}`); };
          c.close = () => { if (!c.open) return; if (w.readyState === 1) w.send("c" + cid); drop(cid); };
          conns.set(cid, c); peer.emit("connection", c); c.emit("open");
        } else if (d[0] === "c") drop(cid);
        else if (d[0] === "m") { const c = conns.get(cid); if (c) c.emit("data", JSON.parse(d.slice(10))); }
      };
    };
    open();
    return () => { stop = true; if (ws) ws.close(); };
  }

  window.Peer = class extends Base {
    constructor(id, opt) {
      super(id, opt);
      if (id) this.stopRelay = hostRelay(this, id);
      else setTimeout(() => { if (!this.open && !this.destroyed) this.emit("open"); }, 2000);
    }
    connect(id, opt) { return this.open ? dual(super.connect(id, opt), id, wait) : dual(null, id, 0); }
    destroy() { if (this.stopRelay) this.stopRelay(); super.destroy(); }
  };
})();
