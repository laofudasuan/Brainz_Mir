// Every snapshot owns immutable roots. Untouched subtrees keep their identity.
const size = node => node?.size ?? 0;
function branch(node, left, right) {
  return { ...node, left, right, size: 1 + size(left) + size(right) };
}
function leaf(value, priority) {
  return branch({ value, priority, rev: false }, null, null);
}
export function reverse(node) {
  return node && { ...node, left: node.right, right: node.left, rev: !node.rev };
}
export function push(node) {
  return node?.rev ? branch({ ...node, rev: false }, reverse(node.left), reverse(node.right)) : node;
}
export function sequence(root) {
  if (!root) return [];
  const node = push(root);
  return [...sequence(node.left), node.value, ...sequence(node.right)];
}

const nameOf = node => node?.value ?? '空';
const sideName = side => side === 'left' ? '左' : '右';

function port(parent, side) {
  return { parent: parent.value, side, child: parent[side]?.value ?? null };
}

// The caller stays in the picture while its child is being processed.
function descend(visit, fixed, keepFirst, slot) {
  if (!visit) return;
  return (parts, focus, note, cue) => visit(keepFirst ? [fixed, ...parts] : [...parts, fixed],
    focus, note, { ...cue, waiting: [slot, ...(cue.waiting ?? [])] });
}

export function split(root, k, visit) {
  if (!root) {
    visit?.([], [], '走到空孩子。它分出的左、右两部分都为空，开始返回。', { phase: 'base' });
    return [null, null];
  }
  const node = push(root);
  const rank = size(node.left) + 1, keepLeft = k >= rank;
  const side = keepLeft ? 'right' : 'left', child = node[side], nextK = keepLeft ? k - rank : k;
  const slot = port(node, side), direction = sideName(side);
  visit?.([node], [node], '当前要取 ' + k + ' 项。' + node.value + ' 左边有 ' + size(node.left) +
    ' 项，根排第 ' + rank + '，应归' + (keepLeft ? '左' : '右') + '组。', { phase: 'compare' });
  visit?.([node], [node], '从 ' + node.value + ' 走向' + direction + '孩子 ' + nameOf(child) +
    '，在这里取 ' + nextK + ' 项。', { phase: 'down', slot });
  const fixed = keepLeft ? branch(node, node.left, null) : branch(node, null, node.right);
  const [a, b] = split(child, nextK, descend(visit, fixed, keepLeft, slot));
  const returned = keepLeft ? a : b;
  const receive = { slot, returned: returned?.value ?? null, members: visit ? sequence(returned) : [] };
  visit?.(keepLeft ? [fixed, a, b] : [a, b, fixed], [node],
    '回到 ' + node.value + '。取返回的' + (keepLeft ? '左' : '右') + '部分接回' + direction +
    '侧，另一部分继续上传。', { ...receive, phase: 'receive', pair: [a, b] });
  const rebuilt = keepLeft ? branch(node, node.left, a) : branch(node, b, node.right);
  const result = keepLeft ? [rebuilt, b] : [a, rebuilt];
  visit?.(result, [node], node.value + ' 的' + direction + '孩子' +
    (returned ? '接回 ' + returned.value : '留空') + '。根 ' + node.value + ' 的子树现在有 ' + rebuilt.size +
    ' 项，向上返回（' + nameOf(result[0]) + '，' + nameOf(result[1]) + '）。', { ...receive, phase: 'attach', pair: result });
  return result;
}

export function merge(left, right, visit, onPush) {
  if (!left || !right) {
    const remaining = left ?? right;
    visit?.([remaining], [remaining], (left ? '右' : '左') + '侧为空，直接返回' +
      (remaining ? '以 ' + remaining.value + ' 为根的整棵树。' : '空树。'),
      { phase: 'base', members: visit ? sequence(remaining) : [] });
    return remaining;
  }
  const takeLeft = left.priority < right.priority;
  const winner = takeLeft ? left : right;
  const root = push(winner);
  if (winner.rev) onPush?.(winner, root);
  const side = takeLeft ? 'right' : 'left', slot = port(root, side);
  const a = takeLeft ? root.right : left, b = takeLeft ? right : root.left;
  visit?.([left, right], [left, right], '两根 ' + left.value + '、' + right.value + ' 的优先级是 ' +
    left.priority + '、' + right.priority + '。较小的 ' + root.priority + ' 胜出，保留根 ' + root.value + '。', { phase: 'compare' });
  visit?.([left, right], [root], '沿 ' + root.value + ' 的' + sideName(side) + '侧进入下一层，合并（' +
    nameOf(a) + '，' + nameOf(b) + '）。结果要接回这个位置。', { phase: 'down', slot });
  const fixed = takeLeft ? branch(root, root.left, null) : branch(root, null, root.right);
  const joined = merge(a, b, descend(visit, fixed, takeLeft, slot), onPush);
  const receive = { slot, returned: joined.value, members: visit ? sequence(joined) : [] };
  visit?.(takeLeft ? [fixed, joined] : [joined, fixed], [root], '递归返回以 ' + joined.value + ' 为根的 ' +
    joined.size + ' 项。把这整棵子树交给 ' + root.value + ' 的' + sideName(side) + '孩子位置。', { ...receive, phase: 'receive' });
  const result = takeLeft ? branch(root, root.left, joined) : branch(root, joined, root.right);
  visit?.([result], [root], root.value + ' 的' + sideName(side) + '孩子接回 ' + joined.value +
    '，子树大小更新为 ' + result.size + '。这一层返回根 ' + root.value + '。', { ...receive, phase: 'attach' });
  return result;
}

export const original = [32, 14, 45, 8, 26].reduce((tree, p, i) => merge(tree, leaf(i + 1, p)), null);
export const cuts = [2, 4, 0, 5];
export const intervals = [[2, 4], [1, 5], [3, 3]];
export const neighbourOps = [
  { label: '与右邻或', offset: 1, useOr: true }, { label: '与左邻或', offset: -1, useOr: true },
  { label: '与右邻与', offset: 1, useOr: false }, { label: '与左邻与', offset: -1, useOr: false }
];
export function neighbourFrames(bits, { offset, useOr }) {
  const result = bits.map((bit, i) => {
    const neighbour = bits[i + offset];
    if (neighbour === undefined) return bit;
    return useOr ? bit | neighbour : bit & neighbour;
  });
  const changed = bits.map((value, i) => result[i] !== value);
  const groups = [];
  for (const bit of result) {
    if (groups.at(-1)?.bit === bit) groups.at(-1).length++;
    else groups.push({ bit, length: 1 });
  }
  return [
    { bits, note: '先看旧序列。沿指定方向看一格，预测哪些位置的值会改变。' },
    { bits, changed, note: '下划线标出了会改变的位置。每一位都从同一行旧值读取邻居。' },
    { bits: result, changed, note: '同时写回。对照旧值，看哪些同色段扩了一格，哪些缩了一格。' },
    { bits: result, grouped: true, note: '合并相邻同色位，得到 ' + groups.map(g => g.length + ' 个 ' + g.bit).join('、') + '。' }
  ];
}
// Compare physical child slots, without interpreting any pending reversal.
function childSlots(trees) {
  const slots = new Map();
  function walk(node) {
    if (!node) return;
    for (const side of ['left', 'right']) {
      const child = node[side];
      if (child) slots.set(node.value + '/' + child.value, side);
      walk(child);
    }
  }
  trees.forEach(walk);
  return slots;
}

function replaceSubtree(node, before, after) {
  if (!node || node === before) return node && after;
  const left = replaceSubtree(node.left, before, after), right = replaceSubtree(node.right, before, after);
  return left === node.left && right === node.right ? node : branch(node, left, right);
}

export function reversalFrames(l, r) {
  const frames = [], input = sequence(original), output = [];
  const expected = [...input.slice(0, l - 1), ...input.slice(l - 1, r).reverse(), ...input.slice(r)];
  let cutsShown = 0, joins = 0;
  function show(phase, action, roots, focus, note, labels = {}) {
    frames.push({ trees: roots.filter(Boolean), focus: focus.filter(Boolean).map(n => n.value), note,
      reversal: { phase, action, l, r, cutsShown, joins, labels, output: [...output] } });
  }
  function change(before, after, preview) {
    const labels = {};
    const old = childSlots(before), next = childSlots(after);
    for (const [edge, side] of (preview ? old : next)) {
      const other = (preview ? next : old).get(edge);
      if (!other) labels[edge] = preview ? '断开' : '接' + sideName(side);
      else if (other !== side) labels[edge] = sideName(other) + '→' + sideName(side);
    }
    return labels;
  }
  function transfer(before, after, root) {
    const labels = change(before, after, false);
    for (const child of [root.left, root.right].filter(Boolean)) labels[root.value + '/' + child.value] = '传 ↺';
    return labels;
  }
  function cut(n, before, after, focus, count, note) {
    cutsShown = n;
    const mark = change(before, after, true);
    const name = n === 1 ? '第一刀' : '第二刀';
    show('cut-preview', '定位' + name, before, focus, note, mark);
    const groups = after.map(node => sequence(node).join(' ') || '空');
    show('cut', '切开' + name, after, focus, name + '取 ' + count + ' 项。' + groups.join(' ｜ ') + '。', change(before, after, false));
  }

  show('input', '查看原树', [original], [], '回到同一棵树。要翻转第 ' + l + ' 到第 ' + r + ' 项，先找左边界。');
  const [a, tail] = split(original, l - 1);
  cut(1, [original], [a, tail], [], l - 1, '在第 ' + l + ' 项之前切。左段有 ' + (l - 1) + ' 项，余下部分从 ' + l + ' 开始。');
  const [mid, c] = split(tail, r - l + 1);
  cut(2, [a, tail], [a, mid, c], [tail], mid.size, '从余下部分数 ' + mid.size + ' 项，到原位置 ' + r + ' 为止。这里是中段的右边界。');

  const before = [a, mid, c], flipped = reverse(mid), tagged = [a, flipped, c];
  show('inspect', '看中段的根', before, [mid], '中段根 ' + mid.value + ' 的左孩子是 ' + nameOf(mid.left) +
    '，右孩子是 ' + nameOf(mid.right) + '。打标记时，哪一层先交换？');
  const swaps = change(before, tagged, false);
  for (const child of [mid.left, mid.right].filter(Boolean)) {
    for (const side of ['left', 'right']) {
      if (child[side]) swaps[child.value + '/' + child[side].value] = '仍' + sideName(side);
    }
  }
  show('tag', '标记中段', tagged, [flipped], '根 ' + mid.value + ' 标上 ↺，左孩子变为 ' + nameOf(flipped.left) +
    '，右孩子变为 ' + nameOf(flipped.right) + '。' + (mid.size === 1 ? '两侧都为空，读数不变。' : '下层指针保持原样，读序已经计入这次翻转。'), swaps);
  const delivered = push(flipped), parts = [a, delivered, c];
  const children = [delivered.left, delivered.right].filter(Boolean);
  show('push', '下传一层', parts, children.length ? children : [delivered], '清除 ' + mid.value + ' 的 ↺。' +
    (children.length ? '把 ↺ 交给 ' + children.map(n => n.value).join('、') + '，各自交换孩子。按标记读出的中段不变。' : '叶子没有孩子可传。'),
    transfer(tagged, parts, delivered));

  function joinParts(left, right, first) {
    const surround = tree => first ? [tree, c] : [tree];
    let forest = first ? [left, right, c] : [left, right];
    const label = first ? '左段和中段' : '前两段和右段';
    const result = merge(left, right, undefined, (old, fresh) => {
      const after = forest.map(t => replaceSubtree(t, old, fresh));
      show('merge-push', '沿途下传', after, [fresh], '合并' + label + '时要进入 ' + old.value +
        ' 的孩子，先把它的 ↺ 下传。', transfer(forest, after, fresh));
      forest = after;
    });
    const after = surround(result);
    joins++;
    show('join', first ? '接回左段' : '接回右段', after, [result],
      '合并' + label + '。' + (!left || !right ? '一侧为空，直接保留另一棵树。' : '按优先级接回，新根为 ' + result.value + '。'),
      change(forest, after, false));
    return result;
  }
  let tree = joinParts(joinParts(a, delivered, true), c, false);
  function read(node) {
    if (!node) return;
    if (node.rev) {
      const fresh = push(node), next = replaceSubtree(tree, node, fresh);
      show('read-push', '读取前下传', [next], [fresh], '中序走到带 ↺ 的 ' + node.value +
        '。先落实它欠孩子的翻转，再读左侧。', transfer([tree], [next], fresh));
      tree = next;
      node = fresh;
    }
    read(node.left);
    output.push(node.value);
    show('read', '读下一项', [tree], [node], '左侧已经读完，输出 ' + node.value + '，再访问它的右侧。');
    read(node.right);
  }
  read(tree);
  show('check', '核对结果', [tree], [], '按题意把原区间倒读，得到 ' + expected.join(' ') +
    '。' + (output.every((v, i) => v === expected[i]) ? '与树的中序输出逐项相同。' : '与中序输出不符。'));
  return frames;
}

export const storageId = node => String(node.value) + (node.copy ? '′' : '');

function versionFrames() {
  const frames = [], output = { v0: [], v1: [] };
  const oldRoot = original, oldTail = oldRoot.right, extra = leaf(6, 60);
  let newRoot = null, loose = [];
  function show(phase, action, note, focus = [], links = [], reading = null) {
    frames.push({ note, versions: { phase, action, roots: { v0: oldRoot, v1: newRoot }, loose,
      focus, links, reading, output: { v0: [...output.v0], v1: [...output.v1] } } });
  }
  show('input', '查看旧根', '从 v0 的根 4 出发。图从左向右读，边上的「左」「右」表示孩子；v1 的根指针还未写入。');
  loose = [extra];
  show('allocate', '加入 6', '把优先级为 60 的新节点 6 接到序列末尾。先与旧根 4 合并。', ['4', '6']);
  show('descend', '沿右边走', '4 的优先级 8 较小，保留它作根。沿右指针来到 5，比较 5 与 6。', ['5', '6'], ['4/5']);
  show('inspect-tail', '看 5 的右侧', '5 的优先级 26 也小于 60。若直接把 6 接到旧 5 的右侧，从 v0 出发也会读到 6。', ['5']);
  let tailCopy = { ...oldTail, copy: true };
  loose = [tailCopy, extra];
  show('copy-tail', '复制 5', '复制出 5′。撇号表示另一个节点；它与 5 的值和优先级相同，右孩子也暂时为空。', ['5', '5′']);
  tailCopy = branch(tailCopy, tailCopy.left, extra);
  loose = [tailCopy];
  show('link-tail', '接上 6', '只写 5′ 的右指针，让它指向 6。上方旧 5 的右孩子仍为空。', ['5′', '6'], ['5′/6']);
  show('inspect-root', '回到 4', '回到 4。v0 还要沿 4 的右指针找到旧 5；谁来保存指向 5′ 的新指针？', ['4', '5′'], ['4/5']);
  let rootCopy = { ...oldRoot, copy: true };
  loose = [rootCopy, tailCopy];
  show('copy-root', '复制 4', '刚复制的 4′ 继承两个旧指针：左边指向 2，右边仍指向旧 5。', ['4′'], ['4′/2', '4′/5']);
  rootCopy = branch(rootCopy, rootCopy.left, tailCopy);
  loose = [rootCopy];
  show('link-root', '改接 5′', '把 4′ 的右指针从旧 5 改接到 5′。对照上方，4 的右指针仍指向 5。', ['4′', '5′'], ['4′/5′']);
  newRoot = rootCopy;
  loose = [];
  show('publish', '写入新根', '将 v1 的根指针指向 4′。此刻 v0 和 v1 都可以独立读取。', ['v1', '4′'], ['v1/4′']);
  show('shared', '看共用子树', '沿两个根的左指针都到达同一个 2。它下面的 1 和 3 也只存一份。', ['2', '1', '3'], ['4/2', '4′/2']);

  for (const [version, root] of Object.entries({ v1: newRoot, v0: oldRoot })) {
    show('start-read', '从 ' + version + ' 读', '从 ' + version + ' 的根 ' + storageId(root) + ' 开始，按左子树、根、右子树的顺序输出。',
      [version, storageId(root)], [version + '/' + storageId(root)], version);
    function read(node, path) {
      if (!node) return;
      const id = storageId(node);
      const route = [...path, id];
      read(node.left, route);
      output[version].push(node.value);
      show('read', '读下一项', version + ' 读到节点 ' + id + '，输出 ' + node.value + '。',
        [id], route.slice(1).map((next, i) => route[i] + '/' + next), version);
      read(node.right, route);
    }
    read(root, [version]);
  }
  const before = sequence(original);
  const unchanged = output.v0.length === before.length && before.every((value, i) => output.v0[i] === value);
  const appended = output.v1.length === before.length + 1 && before.every((value, i) => output.v1[i] === value)
    && output.v1.at(-1) === extra.value;
  show('check', '核对两版', unchanged && appended
    ? '上排 v0 与插入前的五项逐项相同。下排 v1 在相同前缀后多读出一个 6。'
    : '两次读数与插入前后的序列不符。');
  return frames;
}

// The two inputs have distinct keys. Their priorities stay with the same nodes
// when the smaller tree is flattened and when the ordered pieces are joined.
function batchFrames(onCall) {
  const build = pairs => pairs.reduce((tree, [v, p]) => merge(tree, leaf(v, p)), null);
  const small = build([[2, 32], [6, 14], [9, 45]]);
  const large = build([[1, 26], [4, 8], [8, 38], [11, 52]]);
  const frames = [];
  const forest = [small, large];
  function record(focus, note) {
    frames.push({ trees: [...forest], focus, batch: true, note });
  }
  function flatten(tree) {
    if (!tree) return [];
    return [...flatten(tree.left), leaf(tree.value, tree.priority), ...flatten(tree.right)];
  }
  function cut(tree, key) {
    if (!tree) return [null, null];
    if (tree.value < key) {
      const [a, b] = cut(tree.right, key);
      return [branch(tree, tree.left, a), b];
    }
    const [a, b] = cut(tree.left, key);
    return [a, branch(tree, b, tree.right)];
  }
  function fill(items, tree, depth = 0) {
    const mid = Math.floor(items.length / 2), pivot = items[mid];
    onCall?.(depth, {
      keys: [...items.map(n => n.value), ...sequence(tree)].sort((a, b) => a - b),
      smallKeys: items.map(n => n.value),
      pivot: pivot?.value ?? null
    });
    if (!pivot) return tree;
    const left = items.slice(0, mid), right = items.slice(mid + 1);
    const offset = forest.indexOf(items[0]);
    const v = pivot.value;
    record([v], '第 ' + depth + ' 层，在小树序列 ' + items.map(n => n.value).join('、') + ' 中取中点 ' + v +
      '。按这个键切开 ' + (tree ? sequence(tree).join('、') : '空树') + '，哪些留在左侧？');
    const [lo, hi] = cut(tree, v);
    const blocks = [...left, lo, pivot, ...right, hi].filter(Boolean);
    forest.splice(offset, items.length + Number(Boolean(tree)), ...blocks);
    const values = t => sequence(t).join('、') || '空';
    record([v], v + ' 左侧分得 ' + values(lo) + '，右侧分得 ' + values(hi) +
      '。' + (items.length === 1 ? '小树的这一段已用完，两侧可以直接接回。' : '依次处理左半、右半，中点留在原层等待。'));
    const a = fill(left, lo, depth + 1), b = fill(right, hi, depth + 1);
    const joined = merge(merge(a, pivot), b);
    forest.splice(offset, [a, pivot, b].filter(Boolean).length, joined);
    record([v], '接回 ' + values(a) + ' ｜ ' + v + ' ｜ ' + values(b) +
      '。按优先级合并后，这一组的根是 ' + joined.value + '。');
    return joined;
  }
  record([], '左边是小树 A，右边是大树 B。下方按中序列出各组，竖线标出组的起点。');
  const items = flatten(small);
  forest.splice(0, 1, ...items);
  record(items.map(n => n.value), '把 A 拍成三个独立节点，保留优先级。B 整棵保留，第一次用 A 的哪个键来切？');
  const root = fill(items, large);
  const sorted = sequence(root);
  record([sorted[4]], '从合并后的中序数到第 5 项，读到 ' + sorted[4] + '。对照最初两组点权，可以独立核对这次询问。');
  return frames;
}

export function batchCallLevels() {
  const levels = [];
  batchFrames((depth, call) => {
    (levels[depth] ??= []).push(call);
  });
  return levels;
}

// Each term is a weight in the expected upper bound, up to a common constant.
export function batchCostLayers(levels) {
  return levels.map((calls, depth) => {
    const terms = calls.map(call => call.pivot === null ? '1' : 'log₂' + (call.keys.length + 2));
    const groups = new Map();
    for (const term of terms) groups.set(term, (groups.get(term) ?? 0) + 1);
    const expression = [...groups].map(([term, count]) => {
      if (term === '1') return String(count);
      return count === 1 ? term : count + '·' + term;
    }).join(' + ');
    return { depth, calls, terms, expression };
  }).reverse();
}

// Reconstruct one possible history before the same A + B merge. In each
// input tree the tracked singleton can join the other, already assembled keys.
export function batchPointHistory(root, key) {
  const inA = root.smallKeys.includes(key);
  const ownGroup = root.keys.filter(v => root.smallKeys.includes(v) === inA);
  const otherGroup = root.keys.filter(v => !ownGroup.includes(v));
  let members = [key], total = 0;
  return [ownGroup.filter(v => v !== key), otherGroup].map(partner => {
    const before = members;
    const paid = before.length <= partner.length;
    members = [...before, ...partner].sort((a, b) => a - b);
    const growth = Math.log2(members.length / before.length);
    const charge = paid ? growth : 0;
    total += charge;
    return { before, partner, after: members, growth, paid, charge, total };
  });
}

export function lessonFrames(mode, choice = 0) {
  if (mode === 'batch') return batchFrames();
  const frames = [];
  const emit = (trees, focus, note, cue) => frames.push({
    trees: trees.filter(Boolean), focus: focus.filter(Boolean).map(n => n.value), note, cue
  });
  if (mode === 'split' || mode === 'merge') {
    const k = cuts[choice];
    if (mode === 'split') {
      emit([original], [], '从根开始取前 ' + k + ' 项。p 是优先级；沿箭头递归时，灰色虚线记下等待返回的分支。');
      const [a, b] = split(original, k, emit);
      emit([a, b], [], '逐组按中序读一遍：左组应有 ' + k + ' 项，两组连起来仍是原序列。', { phase: 'groups', pair: [a, b] });
    } else {
      const [a, b] = split(original, k);
      emit([a, b], [], '从分出前 ' + k + ' 项后的两组开始。左组接在右组前，哪一边提供根？', { phase: 'groups', pair: [a, b] });
      const tree = merge(a, b, emit);
      emit([tree], [], (a && b ? '两组已经接回。' : '一组为空，直接返回另一组。') + '中序读出 ' + sequence(tree).join(' ') + '。');
    }
  } else if (mode === 'reverse') {
    return reversalFrames(...intervals[choice]);
  } else {
    return versionFrames();
  }
  return frames;
}
