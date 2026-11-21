// Teaching model: direct insertion into a compact trie, NOT Ukkonen's algorithm.
// Edges retain half-open intervals in T = S + '$'; leaf IDs are suffix starts.
const ROOT = 'root';
const clone = tree => ({ ...tree, nodes: tree.nodes.map(n => ({ ...n })), edges: tree.edges.map(e => ({ ...e })) });
const outgoing = (tree, id) => tree.edges.filter(e => e.source === id);
const internalId = path => `node:${path}`;
const edgeId = target => `edge:${target}`;

function initialTree(text) {
  if (typeof text !== 'string' || !/^[a-z]*$/.test(text)) throw new Error('教学模型仅接受小写英文字母；$ 是保留的终止符。');
  return { text, t: `${text}$`, nodes: [{ id: ROOT, depth: 0, path: '' }], edges: [] };
}

export function buildSuffixTree(text, { trace = false } = {}) {
  const tree = initialTree(text), frames = [];
  const push = (info) => { if (trace) frames.push({ tree: clone(tree), ...info }); };
  push({ phase: 'input', title: '只有根节点', detail: `重新从空树开始，按起点 0 到 ${tree.t.length - 1} 依次插入后缀。第一条是 ${tree.t}；每条后缀都从根开始找路。` });
  const N = tree.t.length;
  for (let start = 0; start < N; start++) {
    let node = ROOT, pos = start;
    push({ phase: 'focus', start, focus: node, title: `第 ${start + 1} 次插入：${tree.t.slice(start)}（起点 ${start}）`, detail: `${start ? `起点 0 到 ${start - 1} 的后缀已经插入。` : '这是第一条后缀，树中还没有边。'}现在回到根，按 ${tree.t.slice(start)} 的字符找路；新叶子将记录起点 ${start}。` });
    while (pos < N) {
      const edge = outgoing(tree, node).find(e => tree.t[e.l] === tree.t[pos]);
      if (!edge) {
        const leaf = { id: `leaf:${start}`, suffix: start, depth: N - start, path: tree.t.slice(start) };
        tree.nodes.push(leaf);
        tree.edges.push({ id: edgeId(leaf.id), source: node, target: leaf.id, l: pos, r: N });
        push({ phase: 'add', start, focus: leaf.id, edge: edgeId(leaf.id), title: '接入剩余部分', detail: `没有以 ${tree.t[pos]} 开头的出边。新边存 [${pos}, ${N})，即 ${tree.t.slice(pos)}；叶子标记 ${start}。` });
        break;
      }
      let k = 0;
      while (edge.l + k < edge.r && tree.t[edge.l + k] === tree.t[pos + k]) {
        k++;
        push({ phase: 'compare', start, edge: edge.id, offset: k, focus: edge.target, title: '沿旧边逐字比较', detail: `T[${edge.l + k - 1}] 与待插入的 T[${pos + k - 1}] 都是 ${tree.t[pos + k - 1]}，这条边已匹配 ${k} 个字符。`, pair: [edge.l + k - 1, pos + k - 1] });
      }
      if (edge.l + k === edge.r) { pos += k; node = edge.target; continue; }
      push({ phase: 'mismatch', start, edge: edge.id, offset: k, title: '在边中途分歧', detail: `已匹配 ${k} 个字符；接下来旧边是 ${tree.t[edge.l + k]}，新后缀是 ${tree.t[pos + k]}。先在共同前缀之后分裂。`, pair: [edge.l + k, pos + k] });
      const oldL = edge.l, oldParent = node;
      const parent = tree.nodes.find(n => n.id === node);
      const path = parent.path + tree.t.slice(oldL, oldL + k), id = internalId(path);
      tree.nodes.push({ id, depth: parent.depth + k, path });
      edge.source = id; edge.l += k;
      tree.edges.push({ id: edgeId(id), source: oldParent, target: id, l: oldL, r: oldL + k });
      push({ phase: 'split', start, edge: edgeId(id), focus: id, title: '保留共同前缀，建立分叉点', detail: `原边拆为 [${oldL}, ${oldL + k}) 与 [${oldL + k}, ${edge.r})。旧叶子不变；下一步再接新后缀。（这是插入中的临时状态。）` });
      const leaf = { id: `leaf:${start}`, suffix: start, depth: N - start, path: tree.t.slice(start) };
      tree.nodes.push(leaf);
      tree.edges.push({ id: edgeId(leaf.id), source: id, target: leaf.id, l: pos + k, r: N });
      push({ phase: 'add', start, focus: leaf.id, edge: edgeId(leaf.id), title: '接上新的分支', detail: `新边为 [${pos + k}, ${N})，即 ${tree.t.slice(pos + k)}；两个分支的首字符不同。叶子标记 ${start}。` });
      break;
    }
  }
  push({ phase: 'done', title: '所有后缀插入完毕', detail: `共有 ${N} 个叶子。试着沿根到叶子的路径，拼出各自的后缀。` });
  return { tree, frames };
}

export function buildCompressionTrace(text) {
  const tree = initialTree(text), N = tree.t.length;
  for (let start = 0; start < N; start++) {
    let node = ROOT;
    for (let pos = start; pos < N; pos++) {
      let edge = outgoing(tree, node).find(e => tree.t[e.l] === tree.t[pos]);
      if (!edge) {
        const path = tree.t.slice(start, pos + 1), leaf = pos === N - 1;
        const id = leaf ? `leaf:${start}` : internalId(path);
        tree.nodes.push({ id, depth: pos - start + 1, path, ...(leaf ? { suffix: start } : {}) });
        edge = { id: edgeId(id), source: node, target: id, l: pos, r: pos + 1 };
        tree.edges.push(edge);
      }
      node = edge.target;
    }
  }
  const frames = [{ tree: clone(tree), phase: 'input', title: '完整的后缀 Trie', detail: '每条边只写一个字符。方形叶子标记后缀起点；找一找哪些中间节点没有分叉。' }];
  while (true) {
    const node = tree.nodes.find(n => n.id !== ROOT && n.suffix === undefined && outgoing(tree, n.id).length === 1);
    if (!node) break;
    const incoming = tree.edges.find(e => e.target === node.id), child = outgoing(tree, node.id)[0];
    const target = tree.nodes.find(n => n.id === child.target), parent = tree.nodes.find(n => n.id === incoming.source);
    frames.push({ tree: clone(tree), phase: 'focus', focus: node.id, edge: incoming.id, title: '定位待检查的中间点', detail: `从根读到这里是 ${node.path}。先观察这个点是否分叉、是否有后缀在这里结束，预测删掉它后哪些路径会改变；下一步检查。` });
    // Locate one contiguous representative of the combined path label in T.
    const representative = tree.t.indexOf(target.path);
    child.source = incoming.source; child.l = representative + parent.depth; child.r = representative + target.depth;
    tree.edges = tree.edges.filter(e => e.id !== incoming.id);
    tree.nodes = tree.nodes.filter(n => n.id !== node.id);
    frames.push({ tree: clone(tree), phase: 'merge', edge: child.id, focus: child.target, title: '合并两段路径', detail: `新边写 ${tree.t.slice(child.l, child.r)}。刚才的点只有一个孩子，也不是后缀终点；把两段标签拼起来，根到叶子读出的字符串不变。` });
  }
  frames.push({ tree: clone(tree), phase: 'done', title: '压缩完成', detail: `节点从 ${frames[0].tree.nodes.length} 个减少到 ${tree.nodes.length} 个；后缀和叶子编号一个也没丢。` });
  return { tree, frames };
}

export function descendantLeaves(tree, id) {
  const node = tree.nodes.find(n => n.id === id);
  if (node.suffix !== undefined) return [node.suffix];
  return outgoing(tree, id).flatMap(e => descendantLeaves(tree, e.target));
}

export function querySuffixTree(tree, pattern) {
  if (!/^[a-z]+$/.test(pattern)) throw new Error('请输入非空小写英文模式串，不能包含终止符。');
  const frames = [], passed = [];
  const push = info => frames.push({ ...info, passed: [...passed] });
  push({ phase: 'input', title: '从根开始查询', detail: `当前展示的是已经建好的树。准备按 ${pattern} 的字符从根查找；先预测能否读完、会停在哪里，再点下一步。`, consumed: 0, focus: ROOT });
  let node = ROOT, pos = 0;
  while (pos < pattern.length) {
    const edge = outgoing(tree, node).find(e => tree.t[e.l] === pattern[pos]);
    if (!edge) {
      push({ phase: 'fail', title: '没有需要的出边', detail: `当前节点没有以 ${pattern[pos]} 开头的出边，匹配失败。`, consumed: pos, focus: node, found: false, occurrences: [] });
      return { frames, found: false, occurrences: [] };
    }
    let k = 0;
    while (edge.l + k < edge.r && pos < pattern.length) {
      const equal = tree.t[edge.l + k] === pattern[pos];
      push({ phase: equal ? 'compare' : 'fail', edge: edge.id, offset: k + (equal ? 1 : 0), consumed: pos + (equal ? 1 : 0), patternIndex: pos, textIndex: edge.l + k, equal,
        title: equal ? '沿边比较一个字符' : '边内部出现失配', detail: `P[${pos}] = ${pattern[pos]}，边标签中的 T[${edge.l + k}] = ${tree.t[edge.l + k]}，${equal ? '相同，这个字符已经匹配。' : '不同；即使首字符相同，也不能跳过整条边。'}`,
        ...(!equal ? { found: false, occurrences: [] } : {}) });
      if (!equal) return { frames, found: false, occurrences: [] };
      k++; pos++;
    }
    if (pos === pattern.length) {
      const occurrences = descendantLeaves(tree, edge.target).filter(i => i < tree.text.length).sort((a, b) => a - b);
      const implicit = edge.l + k < edge.r;
      const reported = [], walked = new Set();
      const located = { edge: edge.id, offset: k, consumed: pos, implicit, found: true };
      push({ ...located, phase: 'located', title: '模式串已读完，接着找出现位置', detail: `从根到光点正好读出 ${pattern}。${implicit ? '光点停在边内；边内没有岔路，先沿剩余部分到下端节点。' : '光点停在节点上。'}接下来沿下方分支，找哪些叶子共享这个前缀。`, occurrences: [] });
      if (implicit) {
        push({ ...located, phase: 'descend', reveal: { edge: edge.id, from: k / (edge.r - edge.l) }, focus: edge.target, title: '沿边的剩余部分到下端', detail: '这是在寻找匹配路径下方的叶子，不再比较模式串字符；已经匹配的紫色光点位置保持不变。', occurrences: [] });
        walked.add(edge.id);
      }
      function report(id) {
        const n = tree.nodes.find(n => n.id === id);
        if (n.suffix !== undefined) {
          if (n.suffix < tree.text.length) {
            reported.push(n.suffix);
            push({ ...located, phase: 'report', focus: id, collected: [...walked], occurrences: [...reported], title: `叶子 ${n.suffix}：找到一次出现`, detail: `后缀 ${tree.t.slice(n.suffix)} 经过刚才的匹配路径，因此原串起点 ${n.suffix} 处读到 ${pattern}。` });
          }
          return;
        }
        for (const child of outgoing(tree, id)) {
          push({ ...located, phase: 'descend', focus: child.target, collected: [...walked], reveal: { edge: child.id, from: 0 }, occurrences: [...reported], title: '沿下方分支寻找叶子', detail: '沿着这条分支往下走的后缀，都保留了已经匹配的前缀。走到叶子后再记录它的起点。' });
          walked.add(child.id); report(child.target);
        }
      }
      report(edge.target);
      push({ phase: 'success', edge: edge.id, offset: k, focus: edge.target, consumed: pos, implicit, found: true, occurrences, collected: [...walked],
        title: implicit ? '停在边中途，也匹配成功' : '模式串恰好在节点处结束', detail: `已经读完模式串。${implicit ? '无需走完这条边；沿边下方的叶子仍共享这段前缀。' : '下方每个叶子对应一次出现。'}出现起点：${occurrences.join('、')}（从 0 开始，允许重叠）。` });
      return { frames, found: true, occurrences, implicit };
    }
    passed.push(edge.id); node = edge.target;
  }
}

export function suffixTreeStatistics(tree) {
  const depths = new Map(tree.nodes.map(n => [n.id, n.depth]));
  const contributions = tree.edges.map(e => ({ ...e, contribution: e.r - e.l - (e.r === tree.t.length ? 1 : 0) }));
  const repeated = tree.nodes.filter(n => n.id !== ROOT && n.suffix === undefined && descendantLeaves(tree, n.id).length >= 2);
  const longestLength = Math.max(0, ...repeated.map(n => depths.get(n.id)));
  return { distinct: contributions.reduce((s, e) => s + e.contribution, 0), contributions, longestLength,
    longest: repeated.filter(n => n.depth === longestLength).map(n => ({ value: n.path, occurrences: descendantLeaves(tree, n.id).sort((a, b) => a - b) })) };
}

// Application timelines use the same tree as the diagram. No answers are stored in cases.
export function buildApplicationTrace(tree, task = 'distinct', pair = [0, Math.min(2, tree.text.length - 1)]) {
  const nodes = new Map(tree.nodes.map(n => [n.id, n]));
  const parentEdges = new Map(tree.edges.map(e => [e.target, e]));
  const pathTo = id => {
    const result = [];
    while (parentEdges.has(id)) { const e = parentEdges.get(id); result.unshift(e.id); id = e.source; }
    return result;
  };
  const frames = [], items = [], counts = {};
  const push = info => frames.push({ items: [...items], counts: { ...counts }, ...info });
  if (task === 'distinct') {
    push({ phase: 'input', title: '一条长边上，有几个不同的子串？', detail: '光点每前进一个字符，就读出一个根路径；含 $ 的位置不计入。', total: 0 });
    let total = 0;
    const orderedEdges = [];
    function order(id) {
      for (const e of outgoing(tree, id).sort((a, b) => tree.t[a.l] < tree.t[b.l] ? -1 : 1)) {
        orderedEdges.push(e); order(e.target);
      }
    }
    order(ROOT);
    for (const e of orderedEdges) {
      const prefix = nodes.get(e.source).path;
      for (let offset = 1; offset <= e.r - e.l; offset++) {
        const value = prefix + tree.t.slice(e.l, e.l + offset), excluded = value.includes('$');
        const before = total;
        if (!excluded) { total++; items.push(value); }
        push({ phase: excluded ? 'exclude' : 'count', edge: e.id, offset, passed: pathTo(e.source), value, total, before,
          title: excluded ? `${value} 含终止符，划掉` : `读出 ${value}，新增一种`,
          detail: `${before} + ${excluded ? 0 : 1} = ${total}；${excluded ? '统计原串，不能包含 $。' : '即使光点停在边中间，也是一种子串。'}` });
      }
    }
    push({ phase: 'done', total, title: `共 ${total} 种不同子串`, detail: `边长总和 ${tree.edges.reduce((s, e) => s + e.r - e.l, 0)} − 叶子数 ${tree.t.length} = ${total}。每条叶子边恰好划掉最后一个位置。` });
  } else if (task === 'repeat') {
    let best = 0;
    push({ phase: 'input', best, title: '最长路径，一定重复吗？', detail: '先给叶子记 1，再把孩子的数量汇总到父节点。至少有两片叶子的路径才重复。' });
    function visit(id) {
      const n = nodes.get(id), children = outgoing(tree, id);
      children.forEach(e => visit(e.target));
      if (children.length) push({ phase: 'collect', focus: id, transfer: children.map(e => e.id), best,
        title: `把孩子的数量送到${id === ROOT ? '根' : n.path}`,
        detail: `${children.map(e => counts[e.target]).join(' + ')}：先汇总，再判断这段路径是否重复。` });
      counts[id] = n.suffix === undefined ? children.reduce((s, e) => s + counts[e.target], 0) : 1;
      const occurrences = descendantLeaves(tree, id), previousBest = best;
      if (id !== ROOT && counts[id] >= 2) best = Math.max(best, n.depth);
      push({ phase: 'aggregate', focus: id, passed: pathTo(id), occurrences, best, previousBest,
        title: id === ROOT ? '回到根：空串不作为答案' : n.suffix !== undefined ? `叶子 ${n.suffix}：只代表一次出现` : `${n.path}：下方有 ${counts[id]} 片叶子`,
        detail: n.suffix !== undefined ? '路径再长，只有一片叶子也不能证明重复。' : `${children.map(e => counts[e.target]).join(' + ')} = ${counts[id]} 次；字符深度 ${n.depth}，当前最长 ${previousBest} → ${best}。` });
    }
    visit(ROOT);
    const longest = tree.nodes.filter(n => n.id !== ROOT && n.depth === best && counts[n.id] >= 2);
    items.push(...longest.map(n => n.path));
    push({ phase: 'done', best, title: best ? `最长重复长度为 ${best}` : '没有非空重复子串', detail: best ? `候选：${items.join('、')}。出现可以重叠；若不允许重叠，还需检查位置间距。` : '所有非空根路径下方都只有一片叶子。' });
  } else if (task === 'lcp') {
    const [i, j] = pair;
    if (![i, j].every(p => Number.isInteger(p) && p >= 0 && p < tree.text.length)) throw new Error('后缀起点越界');
    push({ phase: 'input', pair, title: '两条路径走到哪里才分开？', detail: `比较起点 ${i}、${j} 的后缀：${tree.text.slice(i)} 与 ${tree.text.slice(j)}。先预测它们的公共前缀。`, common: '' });
    const first = pathTo(`leaf:${i}`), second = pathTo(`leaf:${j}`), passed = [];
    let common = '', lca = ROOT;
    for (let k = 0; k < Math.min(first.length, second.length) && first[k] === second[k]; k++) {
      const edge = tree.edges.find(e => e.id === first[k]);
      for (let offset = 1; offset <= edge.r - edge.l; offset++) {
        if (tree.t[edge.l + offset - 1] === '$') break;
        common += tree.t[edge.l + offset - 1];
        push({ phase: 'compare', pair, common, passed: [...passed], edge: edge.id, offset, title: `共同读到 ${common}`, detail: `两条路径仍重合，公共前缀长度 ${common.length}。` });
      }
      passed.push(edge.id); lca = edge.target;
    }
    const last = tree.edges.find(e => e.id === passed.at(-1));
    push({ phase: 'done', pair, common, focus: lca, passed: i === j ? passed.slice(0, -1) : [...passed], ...(i === j && last ? { edge: last.id, offset: last.r - last.l - 1 } : {}), branches: i === j ? [] : [first[passed.length], second[passed.length]].filter(Boolean), occurrences: [i, j],
      title: i === j ? '比较的是同一个后缀' : '从这里开始，两条路径分开',
      detail: i === j ? `长度为 n − i = ${tree.text.length} − ${i} = ${common.length}，不计 $。` : `公共路径 ${common || '为空'}；LCA 的字符深度 ${nodes.get(lca).depth} = LCP 长度 ${common.length}。` });
  } else if (task === 'sa') {
    push({ phase: 'input', title: '从左到右读叶子，会得到什么顺序？', detail: '各节点的出边按首字符排序，规定 $ 最小。每次沿一条根路径读出一个后缀。' });
    const order = [];
    function visit(id) {
      const n = nodes.get(id);
      if (n.suffix !== undefined) { order.push(n); return; }
      outgoing(tree, id).sort((a, b) => tree.t[a.l] < tree.t[b.l] ? -1 : 1).forEach(e => visit(e.target));
    }
    visit(ROOT);
    for (const n of order) {
      const passed = [];
      for (const id of pathTo(n.id)) {
        passed.push(id);
        push({ phase: 'walk', passed: [...passed], edge: id, title: `沿路径读后缀 ${n.suffix}`, detail: '先走完当前分支，再访问右边的分支。', focus: tree.edges.find(e => e.id === id).target });
      }
      if (n.suffix < tree.text.length) items.push(n.suffix);
      push({ phase: 'emit', passed: pathTo(n.id), focus: n.id, title: n.suffix === tree.text.length ? '跳过单独的 $' : `写下起点 ${n.suffix}`, detail: n.suffix === tree.text.length ? '它是额外添加的后缀，不属于原串 SA。' : `后缀 ${tree.text.slice(n.suffix)}；现在 SA = [${items.join(', ')}]。` });
    }
    push({ phase: 'done', title: '叶子顺序就是后缀数组', detail: `SA = [${items.join(', ')}]。它按后缀的字典序排列，不是按起点大小排列。` });
  } else throw new Error('未知应用');
  return { frames };
}

// Reserve final leaf slots during construction: unrelated nodes never jump around.
export function treeLayout(tree, { leafGap = 105, levelGap = 105, padding = 55 } = {}, byStringDepth = false) {
  const positions = {}, ordered = [], sortedEdges = id => outgoing(tree, id).sort((a, b) => tree.t[a.l] < tree.t[b.l] ? -1 : 1);
  function visit(id, level) {
    const children = sortedEdges(id), node = tree.nodes.find(n => n.id === id);
    let x;
    if (!children.length) { x = padding + ordered.length * leafGap; ordered.push(id); }
    else { const xs = children.map(e => visit(e.target, level + 1)); x = (xs[0] + xs.at(-1)) / 2; }
    positions[id] = { x, y: padding + (byStringDepth ? node.depth : level) * levelGap };
    return x;
  }
  visit(ROOT, 0);
  return { positions, width: Math.max(420, padding * 2 + (ordered.length - 1) * leafGap), height: Math.max(260, Math.max(...Object.values(positions).map(p => p.y)) + padding) };
}
