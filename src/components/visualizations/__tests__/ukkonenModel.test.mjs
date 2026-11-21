import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile } from '@mdx-js/mdx';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { createUkkonen, buildUkkonen, activeLocus, inspectSuffix, activeParts } from '../ukkonenModel.js';
import { buildSuffixTree } from '../suffixTreeModel.js';

const words = (n, alphabet = 'ab') => n ? words(n - 1, alphabet).flatMap(s => [...alphabet].map(c => s + c)) : [''];
const cases = JSON.parse(fs.readFileSync(new URL('../../../data/graphs/Ukkonen-Cases.json', import.meta.url), 'utf8')).cases;
const activeWord = (f, state = f) => f.tree.nodes.find(n => n.id === state.activeNode).path + (state.activeLength ? f.tree.t.slice(state.activeEdge, state.activeEdge + state.activeLength) : '');

// Independent oracle: insert all suffixes into an uncompressed trie, then keep
// only root, branches and leaves (suffix endings may be implicit before '$').
function naivePaths(s) {
  const trie = new Map([['', new Set()]]);
  for (let start = 0; start < s.length; start++) {
    let path = '';
    for (let j = start; j < s.length; j++) {
      trie.get(path).add(s[j]); path += s[j];
      if (!trie.has(path)) trie.set(path, new Set());
    }
  }
  return [...trie].filter(([p, next]) => !p || next.size !== 1).map(([p]) => p).sort();
}
function read(tree, word) {
  let node = 'root', offset = 0;
  while (offset < word.length) {
    const e = tree.edges.find(e => e.source === node && tree.t[e.l] === word[offset]);
    if (!e) return false;
    const label = tree.t.slice(e.l, e.r), part = word.slice(offset, offset + label.length);
    if (!label.startsWith(part)) return false;
    offset += part.length; node = e.target;
  }
  return true;
}
function checkFrames(engine) {
  for (const f of engine.frames) {
    const { tree } = f, nodes = new Map(tree.nodes.map(n => [n.id, n]));
    assert.equal(tree.t.length, f.end);
    assert.equal(tree.edges.length, tree.nodes.length - 1);
    assert.equal(new Set(tree.edges.map(e => e.id)).size, tree.edges.length);
    for (const e of tree.edges) {
      assert.ok(e.l >= 0 && e.r <= f.end && e.l < e.r);
      if (e.open) assert.equal(e.r, f.end);
      assert.equal(nodes.get(e.source).path + tree.t.slice(e.l, e.r), nodes.get(e.target).path);
    }
    for (const link of tree.links) assert.equal(nodes.get(link.source).path.slice(1), nodes.get(link.target).path);
    for (const n of tree.nodes) {
      if (n.suffix !== undefined) assert.equal(n.path, tree.t.slice(n.suffix));
      const children = tree.edges.filter(e => e.source === n.id);
      assert.equal(new Set(children.map(e => tree.t[e.l])).size, children.length);
    }
    const locus = activeLocus(f);
    const represented = locus.node ? nodes.get(locus.node).path : (() => { const e = tree.edges.find(e => e.id === locus.edge); return nodes.get(e.source).path + tree.t.slice(e.l, e.l + locus.offset); })();
    assert.equal(represented, activeWord(f));
    if (f.phase === 'focus') assert.equal(activeWord(f), tree.t.slice(f.start, f.pos));
    if (f.phase === 'hold') assert.equal(activeWord(f), tree.t.slice(f.end - f.remainder));
    if (f.phase === 'walk') {
      assert.equal(activeWord(f), activeWord(f, f.before));
      assert.equal(f.before.activeLength - f.activeLength, f.skipped);
    }
    if (['root', 'jump'].includes(f.phase)) assert.equal(activeWord(f, f.before).slice(1), activeWord(f));
    if (f.phase === 'phase-end') {
      assert.deepEqual(tree.nodes.map(n => n.path).sort(), naivePaths(tree.t));
      for (let i = 0; i < f.end; i++) assert.ok(read(tree, tree.t.slice(i)));
      assert.equal(f.end - tree.nodes.filter(n => n.suffix !== undefined).length, f.remainder);
      const starts = tree.nodes.filter(n => n.suffix !== undefined).map(n => n.suffix).sort((a, b) => a - b);
      assert.deepEqual(starts, Array.from({ length: f.end - f.remainder }, (_, i) => i));
      for (const n of tree.nodes.filter(n => n.id !== 'root' && n.suffix === undefined)) assert.ok(tree.links.some(e => e.source === n.id));
    }
  }
}

test('every prefix and transition agrees with an independent suffix-trie oracle', () => {
  for (const s of [...Array.from({ length: 8 }, (_, n) => words(n)).flat(), ...words(5, 'abc'), ...cases.map(c => c.text)]) checkFrames(buildUkkonen(s));
});
test('final tree matches direct insertion; active state and remainder are flushed by terminal', () => {
  for (let n = 0; n <= 7; n++) for (const s of words(n)) {
    const e = buildUkkonen(s), tree = e.snapshot(), direct = buildSuffixTree(s).tree;
    assert.deepEqual(tree.nodes.map(n => n.path).sort(), direct.nodes.map(n => n.path).sort());
    assert.equal(e.state.remainder, 0); assert.equal(e.state.activeLength, 0);
    assert.equal(tree.nodes.filter(n => n.suffix !== undefined).length, s.length + 1);
  }
});
test('online append never revises earlier snapshots and does not need future characters', () => {
  const e = createUkkonen({ trace: true });
  for (const c of 'abbb') e.append(c);
  const frozen = JSON.stringify(e.frames), prior = e.frames.length;
  e.append('c'); e.append('$');
  assert.equal(JSON.stringify(e.frames.slice(0, prior)), frozen);
  assert.throws(() => e.append('a'));
  assert.throws(() => buildUkkonen('ab$c'));
  assert.throws(() => createUkkonen().append('A'));
});

test('interactive suffix checks trace actual paths and distinguish implicit endings from own leaves', () => {
  for (const text of [...words(6), ...cases.map(c => c.text)]) {
    const engine = buildUkkonen(text);
    for (const f of engine.frames.filter(f => ['phase-end', 'hold'].includes(f.phase))) {
      const frozen = JSON.stringify(f);
      for (let start = 0; start < f.end; start++) {
        const result = inspectSuffix(f.tree, start);
        assert.equal(result.found, read(f.tree, f.tree.t.slice(start)));
        let represented = '', parent = 'root';
        for (const s of result.segments) {
          const edge = f.tree.edges.find(e => e.id === s.edge);
          assert.equal(s.source, parent); parent = s.target;
          assert.ok(s.fraction > 0 && s.fraction <= 1);
          represented += f.tree.t.slice(edge.l, edge.l + s.length);
        }
        assert.equal(represented, f.tree.t.slice(start));
        assert.equal(result.ownLeaf, f.tree.nodes.some(n => n.suffix === start));
        if (result.earlier !== null) {
          assert.ok(result.earlier < start);
          assert.equal(f.tree.t.slice(result.earlier, result.earlier + result.word.length), result.word);
          assert.ok(result.earlier + result.word.length < f.end);
        }
      }
      assert.equal(JSON.stringify(f), frozen, 'inspection must not change construction state');
    }
  }
  const f = buildUkkonen('aaaa').frames.find(f => f.phase === 'phase-end' && f.end === 2);
  assert.equal(inspectSuffix(f.tree, 0).endKind, '叶子');
  assert.equal(inspectSuffix(f.tree, 1).endKind, '边内');
  assert.equal(inspectSuffix(f.tree, -1), null);
  assert.equal(inspectSuffix(f.tree, f.end), null);
});

test('before/after string strips and the length budget agree with every transition', () => {
  for (const text of [...words(6), ...cases.map(c => c.text)]) {
    const frames = buildUkkonen(text).frames;
    let previous;
    for (const f of frames) {
      const now = activeParts(f);
      assert.equal(now.word, activeWord(f));
      assert.ok(f.stats.holds >= f.activeLength);
      if (previous) {
        const delta = f.activeLength - previous.activeLength;
        if (delta > 0) { assert.equal(f.phase, 'hold'); assert.equal(delta, 1); }
        if (f.phase === 'jump') assert.equal(delta, 0);
      }
      if (f.before) {
        const before = activeParts(f, f.before);
        if (['root', 'jump'].includes(f.phase)) assert.equal(before.word.slice(1), now.word);
        if (f.phase === 'walk') assert.equal(before.word, now.word);
      }
      previous = f;
    }
  }
  const walk = buildUkkonen('abcabxabcd').frames.find(f => f.phase === 'walk');
  assert.equal(activeParts(walk).word, 'ab');
  assert.deepEqual([walk.before.activeEdge, walk.activeEdge, walk.before.activeLength, walk.activeLength, walk.skipped], [6, 8, 2, 0, 2]);
});
test('case roles cover hold, split, actual suffix-link jump and skip/count', () => {
  const simple = buildUkkonen('abbbc');
  assert.ok(simple.stats.holds && simple.stats.splits);
  const complex = buildUkkonen('abcabxabcd');
  assert.ok(complex.stats.links && complex.stats.walks);
  const distinct = buildUkkonen('abcd'); assert.equal(distinct.stats.holds, 0);
  const repeat = buildUkkonen('aaaa');
  const lastOrdinary = repeat.frames.find(f => f.phase === 'phase-end' && f.tree.t === 'aaaa');
  assert.equal(lastOrdinary.remainder, 3); assert.equal(lastOrdinary.activeLength, 3);
});
test('trace-free construction handles long repeated, periodic and seeded random streams with linear operation bounds', () => {
  let seed = 712367;
  const random = Array.from({ length: 50000 }, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return 'abcd'[seed >>> 30]; }).join('');
  for (const text of ['a'.repeat(50000), 'abcab'.repeat(10000), random]) {
    const engine = buildUkkonen(text, { trace: false }), s = engine.stats, N = text.length + 1;
    assert.equal(engine.frames.length, 0); assert.equal(s.leaves, N);
    assert.ok(engine.nodes.length <= 2 * N - 1);
    assert.ok(s.walks <= s.holds && s.holds <= N);
    assert.ok(s.links + s.rootMoves <= s.leaves);
    assert.equal(s.compares, s.holds + s.splits);
    assert.equal(engine.state.remainder, 0);
  }
});

test('lesson hand calculations, navigation and strict MDX/math compilation', async () => {
  const engine = createUkkonen({ trace: true });
  for (const c of 'abbb') engine.append(c);
  assert.deepEqual(engine.state, { end: 4, activeNode: 0, activeEdge: 2, activeLength: 2, remainder: 2 });
  engine.append('c'); assert.equal(engine.state.remainder, 0);
  const repeated = createUkkonen();
  for (const c of 'aaaaa') repeated.append(c);
  assert.equal(repeated.state.remainder, 4); assert.equal(repeated.state.activeLength, 4);
  const nav = JSON.parse(fs.readFileSync(new URL('../../../data/courseware/Substring.json', import.meta.url), 'utf8'));
  assert.ok(nav.pages.some(p => p.path === 'String/ST-Ukkonen.mdx'));
  assert.ok(nav.edges.some(e => e.source === '后缀树' && e.target === 'Ukkonen 在线构造'));
  for (const relative of ['pages/String/ST-Ukkonen.mdx', 'Ukkonen.mdx']) {
    const source = fs.readFileSync(new URL(`../../../data/courseware/${relative}`, import.meta.url), 'utf8');
    const result = await compile(source, { remarkPlugins: [remarkMath], rehypePlugins: [[rehypeKatex, { strict: 'error', throwOnError: true }]] });
    assert.equal(result.messages.length, 0);
  }
});
