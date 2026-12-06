'use strict';
// テスト用の読み込み関数。
// src/engine/order.json の順にエンジンのスクリプトを新しい vm コンテキストへ読み込み、
// そのコンテキストの Dopa を返す。呼ぶたびに新しいコンテキストを作るので、テストごとに独立する。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ENGINE_DIR = path.resolve(__dirname, '..', '..', '..', 'src', 'engine');

function readOrder() {
  const order = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'order.json'), 'utf8'));
  if (!Array.isArray(order) || !order.every((f) => typeof f === 'string')) {
    throw new Error('src/engine/order.json はファイル名の配列でなければなりません');
  }
  return order;
}

function loadEngine() {
  const context = vm.createContext({});
  for (const file of readOrder()) {
    const filename = path.join(ENGINE_DIR, file);
    const code = fs.readFileSync(filename, 'utf8');
    vm.runInContext(code, context, { filename });
  }
  const Dopa = vm.runInContext('globalThis.Dopa', context);
  if (!Dopa) throw new Error('エンジンを読み込んだが globalThis.Dopa がありません');
  return Dopa;
}

module.exports = { loadEngine, readOrder, ENGINE_DIR };
