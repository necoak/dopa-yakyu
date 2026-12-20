// バランス検証（T-109）。docs/dev-plan.md 5節「バランス検証の2段階」、docs/api.md 14節
//
//   node tools/sim.mjs                 段階2：全機能での不変条件 I1〜I10 と M14・M15・M16 の目標（値と合否の表。4つとも
//                                      全部合格で終了コード0、1つでも不合格で1）
//   node tools/sim.mjs --stage1        段階1：参照モードで回し、tools/reference/balance_sim.py と比べる（3基準の合否）
//   node tools/sim.mjs --overview      概要の表だけ（--mode・--bonus で行を絞れる。--reference で参照モード）
//   node tools/sim.mjs --refuse        V8 の「指名を拒否して進んだときの見込み」を測る（M11、T-1106、D-110 (1)）。
//                                      高校・大学のドラフトで指名された人に拒否させ、最後までに入団する割合を数える。
//                                      測った値を src/engine/config.js の draft.refuseOutlook に写す
//
// 引数（--name value でも --name=value でもよい）
//   --seed N        先頭のシード（i 人目は seed + i。既定 1）。同じシードなら同じ結果（並列の数によらない）
//   --scale X       人数の倍率（既定 1。例：--scale 0.1 で約1/10の人数の試し回し）
//   --n N           概要の各行の人数（既定 config.sim.cli.stage2.n、段階1は config.sim.cli.stage1.n）
//   --n-big N       段階2で I4（通常・接待のチームメイトなし）と I8（通常 +9%）に使う行の人数（既定 nBig）
//   --n-i9 N        段階2で I9（通常 +9%。I8 と同じ行）に使う行の人数（既定 nI9。nBig 未満なら nBig。D-045）
//   --n-school N    段階2で高校の種類を固定する各種類の人数（既定 nSchool）
//   --n-reroll-best N  段階2の参考「引き直しでいちばんよいもの」の各行の人数（既定 nRerollBest。M14、X3、D-150 (6)。
//                      M16：config.sim.rerollBest.counts の回数ごとに1行）
//   --mode a,b      --overview の行のモード（normal,easy,veryEasy）
//   --bonus a,b     --overview の行のチームメイトボーナス（例 0,0.09）
//   --reference     --overview を参照モードで回す
//   --big-bonus X   段階2で I3・I8・I9 と上位の内訳・全国優勝の回数に使う行のチームメイトボーナスを X にする
//                   （既定は config.sim.invariants の値〔+9%〕。参考の測定用で、しきい値は変えない。M8、D-071 (3)。
//                    例：--big-bonus 0.135〔B評価3人が同じポジション〕、--big-bonus 0.15。範囲は0〜teammates.bonusCap、
//                    M16 で上限なし〔null〕なら0〜Dopa.engine.teammateBonusMax()〔core.teammates.bonusRangeMax〕）
//   --workers K     並列の数（既定は CPU の数。1 なら並列にしない）
//   --json          表の代わりに結果を JSON で出す
//
// エンジンは src/engine/order.json の順に vm で読み込む（ブラウザの ?sim と同じ Dopa.sim を使う）。
// 人数の多い計算は worker_threads で分ける。どの分け方でも、1人ずつの記録を人の順につないでから集計するので結果は同じ。
// 段階1の参照シミュレーションは python3 で tools/reference/balance_sim.py の career() を呼ぶ（行ごとに別のプロセス）。
//
// M9（D-078）：段階2と --overview の出力に、ルート別の表（指名率・総合・補正後の評価。高卒社会人は年齢別も。
// 高卒社会人は I10 の外の参考）、終わり方の理由別の人数、戦力外の段階・学年別の人数、段階ごとの立場の割合を足した。
// 段階2の「高校での全国優勝」はベンチ入りで出た大会も数え、レギュラーだけの数も参考に出す
//
// M14（X3、D-150 (6)）：段階2の出力に参考の表「4回引いていちばんよいもの」を足した（不変条件ではない。合否なし）。
// 不変条件は今までどおり引き直さない選手で測る
//
// M14（X4・X5、D-152 (3)）：段階2の出力に「M14 の目標」の表（X4a・X4b：上位1%〔+9%〕の 通常−接待・通常−超接待、
// X5：通常 +9% で突破した選手の割合とその内訳）を足した。合否つきで、I1〜I10 とは別に数える。終了コードは両方の合格で0。
// 概要の表に「突破」の列（1つ以上の能力が突破した選手の割合。突破が起きるモードの行だけ、ほかは「-」）を足した
// M14（T-1405、D-157 (4)）：「突破した選手の内訳」に段階ごとの突破の回数（突破のイベントの数）と突破した能力の数を足した
// （SimReport.extra.breakthrough.byStage）
//
// M15（D-172 (1)。docs/api.md 19.6）：段階2の出力に「M15 の目標」の表（Y2a〜Y2d：小学のレギュラー・ベンチ外、Y4a・Y4b：
// 部費ガチャの期待値と形、Y5：通常−超接待の上位1%の差、N1：通常・チームメイトなしの指名率）を足した。合否つきで、I1〜I10・
// M14 の目標とは別に数える。終了コードは3つとも全部合格で0。あわせて参考の表（合否なし）：小学の学年ごとの立場の割合
// （天才型とそれ以外）、小学で出た大会の回数の分布、部費ガチャの段階ごとの出た割合、超接待の寄せ方の効果（立場の割合と大会の段）
//
// M16（D-183〜D-189。docs/api.md 20.4）：段階2の出力に「M16 の目標」の表（Q3：通常・チームメイトなしのゾーンの年〔ケガの年と
// 伸ばせる能力がない年を除く〕に特大以上のリールが1本以上ある割合が100%）を足した。合否つきで、I1〜I10・M14・M15 の目標とは
// 別に数える。終了コードは4つとも全部合格で0。参考の表（合否なし）：チームメイト +25%・+36% の行（3モード。指名率・p50・p99）、
// 引き直し10回・50回でいちばんよいもの（config.sim.rerollBest.counts）、特殊能力の数の分布、ゾーンの年の集計（保証が起きた年の
// 割合、ゾーンの年の伸びの平均、保証で置き換えたリールの伸びの平均と +3 未満の割合）。X5 の上限は 4%（D-189）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_DIR = path.join(ROOT, 'src', 'engine');
const REFERENCE_DIR = path.join(ROOT, 'tools', 'reference');
// 1つの仕事の人数（並列の分け方。結果には影響しない。ゲームの数値ではない）
const TASK_SIZE = 2500;

function loadEngine() {
  const order = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'order.json'), 'utf8'));
  const context = vm.createContext({});
  for (const file of order) {
    const filename = path.join(ENGINE_DIR, file);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }
  return vm.runInContext('globalThis.Dopa', context);
}

// ---------------------------------------------------------------------------
// 引数
// ---------------------------------------------------------------------------

function usageError(message) {
  const err = new Error(message);
  err.usage = true;
  return err;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw usageError('知らない引数です: ' + a);
    const eq = a.indexOf('=');
    let key;
    let value;
    if (eq >= 0) {
      key = a.slice(2, eq);
      value = a.slice(eq + 1);
    } else {
      key = a.slice(2);
      const next = argv[i + 1];
      value = next !== undefined && !next.startsWith('--') ? (i++, next) : true;
    }
    out[key] = value;
  }
  return out;
}

const FLAGS = ['stage1', 'stage2', 'overview', 'reference', 'json', 'help', 'refuse'];
const VALUES = ['seed', 'scale', 'n', 'n-big', 'n-school', 'n-i9', 'n-reroll-best', 'mode', 'bonus', 'workers', 'big-bonus'];

function num(args, key, def) {
  if (args[key] === undefined) return def;
  const v = Number(args[key]);
  if (!Number.isFinite(v) || v <= 0) throw usageError('--' + key + ' は正の数にしてください: ' + args[key]);
  return v;
}

// シード：0 以上の整数
function seedArg(args) {
  if (args.seed === undefined) return 1;
  const v = Number(args.seed);
  if (!Number.isInteger(v) || v < 0) throw usageError('--seed は0以上の整数にしてください: ' + args.seed);
  return v;
}

// --big-bonus：0〜成長ボーナスの合計の上限の数。なければ null。上限は core.teammates.bonusRangeMax（teammates.bonusCap が
// 数ならその値、M16 で null〔上限なし〕なら teammateBonusMax。D-184・D-188 (1)：bonusCap をここで直接読まない）
function bigBonusArg(Dopa, args, C) {
  if (args['big-bonus'] === undefined) return null;
  const v = Number(args['big-bonus']);
  const hi = Dopa.core.teammates.bonusRangeMax(C);
  if (args['big-bonus'] === true || !Number.isFinite(v) || v < 0 || v > hi) {
    throw usageError('--big-bonus は0〜' + hi + 'の数にしてください: ' + args['big-bonus']);
  }
  return v;
}

// --big-bonus のときの config：I3・I8・I9 のボーナスを X にし、概要の行に X を足す（しきい値は変えない）。
// ゲームの規則の値は変えないので、worker は既定の config のままで同じ結果になる（行のボーナスは spec が持つ）
function bigBonusConfig(Dopa, x) {
  const C = Dopa.config;
  const I = C.sim.invariants;
  const bonuses = C.sim.overviewTeammateBonuses.slice();
  if (!bonuses.some((b) => Math.abs(b - x) < 1e-9)) bonuses.push(x);
  bonuses.sort((a, b) => a - b);
  return Dopa.createConfig({
    sim: {
      overviewTeammateBonuses: bonuses,
      invariants: {
        I3: Object.assign({}, I.I3, { bonus: x }),
        I8: Object.assign({}, I.I8, { bonus: x }),
        I9: Object.assign({}, I.I9, { bonus: x }),
      },
    },
  });
}

function list(args, key) {
  if (args[key] === undefined || args[key] === true) return null;
  return String(args[key]).split(',').map((s) => s.trim()).filter((s) => s !== '');
}

// ---------------------------------------------------------------------------
// 並列に回す
// ---------------------------------------------------------------------------

// jobs：[{ spec, reference }]。戻り値：各 job の Acc（人の順）
async function simulateAll(Dopa, jobs, workers, progress) {
  const tasks = [];
  jobs.forEach((job, j) => {
    for (let from = 0; from < job.spec.n; from += TASK_SIZE) {
      tasks.push({ id: tasks.length, job: j, reference: job.reference, spec: job.spec, from, to: Math.min(job.spec.n, from + TASK_SIZE) });
    }
  });
  const total = jobs.reduce((a, j) => a + j.spec.n, 0);
  const results = new Array(tasks.length);
  let done = 0;
  if (workers <= 1) {
    const configs = { false: Dopa.config, true: Dopa.createConfig(Dopa.configPatches.reference) };
    for (const t of tasks) {
      results[t.id] = Dopa.core.sim.simulate(t.spec, t.from, t.to, configs[!!t.reference]);
      done += t.to - t.from;
      progress(done, total);
    }
  } else {
    await runTasksInWorkers(tasks, workers, results, (n) => {
      done += n;
      progress(done, total);
    });
  }
  const accs = jobs.map(() => Dopa.core.sim.emptyAcc());
  for (const t of tasks) Dopa.core.sim.mergeAcc(accs[t.job], results[t.id]);
  return accs;
}

// V8 の見込みの測定（M11、T-1106。D-110 (1)）：specs は RefuseSpec の配列。戻り値は各 spec の測定の結果。
// 足し算だけの集計なので、分け方によらず同じ seed なら同じ結果になる
async function refuseAll(Dopa, specs, workers, progress) {
  const S = Dopa.core.sim;
  const tasks = [];
  specs.forEach((spec, j) => {
    for (let from = 0; from < spec.n; from += TASK_SIZE) {
      tasks.push({ id: tasks.length, job: j, refuse: true, spec, from, to: Math.min(spec.n, from + TASK_SIZE) });
    }
  });
  const total = specs.reduce((a, s) => a + s.n, 0);
  const results = new Array(tasks.length);
  let done = 0;
  if (workers <= 1) {
    for (const t of tasks) {
      results[t.id] = S.refuseSimulate(t.spec, t.from, t.to, Dopa.config);
      done += t.to - t.from;
      progress(done, total);
    }
  } else {
    await runTasksInWorkers(tasks, workers, results, (n) => {
      done += n;
      progress(done, total);
    });
  }
  const accs = specs.map(() => S.emptyRefuseAcc());
  for (const t of tasks) S.mergeRefuseAcc(accs[t.job], results[t.id]);
  return specs.map((spec, j) => S.finishRefuse(spec, accs[j]));
}

// worker に tasks を配る（結果は results[task.id] に入れる）。simulateAll と refuseAll の共通部分
function runTasksInWorkers(tasks, workers, results, onDone) {
  return new Promise((resolve, reject) => {
    let next = 0;
    let running = 0;
    let failed = false;
    const pool = [];
    const feed = (w) => {
      if (failed) return;
      if (next >= tasks.length) {
        if (running === 0) {
          for (const x of pool) x.terminate();
          resolve();
        }
        return;
      }
      const t = tasks[next++];
      running++;
      w.postMessage({ id: t.id, reference: t.reference, refuse: t.refuse, spec: t.spec, from: t.from, to: t.to });
    };
    const count = Math.min(workers, tasks.length);
    for (let i = 0; i < count; i++) {
      const w = new Worker(fileURLToPath(import.meta.url));
      pool.push(w);
      w.on('message', (msg) => {
        running--;
        if (msg.error) {
          failed = true;
          for (const x of pool) x.terminate();
          reject(new Error(msg.error));
          return;
        }
        results[msg.id] = msg.acc;
        const t = tasks[msg.id];
        onDone(t.to - t.from);
        feed(w);
      });
      w.on('error', (err) => {
        failed = true;
        for (const x of pool) x.terminate();
        reject(err);
      });
    }
    if (count === 0) resolve();
    for (const w of pool) feed(w);
  });
}

async function runSpecs(Dopa, jobs, workers, progress) {
  const accs = await simulateAll(Dopa, jobs, workers, progress);
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  return jobs.map((job, j) => Dopa.core.sim.finish(job.spec, accs[j], job.reference ? ref : Dopa.config));
}

function makeProgress(enabled) {
  let last = -1;
  return (done, total) => {
    if (!enabled) return;
    const p = Math.floor((done / total) * 100);
    if (p === last) return;
    last = p;
    process.stderr.write('\r計算中 ' + p + '%（' + done + '/' + total + '人）');
    if (done >= total) process.stderr.write('\r' + ' '.repeat(40) + '\r');
  };
}

// ---------------------------------------------------------------------------
// 参照シミュレーション（python3、tools/reference/balance_sim.py の career() をそのまま使う）
// ---------------------------------------------------------------------------

const PY_ROW = `
import sys, json, random
sys.path.insert(0, sys.argv[1])
import balance_sim as B
mode, b, n, seed = sys.argv[2], float(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
random.seed(seed)
M = B.MODES[mode]
counts, sums, fin = {}, {}, []
for _ in range(n):
    r, P, st, log = B.career(M, b)
    o = B.mean(st)
    counts[r] = counts.get(r, 0) + 1
    sums[r] = sums.get(r, 0.0) + o
    fin.append(o)
fin.sort()
print(json.dumps({"n": n, "counts": counts, "sums": sums, "p50": B.pct(fin, .5), "p99": B.pct(fin, .99), "max": fin[-1], "mean": sum(fin) / n}, ensure_ascii=False))
`;
// 参照シミュレーションのルートの呼び名 → エンジンのルート（docs/api.md 3節）
const PY_ROUTES = { 高卒: 'high', 大卒: 'university', '高→社': 'workHigh', '大→社': 'workUniv', 失敗: 'undrafted' };

function runPython(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-X', 'utf8', '-c', PY_ROW, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => reject(new Error('python3 を起動できません: ' + e.message)));
    child.on('close', (code) => {
      if (code !== 0) reject(new Error('参照シミュレーションが失敗しました（終了コード ' + code + '）\n' + err));
      else resolve(JSON.parse(out.trim().split('\n').pop()));
    });
  });
}

// rows：[{ mode, teammateBonus }]。参照シミュレーションのモード名は config.modes[mode].label（通常・接待・超接待）
async function referenceRows(Dopa, rows, n, seed, workers) {
  const C = Dopa.config;
  const out = new Array(rows.length);
  let next = 0;
  async function lane() {
    while (next < rows.length) {
      const i = next++;
      const row = rows[i];
      // 行ごとに別のシード（seed + 行の番号）。Python の random.seed に渡す
      const raw = await runPython([REFERENCE_DIR, C.modes[row.mode].label, String(row.teammateBonus), String(n), String(seed + i)]);
      const routes = {};
      for (const k of Dopa.core.sim.ROUTE_KEYS) routes[k] = { count: 0, meanOverall: null };
      for (const [label, count] of Object.entries(raw.counts)) {
        const k = PY_ROUTES[label];
        if (!k) throw new Error('参照シミュレーションの知らないルートです: ' + label);
        routes[k] = { count, meanOverall: raw.sums[label] / count };
      }
      out[i] = {
        mode: row.mode,
        teammateBonus: row.teammateBonus,
        n: raw.n,
        draftRate: 1 - routes.undrafted.count / raw.n,
        routes,
        finalOverall: { mean: raw.mean, p50: raw.p50, p99: raw.p99, max: raw.max },
      };
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(workers, rows.length)) }, lane));
  return out;
}

// ---------------------------------------------------------------------------
// 表の出力
// ---------------------------------------------------------------------------

// 全角を2桁として数える
function width(s) {
  let w = 0;
  for (const ch of String(s)) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦←-⇿−　-〿]/.test(ch) ? 2 : 1;
  return w;
}

function pad(s, w, right) {
  const t = String(s);
  const fill = ' '.repeat(Math.max(0, w - width(t)));
  return right ? fill + t : t + fill;
}

// rows：文字列の配列の配列（1行目は見出し）。right：右寄せにする列の番号
function table(rows, right) {
  const ws = [];
  for (const r of rows) r.forEach((c, i) => (ws[i] = Math.max(ws[i] || 0, width(c))));
  return rows.map((r) => r.map((c, i) => pad(c, ws[i], right && right.includes(i))).join('  ').replace(/\s+$/, '')).join('\n');
}

const pct = (v, d = 1) => (v === null || v === undefined ? '-' : (v * 100).toFixed(d) + '%');
const fx = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : v.toFixed(d));
const sgn = (v, d = 1) => (v === null || v === undefined ? '-' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d));
const ok = (p) => (p === null || p === undefined ? '対象外' : p ? '合格' : '不合格');

function modeLabel(C, m) {
  return C.modes[m].label;
}

// +9%、+13.5%（小数1桁まで。末尾の0は付けない）
function bonusLabel(b) {
  return '+' + String(Math.round(b * 1000) / 10) + '%';
}

function bandLabel(b) {
  const lo = Math.ceil(b.lo);
  const hi = Math.ceil(b.hi) - 1;
  const s = (v) => (v > 0 ? '+' + v : v < 0 ? '−' + -v : '±0');
  return b.hi >= 99 ? s(lo) + '以上' : s(lo) + '〜' + s(hi);
}

const ROUTES4 = ['high', 'university', 'workHigh', 'workUniv'];
// 表の見出しに使う短いルート名（表示だけ。参照シミュレーションの出力と同じ呼び方）
const SHORT = { high: '高卒', university: '大卒', workHigh: '高→社', workUniv: '大→社' };

// 概要の表（2つ）：指名率と最終総合の分位 / ルート別の最終総合の平均（入団した人は入団時の伸びのあと）と補正後の評価の平均
function overviewTable(C, rows) {
  const key = (r) => [modeLabel(C, r.mode), bonusLabel(r.teammateBonus), String(r.n)];
  // M14（X5）：突破した選手の割合（突破が起きるモードの行だけ。ほかは「-」）
  const breaks = (r) => (r.extra.breakthrough && r.extra.breakthrough.enabled ? pct(r.extra.breakthrough.rate, 2) : '-');
  const a = [['モード', 'TM', '人数', '指名率'].concat(ROUTES4.map((k) => SHORT[k]), ['p50', 'p95', 'p99', 'p99.9', '最高', '突破'])].concat(
    rows.map((r) =>
      key(r)
        .concat([pct(r.draftRate)], ROUTES4.map((k) => pct(r.routes[k].rate)))
        .concat([fx(r.extra.quantiles.p50), fx(r.extra.quantiles.p95), fx(r.extra.quantiles.p99), fx(r.extra.quantiles.p999), fx(r.finalOverall.max), breaks(r)])
    )
  );
  const mean = (r, k, f) => (r.routes[k].count ? fx(r.routes[k][f]) : '-');
  // M6（D-053）：引退した人は保存しないので評価はない。最終総合の平均だけを出す
  const b = [['モード', 'TM', '人数'].concat(ROUTES4.map((k) => '総合 ' + SHORT[k]), ['総合 引退'], ROUTES4.map((k) => '評価 ' + SHORT[k]))].concat(
    rows.map((r) => key(r).concat(ROUTES4.map((k) => mean(r, k, 'meanOverall')), [mean(r, 'undrafted', 'meanOverall')], ROUTES4.map((k) => mean(r, k, 'meanEval'))))
  );
  const right = (n) => Array.from({ length: n }, (_, i) => i).filter((i) => i >= 2);
  return table(a, right(a[0].length)) + '\n\n' + table(b, right(b[0].length));
}

function schoolTable(Dopa, C, sch) {
  const types = Dopa.core.sim.schoolTypes(C);
  const head = ['入学時（基準' + sch[types[0]].extra.entryBase + 'との差）'].concat(types.map((t) => C.schools.types[t].label + ' 指名率/中央/上位5%（人数）'));
  const bands = sch[types[0]].extra.entryBands;
  const body = bands.map((b, i) =>
    [bandLabel(b)].concat(
      types.map((t) => {
        const x = sch[t].extra.entryBands[i];
        return x.n ? pct(x.rate) + ' / ' + fx(x.p50, 0) + ' / ' + fx(x.p95, 0) + '（' + x.n + '）' : '-';
      })
    )
  );
  body.push(['全体（最終総合 中央/上位5%）'].concat(types.map((t) => pct(sch[t].draftRate) + ' / ' + fx(sch[t].extra.quantiles.p50) + ' / ' + fx(sch[t].extra.quantiles.p95))));
  return table([head].concat(body), [1, 2, 3, 4]);
}

function topTable(C, r) {
  const head = ['範囲', '人数', '総合', '天才型', '強豪1年レギュラー', '両方', '高校で全国優勝'];
  const body = r.extra.top.map((t) => [
    '上位' + t.share * 100 + '%',
    String(t.count),
    t.threshold === null ? '-' : fx(t.threshold) + '以上',
    pct(t.genius),
    pct(t.eliteYear1),
    pct(t.both),
    pct(t.hsNationalWin),
  ]);
  const p = r.extra.population;
  body.push(['全体', String(r.n), '', pct(p.genius, 2), pct(p.eliteYear1, 2), pct(p.both, 2), pct(p.hsNationalWin, 2)]);
  return table([head].concat(body), [1, 2, 3, 4, 5, 6]);
}

function winsTable(r) {
  const w = r.extra.hsNationalWins;
  const head = ['回数'].concat(w.byWins.map((_, i) => i + '回'));
  const rows = [head, ['全国優勝の回数'].concat(w.byWins.map(String)), ['最長の連覇'].concat(w.byStreak.map(String))];
  if (w.regularOnly) {
    rows.push(['（参考）レギュラーだけの回数'].concat(w.regularOnly.byWins.map(String)));
    rows.push(['（参考）レギュラーだけの連覇'].concat(w.regularOnly.byStreak.map(String)));
  }
  return table(rows, w.byWins.map((_, i) => i + 1));
}

// M9：ルート別の表（1行の SimReport。入団の年齢ごとの行も。年齢が1つのルートはまとめの行だけ）
function routeAgeTable(C, r) {
  const head = ['ルート', '入団の年齢', '人数', '指名率', '総合の平均', '補正後の評価の平均'];
  const body = [];
  for (const k of ROUTES4) {
    const x = r.routes[k];
    body.push([C.draft.routeLabels[k] + (C.sim.invariants.I10.routes.includes(k) ? '' : '（参考）'), '全体', String(x.count), pct(x.rate), x.count ? fx(x.meanOverall, 2) : '-', x.count ? fx(x.meanEval, 2) : '-']);
    const byAge = (r.extra.routesByAge && r.extra.routesByAge[k]) || {};
    const ages = Object.keys(byAge).map(Number).sort((a, b) => a - b);
    if (ages.length <= 1) continue;
    for (const a of ages) {
      const y = byAge[a];
      body.push(['', a + '歳', String(y.count), pct(y.rate, 2), y.count ? fx(y.meanOverall, 2) : '-', y.count ? fx(y.meanEval, 2) : '-']);
    }
  }
  body.push(['引退', '', String(r.routes.undrafted.count), pct(r.routes.undrafted.rate), r.routes.undrafted.count ? fx(r.routes.undrafted.meanOverall, 2) : '-', '-']);
  return table([head].concat(body), [2, 3, 4, 5]);
}

// M9：終わり方の理由別の人数
function endingTable(C, r) {
  const e = r.extra.endings || {};
  const keys = Object.keys(e);
  return table([['終わり方'].concat(keys.map((k) => C.draft.endingLabels[k] || k)), ['人数'].concat(keys.map((k) => String(e[k]))), ['割合'].concat(keys.map((k) => pct(e[k] / r.n, 2)))], keys.map((_, i) => i + 1));
}

// M9：戦力外の段階・学年別の人数（その段階に入った人数に対する割合と、全体に対する割合）
function releasedTable(C, r) {
  const rel = r.extra.released;
  if (!rel) return '-';
  const head = ['段階', '入った人数', '年の終わり', '基準', '戦力外', '入った人に対して', '全体に対して'];
  const body = [];
  for (const st of Object.keys(rel)) {
    if (st === 'entered') continue;
    const entered = rel.entered[st] || 0;
    const th = C.draft.release.thresholds[st] || [];
    let sum = 0;
    rel[st].forEach((cnt, i) => {
      sum += cnt;
      body.push([C.timeline.stages[st].label, i === 0 ? String(entered) : '', (i + 1) + '年目', th[i] === undefined ? '-' : String(th[i]), String(cnt), pct(entered ? cnt / entered : null, 2), pct(cnt / r.n, 2)]);
    });
    body.push([C.timeline.stages[st].label, rel[st].length === 0 ? String(entered) : '', '計', '', String(sum), pct(entered ? sum / entered : null, 2), pct(sum / r.n, 2)]);
  }
  return table([head].concat(body), [1, 3, 4, 5, 6]);
}

// M9：段階ごとの立場の割合（その段階の全部の年で数える）
function rolesTable(C, r) {
  const roles = r.extra.roles;
  if (!roles) return '-';
  const keys = ['regular', 'bench', 'out'];
  const head = ['段階', '年数'].concat(keys.map((k) => C.schools.roles[k].label));
  const body = Object.keys(roles).map((st) => [C.timeline.stages[st].label, String(roles[st].years)].concat(keys.map((k) => pct(roles[st][k], 2))));
  return table([head].concat(body), [1, 2, 3, 4]);
}

// M9：1行の SimReport の追加の表をまとめる
function m9Tables(C, r, title) {
  const out = [];
  out.push('[ルート別]（' + title + '）指名率・総合の平均〔入団時の伸びのあと〕・補正後の評価の平均。高卒社会人は入団の年齢別も（I10 の外の参考）');
  out.push(routeAgeTable(C, r));
  out.push('');
  out.push('[終わり方]（' + title + '）');
  out.push(endingTable(C, r));
  out.push('');
  out.push('[戦力外]（' + title + '）段階・学年別。基準はモードの補正の前');
  out.push(releasedTable(C, r));
  out.push('');
  out.push('[立場の割合]（' + title + '）段階ごと、その段階の全部の年で数える');
  out.push(rolesTable(C, r));
  return out.join('\n');
}

function boundaryTable(C, rows, modes) {
  const head = ['モード', '人数', 'すぐ下（帯/人数/指名率）', 'すぐ上（帯/人数/指名率）', '上 − 下'];
  const body = modes.map((m) => {
    const r = rows.find((x) => x.mode === m && x.teammateBonus === 0);
    const b = r.extra.boundary;
    const cell = (x) => x.lo + '〜' + x.hi + ' / ' + x.n + ' / ' + pct(x.rate);
    const d = b.below.rate !== null && b.above.rate !== null ? (b.above.rate - b.below.rate) * 100 : null;
    return [modeLabel(C, m), String(r.n), cell(b.below), cell(b.above), d === null ? '-' : sgn(d) + 'pt'];
  });
  return table([head].concat(body), [1, 4]);
}

// M14（X3、D-150 (6)）：参考「引き直しでいちばんよいもの」。同じモード・ボーナスの引き直さない行（概要の行）と並べる。
// M16（D-183 (4)・D-188 (1)）：行ごとの引き直しの回数は SimReport.extra.rerollBest（config.sim.rerollBest.counts。
// player.reroll.max はここで読まない）
function rerollBestText(C, overview, rows) {
  const head = ['抽選', '人数', '天才型', '指名率', 'p50', 'p99', 'p99.9', '最高'];
  const line = (label, r) => [label, String(r.n), pct(r.extra.population.genius, 2), pct(r.draftRate), fx(r.extra.quantiles.p50), fx(r.extra.quantiles.p99), fx(r.extra.quantiles.p999), fx(r.finalOverall.max)];
  const body = [];
  const seen = new Set();
  for (const r of rows) {
    const key = r.mode + ' ' + r.teammateBonus;
    const base = overview.find((x) => x.mode === r.mode && Math.abs(x.teammateBonus - r.teammateBonus) < 1e-9);
    if (base && !seen.has(key)) body.push(line(modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus) + '・引き直さない', base));
    seen.add(key);
    body.push(line(modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus) + '・引き直し' + r.extra.rerollBest + '回でいちばんよい', r));
  }
  const counts = rows.map((r) => r.extra.rerollBest + '回').join('・');
  return [
    '[参考] 引き直しでいちばんよいもの（M14 の X3、D-150 (6)、M16 の Q1。不変条件ではない）：最初の抽選と引き直し（' + counts + '）の中から、天才型 → 初期の総合 → 才の数−マイナスの数 の順でいちばんよい抽選で続けたとき。最終総合の分位',
    table([head].concat(body), [1, 2, 3, 4, 5, 6, 7]),
  ].join('\n');
}

// M16（D-184 (5)。docs/api.md 20.4）：参考の行（3モード × config.sim.referenceTeammateBonuses）。指名率・p50・p99。合否なし
function referenceBonusTable(C, rows) {
  const head = ['モード', 'TM', '人数', '指名率', 'p50', 'p99', '突破'];
  const breaks = (r) => (r.extra.breakthrough && r.extra.breakthrough.enabled ? pct(r.extra.breakthrough.rate, 2) : '-');
  const body = rows.map((r) => [modeLabel(C, r.mode), bonusLabel(r.teammateBonus), String(r.n), pct(r.draftRate), fx(r.extra.quantiles.p50), fx(r.extra.quantiles.p99), breaks(r)]);
  return table([head].concat(body), [2, 3, 4, 5, 6]);
}

// M16 の目標の値を1行の文字列に（D-187 (1)）
function m16GoalValue(C, item) {
  const v = item.result.value;
  const d = item.result.detail;
  const G = C.sim.m16Goals;
  switch (item.id) {
    case 'Q3':
      return (d ? d.hit + '年 / ' + d.eligible + '年 = ' : '') + pct(v, 2) + '（' + pct(G.zoneHit.min, 0) + '以上）';
    default:
      return JSON.stringify(v);
  }
}

// M16（参考。D-187 (2)・D-188 (2)(3)）：特殊能力の数の分布（行ごと）
function abilityCountTable(C, rows) {
  const top = C.sim.m16Reference.abilityCountTop;
  const head = ['行', '人数'].concat(Array.from({ length: top }, (_, k) => k + 'つ'), [top + 'つ以上', 'いちばん多い', '平均']);
  const body = rows.map((r) => {
    const m = r.extra.m16;
    return [modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus), String(r.n)]
      .concat(m.abilityCounts.map((c) => pct(r.n > 0 ? c / r.n : null, 2)), [m.abilityMax === null ? '-' : String(m.abilityMax), fx(m.abilityMean, 2)]);
  });
  return table([head].concat(body), Array.from({ length: head.length - 1 }, (_, i) => i + 1));
}

// M16（参考。D-187 (2)・D-188 (2)）：ゾーンの年の集計（行ごと）
function zoneTable(C, rows) {
  const small = C.sim.m16Reference.smallGain;
  const head = ['行', 'ゾーンの年', '1人あたり', '判定の対象', '特大以上あり', '保証が起きた年', 'ゾーンの年の伸び', '保証のリールの伸び', '+' + small + '未満'];
  const body = rows.map((r) => {
    const z = r.extra.m16.zone;
    return [
      modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus),
      String(z.years),
      fx(r.n > 0 ? z.years / r.n : null, 2),
      String(z.eligible),
      pct(z.hitRate, 2),
      pct(z.boostRate, 2) + '（' + z.boosts + '）',
      fx(z.gainMean, 2),
      fx(z.boostGainMean, 2),
      pct(z.boostSmallRate, 2) + '（' + z.boostSmall + '）',
    ];
  });
  return table([head].concat(body), [1, 2, 3, 4, 5, 6, 7, 8]);
}

// M14 の目標の値を1行の文字列に（D-152 (3)）
function goalValue(C, item) {
  const v = item.result.value;
  switch (item.id) {
    case 'X4a':
    case 'X4b': {
      const other = item.id === 'X4a' ? 'easy' : 'veryEasy';
      return modeLabel(C, 'normal') + ' ' + fx(v.p99.normal) + ' − ' + modeLabel(C, other) + ' ' + fx(v.p99[other]) + ' = ' + fx(v.gap) + '（' + v.range.min + '〜' + v.range.max + '）';
    }
    case 'X5': {
      const d = item.result.detail;
      const t = C.sim.m14Goals.breakthrough;
      return (d ? d.count + '人 / ' + item.n + '人 = ' : '') + pct(v, 2) + '（' + pct(t.min, 1) + '〜' + pct(t.max, 1) + '）';
    }
    default:
      return JSON.stringify(v);
  }
}

// M15 の目標の値を1行の文字列に（D-172 (1)）
function m15GoalValue(C, item) {
  const v = item.result.value;
  const G = C.sim.m15Goals;
  switch (item.id) {
    case 'Y2a':
      return pct(v) + '（' + pct(G.kidsYear1.genius.min, 0) + '以上）';
    case 'Y2b':
      return pct(v) + '（' + pct(G.kidsYear1.nonGenius.max, 0) + '以下）';
    case 'Y2c':
      return pct(v) + '（' + pct(G.kidsYear6.min, 0) + '〜' + pct(G.kidsYear6.max, 0) + '）';
    case 'Y2d':
      return '最大 ' + pct(v) + '（学年ごと ' + item.result.detail.map((x) => pct(x)).join('・') + '。' + pct(G.kidsOut.max, 0) + '以下）';
    case 'Y4a':
      return fx(v, 3) + '（' + G.poorLuckMean.min + '〜' + G.poorLuckMean.max + '）';
    case 'Y4b': {
      const c = v.checks;
      const mark = (b) => (b ? '○' : '×');
      return '大ハズレ ' + mark(c.bigBust) + '・大当たりがいちばん少ない ' + mark(c.jackpotSmallest) + '・' + modeLabel(C, G.poorLuckShape.mode) + 'の期待値 ' + fx(v.veryEasy.mean, 3) + ' ＞ 通常 ' + fx(v.normal.mean, 3) + ' ' + mark(c.veryEasyHigher);
    }
    case 'Y5':
      return modeLabel(C, 'normal') + ' ' + fx(v.normal) + ' − ' + modeLabel(C, 'veryEasy') + ' ' + fx(v.veryEasy) + ' = ' + fx(v.gap) + '（' + G.veryEasyGap.min + '〜' + G.veryEasyGap.max + '）';
    case 'N1':
      return pct(v) + '（' + pct(G.draftRate.min, 0) + '〜' + pct(G.draftRate.max, 0) + '）';
    default:
      return JSON.stringify(v);
  }
}

// M15（参考）：小学の学年ごとの立場の割合（天才型・天才型でない選手・全体）。r は1行の SimReport
function kidsRolesTable(C, r) {
  const kr = r.extra.m15.kidsRoles;
  const grades = kr.all.map((_, y) => kidsGradeLabel(C, y + 1));
  const head = ['選手', '人数'].concat(grades.map((g) => g + '（レ/ベ/外）'));
  const line = (label, rows) => [label, String(rows[0].n)].concat(rows.map((x) => (x.n ? pct(x.regular) + ' / ' + pct(x.bench) + ' / ' + pct(x.out) : '-')));
  return table([head, line('天才型', kr.genius), line('天才型でない', kr.nonGenius), line('全体', kr.all)], [1]);
}

// 学年の呼び名（小1 など。config.timeline.gradeLabels の小学の形）。表示だけ
function kidsGradeLabel(C, year) {
  const g = C.timeline.gradeLabels && C.timeline.gradeLabels.elementary;
  return g ? (g.prefix || '') + year + (g.suffix || '') : '小' + year;
}

// M15（参考）：小学で出た大会の回数の分布（行ごと）
function kidsToursTable(C, rows) {
  const max = Math.max(...rows.map((r) => r.extra.m15.kidsTournaments.length));
  const head = ['行', '人数'].concat(Array.from({ length: max }, (_, k) => k + '回'));
  const body = rows.map((r) => [modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus), String(r.n)].concat(Array.from({ length: max }, (_, k) => pct((r.extra.m15.kidsTournaments[k] || 0) / r.n))));
  return table([head].concat(body), Array.from({ length: max + 1 }, (_, i) => i + 1));
}

// M15（参考）：部費ガチャの段階ごとの出た割合（行ごと。無名校で過ごした年で数える）
function poorLuckTable(C, rows) {
  const ids = C.schools.poorLuck.map((l) => l.id);
  const head = ['行', '無名校の年数'].concat(C.schools.poorLuck.map((l) => l.label));
  const body = rows.map((r) => {
    const p = r.extra.m15.poorLuck;
    return [modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus), String(p.total)].concat(ids.map((_, i) => (p.total ? pct(p.years[i] / p.total) : '-')));
  });
  return table([head].concat(body), Array.from({ length: ids.length + 1 }, (_, i) => i + 1));
}

// M15（参考）：超接待の寄せ方の効果。行ごとの段階ごとのレギュラーの割合と、出た大会の段の分布
function luckEffectTable(C, rows) {
  const stages = Object.keys(C.timeline.stages);
  const head = ['行'].concat(stages.map((st) => C.timeline.stages[st].label + ' レギュラー'));
  const body = rows.map((r) => [modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus)].concat(stages.map((st) => pct(r.extra.roles[st] && r.extra.roles[st].regular))));
  const tHead = ['行', '大会の数'].concat(C.tournament.tiers.map((t) => t.label));
  const tBody = rows.map((r) => {
    const m = r.extra.m15;
    return [modeLabel(C, r.mode) + ' ' + bonusLabel(r.teammateBonus), String(m.tiersTotal)].concat(m.tiers.map((c) => (m.tiersTotal ? pct(c / m.tiersTotal) : '-')));
  });
  return table([head].concat(body), stages.map((_, i) => i + 1)) + '\n' + table([tHead].concat(tBody), Array.from({ length: tHead.length - 1 }, (_, i) => i + 1));
}

// M14（X5）：突破した選手の内訳（突破した選手の中の割合と、全体での割合）
function breakthroughTable(C, r) {
  const d = r.extra.breakthrough;
  const p = r.extra.population;
  const head = ['範囲', '人数', '天才型', '強豪1年レギュラー', '両方', '突破した能力の数（平均）'];
  const body = [
    ['突破した選手', String(d.count), pct(d.genius), pct(d.eliteYear1), pct(d.both), fx(d.stats, 2)],
    ['全体', String(r.n), pct(p.genius, 2), pct(p.eliteYear1, 2), pct(p.both, 2), ''],
  ];
  const counts = d.byCount.map((c, k) => k + '個 ' + c + '人').join('、');
  // M14（T-1405、D-157 (4)）：段階ごとの突破の回数（突破のイベントの数）と突破した能力の数
  const stages = Object.keys(d.byStage || {}).map((st) => C.timeline.stages[st].label + ' ' + d.byStage[st].events + '回（' + d.byStage[st].stats + '能力）').join('、');
  return table([head].concat(body), [1, 2, 3, 4, 5]) + '\n突破した能力の数ごとの人数：' + counts + '\n段階ごとの突破の回数（能力の数）：' + stages;
}

// 不変条件の値を1行の文字列に
function invariantValue(C, item) {
  const v = item.result.value;
  const I = C.sim.invariants;
  switch (item.id) {
    case 'I1':
      return pct(v) + '（' + pct(I.I1.min, 0) + '〜' + pct(I.I1.max, 0) + '）';
    case 'I2':
      return '接待 ' + pct(v.easy) + '（' + pct(I.I2.easy.min, 0) + '〜' + pct(I.I2.easy.max, 0) + '）、超接待 ' + pct(v.veryEasy) + '（' + pct(I.I2.veryEasy.min, 0) + '以上）';
    case 'I3':
      return I.I3.order.map((m) => modeLabel(C, m) + ' ' + fx(v.p99[m])).join(' ＞ ') + '（差 ' + v.gaps.map((g) => fx(g)).join('・') + '、' + I.I3.minGap + '以上）';
    case 'I4':
      return Object.keys(v.byMode)
        .map((m) => modeLabel(C, m) + ' 下' + pct(v.byMode[m].below) + '→上' + pct(v.byMode[m].above) + '（' + (v.diffs[m] === null ? '-' : sgn(v.diffs[m] * 100) + 'pt') + '）')
        .join('、') + '（−' + I.I4.maxDrop * 100 + 'pt まで）';
    case 'I5': {
      const s = (m) => Object.keys(m).map((t) => C.schools.types[t].label + pct(m[t])).join(' ');
      return '高い帯 ' + s(v.high) + ' ／ 低い帯 ' + s(v.low);
    }
    case 'I6': {
      const bad = v.bands.filter((b) => !b.ok).map((b) => bandLabel(b));
      return '中央 貧乏' + fx(v.poor.p50, 2) + '・普通' + fx(v.public.p50, 2) +
        '、上位5% 貧乏' + fx(v.poor.p95, 2) + '・普通' + fx(v.public.p95, 2) +
        '（差 ' + sgn(v.topDiff, 2) + '、−' + fx(v.topTolerance, 2) + ' まで）' +
        '、+3以上で最高の帯 ' + (bad.length ? bad.join('・') : 'なし');
    }
    case 'I7':
      return v === null ? '比べられる帯なし' : '最大の差 ' + fx(v.diff * 100) + 'pt（' + bandLabel(v) + '）（' + I.I7.minDiff * 100 + 'pt以上）';
    case 'I8':
      return '上位0.1% ' + pct(v.top) + ' ／ 全体 ' + pct(v.population, 2) + ' = ' + (v.ratio === null ? '-' : fx(v.ratio) + '倍') + '（' + I.I8.minRatio + '倍以上）';
    case 'I9':
      return v.count + '人 / ' + v.n + '人 = 10万人あたり ' + fx(v.perUnit) + '人（0〜' + I.I9.max + '人）';
    case 'I10':
      return Object.keys(v.means).map((k) => C.draft.routeLabels[k] + ' ' + fx(v.means[k])).join('・') + '（幅 ' + fx(v.spread) + '、' + I.I10.maxSpread + '以内）';
    default:
      return JSON.stringify(v);
  }
}

// ---------------------------------------------------------------------------
// 各コマンド
// ---------------------------------------------------------------------------

async function stage2(Dopa, args, workers) {
  const bigBonus = bigBonusArg(Dopa, args, Dopa.config);
  const C = bigBonus === null ? Dopa.config : bigBonusConfig(Dopa, bigBonus);
  const seed = seedArg(args);
  const plan = Dopa.sim.stage2Plan({ seed, scale: num(args, 'scale', 1), n: num(args, 'n'), nBig: num(args, 'n-big'), nSchool: num(args, 'n-school'), nI9: num(args, 'n-i9'), nRerollBest: num(args, 'n-reroll-best') }, C);
  const jobs = plan.overview.concat(plan.schools, plan.rerollBest, plan.reference).map((spec) => ({ spec, reference: false }));
  const t0 = Date.now();
  const reports = await runSpecs(Dopa, jobs, workers, makeProgress(!args.json && process.stderr.isTTY));
  const seconds = (Date.now() - t0) / 1000;
  const overview = reports.slice(0, plan.overview.length);
  const schools = {};
  plan.schools.forEach((s, i) => (schools[s.forcedSchools.high] = reports[plan.overview.length + i]));
  const at = plan.overview.length + plan.schools.length;
  const rerollBest = reports.slice(at, at + plan.rerollBest.length);
  const reference = reports.slice(at + plan.rerollBest.length);
  const judged = Dopa.sim.stage2({ overview, schools }, C);
  const allPass = judged.pass && judged.goals.pass && judged.m15Goals.pass && judged.m16Goals.pass;
  if (args.json) {
    process.stdout.write(JSON.stringify({ stage: 2, seed, workers, seconds, bigBonus, overview, schools, rerollBest, reference, invariants: judged }, null, 1) + '\n');
    return allPass ? 0 : 1;
  }
  const I = C.sim.invariants;
  const big = overview.find((r) => r.mode === I.I8.mode && r.teammateBonus === I.I8.bonus);
  const i4n = Math.min(...I.I4.modes.map((m) => overview.find((r) => r.mode === m && r.teammateBonus === I.I4.bonus).n));
  const out = [];
  out.push('ドパ球 バランス検証 段階2：全機能での不変条件（docs/dev-plan.md 5節）');
  if (bigBonus !== null) {
    out.push('参考の測定（--big-bonus）：I3・I8・I9 と上位の内訳・全国優勝の回数の行のチームメイトボーナスを ' + bonusLabel(bigBonus) + ' にした。しきい値は同じ（条件の文の「+9%」は ' + bonusLabel(bigBonus) + ' と読む）');
  }
  out.push('seed ' + seed + '・並列 ' + workers + '・人数：概要の各行 ' + Math.min(...plan.overview.map((x) => x.n)) + '人（I4 に使う行は ' + i4n + '人、I3・I8・I9 に使う行〔' + modeLabel(C, big.mode) + ' ' + bonusLabel(big.teammateBonus) + '〕は ' + big.n + '人）、高校の種類の固定は各 ' + plan.schools[0].n + '人');
  out.push('');
  out.push('[概要] モード × チームメイトの成長ボーナス（指名率、ルート別の指名率・最終総合の平均〔入団した人は入団時の伸びのあと。引退も〕・補正後の評価の平均、最終総合の分位）');
  out.push(overviewTable(C, overview));
  out.push('');
  out.push('[高校の進学先を固定]（' + modeLabel(C, plan.schools[0].mode) + '、チームメイトなし）高校入学時の総合の帯ごと：指名率 / 最終総合の中央 / 上位5%（人数）');
  out.push(schoolTable(Dopa, C, schools));
  out.push('');
  out.push('[上位の内訳]（' + modeLabel(C, big.mode) + '、チームメイト ' + bonusLabel(big.teammateBonus) + '、' + big.n + '人）');
  out.push(topTable(C, big));
  out.push('');
  out.push('[高校での全国優勝]（' + modeLabel(C, big.mode) + '、' + bonusLabel(big.teammateBonus) + '、' + big.n + '人）');
  out.push(winsTable(big));
  out.push('');
  out.push('[大学に進む境目]（総合' + C.draft.universityThreshold + '。高校ドラフトで指名されなかった人の、高3の総合の帯ごとの最終的な指名率。チームメイトなし）');
  out.push(boundaryTable(C, overview, I.I4.modes));
  out.push('');
  for (const m of Object.keys(C.modes)) {
    const r0 = overview.find((r) => r.mode === m && r.teammateBonus === 0);
    if (!r0) continue;
    out.push(m9Tables(C, r0, modeLabel(C, m) + '・チームメイトなし、' + r0.n + '人'));
    out.push('');
  }
  out.push(rerollBestText(C, overview, rerollBest));
  out.push('');
  out.push('[参考：チームメイトの成長ボーナスが大きいとき]（M16 の Q2、D-184 (5)。不変条件ではない。3モード × ' + C.sim.referenceTeammateBonuses.map(bonusLabel).join('・') + '）');
  out.push(referenceBonusTable(C, reference));
  out.push('');
  out.push('[不変条件 I1〜I10]');
  const rows = [['番号', '合否', '人数', '条件', '値']].concat(judged.items.map((x) => [x.id, ok(x.result.pass), String(x.n), x.label, invariantValue(C, x)]));
  out.push(table(rows, [2]));
  out.push('');
  // M14（D-152 (3)）：M14 の目標（I1〜I10 とは別に数える）
  const goals = judged.goals;
  out.push('[M14 の目標]（D-152。I1〜I10 とは別に数える）');
  out.push(table([['番号', '合否', '人数', '条件', '値']].concat(goals.items.map((x) => [x.id, ok(x.result.pass), String(x.n), x.label, goalValue(C, x)])), [2]));
  const r5 = overview.find((r) => r.mode === C.sim.m14Goals.breakthrough.mode && Math.abs(r.teammateBonus - C.sim.m14Goals.breakthrough.bonus) < 1e-9);
  out.push('');
  out.push('[突破した選手の内訳]（' + modeLabel(C, r5.mode) + '、チームメイト ' + bonusLabel(r5.teammateBonus) + '、' + r5.n + '人）突破した選手の中の割合と全体での割合');
  out.push(breakthroughTable(C, r5));
  out.push('');
  // M15（D-172 (1)）：M15 の目標（I1〜I10・M14 の目標とは別に数える）と参考の表
  const g15 = judged.m15Goals;
  const G = C.sim.m15Goals;
  out.push('[M15 の目標]（D-172。I1〜I10・M14 の目標とは別に数える）');
  out.push(table([['番号', '合否', '人数', '条件', '値']].concat(g15.items.map((x) => [x.id, ok(x.result.pass), x.n === null ? '-' : String(x.n), x.label, m15GoalValue(C, x)])), [2]));
  out.push('');
  const base15 = overview.find((r) => r.mode === G.mode && Math.abs(r.teammateBonus - G.bonus) < 1e-9);
  out.push('[参考：小学の学年ごとの立場]（' + modeLabel(C, base15.mode) + '・' + bonusLabel(base15.teammateBonus) + '、' + base15.n + '人）レギュラー / ベンチ入り / ベンチ外。人数はその学年の記録がある人数');
  out.push(kidsRolesTable(C, base15));
  out.push('');
  const zeroRows = overview.filter((r) => r.teammateBonus === 0);
  out.push('[参考：小学で出た大会の回数]（チームメイトなし。人数に対する割合）');
  out.push(kidsToursTable(C, zeroRows));
  out.push('');
  out.push('[参考：部費ガチャの段階ごとの出た割合]（チームメイトなし。無名校で過ごした年で数える）');
  out.push(poorLuckTable(C, zeroRows));
  out.push('');
  out.push('[参考：超接待の寄せ方の効果]（チームメイトなし。段階ごとのレギュラーの割合〔その段階の全部の年〕と、出た大会の段の分布）');
  out.push(luckEffectTable(C, zeroRows));
  out.push('');
  // M16（D-187・D-188 (2)(3)）：M16 の目標（I1〜I10・M14・M15 の目標とは別に数える）と参考の表
  const g16 = judged.m16Goals;
  out.push('[M16 の目標]（D-187・D-188。I1〜I10・M14・M15 の目標とは別に数える）');
  out.push(table([['番号', '合否', '人数', '条件', '値']].concat(g16.items.map((x) => [x.id, ok(x.result.pass), String(x.n) + '年', x.label, m16GoalValue(C, x)])), [2]));
  out.push('');
  const refRows16 = C.sim.m16Reference.rows.map((x) => overview.find((r) => r.mode === x.mode && Math.abs(r.teammateBonus - x.bonus) < 1e-9)).filter((r) => r);
  out.push('[参考：特殊能力の数の分布]（M16 の Q4。最後に持っている数〔マイナスを含む〕の人数に対する割合。Q4 は sim ではほとんど動かない〔sim の選手はチームメイトの継承がないため。D-188 (3)〕ので、6つ以上がほぼ0でも不具合ではない）');
  out.push(abilityCountTable(C, refRows16));
  out.push('');
  out.push('[参考：ドパゾーンの年]（M16 の Q3。判定の対象＝ケガの年でなく、スピンの前に伸ばせる能力〔上限未満で特大以上の重みがある〕がある年。伸びは能力の伸びの和の1年あたりの平均。保証のリールの伸びはその1本の平均）');
  out.push(zoneTable(C, refRows16));
  out.push('');
  const failed = judged.items.filter((x) => !x.result.pass).map((x) => x.id);
  const failedGoals = goals.items.filter((x) => !x.result.pass).map((x) => x.id);
  const failed15 = g15.items.filter((x) => !x.result.pass).map((x) => x.id);
  const failed16 = g16.items.filter((x) => !x.result.pass).map((x) => x.id);
  const part = (label, items, bad) => label + '：' + items.length + '件中' + (items.length - bad.length) + '件合格' + (bad.length ? '（不合格：' + bad.join('、') + '）' : '（すべて合格）');
  out.push('結果：' + part('I1〜I10', judged.items, failed) + '／' + part('M14 の目標', goals.items, failedGoals) + '／' + part('M15 の目標', g15.items, failed15) + '／' + part('M16 の目標', g16.items, failed16));
  out.push('実行時間 ' + seconds.toFixed(1) + '秒');
  process.stdout.write(out.join('\n') + '\n');
  return allPass ? 0 : 1;
}

// 参照シミュレーションと合わせられない前提（段階1の表のあとに出す）
const UNMATCHED = [
  '乱数の生成器が違う（エンジンは sfc32、参照は Python の random）。比べられるのは分布だけで、1人ずつは一致しない',
  'ルート別の平均総合は、両方の指名人数が config.sim.stage1.minRouteCount 人以上の組だけ判定する（両方とも少ない組は「対象外」、片方だけ少ない組は不合格）',
];

async function stage1(Dopa, args, workers) {
  const C = Dopa.config;
  const ref = Dopa.createConfig(Dopa.configPatches.reference);
  const seed = seedArg(args);
  const n = Math.max(1, Math.round(num(args, 'n', C.sim.cli.stage1.n) * num(args, 'scale', 1)));
  const specs = Dopa.core.sim.overviewSpecs({ n, seed }, ref);
  const t0 = Date.now();
  const progress = makeProgress(!args.json && process.stderr.isTTY);
  const [engineRows, refRows] = await Promise.all([
    runSpecs(Dopa, specs.map((spec) => ({ spec, reference: true })), workers, progress),
    referenceRows(Dopa, specs.map((s) => ({ mode: s.mode, teammateBonus: s.teammateBonus })), n, seed, workers),
  ]);
  const seconds = (Date.now() - t0) / 1000;
  const r = Dopa.sim.stage1(engineRows, refRows, ref);
  if (args.json) {
    process.stdout.write(JSON.stringify({ stage: 1, seed, n, workers, seconds, engine: engineRows, reference: refRows, result: r }, null, 1) + '\n');
    return r.pass.all ? 0 : 1;
  }
  const T = ref.sim.stage1;
  const out = [];
  out.push('ドパ球 バランス検証 段階1：参照シミュレーション（tools/reference/balance_sim.py）との比較（docs/dev-plan.md 5節）');
  out.push('エンジンは参照モード（Dopa.configPatches.reference）。各行 ' + n + '人・seed ' + seed + '（参照は行ごとに seed + 行の番号）・並列 ' + workers);
  out.push('');
  out.push('[基準1] 指名率の差が' + T.draftRateDiff * 100 + 'ポイント以内（各モード × チームメイト +0%・+9%・+15%）');
  out.push(table([['モード', 'TM', 'エンジン', '参照', '差', '合否']].concat(r.draftRate.map((x) => [modeLabel(C, x.mode), bonusLabel(x.teammateBonus), pct(x.engine), pct(x.ref), sgn(x.diff * 100) + 'pt', ok(x.pass)])), [2, 3, 4]));
  out.push('');
  out.push('[基準2] ルート別の指名時の平均総合の差が' + T.routeOverallDiff + '以内');
  const L = C.draft.routeLabels;
  out.push(
    table(
      [['モード', 'TM', 'ルート', 'エンジン（人数）', '参照（人数）', '差', '合否']].concat(
        r.routeOverall.map((x) => [modeLabel(C, x.mode), bonusLabel(x.teammateBonus), L[x.route], fx(x.engine) + '（' + x.engineCount + '）', fx(x.ref) + '（' + x.refCount + '）', x.diff === null ? '-' : sgn(x.diff, 2), ok(x.pass)])
      ),
      [3, 4, 5]
    )
  );
  out.push('');
  out.push('[基準3] 最終総合の上位1%の差が' + T.p99Diff + '以内');
  out.push(table([['モード', 'TM', 'エンジン', '参照', '差', '合否']].concat(r.p99.map((x) => [modeLabel(C, x.mode), bonusLabel(x.teammateBonus), fx(x.engine, 2), fx(x.ref, 2), sgn(x.diff, 2), ok(x.pass)])), [2, 3, 4]));
  out.push('');
  out.push('[参照と合わせられない前提]');
  for (const s of UNMATCHED) out.push('- ' + s);
  out.push('');
  out.push('結果：基準1 ' + ok(r.pass.draftRate) + '、基準2 ' + ok(r.pass.routeOverall) + '、基準3 ' + ok(r.pass.p99) + ' → 段階1 ' + ok(r.pass.all));
  out.push('実行時間 ' + seconds.toFixed(1) + '秒');
  process.stdout.write(out.join('\n') + '\n');
  return r.pass.all ? 0 : 1;
}

async function overviewOnly(Dopa, args, workers) {
  const C = args.reference ? Dopa.createConfig(Dopa.configPatches.reference) : Dopa.config;
  const seed = seedArg(args);
  const n = Math.max(1, Math.round(num(args, 'n', C.sim.cli.stage2.n) * num(args, 'scale', 1)));
  const modes = list(args, 'mode');
  if (modes) for (const m of modes) if (!C.modes[m]) throw usageError('知らないモードです: ' + m);
  const bonuses = list(args, 'bonus');
  const specs = Dopa.core.sim.overviewSpecs({ n, seed, modes, bonuses: bonuses ? bonuses.map(Number) : null }, C);
  const t0 = Date.now();
  const rows = await runSpecs(Dopa, specs.map((spec) => ({ spec, reference: !!args.reference })), workers, makeProgress(!args.json && process.stderr.isTTY));
  const seconds = (Date.now() - t0) / 1000;
  if (args.json) {
    process.stdout.write(JSON.stringify({ reference: !!args.reference, seed, n, seconds, rows }, null, 1) + '\n');
    return 0;
  }
  const extra = rows.map((r) => '\n' + m9Tables(C, r, modeLabel(C, r.mode) + '・' + bonusLabel(r.teammateBonus) + '、' + r.n + '人')).join('\n');
  process.stdout.write('概要（' + (args.reference ? '参照モード' : '全機能') + '、各 ' + n + '人、seed ' + seed + '）\n' + overviewTable(C, rows) + '\n' + extra + '\n実行時間 ' + seconds.toFixed(1) + '秒\n');
  return 0;
}

// V8（M11、T-1106。D-110 (1)）：指名を拒否して進んだときの見込みを測る。
// 高校・大学のドラフトで指名された人に、その場面だけ「拒否して進む」を選ばせ（ほかの選択はふだんの自動プレイと同じ）、
// 最後までにどこかのドラフトで指名されて入団する割合を数える。測った値を config.draft.refuseOutlook に写す
async function refuseMeasure(Dopa, args, workers) {
  const C = Dopa.config;
  const seed = seedArg(args);
  const n = Math.max(1, Math.round(num(args, 'n', C.sim.cli.stage2.n) * num(args, 'scale', 1)));
  // 既定は全モード（config.draft.refuseOutlook はモード別。PO の決定 2026-12-08）
  const modes = list(args, 'mode') || Object.keys(C.modes);
  for (const m of modes) if (!C.modes[m]) throw usageError('知らないモードです: ' + m);
  // 拒否できるドラフト（次の段階があるもの）＝ 高校・大学
  const kinds = Object.keys(C.draft.lines).filter((k) => Dopa.core.draft.hasChoice(k, C));
  const specs = [];
  for (const mode of modes) for (const kind of kinds) specs.push(Dopa.core.sim.refuseSpecOf({ n, seed, mode, kind }, C));
  const t0 = Date.now();
  const rows = await refuseAll(Dopa, specs, workers, makeProgress(!args.json && process.stderr.isTTY));
  const seconds = (Date.now() - t0) / 1000;
  const out = rows.map((r, i) => Object.assign({ mode: specs[i].mode }, r));
  if (args.json) {
    process.stdout.write(JSON.stringify({ refuse: true, seed, n, workers, seconds, rows: out }, null, 1) + '\n');
    return 0;
  }
  const head = ['モード', 'ドラフト', '回した人数', '指名された人数', '拒否して最後に入団', '見込み', 'config の値'];
  const body = out.map((r) => {
    const row = Dopa.core.draft.refuseOutlookRow(r.kind, r.mode, C);
    return [
      modeLabel(C, r.mode),
      C.draft.routeLabels[r.kind],
      String(r.n),
      String(r.reached),
      String(r.joined),
      pct(r.chance, 1),
      row ? pct(row.chance, 1) + '（' + row.n + '人で測定）' : '-',
    ];
  });
  const text = [
    'ドパ球 V8 の見込みの測定（M11、T-1106、D-110 (1)）：指名を拒否して進んだとき、最後までに入団する割合',
    'seed ' + seed + '・並列 ' + workers + '・各 ' + n + '人を回し、そのドラフトで指名された人だけを数える',
    '',
    table([head].concat(body), [2, 3, 4, 5, 6]),
    '',
    '測り方：ふだんの自動プレイ（smart。進学先は総合で選び、指名されたら入団、指名漏れなら進む）と同じ道を進み、',
    'その種類のドラフトで初めて指名された場面だけ「拒否して進む」を選ぶ。そのあとの選択は smart のまま。',
    '「見込み」を config.draft.refuseOutlook[種類][モード].chance に、「指名された人数」を n に写す',
    '（調整の対象の値は変えない。表示だけの目安）',
    '実行時間 ' + seconds.toFixed(1) + '秒',
  ].join('\n');
  process.stdout.write(text + '\n');
  return 0;
}

// --help の文：ファイルの先頭のコメントのかたまり（最初の // でない行まで）
function helpText() {
  const lines = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n');
  const end = lines.findIndex((l) => !l.startsWith('//'));
  return lines
    .slice(0, end < 0 ? lines.length : end)
    .map((l) => l.replace(/^\/\/ ?/, ''))
    .join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  for (const k of Object.keys(args)) {
    if (!FLAGS.includes(k) && !VALUES.includes(k)) throw usageError('知らない引数です: --' + k + '（--help で一覧）');
  }
  if (args.help) {
    process.stdout.write(helpText() + '\n');
    return 0;
  }
  const Dopa = loadEngine();
  const workers = Math.max(1, Math.floor(num(args, 'workers', os.availableParallelism ? os.availableParallelism() : os.cpus().length)));
  if ((args.stage1 || args.overview || args.refuse) && args['big-bonus'] !== undefined) throw usageError('--big-bonus は段階2（既定）でだけ使えます');
  if (args.stage1) return stage1(Dopa, args, workers);
  if (args.refuse) return refuseMeasure(Dopa, args, workers);
  if (args.overview) return overviewOnly(Dopa, args, workers);
  return stage2(Dopa, args, workers);
}

// ---------------------------------------------------------------------------
// worker：{ id, reference, spec, from, to } を受け取り、列ごとの記録（Acc）を返す
// ---------------------------------------------------------------------------

if (!isMainThread) {
  const Dopa = loadEngine();
  const configs = { false: Dopa.config, true: Dopa.createConfig(Dopa.configPatches.reference) };
  parentPort.on('message', (task) => {
    try {
      // refuse（M11、T-1106）は V8 の見込みの測定（spec は RefuseSpec）。ほかはふだんの集計
      const acc = task.refuse
        ? Dopa.core.sim.refuseSimulate(task.spec, task.from, task.to, Dopa.config)
        : Dopa.core.sim.simulate(task.spec, task.from, task.to, configs[!!task.reference]);
      parentPort.postMessage({ id: task.id, acc });
    } catch (err) {
      parentPort.postMessage({ id: task.id, error: String((err && err.stack) || err) });
    }
  });
} else {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      // 引数の誤りは文だけ、それ以外は stack も出す
      process.stderr.write('エラー: ' + (err && err.usage ? err.message : (err && err.stack) || err) + '\n');
      process.exitCode = 2;
    }
  );
}
