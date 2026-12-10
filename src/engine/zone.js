// ドパゾーン（T-102）。Dopa.core.zone
//
// 企画書：基本ゲームループ ＞ ドパゾーン / 難易度モード（ドパゾーンに入る確率）/ 特殊能力（ゾーン体質）
// 年の始めに判定する（docs/api.md 7節。参照シミュレーションと同じ）：
//   - ゾーン中（zoneYears > 0）：zone.continueProb で続く（最長 zone.maxYears 年）。続かなければ終わる。
//     終わった年は入り直しの判定をしない
//   - ゾーン外：modes[mode].zoneEnterProb で入る。ゾーン体質なら abilities.rare.zoneBody.zoneEnterMult 倍
// 貧乏校の大当たり年は、ゾーン外なら入る（enterByJackpot。抽選は T-103 の貧乏校の当たり年で行う）
//
// ゾーンの成果（M13、W5。D-122。docs/api.md 4節 Career.zoneRun、8節 zone の end の summary）：
//   ゾーンに入ったら { years: 0, bigHits: 0, gain: 0 } を作り（newRun）、ゾーン中のスピンのたびに足す（addSpin）。
//   years はゾーン中のスピンの数、bigHits は超特大以上（slot.homeRunOrBetterFrom から上の役）のリールの数、
//   gain はリールの gain（倍率・半減・上限のあと、実際に足した量）の和。大会の伸びは含めない。
//   終わったら end イベントに summary として写す（summaryOf）。乱数は引かない
(function (Dopa) {
  'use strict';

  const core = (Dopa.core = Dopa.core || {});

  function cfg(config) {
    return config || Dopa.config;
  }

  function hasAbility(abilities, id) {
    return (abilities || []).some((a) => (typeof a === 'string' ? a : a.id) === id);
  }

  // ゾーンに入る確率（0〜1）
  function enterProb(mode, abilities, config) {
    const C = cfg(config);
    let p = C.modes[mode].zoneEnterProb;
    if (hasAbility(abilities, 'zoneBody')) p *= C.abilities.rare.zoneBody.zoneEnterMult;
    return Math.min(1, p);
  }

  // 年の始めの判定。input：{ zoneYears, mode, abilities }
  // 戻り値 { zoneYears, event, rng }：event は zone イベント（docs/api.md 8節）か、出入りがなければ null
  function yearStart(input, rng, config) {
    const C = cfg(config);
    const r = core.rng.stream(rng);
    const years = input.zoneYears || 0;
    if (years > 0) {
      // 参照シミュレーションと同じく、最長に達していても抽選は1回引く
      const keep = r.chance(C.zone.continueProb) && years < C.zone.maxYears;
      if (keep) {
        return { zoneYears: years + 1, event: { type: 'zone', status: 'continue', years: years + 1, cause: null }, rng: r.state() };
      }
      return { zoneYears: 0, event: { type: 'zone', status: 'end', years: 0, cause: null }, rng: r.state() };
    }
    if (r.chance(enterProb(input.mode, input.abilities, C))) {
      return { zoneYears: 1, event: { type: 'zone', status: 'enter', years: 1, cause: 'roll' }, rng: r.state() };
    }
    return { zoneYears: 0, event: null, rng: r.state() };
  }

  // 貧乏校の大当たり年でゾーンに入る（ゾーン外のときだけ）。乱数は使わない。
  // 戻り値 { zoneYears, event }
  function enterByJackpot(zoneYears) {
    if ((zoneYears || 0) > 0) return { zoneYears, event: null };
    return { zoneYears: 1, event: { type: 'zone', status: 'enter', years: 1, cause: 'jackpot' } };
  }

  // ゾーンに入ったときの成果（M13、W5）
  function newRun() {
    return { years: 0, bigHits: 0, gain: 0 };
  }

  // ゾーン中のスピン1回の分を足した新しい成果（M13、W5）。spinEvent は spin イベント（reels の outcome・gain を読む）
  function addSpin(run, spinEvent, config) {
    const C = cfg(config);
    const ids = C.slot.outcomes.map((o) => o.id);
    const from = ids.indexOf(C.slot.homeRunOrBetterFrom);
    let bigHits = 0;
    let gain = 0;
    for (const reel of spinEvent.reels) {
      if (ids.indexOf(reel.outcome) >= from) bigHits++;
      gain += reel.gain;
    }
    return { years: run.years + 1, bigHits: run.bigHits + bigHits, gain: run.gain + gain };
  }

  // end イベントの summary（M13、W5）：成果の写し。成果がない（古い state など）なら null
  function summaryOf(run) {
    if (!run || typeof run !== 'object') return null;
    return { years: run.years, bigHits: run.bigHits, gain: run.gain };
  }

  core.zone = { enterProb, yearStart, enterByJackpot, newRun, addSpin, summaryOf };
})(globalThis.Dopa);
