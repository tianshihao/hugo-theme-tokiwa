/*
 * NAME
 *   reading-find.cjs
 * DESCRIPTION
 *   Check the article search index, Unicode offsets, literal matching and CJK motions.
 * USAGE
 *   node tests/reading-find.cjs
 */
'use strict';
// ---------------------------------------------------------------------------
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assets = path.join(__dirname, '..', 'assets');
// ---------------------------------------------------------------------------

function main(root = assets) {
  const source = fs.readFileSync(path.join(root, 'reading-find.js'), 'utf8');
  const { pages } = JSON.parse(fs.readFileSync(path.join(root, 'cjk-initials.json')));
  const entry = source.lastIndexOf('\n\tmain();');
  assert.ok(entry > 0);
  const code = source.slice(0, entry) + '\nreturn { matches, toRange, firstIndex };\n})();';
  const api = vm.runInNewContext(code, {
    document: {
      createRange: () => ({
        setStart(node, offset) { this.start = [node, offset]; },
        setEnd(node, offset) { this.end = [node, offset]; },
        getBoundingClientRect() { return { top: this.start[1] * 20 }; }
      })
    },
    window: { scrollY: 0 }
  });
  const row = text => ({ text, spans: [{ node: 'a', offset: 0 }] });
  const search = (text, query, motion = false) =>
    api.matches([row(text)], query, motion, pages);
  const pairs = (text, query) => Array.from(search(text, query, true), hit =>
    text.slice(hit.from, hit.to));
  assert.equal(search('toKen TOKEN token', 'token').length, 3);
  assert.equal(search('toKen TOKEN token', 'TOKEN').length, 1);
  assert.equal(search('a+b[3].', '+b[3].').length, 1);
  assert.equal(api.matches([row('a'), row('b')], 'ab').length, 0);
  assert.deepEqual(pairs('身体 身体 生态', 'ut'), ['身体', '身体', '生态']);
  assert.deepEqual(pairs('支持 至今', 'vi'), ['支持']);
  assert.deepEqual(pairs('爱好 耳环', 'oh'), ['爱好', '耳环']);
  assert.deepEqual(pairs('😀训练 X练 xl', 'xl'), ['训练', 'X练', 'xl']);
  assert.deepEqual(pairs('😀练 训练', '😀l'), ['😀练']);
  assert.deepEqual(pairs('aaa', 'aa'), ['aa', 'aa']);
  assert.deepEqual(pairs('token', 't'), []);
  const mixed = row('第😀三行');
  mixed.spans.push({ node: 'b', offset: 3 });
  const range = api.toRange(api.matches([mixed], '😀三')[0]);
  assert.deepEqual(range.start, ['a', 1]);
  assert.deepEqual(range.end, ['b', 1]);
  const hits = search('abcabcabc', 'a');
  assert.equal(api.firstIndex(hits, 40, 1), 1);
  assert.equal(api.firstIndex(hits, 40, -1), 0);
  assert.equal(api.firstIndex(hits, 200, 1), 0);
  assert.equal(api.firstIndex(hits, 0, -1), 2);
  console.log('Reading find checks passed.');
}

main();
