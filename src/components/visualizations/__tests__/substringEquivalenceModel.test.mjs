import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { compile } from '@mdx-js/mdx';
import remarkMath from 'remark-math';
import remarkGfm from 'remark-gfm';
import remarkFrontmatter from 'remark-frontmatter';
import rehypeKatex from 'rehype-katex';
import {
  previousDistance, cartesianDistance, cartesianTree, normalizeDistance,
  normalizePalindrome, palindromeProfile, palindromeRadii, encodedMatches,
  encodedAutomaton, equivalentSuffixes, equivalenceCases, equivalenceTrace,
} from '../substringEquivalenceModel.js';

function words(length, alphabet = [0, 1, 2]) {
  if (!length) return [[]];
  return words(length - 1, alphabet).flatMap(prefix => alphabet.map(x => [...prefix, x]));
}
function renameSignature(a) {
  return a.flatMap((x, i) => a.slice(i + 1).map(y => Number(x === y))).join('');
}
function maxSignature(a) {
  const result = [];
  for (let l = 0; l < a.length; l++) for (let r = l; r < a.length; r++) {
    let best = l;
    for (let i = l + 1; i <= r; i++) if (a[i] > a[best]) best = i;
    result.push(best);
  }
  return result.join(',');
}
function palSignature(a) {
  const result = [];
  for (let l = 0; l < a.length; l++) for (let r = l; r < a.length; r++) {
    let good = true;
    for (let i = l; i <= r; i++) good &&= a[i] === a[l + r - i];
    result.push(Number(good));
  }
  return result.join('');
}
const models = [
  [previousDistance, renameSignature, normalizeDistance],
  [cartesianDistance, maxSignature, normalizeDistance],
  [a => palindromeProfile(a).code, palSignature, normalizePalindrome],
];

test('three encodings are bijective with independent structural signatures; all windows normalize correctly', () => {
  for (const [encode, signature, normalize] of models) for (let n = 0; n <= 6; n++) {
    const forward = new Map(), backward = new Map();
    for (const a of words(n)) {
      const code = encode(a), key = code.join(','), sig = signature(a);
      if (forward.has(key)) assert.equal(forward.get(key), sig);
      if (backward.has(sig)) assert.equal(backward.get(sig), key);
      forward.set(key, sig); backward.set(sig, key);
      for (let l = 0; l < n; l++) for (let r = l + 1; r <= n; r++) {
        assert.deepEqual(code.slice(l, r).map((d, j) => normalize(d, j + 1)), encode(a.slice(l, r)));
      }
    }
  }
});

test('modified KMP and duplicate-deduplicating AC match exhaustive interval oracles', () => {
  const patterns = [1, 2, 3].flatMap(n => words(n));
  for (const [encode, signature, normalize] of models) {
    for (const a of words(5, [0, 1])) {
      for (const pattern of patterns) {
        const expected = [];
        for (let l = 0; l + pattern.length <= a.length; l++) if (signature(a.slice(l, l + pattern.length)) === signature(pattern)) expected.push(l);
        assert.deepEqual(encodedMatches(encode(a), encode(pattern), normalize), expected);
      }
    }
    for (let seed = 0; seed < 50; seed++) {
      const a = words(5)[seed * 7 % 243];
      const chosen = [patterns[seed % patterns.length], patterns[(seed * 13 + 7) % patterns.length], patterns[seed % patterns.length]];
      const actual = encodedAutomaton(chosen.map(encode), normalize).scan(encode(a));
      const expected = a.map((_, r) => {
        let count = 0;
        for (let l = 0; l <= r; l++) if (chosen.some(p => p.length === r - l + 1 && signature(p) === signature(a.slice(l, r + 1)))) count++;
        return count;
      });
      assert.deepEqual(actual, expected);
    }
    assert.deepEqual(encodedMatches(encode([0]), encode([0, 1]), normalize), []);
  }
});

test('palindrome counting factors equal enumeration over an alphabet of three', () => {
  for (let n = 0; n <= 7; n++) {
    const all = words(n, ['a', 'b', 'c']).map(a => a.join('')), classes = new Map();
    for (const a of all) { const key = palSignature(a); classes.set(key, (classes.get(key) ?? 0) + 1); }
    for (const a of all) assert.equal(palindromeProfile(a, 3).ways, BigInt(classes.get(palSignature(a))), a);
  }
  assert.equal(palindromeProfile('abba').ways, 650n);
  assert.equal(palindromeProfile('abca').ways, 26n * 25n * 24n * 24n);
  assert.equal(palindromeProfile('aaaa').ways, 26n);
});

test('feasible shortest-palindrome extension labels depend only on the previous palindrome structure', () => {
  for (let n = 0; n <= 6; n++) {
    const seen = new Map();
    for (const a of words(n, ['a', 'b', 'c'])) {
      const s = a.join(''), key = palSignature(s);
      const extensions = [...new Set(['a', 'b', 'c'].map(c => palindromeProfile(s + c).code.at(-1)))].sort((x, y) => x - y).join(',');
      if (seen.has(key)) assert.equal(seen.get(key), extensions, s);
      seen.set(key, extensions);
    }
  }
});

test('suffix LCP subtraction counts renaming classes independently', () => {
  for (let n = 1; n <= 6; n++) for (const a of words(n, ['a', 'b', 'c'])) {
    const s = a.join(''), classes = new Set();
    for (let l = 0; l < n; l++) for (let r = l + 1; r <= n; r++) classes.add(`${r - l}:${renameSignature(a.slice(l, r))}`);
    assert.equal(equivalentSuffixes(s).at(-1).total, classes.size);
  }
});

test('all Cartesian tree interval LCAs give the leftmost maxima, including ties', () => {
  for (let n = 1; n <= 5; n++) for (const a of words(n)) {
    const { nodes, root } = cartesianTree(a), parent = Array(n).fill(-1);
    for (const u of nodes) for (const c of [u.left, u.right]) if (c >= 0) parent[c] = u.id;
    assert.equal(parent[root], -1);
    const got = [];
    for (let l = 0; l < n; l++) for (let r = l; r < n; r++) {
      const ancestors = new Set();
      for (let u = l; u >= 0; u = parent[u]) ancestors.add(u);
      let v = r;
      while (!ancestors.has(v)) v = parent[v];
      got.push(v);
    }
    assert.equal(got.join(','), maxSignature(a));
  }
});

test('palindrome radius window clipping includes odd/even boundary conventions', () => {
  for (const a of words(6, ['a', 'b'])) {
    const s = a.join(''), full = palindromeRadii(s);
    for (let l = 0; l < s.length; l++) for (let r = l; r < s.length; r++) {
      const actual = palindromeRadii(s.slice(l, r + 1));
      assert.deepEqual(actual.odd, full.odd.slice(l, r + 1).map((d, j) => Math.min(d, j + 1, r - l - j + 1)));
      assert.deepEqual(actual.even, full.even.slice(l, r + 1).map((d, j) => Math.min(d, j, r - l - j + 1)));
    }
  }
});

test('teaching traces begin empty and end at their independently computed results', () => {
  for (const [mode, cases] of Object.entries(equivalenceCases)) for (const example of cases) {
    const result = equivalenceTrace(mode, example), first = result.frames[0], last = result.frames.at(-1);
    if (mode === 'fallback') {
      assert.equal(first.phase, 'ready'); assert.equal(last.phase, 'accept');
      assert.equal(last.start + last.q, example.text.length);
      assert.equal(renameSignature([...example.text.slice(last.start)]), renameSignature([...example.pattern.slice(0, last.q)]));
      for (const frame of result.frames.filter(f => f.phase === 'compare')) assert.equal(frame.local, normalizeDistance(result.raw.at(-1), frame.q + 1));
    } else if (mode === 'reflection') {
      const isPalindrome = s => s === [...s].reverse().join('');
      assert.ok(isPalindrome(example.text.slice(example.a + 1)));
      assert.ok(isPalindrome(example.text.slice(example.b + 1)));
      assert.equal(example.text[example.b], example.text[result.reflected]);
      assert.equal(result.equal, isPalindrome(example.text.slice(example.a, result.reflected + 1)));
      assert.equal(first.phase, 'ready'); assert.equal(last.phase, 'result');
    } else if (mode === 'window') {
      assert.deepEqual(first.output, []);
      assert.deepEqual(last.output, previousDistance(example.text.slice(example.left, example.right + 1)));
    } else if (mode === 'tree') {
      assert.equal(first.count, 0); assert.equal(last.count, example.values.length);
    } else if (mode === 'palindrome') {
      assert.equal(last.radius, result.radii[example.even ? 'even' : 'odd'][example.center]);
    } else {
      assert.equal(first.total, 0); assert.equal(last.total, equivalentSuffixes(example.text).at(-1).total);
      for (let i = 0; i < result.rows.length; i++) {
        const compare = result.frames[2 * i + 1], add = result.frames[2 * i + 2];
        assert.equal(compare.total + result.rows[i].added, add.total);
        assert.equal(compare.count, i); assert.equal(add.count, i + 1);
      }
    }
  }
});

function setProfile(a) {
  const positions = new Map();
  a.forEach((row, i) => row.forEach(x => { if (!positions.has(x)) positions.set(x, []); positions.get(x).push(i); }));
  return [...positions.values()].map(p => p.join(',')).sort().join('|');
}
function permutations(a) {
  return a.length ? a.flatMap((x, i) => permutations(a.filter((_, j) => i !== j)).map(p => [x, ...p])) : [[]];
}
test('NOI set multiset criterion and monotone boundary agree with explicit bijections', () => {
  const universe = [0, 1, 2, 3], triples = universe.map(skip => universe.filter(x => x !== skip));
  const sequences = words(3, [0, 1, 2, 3]).map(a => a.map(i => triples[i])), perms = permutations(universe);
  for (let seed = 0; seed < 120; seed++) {
    const a = sequences[seed % 64], b = sequences[seed * 17 % 64];
    const valid = (l, r) => setProfile(a.slice(l, r + 1)) === setProfile(b.slice(l, r + 1));
    let left = 0;
    for (let r = 0; r < 3; r++) {
      while (!valid(left, r)) left++;
      for (let l = 0; l <= r; l++) {
        const brute = perms.some(p => a.slice(l, r + 1).every((row, i) => row.every(x => b[l + i].includes(p[x]))));
        assert.equal(valid(l, r), brute); assert.equal(l >= left, brute);
      }
    }
  }
});

function levenshtein(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(a[i] !== b[j])));
    row = next;
  }
  return row.at(-1);
}
// Literal budget recurrence in the lesson; independently checked against value
// enumeration + ordinary edit distance, not against another budget recurrence.
function budgetEdit(target, input) {
  const { nodes, root } = cartesianTree(target), C = Math.max(target.length, input.length), K = Math.min(0, ...input) - target.length - 1, memo = new Map();
  function f(u, l, r, c) {
    if (c < 0) return Infinity;
    if (u < 0) return c >= r - l ? -Infinity : Infinity;
    const key = [u, l, r, c].join(',');
    if (memo.has(key)) return memo.get(key);
    let best = Infinity;
    const h = (a, b) => a === Infinity || b === Infinity ? Infinity : Math.max(K, a + 1, b);
    for (let split = l; split <= r; split++) for (let x = 0; x < c; x++) best = Math.min(best, h(f(nodes[u].left, l, split, x), f(nodes[u].right, split, r, c - 1 - x)));
    for (let p = l; p < r; p++) for (let x = 0; x <= c; x++) {
      const left = f(nodes[u].left, l, p, x), keep = h(left, f(nodes[u].right, p + 1, r, c - x));
      if (input[p] >= keep) best = Math.min(best, input[p]);
      if (x < c) best = Math.min(best, h(left, f(nodes[u].right, p + 1, r, c - x - 1)));
    }
    memo.set(key, best); return best;
  }
  for (let c = 0; c <= C; c++) if (f(root, 0, input.length, c) < Infinity) return c;
}
test('Cartesian editing budget recurrence agrees with value enumeration and independent edit distance', () => {
  const all = [0, 1, 2, 3].flatMap(n => words(n, [0, 1]));
  for (let seed = 0; seed < 60; seed++) {
    const a = all[(seed * 7 + 1) % all.length], b = all[(seed * 11 + 2) % all.length];
    let expected = Math.max(a.length, b.length);
    for (const candidate of words(a.length, [-2, -1, 0, 1, 2, 3])) if (maxSignature(candidate) === maxSignature(a)) expected = Math.min(expected, levenshtein(b, candidate));
    assert.equal(budgetEdit(a, b), expected, JSON.stringify({ a, b }));
  }
});

test('monotone crossing optimization matches every budget allocation, including unreachable prefixes', () => {
  let seed = 852714;
  const rand = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed; };
  for (let trial = 0; trial < 500; trial++) {
    const C = 15, amin = rand() % 5, bmin = rand() % 5;
    const make = min => { let v = 20; return Array.from({ length: C + 1 }, (_, i) => i < min ? Infinity : (v -= rand() % 5)); };
    const a = make(amin), b = make(bmin);
    let x = amin;
    for (let c = amin + bmin; c <= C; c++) {
      const upper = c - bmin;
      while (x < upper && a[x] + 1 > b[c - x]) x++;
      let got = Math.max(a[x] + 1, b[c - x]);
      if (x > amin) got = Math.min(got, Math.max(a[x - 1] + 1, b[c - x + 1]));
      let expected = Infinity;
      for (let j = amin; j <= upper; j++) expected = Math.min(expected, Math.max(a[j] + 1, b[c - j]));
      assert.equal(got, expected);
    }
  }
});

test('completed palindrome transitions with normalized labels agree with brute longest matching suffixes', () => {
  const all = [1, 2, 3, 4].flatMap(n => words(n, ['a', 'b', 'c']).map(a => a.join('')));
  const nodes = [{ next: new Map(), fail: 0, word: '', go: new Map() }];
  for (const word of all) {
    let u = 0;
    palindromeProfile(word).code.forEach((d, i) => {
      if (!nodes[u].next.has(d)) { nodes[u].next.set(d, nodes.length); nodes.push({ next: new Map(), fail: 0, word: word.slice(0, i + 1), go: new Map() }); }
      u = nodes[u].next.get(d);
    });
  }
  const order = [0];
  for (let at = 0; at < order.length; at++) {
    const u = order[at], node = nodes[u], suffix = nodes[node.fail];
    for (const [d, v] of node.next) {
      nodes[v].fail = u === 0 ? 0 : suffix.go.get(normalizePalindrome(d, suffix.word.length + 1));
      assert.notEqual(nodes[v].fail, undefined);
      order.push(v);
    }
    const labels = new Set(['a', 'b', 'c'].map(c => palindromeProfile(node.word + c).code.at(-1)));
    for (const d of labels) node.go.set(d, node.next.get(d) ?? (u === 0 ? 0 : suffix.go.get(normalizePalindrome(d, suffix.word.length + 1))));
    for (const c of ['a', 'b', 'c']) {
      const extended = node.word + c, d = palindromeProfile(extended).code.at(-1);
      const candidates = nodes.map((n, id) => ({ ...n, id })).filter(n => n.word.length <= extended.length && palSignature(n.word) === palSignature(extended.slice(extended.length - n.word.length)));
      candidates.push({ id: 0, word: '' });
      candidates.sort((a, b) => b.word.length - a.word.length);
      assert.equal(node.go.get(d), candidates[0].id, extended);
    }
  }
});

test('all four lessons compile with strict math, valid local imports, and navigation entries', async () => {
  const base = new URL('../../../data/courseware/', import.meta.url);
  const nav = JSON.parse(fs.readFileSync(new URL('Substring.json', base), 'utf8'));
  for (const file of ['Substring-Equivalence', 'Substring-Renaming', 'Substring-Cartesian', 'Substring-Palindrome-Equivalence']) {
    const url = new URL(`pages/String/${file}.mdx`, base), source = fs.readFileSync(url, 'utf8');
    const result = await compile(source, { remarkPlugins: [remarkFrontmatter, remarkGfm, remarkMath], rehypePlugins: [[rehypeKatex, { strict: 'error', throwOnError: true }]] });
    assert.deepEqual(result.messages, [], file);
    assert.ok(nav.pages.some(p => p.path === `String/${file}.mdx`));
    for (const [, relative] of source.matchAll(/from '([^']+)'/g)) {
      const resolved = new URL(relative, url);
      assert.ok(['', '.js', '.jsx'].some(extension => fs.existsSync(new URL(resolved.href + extension))), resolved.href);
    }
  }
});

test('the actual C++ lesson compiles and matches independent window oracles', t => {
  const compiler = spawnSync('g++', ['--version'], { encoding: 'utf8' });
  if (compiler.error) return t.skip('g++ unavailable');
  const source = fs.readFileSync(new URL('../../../data/courseware/pages/String/Substring-Renaming.mdx', import.meta.url), 'utf8');
  const code = source.match(/```cpp\n([\s\S]*?)\n```/)[1];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'substring-equivalence-'));
  try {
    const cpp = path.join(dir, 'check.cpp'), bin = path.join(dir, process.platform === 'win32' ? 'check.exe' : 'check');
    fs.writeFileSync(cpp, `#include <bits/stdc++.h>\nusing namespace std;\n${code}\nint main(){int cases;cin>>cases;while(cases--){int n,m;cin>>n>>m;vector<int>a(n),b(m);for(int &x:a)cin>>x;for(int &x:b)cin>>x;auto hits=match(previous_distance(a,3),previous_distance(b,3));cout<<hits.size();for(int x:hits)cout<<' '<<x;cout<<'\\n';}}\n`);
    const build = spawnSync('g++', ['-std=c++17', '-O2', '-Wall', '-Wextra', '-Werror', cpp, '-o', bin], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr);
    const cases = words(6).slice(0, 100).map((a, i) => ({ a, b: words(i % 4 + 1)[i % (3 ** (i % 4 + 1))] }));
    const input = `${cases.length}\n${cases.map(({ a, b }) => `${a.length} ${b.length}\n${a.join(' ')}\n${b.join(' ')}`).join('\n')}\n`;
    const run = spawnSync(bin, [], { input, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const lines = run.stdout.trim().split(/\r?\n/);
    cases.forEach(({ a, b }, i) => {
      const expected = [];
      for (let l = 0; l + b.length <= a.length; l++) if (renameSignature(a.slice(l, l + b.length)) === renameSignature(b)) expected.push(l);
      assert.deepEqual(lines[i].split(' ').map(Number), [expected.length, ...expected]);
    });
  } finally {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith('substring-equivalence-'));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
