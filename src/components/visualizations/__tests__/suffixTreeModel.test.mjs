import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile } from '@mdx-js/mdx';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { buildApplicationTrace, buildSuffixTree, buildCompressionTrace, descendantLeaves, querySuffixTree, suffixTreeStatistics, treeLayout } from '../suffixTreeModel.js';

const cases = JSON.parse(fs.readFileSync(new URL('../../../data/graphs/SuffixTree-Cases.json', import.meta.url), 'utf8')).cases;
const suffixes = tree => tree.nodes.filter(n => n.suffix !== undefined).map(n => [n.suffix, n.path]).sort((a, b) => a[0] - b[0]);
const words = (n, alphabet = 'ab') => !n ? [''] : words(n - 1, alphabet).flatMap(s => [...alphabet].map(c => s + c));
const directOccurrences = (s, p) => Array.from({ length: Math.max(0, s.length - p.length + 1) }, (_, i) => i).filter(i => s.slice(i, i + p.length) === p);

function checkTree(tree, { complete = true, compact = true } = {}) {
  const nodes = new Map(tree.nodes.map(n => [n.id, n]));
  assert.equal(nodes.size, tree.nodes.length);
  assert.equal(new Set(tree.edges.map(e => e.id)).size, tree.edges.length);
  assert.equal(tree.edges.length, tree.nodes.length - 1);
  for (const node of tree.nodes) {
    const children = tree.edges.filter(e => e.source === node.id);
    assert.equal(new Set(children.map(e => tree.t[e.l])).size, children.length);
    if (node.id !== 'root') assert.equal(tree.edges.filter(e => e.target === node.id).length, 1);
    if (node.suffix !== undefined) {
      assert.equal(children.length, 0);
      assert.equal(node.path, tree.t.slice(node.suffix));
      assert.equal(node.depth, tree.t.length - node.suffix);
    } else if (compact && complete && tree.text.length) assert.ok(children.length >= 2);
  }
  for (const e of tree.edges) {
    assert.ok(e.l >= 0 && e.r <= tree.t.length && e.l < e.r);
    assert.equal(nodes.get(e.source).path + tree.t.slice(e.l, e.r), nodes.get(e.target).path);
    assert.equal(nodes.get(e.target).depth - nodes.get(e.source).depth, e.r - e.l);
  }
  const leaves = descendantLeaves(tree, 'root');
  assert.equal(new Set(leaves).size, leaves.length);
  if (complete) {
    assert.deepEqual([...leaves].sort((a, b) => a - b), [...tree.t].map((_, i) => i));
    if (compact && tree.text.length) assert.ok(tree.nodes.length <= 2 * tree.text.length + 1);
  }
}

test('teaching cases: interval labels, leaves, every trace frame, and independent occurrence oracle', () => {
  for (const c of cases) {
    const { tree, frames } = buildSuffixTree(c.text, { trace: true });
    checkTree(tree);
    const layout = treeLayout(tree);
    for (const frame of frames) {
      checkTree(frame.tree, { complete: frame.phase === 'done' });
      frame.tree.nodes.forEach(n => assert.ok(layout.positions[n.id]));
      if (frame.pair) {
        const [a, b] = frame.pair;
        assert.equal(frame.tree.t[a] === frame.tree.t[b], frame.phase === 'compare');
      }
    }
    assert.equal(frames[0].tree.nodes.length, 1);
    assert.notEqual(frames[0].tree.nodes[0], tree.nodes[0]);
    assert.notEqual(frames.at(-1).tree.edges[0], tree.edges[0]);
    for (const p of c.patterns) {
      const result = querySuffixTree(tree, p);
      assert.deepEqual(result.occurrences, directOccurrences(c.text, p));
      assert.equal(result.frames.at(-1).found, result.found);
      for (const f of result.frames) {
        if (f.equal !== undefined) assert.equal(f.equal, tree.t[f.textIndex] === p[f.patternIndex]);
        if (f.edge && f.offset !== undefined) {
          const edge = tree.edges.find(e => e.id === f.edge);
          assert.ok(f.offset >= 0 && f.offset <= edge.r - edge.l);
        }
      }
    }
  }
});

test('compression preserves every root-to-leaf word, including intermediate merge states', () => {
  for (let n = 0; n <= 5; n++) for (const s of words(n)) {
    const compact = buildSuffixTree(s).tree, compressed = buildCompressionTrace(s);
    const expected = suffixes(compact), original = compressed.frames[0].tree;
    const layout = treeLayout(original, undefined, true);
    for (const f of compressed.frames) {
      checkTree(f.tree, { compact: f.phase === 'done' });
      assert.deepEqual(suffixes(f.tree), expected);
      f.tree.nodes.forEach(node => assert.ok(layout.positions[node.id]));
    }
    assert.deepEqual(compressed.tree.nodes.map(n => n.path).sort(), compact.nodes.map(n => n.path).sort());
  }
});

test('exhaustive small strings: query, distinct substrings and all longest repeated strings', () => {
  const patterns = [1, 2, 3, 4].flatMap(n => words(n));
  for (let n = 0; n <= 7; n++) for (const s of words(n)) {
    const tree = buildSuffixTree(s).tree;
    checkTree(tree);
    for (const p of [...patterns, 'c']) assert.deepEqual(querySuffixTree(tree, p).occurrences, directOccurrences(s, p));
    const map = new Map();
    for (let i = 0; i < n; i++) for (let j = i + 1; j <= n; j++) {
      const p = s.slice(i, j);
      map.set(p, (map.get(p) ?? 0) + 1);
    }
    const repeated = [...map].filter(([, count]) => count >= 2).map(([p]) => p);
    const longest = Math.max(0, ...repeated.map(p => p.length));
    const statistics = suffixTreeStatistics(tree);
    assert.equal(statistics.distinct, map.size);
    assert.equal(statistics.longestLength, longest);
    assert.deepEqual(statistics.longest.map(p => p.value).sort(), repeated.filter(p => p.length === longest).sort());
    assert.ok(statistics.contributions.every(e => e.contribution >= 0));
  }
});

test('explicit/implicit endings, overlaps, mismatch inside edge, and reserved alphabet boundaries', () => {
  const banana = buildSuffixTree('banana').tree;
  assert.equal(querySuffixTree(banana, 'ana').implicit, false);
  assert.equal(querySuffixTree(banana, 'an').implicit, true);
  assert.deepEqual(querySuffixTree(buildSuffixTree('aaaa').tree, 'aa').occurrences, [0, 1, 2]);
  const failure = querySuffixTree(buildSuffixTree('abcd').tree, 'ac').frames.at(-1);
  assert.equal(failure.title, '边内部出现失配');
  assert.equal(failure.consumed, 1);
  assert.throws(() => buildSuffixTree('a$'));
  assert.throws(() => querySuffixTree(banana, ''));
  assert.throws(() => querySuffixTree(banana, '$'));
  assert.equal(suffixTreeStatistics(buildSuffixTree('aba').tree).distinct, 5);
  assert.equal(suffixTreeStatistics(buildSuffixTree('abab').tree).distinct, 7);
});

test('query occurrence reporting follows real descendant edges and reveals starts only on arrival', () => {
  for (const text of [...words(5), ...cases.map(c => c.text)]) {
    const tree = buildSuffixTree(text).tree, frozen = JSON.stringify(tree);
    const parent = new Map(tree.edges.map(e => [e.target, e.source]));
    for (const pattern of [...words(1), ...words(2), 'ana', 'an', 'anax', text]) {
      const result = querySuffixTree(tree, pattern), expected = directOccurrences(text, pattern);
      const revealed = new Set();
      let locus, previous = [];
      for (const f of result.frames) {
        if (f.phase === 'located') {
          locus = { edge: f.edge, offset: f.offset };
          assert.deepEqual(f.occurrences, []);
        }
        if (f.reveal) {
          const e = tree.edges.find(e => e.id === f.reveal.edge), matched = tree.edges.find(e => e.id === locus.edge);
          let node = e.target;
          while (node !== matched.target && parent.has(node)) node = parent.get(node);
          assert.equal(node, matched.target, 'reporting must remain below the matched position');
          assert.equal(f.reveal.from, e.id === matched.id ? locus.offset / (e.r - e.l) : 0);
          revealed.add(e.id);
          assert.deepEqual(f.occurrences, previous);
        }
        if (f.phase === 'report') {
          const leaf = tree.nodes.find(n => n.id === f.focus);
          assert.ok(expected.includes(leaf.suffix));
          assert.ok(leaf.path.startsWith(pattern));
          assert.equal(f.occurrences.length, previous.length + 1);
          assert.deepEqual(f.occurrences.slice(0, -1), previous);
          assert.equal(f.occurrences.at(-1), leaf.suffix);
          const incoming = tree.edges.find(e => e.target === leaf.id);
          assert.ok(incoming.id === locus.edge || revealed.has(incoming.id));
          previous = f.occurrences;
        }
        if (['descend', 'report'].includes(f.phase)) {
          assert.equal(f.edge, locus.edge); assert.equal(f.offset, locus.offset);
          assert.equal(f.consumed, pattern.length, 'looking for leaves does not consume more pattern characters');
        }
      }
      assert.deepEqual([...previous].sort((a, b) => a - b), expected);
      assert.deepEqual(result.occurrences, expected);
    }
    assert.equal(JSON.stringify(tree), frozen);
  }
});

test('prediction cases have executable checkpoints and all requested answers', () => {
  const practice = cases.find(c => c.id === 'abab');
  assert.ok(practice && practice.patterns.includes('ab'));
  const tree = buildSuffixTree(practice.text).tree;
  assert.deepEqual(querySuffixTree(tree, 'ab').occurrences, [0, 2]);
  assert.equal(buildApplicationTrace(tree, 'distinct').frames.at(-1).total, 7);
  const repeated = buildApplicationTrace(tree, 'repeat').frames.at(-1);
  assert.equal(repeated.best, 2); assert.deepEqual(repeated.items, ['ab']);
  const frames = buildSuffixTree('aba', { trace: true }).frames;
  const start = frames.findIndex(f => f.phase === 'focus' && f.start === 2);
  assert.deepEqual(suffixes(frames[start].tree).map(([i]) => i), [0, 1]);
  assert.ok(frames.slice(start).some(f => f.phase === 'split'));
  const compression = buildCompressionTrace('aba').frames;
  assert.equal(compression[1].phase, 'focus'); assert.equal(compression[2].phase, 'merge');
  assert.deepEqual(suffixes(compression[1].tree), suffixes(compression[2].tree));
});

test('LCA character depth equals independent LCP; ordered leaves give suffix order', () => {
  for (let n = 1; n <= 5; n++) for (const s of words(n)) {
    const tree = buildSuffixTree(s).tree;
    const parents = new Map(tree.edges.map(e => [e.target, e.source]));
    const depths = new Map(tree.nodes.map(v => [v.id, v.depth]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const ancestors = new Set();
      for (let v = `leaf:${i}`; v !== undefined; v = parents.get(v)) ancestors.add(v);
      let lca = `leaf:${j}`;
      while (!ancestors.has(lca)) lca = parents.get(lca);
      let common = 0;
      while (i + common < n && j + common < n && s[i + common] === s[j + common]) common++;
      assert.equal(depths.get(lca), common);
    }
    const order = [];
    function visit(id) {
      const node = tree.nodes.find(v => v.id === id);
      if (node.suffix !== undefined) order.push(node.suffix);
      tree.edges.filter(e => e.source === id).sort((a, b) => tree.t[a.l] < tree.t[b.l] ? -1 : 1).forEach(e => visit(e.target));
    }
    visit('root');
    const expected = [...tree.t].map((_, i) => i).sort((a, b) => tree.t.slice(a) < tree.t.slice(b) ? -1 : 1);
    assert.deepEqual(order, expected);
  }
});

test('courseware navigation resolves to the new MDX and its component', () => {
  const navigation = JSON.parse(fs.readFileSync(new URL('../../../data/courseware/Substring.json', import.meta.url), 'utf8'));
  const page = navigation.pages.find(p => p.id === '后缀树');
  assert.equal(page.path, 'String/ST.mdx');
  const mdx = fs.readFileSync(new URL(`../../../data/courseware/pages/${page.path}`, import.meta.url), 'utf8');
  for (const mode of ['compression', 'build', 'query']) assert.ok(mdx.includes(`<SuffixTreeVisualization mode="${mode}" />`));
  for (const application of ['distinct', 'repeat', 'lcp', 'sa']) assert.ok(mdx.includes(`mode="applications" application="${application}"`));
});

test('lesson compiles with strict mathematical rendering', async () => {
  const source = fs.readFileSync(new URL('../../../data/courseware/pages/String/ST.mdx', import.meta.url), 'utf8');
  const result = await compile(source, { remarkPlugins: [remarkMath], rehypePlugins: [[rehypeKatex, { strict: 'error', throwOnError: true }]] });
  assert.equal(result.messages.length, 0);
});

test('application timelines agree with independent substring, suffix-order and LCP oracles at every step', () => {
  for (let n = 1; n <= 5; n++) for (const s of words(n)) {
    const tree = buildSuffixTree(s).tree, substrings = new Map();
    for (let i = 0; i < n; i++) for (let j = i + 1; j <= n; j++) {
      const p = s.slice(i, j); substrings.set(p, (substrings.get(p) ?? 0) + 1);
    }
    const counted = buildApplicationTrace(tree, 'distinct').frames;
    assert.equal(counted[0].items.length, 0);
    for (const f of counted) {
      assert.equal(f.total, f.items.length);
      assert.equal(new Set(f.items).size, f.items.length);
      f.items.forEach(p => assert.ok(substrings.has(p)));
      if (f.value) assert.equal(f.total - f.before, f.value.includes('$') ? 0 : 1);
    }
    assert.equal(counted.at(-1).total, substrings.size);
    const repeated = buildApplicationTrace(tree, 'repeat').frames;
    assert.equal(repeated.at(-1).best, Math.max(0, ...[...substrings].filter(([, c]) => c > 1).map(([p]) => p.length)));
    for (const f of repeated) for (const [id, count] of Object.entries(f.counts)) {
      const node = tree.nodes.find(v => v.id === id);
      const expected = [...tree.t].filter((_, i) => tree.t.slice(i).startsWith(node.path)).length;
      assert.equal(count, expected);
    }
    const sa = buildApplicationTrace(tree, 'sa').frames.at(-1).items;
    assert.deepEqual(sa, [...s].map((_, i) => i).sort((a, b) => s.slice(a) < s.slice(b) ? -1 : 1));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let common = '';
      while (i + common.length < n && j + common.length < n && s[i + common.length] === s[j + common.length]) common += s[i + common.length];
      const frames = buildApplicationTrace(tree, 'lcp', [i, j]).frames;
      assert.equal(frames.at(-1).common, common);
      frames.forEach(f => assert.ok(common.startsWith(f.common)));
    }
  }
});
