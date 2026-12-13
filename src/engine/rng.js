// シード付き乱数（T-101）。Dopa.core.rng
//
// - 乱数の状態は { a, b, c, d } の4つの 32bit 符号なし整数（JSON にできる数）。docs/api.md の state.rng に入れる
// - 生成器は sfc32。シードは splitmix32 で4つの値に広げてから、最初の数回を捨てて混ぜる
// - Math.random と時刻は使わない。同じシードなら必ず同じ並びになる
//
// 使い方（規則の関数を純粋に保つための決まり）
// - 規則の関数は rng の状態（RngState）を受け取り、結果と一緒に新しい状態を返す。受け取った状態は書き換えない
// - 関数の中では stream(state) で「状態の写し」から読み進めるカーソルを作り、最後に cursor.state() を返す
//
//   const r = Dopa.core.rng.stream(rngState);
//   const x = r.float();            // 0 以上 1 未満
//   return { value: x, rng: r.state() };
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  const TWO_POW_32 = 4294967296;
  // 生成器のアルゴリズムの定数（ゲームの数値ではない）
  const WARMUP = 15; // 種を入れたあとに捨てる回数
  const GOLDEN = 0x9e3779b9; // splitmix32 の増分

  function splitmix32(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + GOLDEN) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    };
  }

  // sfc32 を1回進める。s は { a, b, c, d } で、その場で書き換える（stream の内部でだけ使う）
  function step(s) {
    const t = (((s.a + s.b) | 0) + s.d) | 0;
    s.d = (s.d + 1) | 0;
    s.a = s.b ^ (s.b >>> 9);
    s.b = (s.c + (s.c << 3)) | 0;
    s.c = (s.c << 21) | (s.c >>> 11);
    s.c = (s.c + t) | 0;
    return t >>> 0;
  }

  function normalizeSeed(seed) {
    const n = Number(seed);
    if (!Number.isFinite(n)) throw new Error('乱数のシードは有限の数にしてください: ' + seed);
    return Math.trunc(n) >>> 0;
  }

  // シードから乱数の状態を作る。seed は >>> 0 で 0〜4294967295 に直す
  function create(seed) {
    const sm = splitmix32(normalizeSeed(seed));
    const s = { a: sm(), b: sm(), c: sm(), d: sm() };
    for (let i = 0; i < WARMUP; i++) step(s);
    return toState(s);
  }

  function toState(s) {
    return { a: s.a >>> 0, b: s.b >>> 0, c: s.c >>> 0, d: s.d >>> 0 };
  }

  function isState(v) {
    if (v === null || typeof v !== 'object') return false;
    for (const k of ['a', 'b', 'c', 'd']) {
      const x = v[k];
      if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x >= TWO_POW_32) return false;
    }
    // 全部0の状態は sfc32 でも動くが、create からは出ないので壊れた状態とみなす
    return v.a !== 0 || v.b !== 0 || v.c !== 0 || v.d !== 0;
  }

  // 状態の写しから読み進めるカーソル。元の state は書き換えない
  function stream(state) {
    if (!isState(state)) throw new Error('乱数の状態の形が正しくありません');
    const s = { a: state.a | 0, b: state.b | 0, c: state.c | 0, d: state.d | 0 };
    const cursor = {
      // 32bit の符号なし整数
      u32() {
        return step(s);
      },
      // 0 以上 1 未満
      float() {
        return step(s) / TWO_POW_32;
      },
      // min 以上 max 以下の整数（両端を含む）
      int(min, max) {
        if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
          throw new Error('int の範囲が正しくありません: ' + min + '〜' + max);
        }
        return min + Math.floor(cursor.float() * (max - min + 1));
      },
      // 確率 p で true
      chance(p) {
        return cursor.float() < p;
      },
      // 配列から等確率で1つ
      pick(list) {
        if (!list || list.length === 0) throw new Error('pick に空の配列が渡されました');
        return list[Math.floor(cursor.float() * list.length)];
      },
      // 重みの配列から番号を1つ選ぶ（重みは0以上。合計で割り戻す）
      weightedIndex(weights) {
        let total = 0;
        for (const w of weights) {
          if (!(w >= 0) || !Number.isFinite(w)) throw new Error('重みは0以上の有限の数にしてください');
          total += w;
        }
        if (!(total > 0)) throw new Error('重みの合計が0です');
        const r = cursor.float() * total;
        let acc = 0;
        let last = -1;
        for (let i = 0; i < weights.length; i++) {
          if (weights[i] <= 0) continue;
          acc += weights[i];
          last = i;
          if (r < acc) return i;
        }
        return last; // 小数の誤差で合計に届かなかったとき
      },
      // いまの状態（JSON にできる写し）
      state() {
        return toState(s);
      },
    };
    return cursor;
  }

  // 抽選の番号 n の別の列（M14、X3。docs/api.md 18.2 core.rng.fork。エンジン内部で使い、公開しない）。純粋。
  // - n === 0：state の写し（だから引き直さない選手は今までと同じ乱数の並び）
  // - n >= 1：state の4つの値に、n を種にした splitmix32 の4つの値を XOR で混ぜ、WARMUP 回捨てた状態。
  //   n が違えば別の種なので別の列になる。同じ state と n なら必ず同じ列
  // n は0以上の整数（ほかはエラー）
  const FORK_SALT = 0x6a09e667; // fork の種を create の種と分けるための定数（ゲームの数値ではない）
  function fork(state, n) {
    if (!isState(state)) throw new Error('乱数の状態の形が正しくありません');
    if (!Number.isInteger(n) || n < 0 || n >= TWO_POW_32) throw new Error('fork の番号は0以上の整数にしてください: ' + n);
    if (n === 0) return toState(state);
    const sm = splitmix32((Math.imul(n, GOLDEN) ^ FORK_SALT) >>> 0);
    const s = { a: (state.a ^ sm()) | 0, b: (state.b ^ sm()) | 0, c: (state.c ^ sm()) | 0, d: (state.d ^ sm()) | 0 };
    for (let i = 0; i < WARMUP; i++) step(s);
    const out = toState(s);
    // 全部0の状態は使わない（isState が壊れた状態とみなす）。起きる見込みはないが、そのときは d を1にする
    if (out.a === 0 && out.b === 0 && out.c === 0 && out.d === 0) out.d = 1;
    return out;
  }

  // 1つだけ引く純粋な関数：{ value: 0 以上 1 未満, rng: 新しい状態 }
  function float(state) {
    const r = stream(state);
    const value = r.float();
    return { value, rng: r.state() };
  }

  core.rng = { create, stream, float, isState, normalizeSeed, fork };
})(globalThis.Dopa);
