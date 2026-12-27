// 先生用の問題の編集画面。鍵はURLの # の後ろにあり、保存場所へだけ送る
import { GAMES, check, levelOf } from "./rules.js";

const { id: SID, name: SNAME, api: API } = window.SCHOOL, KEY = decodeURIComponent(location.hash.slice(1));
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const S = { game: "quiz-gassen", rows: {}, lv: 0, set: "", view: "on", cur: null, draft: null, was: "" };
const pic = (p) => (/^[a-z]{2}$/.test(p || "") ? `../torokko/flags/${p}.svg` : p ? `${API}/i/${p.slice(1)}` : "");
const country = new Intl.DisplayNames(["ja"], { type: "region" });
const lines = (s) => s.split("\n").map((x) => x.replace(/｜/g, "|").trim()).filter(Boolean);

function toast(t) { $("toast").textContent = t; $("toast").style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => ($("toast").style.display = "none"), 2200); }
const open = (id, on) => { $(id).classList.toggle("open", on); document.body.style.overflow = document.querySelector(".sheet.open") ? "hidden" : ""; };
async function api(name, body) {
  $("busy").style.display = "grid";
  try {
    const bin = body instanceof Blob;
    const r = await fetch(`${API}/e/${SID}/${name}`, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + KEY, ...(body && !bin ? { "Content-Type": "application/json" } : {}) }, body: bin ? body : body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    return await r.json();
  } catch (e) { return { ok: false, error: "つながりませんでした。電波を確かめて、もう一度押してください。" }; } finally { $("busy").style.display = "none"; }
}
function ask(text, yes) {
  return new Promise((done) => {
    $("askBox").innerHTML = `<h2>${esc(text)}</h2><div class="foot" style="margin-top:18px"><button class="main" id="y">${esc(yes)}</button><button id="n">編集にもどる</button></div>`;
    open("ask", true);
    const end = (v) => { open("ask", false); done(v); };
    $("y").onclick = () => end(true); $("n").onclick = () => end(false);
  });
}

// ---- 一覧 ----
// 一覧に出す：問題・正解・そのほかの選択肢・絵
function look(g, q) {
  if (g === "gomoji-bakudan") return { q: q[0], a: q[1] };
  if (g === "relay-bakudan") return { q: q.q, a: `答え ${q.a.length}個`, x: q.a.slice(0, 8).map((e) => e.split("|")[0]).join("・") + (q.a.length > 8 ? " …" : "") };
  if (g === "kanji-furigana") return { q: q.k, a: q.a.split("|").join("・") };
  if (g === "kanji-tegaki") return { q: q.k.split("|").join("・"), a: q.y, x: q.c };
  if (!q.c) return { q: q.q, a: q.a.join("・"), p: q.img ? [q.img] : [] };
  return { q: q.q, a: q.c[q.a], x: "ほか：" + q.c.filter((_, i) => i !== q.a).join("・"), p: q.f ? [q.f[q.a], q.f[q.a ? 0 : 1]] : q.img ? [q.img] : [] };
}
const rows = () => S.rows[S.game] || [];
const inSet = (r) => S.game !== "quiz-gassen" || (r.q.set || "") === S.set;
async function load(game) {
  S.game = game; S.lv = 0; S.set = ""; S.view = "on"; $("find").value = "";
  const r = await api(game);
  if (S.game !== game) return;
  if (!r.ok) { $("top").textContent = r.error; $("app").hidden = !Object.keys(S.rows).length; if (S.rows[game]) draw(); return; }
  $("top").textContent = ""; $("app").hidden = false; S.rows[game] = r.list; draw();
}
function draw() {
  const g = GAMES[S.game], word = $("find").value.trim();
  $("games").innerHTML = Object.entries(GAMES).map(([k, x]) => `<button data-g="${k}" class="${k === S.game ? "on" : ""}">${x.icon} ${x.name}</button>`).join("");
  const sets = [...new Set(rows().map((r) => r.q.set).filter(Boolean))];
  if (S.set && !sets.includes(S.set)) S.set = "";
  $("set").hidden = S.game !== "quiz-gassen";
  $("set").innerHTML = ["", ...sets].map((n) => `<option value="${esc(n)}">${esc(n || "いつもの問題")}</option>`).join(""); $("set").value = S.set;
  const base = rows().filter(inSet), on = base.filter((r) => !r.off), off = base.length - on.length;
  const chip = (k, t) => `<button data-c="${k}" class="${(S.view === "off" ? "off" : String(S.lv)) === k ? "on" : ""}">${t}</button>`;
  $("chips").innerHTML = chip("0", `すべて ${on.length}`) + Object.entries(g.levels || {}).map(([d, t]) => chip(d, `${t} ${on.filter((r) => levelOf(r.q) === +d).length}`)).join("") + (off || S.view === "off" ? chip("off", `外した問題 ${off}`) : "");
  const list = base.filter((r) => r.off === (S.view === "off") && (!S.lv || S.view === "off" || levelOf(r.q) === S.lv) && (!word || JSON.stringify(r.q).includes(word)));
  $("count").textContent = word ? `${list.length}問 見つかりました` : S.set ? "上から順に出ます" : "";
  const mv = S.set && S.view === "on" && !word;
  $("list").innerHTML = list.map((r, i) => {
    const l = look(S.game, r.q), d = levelOf(r.q);
    return `<div class="item"><button class="row ${r.off ? "off" : ""}" data-id="${r.id}"><span class="t">${r.state === "new" ? '<span class="tag">足した</span>' : r.state ? '<span class="tag">直した</span>' : ""}${g.levels ? `<span class="tag">${g.levels[d]}</span>` : ""}<b>${esc(l.q)}</b><span class="a">${esc(l.a)}</span>${l.x ? `<br><span class="x">${esc(l.x)}</span>` : ""}</span>${l.p && l.p.length ? `<span class="thumbs">${l.p.map((p) => `<img loading="lazy" src="${esc(pic(p))}" alt="">`).join("")}</span>` : ""}</button>${mv ? `<span class="mv"><button data-up="${i}" aria-label="上へ" ${i ? "" : "disabled"}>↑</button><button data-dn="${i}" aria-label="下へ" ${i < list.length - 1 ? "" : "disabled"}>↓</button></span>` : ""}</div>`;
  }).join("") || `<p class="count">問題がありません。</p>`;
  S.list = list;
}
$("games").onclick = (e) => { const b = e.target.closest("[data-g]"); if (b) load(b.dataset.g); };
$("chips").onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; S.view = b.dataset.c === "off" ? "off" : "on"; S.lv = +b.dataset.c || 0; draw(); };
$("find").oninput = draw;
$("set").onchange = () => { S.set = $("set").value; S.view = "on"; draw(); };
$("list").onclick = async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.id) return edit(rows().find((r) => r.id === +b.dataset.id));
  const i = +(b.dataset.up ?? b.dataset.dn), j = b.dataset.up ? i - 1 : i + 1, ids = S.list.map((r) => r.id), g = S.game;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  const r = await api(g, { op: "order", ids });
  if (!r.ok) return toast(r.error);
  const at = new Map(ids.map((id, k) => [id, k])), slots = S.rows[g].map((x, k) => (at.has(x.id) ? k : -1)).filter((k) => k >= 0), sorted = ids.map((id) => S.rows[g].find((x) => x.id === id));
  slots.forEach((k, n) => (S.rows[g][k] = sorted[n])); draw();
};

// ---- 1問の編集 ----
const blank = { "gomoji-bakudan": () => ["", "", 2], "relay-bakudan": () => ({ q: "", a: [], d: 2 }), torokko: () => ({ q: "", c: ["", ""], a: 0, d: 2 }), "quiz-gassen": () => ({ q: "", c: ["", "", "", ""], a: 0, ...(S.set ? { set: S.set } : {}) }), "kanji-furigana": () => ({ k: "", a: "", d: 2 }), "kanji-tegaki": () => ({ k: "", y: "", d: 2, c: "" }) };
$("add").onclick = () => edit(null);
function edit(row) {
  S.cur = row;
  const q = row ? structuredClone(row.q) : blank[S.game]();
  // トロッコは2択。3つ目の選択肢はゲームに出ないので、ここで正解とまちがいの2つにそろえる
  if (S.game === "torokko") { const w = q.a ? 0 : 1; q.c = [q.c[q.a], q.c[w]]; if (q.f) q.f = [q.f[q.a], q.f[w]]; q.a = 0; }
  S.draft = q; form(); S.was = JSON.stringify(read()); open("edit", true); $("edit").scrollTop = 0;
}
const fld = (id, label, val, hint = "", max = 80) => `<div class="f"><label for="${id}">${label}</label><input type="text" id="${id}" value="${esc(val)}" maxlength="${max}" autocomplete="off">${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
const picBox = (k, label, p) => `<div class="f"><div class="l">${label}</div><div class="pic">${p ? `<img src="${esc(pic(p))}" alt="">` : ""}<button data-pic="${k}">${p ? "画像を替える" : "画像を付ける"}</button>${p ? `<button class="warn" data-nopic="${k}">はずす</button>` : ""}</div></div>`;
function form(err = "") {
  const g = S.game, q = S.draft, r = S.cur, L = GAMES[g].levels;
  let h = "";
  if (g === "gomoji-bakudan") h = fld("q", "お題", q[0], "", 60) + fld("a", "答え", q[1], "ひらがなかカタカナで5文字", 9);
  else if (g === "kanji-furigana") h = fld("k", "漢字", q.k, "", 8) + fld("a", "読み", q.a.replace(/\|/g, "・"), "正解が2つ以上あるときは「・」で区切る", 60);
  else if (g === "kanji-tegaki") h = fld("k", "書く漢字", q.k.replace(/\|/g, "・"), "<span class=w>3文字まで。</span><span class=w>別の字も正解にするときは「・」で区切る</span>", 20) + fld("y", "読み", q.y, "", 30) + fld("c", "文（なくてもよい）", q.c, "<span class=w>読みが入る場所を「□」にする。</span><span class=w>例：学校の□</span>", 24);
  else h = `<div class="f"><label for="q">問題文</label><textarea id="q" maxlength="80" style="min-height:84px">${esc(q.q)}</textarea></div>`;
  if (g === "relay-bakudan") h += `<div class="f"><label for="a">答え（5つ以上）</label><textarea id="a">${esc(q.a.join("\n"))}</textarea><p class="hint"><span class=w>1行に1つ。</span><span class=w>同じ答えの別の書き方は「|」で区切る。</span><span class=w>例：月曜日|月曜</span></p></div>` + fld("s", "付けても外しても正解にする言葉（なくてもよい）", (q.s || []).join("・"), "<span class=w>例：「座」と入れると、</span><span class=w>「おひつじ」も「おひつじ座」も正解</span>");
  if (g === "torokko") {
    h += fld("c0", "正解", q.c[0], "", 40) + picBox(0, "正解の画像", q.f && q.f[0]) + fld("c1", "まちがい", q.c[1], "", 40) + picBox(1, "まちがいの画像", q.f && q.f[1]);
    if (q.f && q.f.some(Boolean)) h += `<div class="f"><label><input type="checkbox" id="h" ${q.h ? "checked" : ""}> 答えが出るまで名前をかくす</label></div>`;
  }
  if (g === "quiz-gassen") {
    h += picBox("img", "問題の画像（なくてもよい）", q.img);
    h += `<div class="f"><div class="l">答え方</div><div class="chips"><button data-kind="c" class="${q.c ? "on" : ""}">選ぶ</button><button data-kind="w" class="${q.c ? "" : "on"}">文字で書く</button></div></div>`;
    h += q.c ? `<div class="f"><div class="l">選択肢（丸を付けたものが正解）</div>${[0, 1, 2, 3].map((i) => `<div class="opt"><input type="radio" name="ok" value="${i}" aria-label="${i + 1}つ目が正解" ${q.a === i ? "checked" : ""}><input type="text" id="c${i}" value="${esc(q.c[i] || "")}" maxlength="40" aria-label="選択肢${i + 1}" autocomplete="off"></div>`).join("")}<p class="hint">使わない欄は空けておく</p></div>`
      : `<div class="f"><label for="a">正解にする答え</label><textarea id="a" style="min-height:110px">${esc(q.a.join("\n"))}</textarea><p class="hint"><span class=w>1行に1つ。</span><span class=w>漢字とひらがななど、</span><span class=w>正解にしたい書き方を全部書く</span></p></div>`;
    const sets = [...new Set(rows().map((x) => x.q.set).filter(Boolean))];
    h += `<div class="f"><label for="setSel">まとまり</label><select id="setSel">${["", ...sets].map((n) => `<option value="${esc(n)}" ${(q.set || "") === n ? "selected" : ""}>${esc(n || "いつもの問題")}</option>`).join("")}<option value="＋" ${q.set && !sets.includes(q.set) ? "selected" : ""}>＋ 新しいまとまりを作る</option></select><input type="text" id="setNew" maxlength="24" placeholder="例：2学期のまとめ" value="${esc(q.set && !sets.includes(q.set) ? q.set : "")}" style="margin-top:8px" ${q.set && !sets.includes(q.set) ? "" : "hidden"}></div>`;
  }
  if (L) h += `<div class="f"><div class="l">難しさ</div><div class="chips">${Object.entries(L).map(([d, t]) => `<button data-lv="${d}" class="${levelOf(q) === +d ? "on" : ""}">${t}</button>`).join("")}</div></div>`;
  $("editBox").innerHTML = `<div class="head"><h2>${r ? "問題を直す" : "問題を足す"}</h2><button id="close">閉じる</button></div>${h}<div class="err" id="err">${esc(err)}</div><div class="foot"><button class="main" id="save">保存する</button>${r ? `<button class="${r.off ? "" : "warn"}" id="off">${r.off ? "また出すようにする" : "この問題を外す"}</button>${r.state === "edited" ? '<button id="undo">はじめの内容にもどす</button>' : ""}` : ""}</div>`;
}
// 画面の入力を1問の形にする
function read() {
  const g = S.game, q = S.draft, v = (id) => ($(id) ? $(id).value : ""), dot = (s) => s.split(/[・|｜、]/).map((x) => x.trim()).filter(Boolean);
  if (g === "gomoji-bakudan") return [v("q"), v("a"), q[2]];
  if (g === "kanji-furigana") return { k: v("k"), a: dot(v("a")).join("|"), d: q.d };
  if (g === "kanji-tegaki") return { k: dot(v("k")).join("|"), y: v("y"), d: q.d, c: v("c") };
  if (g === "relay-bakudan") { const s = dot(v("s")); return { q: v("q"), a: lines(v("a")), ...(s.length ? { s } : {}), d: q.d }; }
  if (g === "torokko") { const o = { q: v("q"), c: [v("c0"), v("c1")], a: 0, d: q.d }; if (q.f && q.f.some(Boolean)) { o.f = q.f; if ($("h") && $("h").checked) o.h = 1; } return o; }
  const o = { q: v("q") }, set = v("setSel") === "＋" ? v("setNew").trim() : v("setSel");
  if (q.c) { o.c = [0, 1, 2, 3].map((i) => v("c" + i)); const x = document.querySelector("[name=ok]:checked"); o.a = x ? +x.value : -1; } else o.a = lines(v("a"));
  if (q.img) o.img = q.img;
  if (set) o.set = set;
  return o;
}
// 空けた選択肢をつめる
function pack(q) {
  if (S.game !== "quiz-gassen" || !q.c) return q;
  const right = q.c[q.a], keep = q.c.map((t, i) => ({ t: t.trim(), ok: i === q.a })).filter((x) => x.t);
  return { ...q, c: keep.map((x) => x.t), a: right && right.trim() ? keep.findIndex((x) => x.ok) : -1 };
}
const keep = () => { S.draft = read(); };
const put = (row) => { const l = S.rows[S.game], i = l.findIndex((r) => r.id === row.id); if (i < 0) l.push(row); else l[i] = row; };
async function send(body, done) {
  const r = await api(S.game, body);
  if (r.row) put(r.row);
  if (!r.ok) {
    if (r.row) { draw(); edit(r.row); }
    $("err").textContent = r.error; $("err").scrollIntoView({ block: "center" }); return;
  }
  open("edit", false); draw(); toast(done);
}
async function closeEdit() { if (JSON.stringify(read()) === S.was || (await ask("保存していません。閉じますか？", "保存しないで閉じる"))) open("edit", false); }
$("editBox").onclick = async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const r = S.cur, d = b.dataset;
  if (b.id === "close") return closeEdit();
  if (b.id === "save") {
    if ($("setSel") && $("setSel").value === "＋" && !$("setNew").value.trim()) return void ($("err").textContent = "新しいまとまりの名前を入れてください。");
    const c = check(S.game, pack(read()), SID);
    if (c.error) return void ($("err").textContent = c.error);
    if (r && JSON.stringify(read()) === S.was) { open("edit", false); return toast("変えたところはありません"); }
    if (c.q.set) S.set = c.q.set;
    return send(r ? { op: "edit", id: r.id, rev: r.rev, q: c.q } : { op: "add", q: c.q }, "保存しました");
  }
  if (b.id === "off") return send({ op: r.off ? "show" : "hide", id: r.id, rev: r.rev }, r.off ? "また出るようにしました" : "外しました");
  if (b.id === "undo") return send({ op: "undo", id: r.id, rev: r.rev }, "はじめの内容にもどしました");
  if (d.lv) { keep(); if (Array.isArray(S.draft)) S.draft[2] = +d.lv; else S.draft.d = +d.lv; return form(); }
  if (d.kind) { keep(); const q = S.draft; if ((d.kind === "c") === !!q.c) return; if (q.c) { q.a = [q.c[q.a] || ""].filter(Boolean); delete q.c; } else { q.c = [q.a[0] || "", "", "", ""]; q.a = 0; } return form(); }
  if (d.nopic) { keep(); if (d.nopic === "img") delete S.draft.img; else if (S.draft.f) S.draft.f[+d.nopic] = ""; return form(); }
  if (d.pic) { keep(); return pickPic(d.pic); }
};
$("editBox").onchange = (e) => { if (e.target.id === "setSel") { $("setNew").hidden = e.target.value !== "＋"; if (!$("setNew").hidden) $("setNew").focus(); } };
addEventListener("beforeunload", (e) => { if ($("edit").classList.contains("open") && JSON.stringify(read()) !== S.was) e.preventDefault(); });

// ---- 画像 ----
let slot = "", tab = "find", hits = [];
function setPic(p) {
  const q = S.draft;
  if (slot === "img") q.img = p; else { q.f = q.f || ["", ""]; q.f[+slot] = p; const o = $("c" + slot); if (/^[a-z]{2}$/.test(p) && o && !o.value.trim()) q.c[+slot] = country.of(p.toUpperCase()); }
  open("pick", false); form();
}
function pickPic(k) { slot = k; tab = "find"; hits = []; drawPick(); open("pick", true); $("pick").scrollTop = 0; }
function drawPick() {
  const T = { find: "画像をさがす", flag: "国旗", file: "自分の画像" };
  const word = slot === "img" ? "" : ($("c" + slot) || {}).value || "";
  $("pickBox").innerHTML = `<div class="head"><h2>画像を選ぶ</h2><button id="pclose">もどる</button></div><div class="chips">${Object.entries(T).map(([k, t]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${t}</button>`).join("")}</div>` +
    (tab === "file" ? `<div class="f"><button class="main" id="choose">写真や画像を選ぶ</button><input type="file" id="file" accept="image/*" hidden><p class="hint"><span class=w>コピーした画像は、</span><span class=w>ここで貼り付けても使えます。</span><br><span class=w>ネットの画像は、</span><span class=w>使ってよいものだけを</span><span class=w>選んでください。</span></p></div>`
      : `<div class="find"><input type="search" id="pw" placeholder="${tab === "flag" ? "国の名前" : "例：富士山"}" value="${esc(tab === "find" ? word : "")}">${tab === "find" ? '<button class="main" id="go">さがす</button>' : ""}</div>${tab === "find" ? '<p class="hint"><span class=w>だれでも自由に使える画像だけが出ます</span><span class=w>（ウィキメディア・コモンズ）。</span></p>' : ""}`) +
    `<div class="err" id="perr"></div><div class="grid" id="hits"></div>`;
  if (tab === "flag") flagList();
}
function flagList() {
  const w = $("pw").value.trim();
  $("hits").innerHTML = window.FLAGS.map((c) => [c, country.of(c.toUpperCase())]).filter(([, n]) => !w || n.includes(w)).sort((a, b) => a[1].localeCompare(b[1], "ja")).map(([c, n]) => `<button data-flag="${c}"><img loading="lazy" src="${pic(c)}" alt="">${esc(n)}</button>`).join("");
}
// 日本語の言葉を、ウィキペディアで英語の題名に直してからさがす（英語のほうが見つかりやすい）。回数の制限に当たったら、くり返さずに止める
async function wiki(host, p) {
  const r = await fetch(`https://${host}/w/api.php?` + new URLSearchParams({ format: "json", origin: "*", action: "query", ...p }), { signal: AbortSignal.timeout(15000), referrerPolicy: "no-referrer" });
  if (r.status === 429) throw new Error("limit");
  const t = await r.text(); if (/^You are making too many/.test(t)) throw new Error("limit");
  if (!r.ok) throw new Error("net");
  return Object.values((JSON.parse(t).query || {}).pages || {});
}
async function commons(word) {
  const l = await wiki("commons.wikimedia.org", { generator: "search", gsrnamespace: 6, gsrlimit: 24, gsrsearch: `${word} filetype:bitmap|drawing haslicense:unrestricted`, prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: 960, iiextmetadatafilter: "LicenseShortName" });
  return l.sort((a, b) => a.index - b.index).map((p) => ({ name: p.title.replace(/^[^:]+:|\.\w+$/g, ""), url: ((p.imageinfo || [])[0] || {}).thumburl, lic: (((p.imageinfo || [])[0] || {}).extmetadata?.LicenseShortName || {}).value || "" })).filter((h) => /^https:\/\/[a-z]+\.wikimedia\.org\//.test(h.url || "") && /^(cc0|public domain|pd\b|pdm)/i.test(h.lic));
}
async function search() {
  const w = $("pw").value.trim(); if (!w) return;
  $("perr").textContent = ""; $("hits").innerHTML = ""; $("busy").style.display = "grid"; $("go").disabled = true;
  try {
    const p = (await wiki("ja.wikipedia.org", { titles: w, redirects: 1, prop: "langlinks", lllang: "en" }))[0], en = ((p && p.langlinks) || [])[0]?.["*"];
    hits = await commons(en || w);
    if (!hits.length && en) hits = await commons(w);
    if (!hits.length) $("perr").textContent = "見つかりませんでした。別の言葉でさがしてみてください。";
  } catch (e) { hits = []; $("perr").textContent = e.message === "limit" ? "続けてさがしすぎたため、しばらく使えません。時間をおいてから試してください。" : "さがせませんでした。電波を確かめて、もう一度押してください。"; }
  $("busy").style.display = "none"; if (!$("go")) return; $("go").disabled = false;
  $("hits").innerHTML = hits.map((h, i) => `<button data-hit="${i}"><img loading="lazy" referrerpolicy="no-referrer" src="${esc(h.url)}" alt="">${esc(h.name.slice(0, 30))}</button>`).join("");
}
// 大きさをそろえ、軽くしてから入れる（トロッコは国旗と同じ横長の枠に合わせる）
async function upload(blob) {
  if (!blob) return;
  $("perr").textContent = "";
  const url = URL.createObjectURL(blob), im = new Image();
  try { im.src = url; await im.decode(); } catch (e) { $("perr").textContent = "この画像は開けませんでした。別の画像を選んでください。"; return; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const iw = im.naturalWidth || 960, ih = im.naturalHeight || 720, tr = S.game === "torokko";
  const k = tr ? Math.min(640 / iw, 480 / ih) : Math.min(1, 960 / Math.max(iw, ih));
  const c = document.createElement("canvas"); c.width = tr ? 640 : Math.max(1, Math.round(iw * k)); c.height = tr ? 480 : Math.max(1, Math.round(ih * k));
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(im, (c.width - iw * k) / 2, (c.height - ih * k) / 2, iw * k, ih * k);
  let out = null;
  for (const ql of [0.86, 0.7, 0.5, 0.3]) { out = await new Promise((r) => c.toBlob(r, "image/jpeg", ql)); if (out && out.size <= 380 * 1024) break; }
  const r = await api("image", out);
  if (!r.ok) return void ($("perr").textContent = r.error);
  setPic(`@${SID}/${r.id}`);
}
$("pickBox").onclick = async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "pclose") return open("pick", false);
  if (b.dataset.tab) { tab = b.dataset.tab; return drawPick(); }
  if (b.dataset.flag) return setPic(b.dataset.flag);
  if (b.id === "choose") return $("file").click();
  if (b.id === "go") return search();
  if (b.dataset.hit) {
    try { $("busy").style.display = "grid"; const r = await fetch(hits[+b.dataset.hit].url, { signal: AbortSignal.timeout(20000), referrerPolicy: "no-referrer" }); if (!r.ok) throw 0; const bl = await r.blob(); await upload(bl); }
    catch (er) { $("perr").textContent = "この画像は取り込めませんでした。別の画像を選んでください。"; $("perr").scrollIntoView({ block: "center" }); } finally { $("busy").style.display = "none"; }
  }
};
$("pickBox").onchange = (e) => { if (e.target.id === "file") upload(e.target.files[0]); };
$("pickBox").oninput = (e) => { if (e.target.id === "pw" && tab === "flag") flagList(); };
$("pickBox").onkeydown = (e) => { if (e.target.id === "pw" && tab === "find" && e.key === "Enter" && !e.isComposing) search(); };
addEventListener("paste", (e) => { if (!$("pick").classList.contains("open")) return; const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); upload(f); } });

$("school").textContent = SNAME;
if (KEY) load(S.game); else $("top").textContent = "渡されたURLを、最後まで全部入れて開いてください。";
