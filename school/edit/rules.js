// 問題の形の決まり。編集画面と保存場所の両方で同じものを使う（編集画面へは build.mjs が写す）
const n = (s) => [...String(s)].length;
const str = (s, max) => (typeof s === "string" ? s.normalize("NFC").replace(/[\u0000-\u001f\u2028\u2029]/g, " ").trim().slice(0, max + 1) : "");
const lv = (d, max) => Number.isInteger(d) && d >= 1 && d <= max;
const err = (error) => ({ error });
// 絵の印：国旗は英小文字2つ、入れた画像は「@学校/番号」
export const isPic = (p, school) => typeof p === "string" && (/^[a-z]{2}$/.test(p) || (p.startsWith(`@${school}/`) && /^[0-9a-f]{24}$/.test(p.slice(school.length + 2))));
const HIRA = /^[ぁ-ゖー]+$/;
const L3 = { 1: "やさしい", 2: "ふつう", 3: "難しい" };

export const GAMES = {
  "quiz-gassen": { name: "クイズ合戦", icon: "🏆", key: (q) => `${q.set || ""}\n${q.q}`, min: { 0: 10 } },
  "gomoji-bakudan": { name: "5文字完成クイズ", icon: "🔤", levels: L3, key: (q) => q[0], min: { 1: 2, 2: 3, 3: 5 } },
  "relay-bakudan": { name: "リレーバクダン", icon: "💣", levels: L3, key: (q) => q.q, min: { 1: 2, 2: 3, 3: 5 } },
  torokko: { name: "トロッコ分かれ道", icon: "⛏️", levels: L3, key: (q) => q.q + "\n" + [...q.c].sort().join("\n"), min: { 1: 2, 2: 3, 3: 5 } },
  "kanji-furigana": { name: "漢字ふりがなクイズ", icon: "📖", levels: { 1: "1 小学校の読み", 2: "2 中学校の読み", 3: "3 中学校の難しい読み", 4: "4 大人でも迷う読み", 5: "5 最後の1問" }, key: (q) => q.k, min: { 1: 1, 2: 5, 3: 2, 4: 1, 5: 1 } },
  "kanji-tegaki": { name: "漢字手書きクイズ", icon: "✍🏻", levels: { 1: "1 小1〜3の字", 2: "2 小4〜6の字", 3: "3 中学の字", 4: "4 難しい字", 5: "5 最後の1問" }, key: (q) => q.k, min: { 1: 2, 2: 3, 3: 3, 4: 1, 5: 1 } },
};
export const levelOf = (q) => (Array.isArray(q) ? q[2] : q.d) || 0;

// 1回のゲームに足りる数が残っているか。足りないときは、先生に見せる文を返す
export function minimum(game, list) {
  const g = GAMES[game];
  for (const [d, m] of Object.entries(g.min)) {
    const c = list.filter((q) => (g.levels ? levelOf(q) === +d : !q.set)).length;
    if (c < m) return g.levels ? `「${g.levels[d]}」の問題は、${m}問より少なくできません。先に別の問題を足してください。` : `「いつもの問題」は、${m}問より少なくできません。`;
  }
  return "";
}

export function check(game, x, school) {
  if (!x || typeof x !== "object") return err("問題がありません。");
  if (game === "gomoji-bakudan") {
    const q = str(x[0], 60), a = str(x[1], 9);
    if (!q) return err("お題を入れてください。");
    if (n(q) > 60) return err("お題は60文字までです。");
    if (!/^[ぁ-ゖァ-ヶー]+$/.test(a)) return err("答えは、ひらがなかカタカナで入れてください。");
    if (n(a) !== 5) return err(`答えは5文字です（今は${n(a)}文字）。`);
    return lv(x[2], 3) ? { q: [q, a, x[2]] } : err("難しさを選んでください。");
  }
  if (game === "kanji-furigana" || game === "kanji-tegaki") {
    const k = str(x.k, 20), te = game === "kanji-tegaki", y = str(te ? x.y : x.a, 60);
    if (!k) return err("漢字を入れてください。");
    if (te) { if (!k.split("|").every((w) => /^[\p{Script=Han}々]{1,3}$/u.test(w))) return err("書く字は、漢字だけで3文字までです。"); }
    else if (n(k) > 8 || k.includes("|")) return err("漢字は8文字までです。");
    if (!y || !y.split("|").every((w) => HIRA.test(w))) return err("読みは、ひらがなで入れてください。");
    if (te && y.includes("|")) return err("読みは1つだけ入れてください。");
    if (!lv(x.d, 5)) return err("難しさを選んでください。");
    if (!te) return { q: { k, a: y, d: x.d } };
    const c = str(x.c || "", 24);
    if (c && c.split("□").length !== 2) return err("文には、読みが入る場所に「□」を1つだけ入れてください。");
    return n(c) > 24 ? err("文は24文字までです。") : { q: { k, y, d: x.d, c } };
  }
  const q = str(x.q, 80);
  if (!q) return err("問題文を入れてください。");
  if (n(q) > 80) return err("問題文は80文字までです。");
  if (game === "relay-bakudan") {
    const a = (Array.isArray(x.a) ? x.a : []).slice(0, 200).map((e) => str(e, 200).split("|").map((w) => w.trim()).filter(Boolean).join("|")).filter(Boolean);
    if (a.length < 5) return err(`答えは5つ以上いります（今は${a.length}つ）。`);
    const s = (Array.isArray(x.s) ? x.s : []).slice(0, 20).map((e) => str(e, 20)).filter(Boolean);
    return lv(x.d, 3) ? { q: { q, a, ...(s.length ? { s } : {}), d: x.d } } : err("難しさを選んでください。");
  }
  const c = (Array.isArray(x.c) ? x.c : []).slice(0, 6).map((e) => str(e, 40));
  const badC = () => (c.some((e) => !e) ? "空いている選択肢があります。" : c.some((e) => n(e) > 40) ? "選択肢は40文字までです。" : new Set(c).size !== c.length ? "同じ選択肢が2つあります。" : !Number.isInteger(x.a) || x.a < 0 || x.a >= c.length ? "正解を選んでください。" : "");
  if (game === "torokko") {
    if (c.length < 2 || c.length > 3) return err("選択肢は2つか3つです。");
    if (badC()) return err(badC());
    if (!lv(x.d, 3)) return err("難しさを選んでください。");
    const o = { q, c, a: x.a, d: x.d };
    if (Array.isArray(x.f) && x.f.some(Boolean)) {
      if (x.f.length !== c.length || !x.f.every((p) => isPic(p, school))) return err("画像は、全部の選択肢に付けてください。");
      o.f = [...x.f]; if (x.h) o.h = 1;
    }
    return { q: o };
  }
  if (game === "quiz-gassen") {
    const o = { q };
    if (x.c) {
      if (c.length < 2 || c.length > 4) return err("選択肢は2つから4つです。");
      if (badC()) return err(badC());
      o.c = c; o.a = x.a;
    } else {
      o.a = (Array.isArray(x.a) ? x.a : []).slice(0, 30).map((e) => str(e, 40)).filter(Boolean);
      if (!o.a.length) return err("正解を1つ以上入れてください。");
    }
    if (x.img) { if (!isPic(x.img, school)) return err("この画像は使えません。"); o.img = x.img; }
    const set = str(x.set || "", 24);
    if (n(set) > 24) return err("まとまりの名前は24文字までです。");
    if (set) o.set = set;
    return { q: o };
  }
  return err("このゲームは編集できません。");
}
