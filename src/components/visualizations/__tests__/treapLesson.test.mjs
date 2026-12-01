import assert from 'node:assert/strict';
import test from 'node:test';
import { batchCallLevels, batchCostLayers, batchPointHistory, cuts, intervals, lessonFrames, merge, neighbourFrames, neighbourOps, original, reversalFrames, reverse, sequence, split } from '../treapLesson.js';

import { versionGraph } from '../treapVersionGraph.js';

test('batch proof groups follow the split calls and keep every pivot at its parent', () => {
  const levels = batchCallLevels();
  const [small, large] = lessonFrames('batch')[0].trees.map(sequence);
  assert.deepEqual(levels[0][0].keys, [...small, ...large].sort((a, b) => a - b));
  assert.deepEqual(levels.map(row => row.map(c => c.keys.length)), [[7], [3, 3], [1, 1, 1, 1]]);
  levels.forEach((row, i) => {
    const keys = row.flatMap(c => c.keys);
    assert.equal(new Set(keys).size, keys.length);
    const children = [];
    for (const { keys, smallKeys, pivot } of row) {
      assert.deepEqual(smallKeys, keys.filter(key => small.includes(key)));
      if (smallKeys.length) {
        assert.equal(pivot, smallKeys[Math.floor(smallKeys.length / 2)]);
        children.push(keys.filter(x => x < pivot), keys.filter(x => x > pivot));
      } else assert.equal(pivot, null);
    }
    assert.deepEqual(children, (levels[i + 1] ?? []).map(c => c.keys));
  });
});

function check(node) {
  if (!node) return 0;
  for (const child of [node.left, node.right]) {
    if (child) assert(node.priority < child.priority);
  }
  const size = check(node.left) + check(node.right) + 1;
  assert.equal(node.size, size);
  return size;
}

test('proof ledgers add local bounds bottom up and charge only the smaller input', () => {
  const levels = batchCallLevels(), root = levels[0][0];
  const layers = batchCostLayers(levels);
  assert.deepEqual(layers.map(l => l.expression), ['4', '2·log₂5', 'log₂9']);
  for (const key of [6, 8]) {
    const history = batchPointHistory(root, key);
    assert.deepEqual(history.map(e => e.after.length), [key === 6 ? 3 : 4, 7]);
    assert.deepEqual(history[1].after, root.keys);
    let charged = 0, growth = 0;
    for (const e of history) {
      assert(e.before.includes(key) && !e.partner.includes(key));
      assert.equal(e.paid, e.before.length <= e.partner.length);
      const delta = Math.log2(e.after.length) - Math.log2(e.before.length);
      growth += delta;
      charged += e.paid ? delta : 0;
      assert(Math.abs(charged - e.total) < 1e-10);
    }
    assert(Math.abs(growth - Math.log2(root.keys.length)) < 1e-10);
    assert(Math.abs(charged - Math.log2(key === 6 ? 7 : 4)) < 1e-10);
  }
});

test('each synchronous operation moves just the corresponding interior run boundaries', () => {
  for (let mask = 0; mask < 128; mask++) {
    const bits = Array.from({ length: 7 }, (_, i) => (mask >> i) & 1);
    for (const op of neighbourOps) {
      const expected = [...bits];
      for (let i = 1; i < bits.length; i++) {
        if (bits[i - 1] === bits[i]) continue;
        expected[op.offset === 1 ? i - 1 : i] = Number(op.useOr);
      }
      const [before, predict, write, grouped] = neighbourFrames(bits, op);
      assert.deepEqual(before.bits, bits);
      assert.deepEqual(predict.bits, bits);
      assert.deepEqual(predict.changed, bits.map((bit, i) => bit !== expected[i]));
      assert.deepEqual(write.bits, expected);
      assert.deepEqual(grouped.bits, expected);
    }
  }
});

test('split and merge agree with array slicing, including trees carrying lazy flags', () => {
  const initial = [1, 2, 3, 4, 5];
  for (let l = 0; l < initial.length; l++) {
    for (let r = l + 1; r <= initial.length; r++) {
      const [a, rest] = split(original, l), [mid, c] = split(rest, r - l);
      const tree = merge(merge(a, reverse(mid)), c);
      const expected = [...initial.slice(0, l), ...initial.slice(l, r).reverse(), ...initial.slice(r)];
      for (let k = 0; k <= initial.length; k++) {
        const [left, right] = split(tree, k);
        assert.deepEqual(sequence(left), expected.slice(0, k));
        assert.deepEqual(sequence(right), expected.slice(k));
        check(merge(left, right));
      }
      assert.deepEqual(sequence(tree), expected);
    }
  }
  assert.deepEqual(sequence(original), initial);
});

test('recursion cues descend through the actual child and preview each pointer before attaching it', () => {
  function find(roots, value) {
    for (const root of roots.filter(Boolean)) {
      if (root.value === value) return root;
      const found = find([root.left, root.right], value);
      if (found) return found;
    }
  }
  for (const mode of ['split', 'merge']) {
    for (const choice of cuts.keys()) {
      const frames = lessonFrames(mode, choice);
      const stack = [];
      for (const [i, { cue, trees }] of frames.entries()) {
        if (!cue?.slot) continue;
        const { slot, phase, returned } = cue;
        const parent = find(trees, slot.parent);
        if (phase === 'down') {
          assert.equal(parent[slot.side]?.value ?? null, slot.child);
          stack.push(slot);
        } else if (phase === 'receive') {
          assert.deepEqual(stack.at(-1), slot);
          assert.equal(parent[slot.side], null);
          assert.deepEqual(sequence(find(trees, returned)), cue.members);
          if (cue.pair) assert.equal(cue.pair[slot.side === 'right' ? 0 : 1]?.value ?? null, returned);
          assert.equal(frames[i + 1].cue.phase, 'attach');
        } else if (phase === 'attach') {
          assert.deepEqual(stack.pop(), slot);
          assert.equal(parent[slot.side]?.value ?? null, returned);
          assert.deepEqual(sequence(parent[slot.side]), cue.members);
        }
      }
      assert.deepEqual(stack, []);
      assert(frames.some(f => f.cue?.phase === 'base'));
    }
  }
});

test('both cut previews preserve pointers, a mark swaps one level, and output follows the joined tree', () => {
  const input = sequence(original);
  for (let l = 1; l <= input.length; l++) {
    for (let r = l; r <= input.length; r++) {
      const frames = reversalFrames(l, r);
      const phase = kind => frames.filter(f => f.reversal.phase === kind);
      const parts = [input.slice(0, l - 1), input.slice(l - 1, r), input.slice(r)];
      for (const [i, f] of frames.entries()) {
        f.trees.forEach(check);
        if (f.reversal.phase === 'cut-preview') assert.deepEqual(f.trees, frames[i - 1].trees);
      }
      const cuts = phase('cut');
      assert.deepEqual(cuts[0].trees.map(sequence), [parts[0], input.slice(l - 1)].filter(a => a.length));
      assert.deepEqual(cuts[1].trees.map(sequence), parts.filter(a => a.length));
      const index = l === 1 ? 0 : 1;
      const before = cuts[1].trees[index], marked = phase('tag')[0].trees[index], pushed = phase('push')[0].trees[index];
      assert.equal(marked.left, before.right);
      assert.equal(marked.right, before.left);
      assert(marked.rev && !pushed.rev);
      for (const side of ['left', 'right']) {
        const child = marked[side], received = pushed[side];
        if (!child) { assert.equal(received, null); continue; }
        assert.equal(received.left, child.right);
        assert.equal(received.right, child.left);
        assert.equal(received.rev, !child.rev);
      }
      const target = [...parts[0], ...parts[1].reverse(), ...parts[2]];
      assert.deepEqual(phase('join')[1].trees.flatMap(sequence), target);
      assert.deepEqual(phase('read').map(f => f.focus[0]), target);
      for (const [i, f] of phase('read').entries()) assert.deepEqual(f.reversal.output, target.slice(0, i + 1));
      assert.deepEqual(frames.at(-1).reversal.output, target);
    }
  }
});

test('each persistent write targets a private copy; both version roots reach the same left subtree', () => {
  const frames = lessonFrames('versions').map(f => f.versions);
  const at = phase => frames.find(f => f.phase === phase);
  const tail = at('copy-tail').loose[0], connectedTail = at('link-tail').loose[0];
  assert.notEqual(tail, original.right);
  assert.equal(tail.right, null);
  assert.equal(connectedTail.right.value, 6);
  const copy = at('copy-root').loose[0], connected = at('link-root').loose[0];
  assert.notEqual(copy, original);
  assert.equal(copy.left, original.left);
  assert.equal(copy.right, original.right);
  assert.equal(connected.left, original.left);
  assert.equal(connected.right, connectedTail);
  assert.equal(at('link-root').roots.v1, null);
  assert.equal(at('publish').roots.v1, connected);

  for (const state of frames) {
    const { roots, output } = state;
    assert.equal(roots.v0, original);
    assert.equal(roots.v0.right.right, null);
    assert.deepEqual(sequence(roots.v0), [1,2,3,4,5]);
    if (roots.v1) {
      check(roots.v1);
      assert.equal(roots.v1, connected);
      assert.equal(roots.v1.left, roots.v0.left);
      assert.deepEqual(sequence(roots.v1), [1,2,3,4,5,6]);
    }
    const graph = versionGraph(state, 300, {}, { lineWidth: 2 });
    assert.equal(graph.nodes.length, new Set(graph.nodes.map(n => n.id)).size);
    const edges = graph.edges.map(e => e.id);
    assert(edges.includes('v0/4') && edges.includes('4/5') && edges.includes('4/2'));
    assert(!edges.includes('5/6'));
    assert.equal(edges.includes('v1/4′'), Boolean(roots.v1));
    for (const id of state.links) assert(edges.includes(id));
    if (state.reading) {
      const seq = sequence(roots[state.reading]);
      assert.deepEqual(output[state.reading], seq.slice(0, output[state.reading].length));
    }
  }
  const reads = v => frames.filter(f => f.reading === v && f.phase === 'read').map(f => f.focus[0]);
  assert.deepEqual(reads('v1'), ['1','2','3','4′','5′','6']);
  assert.deepEqual(reads('v0'), ['1','2','3','4','5']);
  assert.deepEqual(frames.at(-1).output, { v0: [1,2,3,4,5], v1: [1,2,3,4,5,6] });
});

test('teaching frames preserve nodes, heap, sizes and grouping', () => {
  const initial = sequence(original);
  for (const mode of ['split', 'merge', 'reverse']) {
    const cases = mode === 'reverse' ? intervals : cuts;
    for (const [i, choice] of cases.entries()) {
      const frames = lessonFrames(mode, i);
      for (const { trees } of frames) {
        trees.forEach(check);
        const values = trees.flatMap(sequence);
        assert.deepEqual([...values].sort((a,b) => a-b), initial);
        if (mode === 'split' || mode === 'merge') assert.deepEqual(values, initial);
      }
      const last = frames.at(-1).trees.map(sequence);
      if (mode === 'split') assert.deepEqual(last, [initial.slice(0, choice), initial.slice(choice)].filter(s => s.length));
      if (mode === 'merge') assert.deepEqual(last, [initial]);
      if (mode === 'reverse') {
        const [l,r] = choice, result = [...initial];
        result.splice(l-1, r-l+1, ...initial.slice(l-1,r).reverse());
        assert.deepEqual(last, [result]);
        const tagged = frames.find(f => f.reversal.phase === 'tag'), pushed = frames.find(f => f.reversal.phase === 'push');
        assert.deepEqual(tagged.trees.flatMap(sequence), pushed.trees.flatMap(sequence));
      }

    }
  }
});
