"""ドパ球 バランス検証の参照シミュレーション（企画書 docs/game-design.md の数値を出したもの）

目的: JavaScript エンジンへ移植したときの答え合わせ用。ゲーム本体では使わない。
標準ライブラリだけで動く。外部通信なし。

既知の差分（企画書との違い）:
- 強豪のベンチ外の伸びはここでは 0.5 倍。企画書の本番値は 0.3 倍（強豪をさらに厳しくする側）
- 特殊能力、ポジションの初期ボーナス、継承、ひらめきは含まない
- 進学先の選び方は POL のしきい値による固定ルール

エンジンの「参照モード」を作るときは、このファイルの挙動を正とする。
- チームメイトの大会補正は、地方ベスト8以上の各結果の確率に (1 + 4 × ボーナス) を掛ける
- その段階で一度も大会に出なかった場合（レギュラーになれなかった、新設で公式戦に出られなかった）は、スカウト評価 −3

使い方（例）:
  python -X utf8 tools/reference/balance_sim.py overview 15000          # モード別の指名率と強さ
  python -X utf8 tools/reference/balance_sim.py top 100000 0.09         # 最上位の内訳
  python -X utf8 tools/reference/balance_sim.py routes 40000            # ルート別の指名率と指名時の総合
  python -X utf8 tools/reference/balance_sim.py school 50000            # 高校の進学先を固定したときの比較
  python -X utf8 tools/reference/balance_sim.py boundary 120000 0 接待  # 大学進学の境目（総合50）
引数: 種類 人数 [チームメイトボーナス] [モード] [乱数シード] [上書き設定JSON]
"""
import random, math, sys, json
from collections import Counter

SYMS = [(0, 0, 0.12), (1, 1, 0.38), (2, 3, 0.30), (4, 5, 0.13), (6, 8, 0.05), (10, 12, 0.018), (15, 20, 0.002)]
TYPE_MULT = {
    "早熟": {"E": 1.25, "J": 1.25, "H": 1.0, "U": 0.6, "S": 0.4},
    "普通": {"E": 1.0, "J": 1.1, "H": 1.2, "U": 0.85, "S": 0.7},
    "晩成": {"E": 0.8, "J": 0.85, "H": 1.0, "U": 1.25, "S": 1.3},
}
TYPES = [("早熟", .30), ("普通", .45), ("晩成", .25)]
MODES = {
    "通常": dict(up=1.0, zin=.12, shift=0, gm=1.0, cap=100, gen=.02, gen_init=10, gen_up=1.5),
    "接待": dict(up=1.6, zin=.20, shift=-10, gm=0.8, cap=85, gen=.02, gen_init=10, gen_up=1.5),
    "超接待": dict(up=2.5, zin=.30, shift=-16, gm=0.65, cap=75, gen=.20, gen_init=5, gen_up=1.2),
}
# tiers: 0 地区/県大会敗退, 1 県ベスト8, 2 県優勝(全国出場), 3 全国ベスト8, 4 全国優勝
TIER_GROW = [0, 1, 2, 4, 7]
TIER_SCOUT = [0, 1, 2, 3, 5]
SCHOOLS = {
    "公立": dict(gr=1.1, gn=1.0, reg=-5, dist=[.55, .30, .12, .025, .005], scout=0),
    "強豪": dict(gr=1.4, gn=0.5, reg=10, dist=[.30, .30, .25, .10, .05], scout=2),
    "新設": dict(gr=1.2, gn=1.2, reg=None, dist=[.50, .32, .14, .03, .01], scout=1, debut=3),
    "貧乏": dict(gr=1.0, gn=1.0, reg=None, dist=[.65, .25, .08, .015, .005], scout=0, tbm=2,
               luck=[(0.15, 1.8, True), (0.45, 1.0, False), (0.40, 0.6, False)]),
}
KIDS = dict(gr=1.0, gn=1.0, reg=None, dist=[.55, .30, .12, .025, .005], scout=0, debut=6)
BASE = {"J": 30, "H": 40, "U": 52, "SH": 42, "SU": 60}
LINES = dict(L18=71, L21=68, L22=75, L24=79, UQ=50)
POL = {"strong": 12, "new": -2, "pub": -7}


def pick(w):
    r = random.random(); a = 0
    for i, p in w:
        a += p
        if r < a: return i
    return w[-1][0]


def mean(st): return sum(st) / len(st)
def lg(x, L, k): return 1 / (1 + math.exp(-(x - L) / k))


def table(P, zone, M):
    t = []
    for i, (lo, hi, p) in enumerate(SYMS):
        m = 1.0
        if i >= 4:
            m *= M["up"]
            if P["genius"]: m *= M["gen_up"]
            if zone: m *= 2.5
        t.append((lo, hi, p * m))
    s = sum(x[2] for x in t)
    return [(lo, hi, p / s) for lo, hi, p in t]


def gain(t):
    r = random.random(); a = 0
    for lo, hi, p in t:
        a += p
        if r < a: return random.randint(lo, hi)
    return 0


def add(st, g, M):
    for i in range(len(st)):
        gg = g[i] if isinstance(g, list) else g
        if st[i] >= 80: gg *= 0.5
        st[i] = min(M["cap"], st[i] + gg)


def roll_tier(dist, b):
    d = [dist[0]] + [p * (1 + 4 * b) for p in dist[1:]]
    s = sum(d); r = random.random() * s; a = 0
    for i, p in enumerate(d):
        a += p
        if r < a: return i
    return 0


def choose(st, key, policy, forced=None):
    if forced and key in forced: return forced[key]
    opts = ["公立"] + random.sample(["強豪", "新設", "貧乏"], 2)
    if policy == "random": return random.choice(opts)
    d = mean(st) - BASE[key]
    if d >= POL["strong"]: pref = ["強豪", "新設", "公立", "貧乏"]
    elif d >= POL["new"]: pref = ["新設", "公立", "強豪", "貧乏"]
    elif d >= POL["pub"]: pref = ["公立", "新設", "貧乏", "強豪"]
    else: pref = ["貧乏", "公立", "新設", "強豪"]
    for t in pref:
        if t in opts: return t


def stage(P, st, stg, n, key, b, state, M, policy, log, forced=None):
    if key is None:
        S = KIDS; sch = "少年"
    else:
        sch = choose(st, key, policy, forced); S = SCHOOLS[sch]
    regular = S["reg"] is None; reg_year = 1 if regular else None
    best = -1; wins = 0
    for y in range(n):
        if not regular and random.random() < lg(mean(st), BASE[key] + S["reg"], 3):
            regular = True; reg_year = y + 1
        if state["z"] > 0:
            state["z"] = state["z"] + 1 if (random.random() < 0.5 and state["z"] < 3) else 0
        elif random.random() < M["zin"]:
            state["z"] = 1
        lm = 1.0
        if "luck" in S:
            r_ = random.random(); acc = 0
            for p_, m_, z_ in S["luck"]:
                acc += p_
                if r_ < acc:
                    lm = m_
                    if z_ and state["z"] == 0: state["z"] = 1
                    break
        t = table(P, state["z"] > 0, M)
        mult = lm * TYPE_MULT[P["type"]][stg] * (S["gr"] if regular else S["gn"]) * (1 + b) * M["gm"]
        add(st, [gain(t) * mult for _ in st], M)
        # yearly tournament
        if regular and y + 1 >= S.get("debut", 1):
            tier = roll_tier(S["dist"], b)
            best = max(best, tier)
            if tier == 4: wins += 1
            add(st, TIER_GROW[tier] * S.get("tbm", 1) * M["gm"], M)
    log.append((key, sch, reg_year, best, wins))
    if best < 0:
        return -3
    return TIER_SCOUT[best] * S.get("tbm", 1) + S["scout"]


def score(st, tb):
    s = sorted(st, reverse=True)
    return 0.5 * mean(st) + 0.5 * (s[0] + s[1]) / 2 + tb


def career(M, b, policy="smart", forced=None, L=None):
    L = L or LINES
    P = {"genius": random.random() < M["gen"], "type": pick(TYPES)}
    st = [random.uniform(5, 25) + (M["gen_init"] if P["genius"] else 0) for _ in range(6)]
    state = {"z": 0}; log = []; sh = M["shift"]
    stage(P, st, "E", 6, None, b, state, M, policy, log)
    P["h_in"] = None
    stage(P, st, "J", 3, "J", b, state, M, policy, log, forced)
    P["h_in"] = mean(st)
    tb = stage(P, st, "H", 3, "H", b, state, M, policy, log, forced)
    P["h3"] = mean(st)
    if random.random() < lg(score(st, tb), L["L18"] + sh, 2.5): return "高卒", P, st, log
    if mean(st) >= L["UQ"]:
        tb = stage(P, st, "U", 4, "U", b, state, M, policy, log, forced)
        if random.random() < lg(score(st, tb), L["L22"] + sh, 2.5): return "大卒", P, st, log
        tb = stage(P, st, "S", 2, "SU", b, state, M, policy, log, forced)
        if random.random() < lg(score(st, tb), L["L24"] + sh, 2.5): return "大→社", P, st, log
    else:
        tb = stage(P, st, "S", 3, "SH", b, state, M, policy, log, forced)
        if random.random() < lg(score(st, tb), L["L21"] + sh, 2.5): return "高→社", P, st, log
    return "失敗", P, st, log


def pct(a, q):
    a = sorted(a); return a[min(len(a) - 1, int(q * len(a)))] if a else 0


def hs(log, k):
    return [x for x in log if x[0] == k][0] if any(x[0] == k for x in log) else None


def run(what, N, b=0.0, mode="通常"):
    M = MODES[mode]
    if what == "overview":
        for mn in ["通常", "接待", "超接待"]:
            for bb in [0, 0.09, 0.15]:
                res = Counter(); fin = []
                for _ in range(N):
                    r, P, st, log = career(MODES[mn], bb)
                    res[r] += 1; fin.append(mean(st))
                tot = 100 - res["失敗"] / N * 100
                print(f"[{mn}] TM+{int(bb*100)}%: 指名 {tot:4.1f}% (高卒{res['高卒']/N*100:.0f} 大卒{res['大卒']/N*100:.0f} 高→社{res['高→社']/N*100:.0f} 大→社{res['大→社']/N*100:.0f}) | 最終総合 p50 {pct(fin,.5):.0f} p99 {pct(fin,.99):.0f} max {max(fin):.0f}")
    elif what == "routes":
        d = {}
        for _ in range(N):
            r, P, st, log = career(M, b)
            d.setdefault(r, []).append(mean(st))
        print(mode, " ".join(f"{k}: {len(v)/N*100:.1f}% 平均{sum(v)/len(v):.1f}" for k, v in sorted(d.items())))
    elif what == "top":
        rows = []
        for _ in range(N):
            r, P, st, log = career(M, b)
            h = hs(log, "H")
            rows.append((mean(st), r, P["genius"], h[1] == "強豪" and h[2] == 1, h[4]))
        rows.sort(key=lambda x: -x[0])
        for q in [0.001, 0.01]:
            top = rows[:int(N * q)]; n = len(top)
            rc = Counter(x[1] for x in top)
            print(f"上位{q*100:g}% (総合{top[-1][0]:.0f}以上): ルート " + " ".join(f"{k}{v/n*100:.0f}%" for k, v in rc.most_common())
                  + f" | 天才 {sum(x[2] for x in top)/n*100:.0f}% | 高校強豪1年レギュラー {sum(x[3] for x in top)/n*100:.0f}% | 両方 {sum(x[2] and x[3] for x in top)/n*100:.0f}% | 高校で全国優勝1回以上 {sum(x[4]>0 for x in top)/n*100:.0f}%")
        print(f"全体: 天才 {sum(x[2] for x in rows)/N*100:.1f}% | 高校強豪1年レギュラー {sum(x[3] for x in rows)/N*100:.1f}% | 両方 {sum(x[2] and x[3] for x in rows)/N*100:.2f}%")
        for w in [1, 2, 3]:
            sel = [x[0] for x in rows if x[4] == w]
            if sel: print(f"  高校で全国優勝{w}回: {len(sel)/N*100:.3f}% ({len(sel)}人) 最終総合 平均{sum(sel)/len(sel):.0f} 最高{max(sel):.0f}")
    elif what == "school":
        bands = [(-12, -8), (-7, -3), (-2, 2), (3, 7), (8, 12), (13, 17), (18, 30)]
        res = {}
        for t in ["公立", "強豪", "新設", "貧乏"]:
            for _ in range(N):
                r, P, st, log = career(M, b, forced={"H": t})
                dlt = P["h_in"] - BASE["H"]
                for lo, hi in bands:
                    if lo <= dlt <= hi:
                        res.setdefault((t, lo), []).append((r != "失敗", mean(st)))
        print(f"[{mode}] 高校入学時の総合（基準{BASE['H']}との差）ごとの 指名率 / 最終総合の中央 / 上位5%")
        for lo, hi in bands:
            cells = []
            for t in ["公立", "強豪", "新設", "貧乏"]:
                a = res.get((t, lo), [])
                if not a: cells.append(f"{t} -"); continue
                f = sorted(x[1] for x in a)
                cells.append(f"{t} {sum(x[0] for x in a)/len(a)*100:4.1f}%/{f[len(f)//2]:.0f}/{f[int(len(f)*.95)]:.0f}")
            print(f"  差{lo:+d}〜{hi:+d}: " + " | ".join(cells))
    elif what == "boundary":
        out = {}
        for _ in range(N):
            r, P, st, log = career(M, 0)
            if r == "高卒": continue
            h3 = P["h3"]
            UQ = LINES["UQ"]
            k = "下" if UQ - 2 <= h3 < UQ else "上" if UQ <= h3 < UQ + 2 else None
            if k: n, c = out.get(k, (0, 0)); out[k] = (n + 1, c + (r != "失敗"))
        print(mode, f"境目(総合{LINES['UQ']}): " + " / ".join(f"{k}: {c/n*100:.0f}% (n={n})" for k, (n, c) in sorted(out.items())))


if __name__ == "__main__":
    random.seed(int(sys.argv[5]) if len(sys.argv) > 5 else 1)
    if len(sys.argv) > 6:
        cfg = json.loads(sys.argv[6])
        LINES.update(cfg.get("lines", {})); BASE.update(cfg.get("base", {})); POL.update(cfg.get("pol", {}))
        for k, v in cfg.get("schools", {}).items(): SCHOOLS[k].update(v)
        for k, v in cfg.get("modes", {}).items(): MODES[k].update(v)
    run(sys.argv[1], int(sys.argv[2]), float(sys.argv[3]) if len(sys.argv) > 3 else 0.0, sys.argv[4] if len(sys.argv) > 4 else "通常")
