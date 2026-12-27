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

function checkSiteJump(api, highlights) {
  const tag = (tagName, ...children) => {
    const element = {
      tagName, nodeType: 1, matches: () => false, closest: () => null,
      classList: { contains: () => false }
    };
    element.childNodes = children.map(value => {
      const child = typeof value === 'string' ? { nodeType: 3, data: value } : value;
      child.parentElement = element;
      return child;
    });
    element.firstElementChild = element.childNodes[0];
    return element;
  };
  const top = tag('SUMMARY', '自测');
  const answer = tag('P', '在 CUDA', tag('CODE', ' C++'), ' 中');
  const details = tag('DETAILS', top, tag('DIV', answer));
  const tail = tag('P', '在 cuda   C++ 中');
  const article = tag('DIV', details, tail);
  const visited = [];
  const find = api.controller(article, { margin: 0, paintLimit: 320 }, () => {},
    node => visited.push(node.parentElement));
  assert.equal(api.indexText(article).length, 2);
  assert.equal(find.jump('no match'), false);
  assert.equal(find.jump('自测'), true);
  assert.ok(!details.open);
  assert.equal(find.jump('在cuda C++中'), true);
  assert.equal(details.open, true);
  assert.equal(highlights.get('tk-hits').size, 2);
  assert.equal(visited.at(-1), answer);
  find.handle({ key: 'n' });
  assert.equal(visited.at(-1), tail);
  find.handle({ key: 'N' });
  assert.equal(visited.at(-1), answer);
  find.handle({ key: 'Escape' });
  assert.equal(highlights.size, 0);
}

function main(root = assets) {
  const source = fs.readFileSync(path.join(root, 'reading-find.js'), 'utf8');
  const { pages } = JSON.parse(fs.readFileSync(path.join(root, 'cjk-initials.json')));
  const entry = source.lastIndexOf('\n\tmain();');
  assert.ok(entry > 0);
  const exports = 'matches, toRange, firstIndex, indexText, controller';
  const code = source.slice(0, entry) + '\nreturn { ' + exports + ' };\n})();';
  const highlights = new Map();
  const Highlight = class extends Set {
    constructor(...ranges) { super(ranges); }
  };
  const api = vm.runInNewContext(code, {
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
    MutationObserver: class { observe() {} disconnect() {} },
    innerHeight: 720,
    Highlight,
    document: {
      createRange: () => ({
        setStart(node, offset) { this.startContainer = node; this.start = [node, offset]; },
        setEnd(node, offset) { this.end = [node, offset]; },
        getBoundingClientRect() { return { top: this.start[1] * 20 }; }
      })
    },
    window: {
      scrollY: 0, Highlight, CSS: { highlights }, addEventListener() {},
      tokiwaFrames: { stopScroll() {} }
    }
  });
  checkSiteJump(api, highlights);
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
