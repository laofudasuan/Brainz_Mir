import { storageId } from './treapLesson.js';

// Horizontal lanes keep both version pointers and the single shared subtree in view.
const positions = {
  v0: [0, 36], '4': [.25, 36], '5': [.64, 36], end: [1, 36],
  '2': [.60, 128], '1': [.90, 90], '3': [.90, 166],
  v1: [0, 224], '4′': [.25, 224], '5′': [.64, 224], '6': [1, 224]
};

function reachable(root, found = new Set()) {
  if (root && !found.has(root)) {
    found.add(root);
    reachable(root.left, found);
    reachable(root.right, found);
  }
  return found;
}

export function versionGraph(state, width, nodeStyle, edgeStyle) {
  const nodes = [], edges = [], seen = new Set();
  const old = reachable(state.roots.v0), fresh = reachable(state.roots.v1);
  const description = [];
  const position = id => ({ x: 24 + positions[id][0] * (width - 48), y: positions[id][1] });
  function link(source, target, role) {
    const id = source + '/' + target, active = state.links.includes(id);
    const sharedLink = state.phase === 'shared' && target === '2';
    const stroke = active ? sharedLink ? '#187755' : '#6c45a4' : edgeStyle.stroke;
    edges.push({ id, source, target, caption: sharedLink ? '左 · 共用' : role === '根' ? '' : role,
      labelColor: active ? stroke : '#345b70',
      style: { ...edgeStyle, stroke, color: stroke, lineWidth: active ? 3.5 : edgeStyle.lineWidth } });
    description.push(target === 'end' ? '旧 5 的右孩子为空' : source + ' 的' + role + '指向 ' + target);
  }
  function draw(node) {
    if (!node || seen.has(node)) return;
    seen.add(node);
    const id = storageId(node), shared = old.has(node) && fresh.has(node);
    const fill = state.focus.includes(id) ? (state.phase === 'shared' ? '#a7e8cd' : '#ffe29a')
      : shared ? '#d1efe0' : node.copy || node.value === 6 ? '#e5dcfa' : nodeStyle.fill;
    nodes.push({ id, ...position(id), label: id + '\np' + node.priority, style: { ...nodeStyle, size: 43, fill } });
    for (const [side, role] of [['left', '左'], ['right', '右']]) {
      if (node[side]) {
        link(id, storageId(node[side]), role);
        draw(node[side]);
      }
    }
  }
  for (const [v, root] of Object.entries(state.roots)) {
    nodes.push({ id: v, ...position(v), label: v + '\n' + (root ? '根' : '待建'),
      style: { ...nodeStyle, size: 42, type: 'square',
        fill: state.reading === v ? '#ffe29a' : root ? '#e6f2fb' : '#f0efed' } });
    if (root) { link(v, storageId(root), '根'); draw(root); }
    else description.push(v + ' 的根尚未写入');
  }
  state.loose.forEach(draw);
  if (!state.roots.v0.right.right && !['input', 'allocate', 'descend'].includes(state.phase)) {
    nodes.push({ id: 'end', ...position('end'), label: '空', style: { ...nodeStyle, size: 28, fill: '#ffffff' } });
    link('5', 'end', '右');

  }
  return { nodes, edges, pointers: true, description: description.join('。') };
}
