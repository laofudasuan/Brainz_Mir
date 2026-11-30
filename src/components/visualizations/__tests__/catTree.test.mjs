import test from 'node:test';
import assert from 'node:assert/strict';
import { bag, batch, bitFrames, layeredTable, letters, locate, queryFrames, ranges, routeBatch, snacks, table, tree } from '../catTreeModel.js';

test('offline markers follow child edges and answers are committed only after reading the local cells', () => {
  const queries = [...batch, [4, 5], [1, 7]];
  const frames = routeBatch(letters, queries);
  assert.deepEqual(frames[0].locations, queries.map(() => 1));
  assert.deepEqual(frames[1].locations, [1, 2, 3, 3, 1, 1]);
  for (let i = 1; i < frames.length; i++) {
    const curr = frames[i], prev = frames[i - 1];
    queries.forEach(([l, r], id) => {
      const node = tree.nodes[curr.locations[id]];
      assert(node.l <= l && r <= node.r);
      if (curr.locations[id] !== prev.locations[id]) {
        assert.equal(curr.phase, 'route');
        assert.equal(prev.locations[id], curr.nodeId);
        assert.equal(node.id, 2 * curr.nodeId + Number(l > curr.mid));
        assert(curr.edges.includes(node.id));
      }
      if (prev.answers[id] === curr.answers[id]) return;
      assert.equal(prev.answers[id], null);
      if (l === r) {
        assert.equal(curr.phase, 'single');
        assert.equal(node.l, node.r);
      } else {
        assert.equal(curr.phase, 'answer');
        assert.equal(prev.phase, 'read');
        assert.equal(prev.reading, id);
        assert.equal(prev.nodeId, node.id);
        assert.equal(prev.row[l], letters.slice(l - 1, node.mid).join(''));
        assert.equal(prev.row[r], letters.slice(node.mid, r).join(''));
      }
    });
  }
  assert.deepEqual(frames.at(-1).answers, queries.map(([l, r]) => letters.slice(l - 1, r).join('')));
});

test('the same endpoints go from the original tree to a common binary prefix and its two cells', () => {
  for (let l = 1; l <= letters.length; l++) {
    for (let r = l; r <= letters.length; r++) {
      const frames = bitFrames(l, r);
      const [original, padded, numbered] = frames;
      assert.equal(original.a, tree.leaves[l]);
      assert.equal(original.b, tree.leaves[r]);
      assert.deepEqual([padded.a.l, padded.b.r], [l, r]);
      assert.deepEqual([numbered.a.id, numbered.b.id], [table.size + l - 1, table.size + r - 1]);
      if (l === r) {
        assert.deepEqual(frames.map(f => f.phase), ['input', 'pad', 'number', 'single']);
        continue;
      }
      let last = numbered;
      for (const shift of frames.filter(f => f.phase === 'shift')) {
        assert.notEqual(last.a.id, last.b.id);
        assert.deepEqual(shift.edges.slice(-2), [last.a.id, last.b.id]);
        assert.deepEqual([shift.a.id, shift.b.id], [last.a.id >> 1, last.b.id >> 1]);
        last = shift;
      }
      const node = last.a;
      assert.equal(node, last.b);
      assert.equal(node.depth, table.height - last.drop);
      assert(l <= node.mid && node.mid < r);
      const row = table.rows[node.depth];
      assert.equal(row[l], letters.slice(l - 1, node.mid).join(''));
      assert.equal(row[r], letters.slice(node.mid, r).join(''));
      assert.deepEqual(frames.slice(-3).map(f => f.phase), ['layer', 'cells', 'merge']);
      assert(frames.at(-1).note.includes(row[l] + row[r]));
    }
  }
});

test('padded layer lookup and offline routing preserve left-to-right order on every interval', () => {
  for (let n = 1; n <= 24; n++) {
    const values = Array.from({ length: n }, (_, j) => String.fromCharCode(65 + j));
    const queries = [];
    const { size, rows } = layeredTable(values);
    for (let r = n; r > 0; r--) {
      for (let l = 1; l <= r; l++) {
        queries.push([l, r]);
        const { x, y, ancestor, depth } = locate(size, l, r);
        let a = x, b = y;
        while (a !== b) { a = Math.floor(a / 2); b = Math.floor(b / 2); }
        assert.equal(ancestor, a);
        const answer = l === r ? values[l - 1] : rows[depth][l] + rows[depth][r];
        assert.equal(answer, values.slice(l - 1, r).join(''));
      }
    }
    const frames = routeBatch(values, queries);
    const expected = queries.map(([l, r]) => values.slice(l - 1, r).join(''));
    assert.deepEqual(frames.at(-1).answers, expected);
    frames.forEach(frame => frame.answers.forEach((answer, i) => {
      if (answer !== null) assert.equal(answer, expected[i]);
    }));
  }
});

test('suffix and prefix cells grow outward from the meeting point', () => {
  for (const [l, r] of ranges) {
    const frames = queryFrames(l, r);
    assert.equal(frames[0].row, undefined);
    for (const { row, a, lo, hi } of frames.filter(f => f.row)) {
      for (let i = lo; i <= hi; i++) {
        const slice = i <= a.mid ? letters.slice(i - 1, a.mid) : letters.slice(a.mid, i);
        assert.equal(row[i], slice.join(''));
      }
    }
    assert(frames.at(-1).note.includes(letters.slice(l - 1, r).join('')));
  }
});

test('splitting the heat budget matches choosing shops directly', () => {
  for (let limit = 0; limit < 11; limit++) {
    const left = bag(snacks.slice(0, 2), limit), right = bag(snacks.slice(2), limit);
    const peak = Math.max(...left.map((v, i) => v + right[limit - i]));
    let best = 0;
    for (let mask = 0; mask < 2 ** snacks.length; mask++) {
      let heat = 0, taste = 0;
      snacks.forEach(([h, t], i) => { if (mask & (1 << i)) { heat += h; taste += t; } });
      if (heat <= limit) best = Math.max(best, taste);
    }
    assert.equal(peak, best);
  }
});

