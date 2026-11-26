import test from 'node:test';
import assert from 'node:assert/strict';
import { ringDifference } from '../ringDifference.js';
import { cutChoices, optimalCompletion, ring, scores, segments } from '../ringScanExample.js';

test('环的最优值与直接枚举补全一致', () => {
  for (let n = 1; n <= 6; n++) {
    const permutation = Array.from({ length: n }, (_, i) => i + 1);
    const bestByMask = new Map();

    function visit(i) {
      if (i < n) {
        for (let j = i; j < n; j++) {
          [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
          visit(i + 1);
          [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
        }
        return;
      }
      const score = permutation.reduce((sum, x, j) => sum + Math.abs(x - permutation[(j + 1) % n]), 0);
      for (let mask = 0; mask < 2 ** n; mask++) {
        const key = permutation.map((x, j) => (mask & (1 << j)) ? x : -1).join(',');
        bestByMask.set(key, Math.max(bestByMask.get(key) ?? 0, score));
      }
    }

    visit(0);
    for (const [key, expected] of bestByMask) {
      assert.equal(ringDifference(key.split(',').map(Number)).best, expected, key);
    }
  }
});

test('主例每个分界的两侧增益与计入环的价值', () => {
  const scan = ringDifference([2, -1, -1, 7, -1, 4, -1]);
  assert.equal(scan.base, 20);
  assert.deepEqual(scan.pre, [0, 1, 1]);
  assert.deepEqual(scan.suf, [1, 1, 0]);
  assert.deepEqual(scan.totals, [22, 24, 22]);
});

test('分界上的实际选择与两趟收益对齐，并能还原每个最优填法示例', () => {
  const cyclicDistance = p => p.reduce((total, x, i) => total + Math.abs(x - p[(i + 1) % p.length]), 0);
  const holes = ring.flatMap((v, i) => v === -1 ? [i] : []);
  const missing = [1, 4, 10];
  const distances = [];
  for (const first of missing) {
    for (const second of missing.filter(x => x !== first)) {
      const last = missing.find(x => x !== first && x !== second);
      const trial = ring.slice();
      holes.forEach((position, i) => { trial[position] = [first, second, last][i]; });
      distances.push(cyclicDistance(trial));
    }
  }
  const optimum = Math.max(...distances);
  assert.deepEqual(scores.totals, [34, 38, 38, 34]);
  scores.totals.forEach((total, cut) => {
    const choices = cutChoices(cut);
    const gains = choices.map(({ role, value }, i) =>
      role === '峰' ? value - segments[i].v : role === '谷' ? segments[i].u - value : 0);
    assert.equal(gains.slice(0, cut).reduce((a, b) => a + b, 0), scores.pre[cut]);
    assert.equal(gains.slice(cut).reduce((a, b) => a + b, 0), scores.suf[cut]);
    const witness = optimalCompletion(cut);
    if (total !== optimum) return assert.equal(witness, null);
    assert.equal(cyclicDistance(witness), optimum);
    assert.deepEqual(holes.map(i => witness[i]).sort((a, b) => a - b), missing);
    ring.forEach((v, i) => { if (v !== -1) assert.equal(witness[i], v); });
    choices.forEach(({ position, value }, i) => {
      if (value != null) assert.equal(witness[position], value);
      else assert.ok(segments[i].u < witness[position] && witness[position] < segments[i].v);
    });
  });
});
