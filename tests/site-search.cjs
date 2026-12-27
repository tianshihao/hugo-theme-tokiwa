/*
 * NAME
 *   site-search.cjs
 * DESCRIPTION
 *   Check site-wide matching, ranking, snippets and optional generated Hugo indexes.
 * USAGE
 *   node tests/site-search.cjs [path/to/index.json ...]
 */
'use strict';
// ---------------------------------------------------------------------------
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = path.join(__dirname, '..', 'assets', 'site-search.js');
// ---------------------------------------------------------------------------

function loadSearch() {
  const source = fs.readFileSync(script, 'utf8');
  const entry = source.lastIndexOf('\n  main();');
  assert.ok(entry > 0);
  const code = source.slice(0, entry) + '\nreturn { buildIndex, search };\n})();';
  return vm.runInNewContext(code, { document: { documentElement: { lang: 'zh' } } });
}

function checkQueries({ buildIndex, search }) {
  const pages = Array.from({ length: 12 }, (_, n) => ({
    title: 'Page ' + n, permalink: '/posts/' + n + '/', contents: 'CUDA examples'
  }));
  const last = {
    title: 'CUDA', permalink: '/last/', description: '显存', series: ['并行计算'],
    tags: ['C++'], categories: ['学习'], contents: '头'.repeat(40000) + '折叠 𝌆 A+b[3]. A -> B'
  };
  const index = buildIndex([...pages, last, last]);
  const lookup = query => search(index, query);
  assert.equal(lookup('cuda').length, 13);
  assert.equal(lookup('CUDA')[0].item, last);
  assert.equal(lookup('CUDA 显存 C++ 学习 并行计算 折叠').length, 1);
  assert.equal(lookup('cuda absent').length, 0);
  assert.equal(lookup('  ').length, 0);
  assert.equal(lookup('/last/')[0].jump, null);
  assert.equal(lookup('A  ->  B')[0].jump, 'A -> B');
  assert.equal(lookup('a+b[3].')[0].jump, 'A+b[3].');
  assert.equal(lookup('折')[0].excerpt.at, 40000);
  assert.equal(lookup('𝌆')[0].jump, '𝌆');
}

function checkOutput({ buildIndex, search }, file) {
  const pages = JSON.parse(fs.readFileSync(file, 'utf8'));
  const index = buildIndex(pages);
  assert.equal(index.length, pages.length);
  for (const item of pages) {
    const end = item.contents.trim().slice(-32).trim();
    if (!end) { continue; }
    const match = search(index, end).find(row => row.item === item);
    assert.ok(match?.jump, item.permalink);
  }
  console.log(file, pages.length, 'pages checked');
}

function main(files = []) {
  const api = loadSearch();
  checkQueries(api);
  for (const file of files) { checkOutput(api, file); }
  console.log('Site search checks passed');
}

main(process.argv.slice(2));
