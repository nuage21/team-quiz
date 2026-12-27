const SCHOOL = {"id":"school","name":"スクール版","api":"https://team-quiz-school.nuage21.workers.dev"};
// 先生が直した問題を読む（頭の SCHOOL は build.mjs が付ける）。読めないときは、前に読んだ問題か、もとの問題で遊べる
const SCHOOL_AT = 5000; // クイズ合戦で、部屋ごとに固めた問題を置く番号
const SCHOOL_SETS = Object.create(null);
let schoolApp = "", schoolFailed = false;
function schoolLoad(app) {
  schoolApp = app;
  // 参加する人のスマホには、部屋の親から問題が届くので読まない
  if (/[?&]room=/.test(location.search)) return;
  document.write(`<script src="${SCHOOL.api}/p/${SCHOOL.id}/${app}.js" onerror="schoolFailed = true"><\/script>`);
}
// 絵の印を、絵の場所に直す（国旗は英小文字2つ、先生が入れた画像は「@学校/番号」）
function schoolPic(p) {
  if (/^[a-z]{2}$/.test(p || "")) return `../torokko/flags/${p}.svg`;
  const m = /^@([a-z0-9-]+)\/([0-9a-f]{24})$/.exec(p || "");
  return m ? `${SCHOOL.api}/i/${m[1]}/${m[2]}` : "";
}
function schoolUse(list) {
  const KEY = `school-${SCHOOL.id}-${schoolApp}`;
  let qs = window.SCHOOL_QUESTIONS;
  try { if (qs) localStorage.setItem(KEY, JSON.stringify(qs)); else if (schoolFailed) qs = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
  if (schoolFailed) schoolNote();
  if (!Array.isArray(qs) || !qs.length) return;
  if (schoolApp === "quiz-gassen") {
    const all = qs.map(({ set, ...q }) => { if (q.img) q.img = schoolPic(q.img); if (set) (SCHOOL_SETS[set] = SCHOOL_SETS[set] || []).push(q); return set ? null : { src: "", ...q }; });
    qs = all.filter(Boolean);
  }
  list.length = 0;
  for (const q of qs) list.push(q);
}
function schoolNote() {
  addEventListener("DOMContentLoaded", () => {
    const d = document.createElement("div");
    d.textContent = "先生が直した最新の問題を読めませんでした。前の問題で遊べます。";
    d.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;padding:12px;border-radius:12px;background:#7a1f1f;color:#fff;font:700 14px/1.5 sans-serif;text-align:center";
    document.body.append(d); setTimeout(() => d.remove(), 8000);
  });
}

// ---- クイズ合戦：出題する問題の選び方 ----
// 選んだ問題は部屋といっしょに固めて持つ（遊んでいる途中で先生が直しても、出ている問題はずれない）
function schoolFreeze(idx) {
  H.extra = idx.map((i) => QUESTIONS[i]);
  setExtra("", H.extra);
  return idx.map((_, k) => SCHOOL_AT + k);
}
function schoolSets() {
  const el = $("optSet"), names = Object.keys(SCHOOL_SETS);
  if (H.src && !names.includes(H.src)) names.push(H.src);
  el.style.display = names.length ? "" : "none";
  el.innerHTML = ["", ...names].map((n) => `<option value="${esc(n)}">${esc(n || "いつもの問題")}</option>`).join("");
  el.value = H.src;
  el.onchange = () => {
    if (playing()) return;
    const n = el.value;
    Object.assign(H, { src: n, key: "", extra: SCHOOL_SETS[n] || [], shuf: false });
    setExtra(H.src, H.extra);
    H.qn = defaultQn();
    showSrc(); checkQn(); save(); sendViewAll(); renderHubLobby();
  };
}
