export const letters = [...'CATFISH'];
export const ranges = [[3, 7], [2, 4], [4, 5], [6, 7], [7, 7]];
export const interval = (l, r) => '[' + l + ', ' + r + ']';

export function intervalTree(n) {
  const nodes = [], leaves = [];
  function visit(l, r, id, depth) {
    const mid = Math.floor((l + r) / 2);
    const node = { id, depth, l, r, mid };
    nodes[id] = node;
    if (l === r) leaves[l] = node;
    else {
      visit(l, mid, id * 2, depth + 1);
      visit(mid + 1, r, id * 2 + 1, depth + 1);
    }
  }
  visit(1, n, 1, 0);
  return { nodes, leaves };
}

// Entries are stored by their original one-based position.
export function midpointRow(values, l, mid, r, merge) {
  const row = [];
  for (let i = Math.min(mid, values.length); i >= l; i--) {
    row[i] = i === Math.min(mid, values.length) ? values[i - 1] : merge(values[i - 1], row[i + 1]);
  }
  for (let i = mid + 1; i <= Math.min(r, values.length); i++) {
    row[i] = i === mid + 1 ? values[i - 1] : merge(row[i - 1], values[i - 1]);
  }
  return row;
}

const join = (a, b) => a + b;
export const tree = intervalTree(letters.length);
export function queryFrames(l, r) {
  let a = tree.leaves[l], b = tree.leaves[r];
  const frames = [], edges = [];
  const emit = (action, note, more = {}) => frames.push({ a, b, edges: [...edges], action, note, ...more });
  emit('选定两端', l === r ? '左右端点都在叶子 ' + l + '，这次需要向上走吗？' :
    '蓝色左端在叶子 ' + l + '，紫色右端在叶子 ' + r + '。沿父边往上走，较深的一端先走。');
  if (l === r) {
    emit('读取单点', '两个端点重合，直接读原序列第 ' + l + ' 项：' + letters[l - 1] + '。');
    return frames;
  }
  while (a.id !== b.id) {
    const depth = Math.max(a.depth, b.depth);
    if (a.depth === depth) { edges.push(a.id); a = tree.nodes[Math.floor(a.id / 2)]; }
    if (b.depth === depth) { edges.push(b.id); b = tree.nodes[Math.floor(b.id / 2)]; }
    emit('上移一层', a.id === b.id
      ? '首次会合在 ' + interval(a.l, a.r) + '，它的中点是 ' + a.mid + '。'
      : '左端走到 ' + interval(a.l, a.r) + '，右端走到 ' + interval(b.l, b.r) + '。');
  }
  const row = midpointRow(letters, a.l, a.mid, a.r, join);
  for (let d = 0; d < Math.max(a.mid - a.l + 1, a.r - a.mid); d++) {
    const lo = Math.max(a.l, a.mid - d), hi = Math.min(a.r, a.mid + 1 + d);
    emit(d ? '向外扩一格' : '读中点两侧', '从中点向外，左边的新字母接在前面，右边的新字母接在后面。', { row, lo, hi });
  }
  emit('取出两格', '左格记下 ' + interval(l, a.mid) + '，右格记下 ' + interval(a.mid + 1, r) + '。', { row, lo: a.l, hi: a.r, read: true });
  emit('合并答案', row[l] + ' · ' + row[r] + ' = ' + join(row[l], row[r]) + '。沿原序列从 ' + l + ' 读到 ' + r + '，顺序相同。', { row, lo: a.l, hi: a.r, read: true });
  return frames;
}

export function layeredTable(values, merge = join) {
  const height = Math.ceil(Math.log2(values.length)), size = 2 ** height;
  const rows = [];
  for (let depth = 0; depth < height; depth++) {
    const span = size / 2 ** depth, row = [];
    for (let l = 1; l <= values.length; l += span) {
      Object.assign(row, midpointRow(values, l, l + span / 2 - 1, l + span - 1, merge));
    }
    rows.push(row);
  }
  return { size, height, rows };
}

export function locate(size, l, r) {
  const x = size + l - 1, y = size + r - 1;
  if (x === y) return { x, y, k: 0, ancestor: x, depth: Math.log2(size) };
  const k = Math.floor(Math.log2(x ^ y)) + 1;
  return { x, y, k, ancestor: x >> k, depth: Math.log2(size) - k };
}

export const table = layeredTable(letters);
export const paddedTree = intervalTree(table.size);

export function bitFrames(l, r) {
  const { x, y, k, depth } = locate(table.size, l, r);
  let drop = 0;
  const frames = [], edges = [];
  function emit(phase, action, note) {
    const original = phase === 'input';
    frames.push({ phase, action, note, drop, edges: [...edges],
      a: original ? tree.leaves[l] : paddedTree.nodes[x >> drop],
      b: original ? tree.leaves[r] : paddedTree.nodes[y >> drop] });
  }
  emit('input', '从原位置出发', '沿用询问 ' + interval(l, r) + '，从原树的两个端点重新定位。');
  emit('pad', '补齐叶子', '第 8 个位置留空，七个字母仍在原列。现在所有叶子都在第 ' + table.height + ' 层。');
  emit('number', '标出节点编号', '位置 ' + l + ' → 编号 ' + x + '，位置 ' + r + ' → 编号 ' + y + '。');
  if (l === r) {
    emit('single', '读取原位置', '两端是同一片叶子，直接读位置 ' + l + '：' + letters[l - 1] + '。');
    return frames;
  }
  emit('xor', '对齐异或结果', '最高的 1 在从右数第 ' + k + ' 位。两端各上移 ' + k + ' 层，就会剩下相同的编号前缀。');
  while (drop < k) {
    edges.push(x >> drop, y >> drop);
    drop++;
    const a = paddedTree.nodes[x >> drop], b = paddedTree.nodes[y >> drop];
    emit('shift', '同时右移一位', a === b
      ? '两个前缀同时变成 ' + a.id.toString(2) + '，在节点 #' + a.id + ' ' + interval(a.l, a.r) + ' 会合。'
      : '去掉一位，两端分别到父节点 #' + a.id + ' 和 #' + b.id + '。');
  }
  const node = paddedTree.nodes[x >> k], row = table.rows[depth];
  emit('layer', '定位到表的一层', '从叶子第 ' + table.height + ' 层上移 ' + k + ' 层，读第 ' + depth + ' 行。节点 #' + node.id + ' 占这一行的 ' + interval(node.l, node.r) + ' 列。');
  emit('cells', '按原位置取两格', '左格存 ' + interval(l, node.mid) + ' 的后缀，右格存 ' + interval(node.mid + 1, r) + ' 的前缀。');
  emit('merge', '从左到右合并', row[l] + ' · ' + row[r] + ' = ' + row[l] + row[r] + '。与原区间的字母逐一对应。');
  return frames;
}

export const batch = [[3, 7], [2, 4], [5, 6], [7, 7]];
export function routeBatch(values, queries) {
  const frames = [], answers = Array(queries.length).fill(null);
  const locations = Array(queries.length).fill(1), usedEdges = new Set();
  function visit(l, r, nodeId, ids) {
    if (!ids.length) return;
    const mid = Math.floor((l + r) / 2);
    const emit = (phase, action, note, detail = {}) => frames.push({
      phase, action, note, l, r, mid, nodeId, ids, locations: [...locations],
      edges: [...usedEdges], answers: [...answers], ...detail,
    });
    emit('visit', '处理 ' + interval(l, r), l === r
      ? '已经到达叶子，只需读取原位置。'
      : '当前只处理到达 ' + interval(l, r) + ' 的询问。哪些端点落在中点 ' + mid + ' 的同一侧？');
    if (l === r) {
      ids.forEach(id => { answers[id] = values[l - 1]; });
      emit('single', '读取单点', '位置 ' + l + ' 的字母是 ' + values[l - 1] + '，直接写回询问。');
      return;
    }
    const left = [], right = [], here = [];
    for (const id of ids) {
      const [a, b] = queries[id];
      if (b <= mid) { left.push(id); locations[id] = 2 * nodeId; }
      else if (a > mid) { right.push(id); locations[id] = 2 * nodeId + 1; }
      else here.push(id);
    }
    if (left.length) usedEdges.add(2 * nodeId);
    if (right.length) usedEdges.add(2 * nodeId + 1);
    const disposition = (list, label) => list.length ? '询问 ' + list.map(i => i + 1).join('、') + label : '';
    emit('route', '按中点分流', [disposition(left, '送往左儿子'), disposition(right, '送往右儿子'),
      disposition(here, '跨中点，留在本层')].filter(Boolean).join('；') + '。');
    if (here.length) {
      const row = midpointRow(values, l, mid, r, join);
      for (const id of here) {
        const [a, b] = queries[id], detail = { reading: id, row };
        emit('read', '为询问 ' + (id + 1) + ' 取两格',
          '左格 S[' + a + '] = ' + row[a] + ' 对应 ' + interval(a, mid) +
          '，右格 B[' + b + '] = ' + row[b] + ' 对应 ' + interval(mid + 1, b) + '。', detail);
        answers[id] = join(row[a], row[b]);
        emit('answer', '合并并写回', row[a] + ' ∘ ' + row[b] + ' = ' + answers[id] + '，写回询问 ' + (id + 1) + '。', detail);
      }
    }
    visit(l, mid, 2 * nodeId, left);
    visit(mid + 1, r, 2 * nodeId + 1, right);
  }
  visit(1, values.length, 1, queries.map((_, id) => id));
  return frames;
}

export const snacks = [[2, 4], [3, 5], [1, 3], [3, 7]];
export function bag(items, limit) {
  const best = Array(limit + 1).fill(0);
  for (const [heat, taste] of items) {
    for (let t = limit; t >= heat; t--) best[t] = Math.max(best[t], best[t - heat] + taste);
  }
  return best;
}

