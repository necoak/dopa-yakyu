// W5（T-1313、D-122・D-124）：大会のあとなど、スピンしないでプレイ画面へ来たときのゾーンの演出（ui.playShow.arrive）の独立の確認。
// shot.mjs の --eval で動かす（どの画面のページでもよい。ページの状態は終わりに戻す）：
//   node tools/shot.mjs --no-build --no-extra --sizes 390x844 play:fx-zone-end --eval tests/flow/eval/w5-arrive.eval.js
//
// 経緯：dev-ui の自己テスト（selftest-w5.js の arriveProblems）は ui.params を {} に差し替えて確かめるが、ふつうに開いたゲームの
// ui.params は parseParams('') の値（screen: 'title'）で、arrive は「確認用の URL（?screen=）」を params.screen の有無で見ていたため、
// 本物のゲームでは大会のあとの演出が1度も出なかった（QA が本番の1枚で見つけた）。ここでは、ふつうに開いたときの params（
// ui.parseParams('')）のまま、スピンでない step（大会・ドラフト・進学先の選択）でプレイ画面に来たゾーンの出入り（突入・継続・終了）に、
// 演出が1回だけ出ることを確かめる。
(async () => {
  const ui = Dopa.ui;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const bad = [];
  const err = (m) => { if (bad.length < 12) bad.push(m); };
  if (!ui.playShow || !ui.playShow.arrive || !ui.findScene || !ui.parseParams) return { ok: true, note: 'W5 の部品なし' };
  const savedParams = ui.params;
  const savedGame = ui.game;
  const name = ui.currentScreen();
  const cur = ui.currentContext();
  const notes = [];
  try {
    ui.params = ui.parseParams('');
    if (ui.params.screen && ui.params.preset) err('ふつうに開いた params に preset がある');
    for (const kind of ['enter', 'continue', 'end']) {
      const sc = ui.findScene({ seed: 1 }, {
        seeds: 300,
        match: (prev, r, a) => a.type !== 'spin' && ui.screenFor(r.state, r.events) === 'play' && ((ui.playFx.zoneEvent(r.events) || {}).status === kind),
      });
      if (!sc) {
        notes.push(kind + ': 場面なし');
        continue;
      }
      ui.fx.clear(true);
      ui.game = { state: sc.state, events: sc.events };
      ui.proceed();
      await sleep(120);
      const first = Array.from(document.querySelectorAll('.fxo')).map((x) => x.getAttribute('data-show'));
      if (!first.length) err(`${kind}（${sc.action.type} のあと）：プレイ画面へ来てもゾーンの演出が出ない（params.screen=${JSON.stringify(ui.params.screen)}）`);
      else if (first.length !== 1 || first[0] !== kind) err(`${kind}：出た演出が ${first.join(',')}`);
      ui.fx.clear(true);
      ui.game = { state: sc.state, events: sc.events };
      ui.proceed(); // 同じ events をもう一度描く（同じ step で2回出さない）
      await sleep(120);
      const again = document.querySelectorAll('.fxo').length;
      if (again) err(`${kind}：同じ step の描き直しでもう一度出た`);
      notes.push(`${kind}（${sc.action.type}）：${first.join(',') || 'なし'}`);
    }
  } catch (e) {
    err('例外 ' + (e && e.message));
  } finally {
    ui.fx.clear(true);
    ui.params = savedParams;
    ui.game = savedGame;
    if (name && cur) ui.show(name, cur);
    await sleep(100);
    ui.fx.clear();
  }
  return bad.length ? { ok: false, bad, notes } : { ok: true, notes };
})()
