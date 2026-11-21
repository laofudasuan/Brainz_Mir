// Online Ukkonen: half-open edges, a shared exclusive leaf end, and the
// (activeNode, activeEdge, activeLength) + remainder convention throughout.
// With trace=false, no paths or history are copied during append().
export function createUkkonen({ trace = false } = {}) {
  const chars = [], nodes = [{ id: 0, l: 0, r: 0, link: 0, children: new Map() }], frames = [];
  let end = 0, pos = -1, activeNode = 0, activeEdge = -1, activeLength = 0, remainder = 0, lastNew = null;
  const stats = { phases: 0, leaves: 0, splits: 0, holds: 0, walks: 0, links: 0, compares: 0, rootMoves: 0 };
  const id = n => n === 0 ? 'root' : `u${n}`;
  const length = n => (n.r ?? end) - n.l;
  function snapshot() {
    const t = chars.slice(0, end).join(''), result = [], edges = [], stack = [[0, '']];
    while (stack.length) {
      const [index, path] = stack.pop(), n = nodes[index];
      result.push({ id: id(index), index, path, depth: path.length, ...(n.suffix !== undefined ? { suffix: n.suffix } : {}) });
      for (const target of n.children.values()) {
        const c = nodes[target], r = c.r ?? end;
        edges.push({ id: `edge:${id(target)}`, source: id(index), target: id(target), l: c.l, r, open: c.r === null });
        stack.push([target, path + t.slice(c.l, r)]);
      }
    }
    const links = nodes.filter(n => n.id && n.suffix === undefined && n.link !== null).map(n => ({ source: id(n.id), target: id(n.link), id: `link:${id(n.id)}:${id(n.link)}` }));
    return { text: t.replace(/\$$/, ''), t, nodes: result, edges, links };
  }
  function emit(phase, describe = () => ({})) {
    if (!trace) return;
    const tree = snapshot();
    frames.push({ phase, pos, end, remainder, activeNode: id(activeNode), activeEdge, activeLength, pendingLink: lastNew === null ? null : id(lastNew), stats: { ...stats }, tree, ...describe() });
  }
  function connect(target) {
    if (lastNew === null) return;
    const source = lastNew;
    nodes[source].link = target; lastNew = null;
    emit('link', () => ({ title: '补上刚才分叉点的后缀链接', detail: `${id(source)} → ${id(target)}：删掉根路径的第一个字符，到达这个节点。紫色箭头是跳转指针，不是字符串边。`, link: [id(source), id(target)] }));
  }
  function leaf(parent, start) {
    const index = nodes.length;
    nodes.push({ id: index, l: pos, r: null, suffix: start, children: new Map() });
    nodes[parent].children.set(chars[pos], index); stats.leaves++;
    emit('leaf', () => ({ title: `为起点 ${start} 接入新叶子`, detail: `当前后缀 ${chars.slice(start, end).join('')} 缺少最后的 ${chars[pos]}；新边 [${pos}, E) 也使用公共右端点 E。`, focus: id(index), edge: `edge:${id(index)}`, start }));
  }
  emit('input', () => ({ title: '从空树开始，尚未读入字符', detail: '接下来按原串从左到右追加字符，最后追加一次 $。这次不按起点依次插入完整后缀。' }));
  function append(char) {
    if (!/^[a-z$]$/.test(char) || chars.at(-1) === '$') throw new Error('仅支持小写字母，$ 只能在末尾追加一次。');
    pos = chars.length; chars.push(char);
    emit('read', () => ({ title: `第 ${pos + 1} 轮：准备追加 ${char}`, detail: `此前只读入 ${chars.slice(0, pos).join('') || '空串'}。先让已有叶子延长，再处理剩下的后缀。` }));
    end = pos + 1; remainder++; lastNew = null; stats.phases++;
    emit('grow', () => ({ title: `公共右端点 E：${pos} → ${end}`, detail: `所有 [l, E) 叶子边一起多出 ${char}。待处理数 R 加 1，变为 ${remainder}：旧候选要接新字符，并新增最短后缀。` }));
    while (remainder > 0) {
      const start = end - remainder;
      if (activeLength === 0) activeEdge = pos;
      emit('focus', () => ({ title: `处理起点 ${start}：${chars.slice(start, end).join('')}`, detail: `先定位已经存在的 ${chars.slice(start, pos).join('') || '空路径'}，再检查能否继续读 ${char}。`, start }));
      const child = nodes[activeNode].children.get(chars[activeEdge]);
      if (child === undefined) {
        leaf(activeNode, start); connect(activeNode);
      } else {
        const next = nodes[child], edgeLength = length(next);
        if (activeLength >= edgeLength) {
          const old = { activeNode: id(activeNode), activeEdge, activeLength };
          activeNode = child; activeEdge += edgeLength; activeLength -= edgeLength; stats.walks++;
          emit('walk', () => ({ title: `跨过已知的整条边，长度 ${edgeLength}`, detail: `L：${old.activeLength} − ${edgeLength} = ${activeLength}；a：${old.activeEdge} + ${edgeLength} = ${activeEdge}。表示的字符串不变，不重新逐字比较。`, edge: `edge:${id(child)}`, focus: id(child), before: old, skipped: edgeLength }));
          continue;
        }
        stats.compares++;
        const equal = chars[next.l + activeLength] === char;
        emit('compare', () => ({ title: equal ? `下一字符也是 ${char}` : `旧边是 ${chars[next.l + activeLength]}，新字符是 ${char}`, detail: equal ? '继续这条旧路径就能读到当前后缀；下一步检查是否还需要改树。' : '已读部分相同，下一字符不同，需要在当前位置分叉。', edge: `edge:${id(child)}`, offset: activeLength, equal, compareIndex: next.l + activeLength, start }));
        if (equal) {
          connect(activeNode);
          activeLength++; stats.holds++;
          emit('hold', () => ({ title: '路径已存在，本轮在这里停止', detail: `当前后缀及更短后缀都能读出。L 增为 ${activeLength}，R 保留 ${remainder}，留待下一字符到来；R 不表示有多少后缀缺失。`, edge: `edge:${id(child)}`, offset: activeLength, start }));
          break;
        }
        const split = nodes.length, oldL = next.l;
        nodes.push({ id: split, l: oldL, r: oldL + activeLength, link: null, children: new Map([[chars[oldL + activeLength], child]]) });
        nodes[activeNode].children.set(chars[activeEdge], split);
        next.l += activeLength; stats.splits++;
        emit('split', () => ({ title: `在已匹配的 ${activeLength} 个字符之后拆边`, detail: `前段固定为 [${oldL}, ${oldL + activeLength})；后段从 ${next.l} 开始。旧叶子与后缀起点保留，下一步接新分支。`, edge: `edge:${id(split)}`, focus: id(split), start }));
        leaf(split, start);
        connect(split); lastNew = split;
      }
      const before = { activeNode: id(activeNode), activeEdge, activeLength, remainder };
      remainder--;
      if (activeNode === 0 && activeLength > 0) {
        activeLength--; activeEdge = end - remainder; stats.rootMoves++;
        emit('root', () => ({ title: '在根处删去候选的首字符', detail: `R：${before.remainder} → ${remainder}；L：${before.activeLength} → ${activeLength}；a 改为 ${activeEdge}。${remainder ? '继续处理下一个起点。' : '本轮处理完毕。'}`, before }));
      } else if (activeNode !== 0) {
        const from = activeNode, to = nodes[from].link;
        if (to === null || to === undefined) throw new Error('活动节点的后缀链接尚未确定');
        activeNode = to; stats.links++;
        emit('jump', () => ({ title: '沿后缀链接换到下一个候选', detail: `R：${before.remainder} → ${remainder}；${id(from)} → ${id(to)}，a 和 L 保持。删去的是根路径的首字符；必要时再跨边定位。`, before, link: [id(from), id(to)] }));
      } else emit('advance', () => ({ title: remainder ? '转向下一个后缀起点' : '本轮候选处理完毕', detail: `新叶子已经建立，R：${before.remainder} → ${remainder}。活动位置仍在根。`, before }));
    }
    // Ending at R=0 or by Rule 3 must also resolve the last pending link.
    if (lastNew !== null) throw new Error('本轮结束时仍有未确定的后缀链接');
    emit('phase-end', () => ({ title: `本轮完成：${chars.join('')}`, detail: `目前每个后缀都能沿根路径读出。${remainder ? `${remainder} 个候选尚未各自成为叶子，下一轮继续。` : '每个非空后缀都有自己的叶子。'}` }));
  }
  return { append, snapshot, frames, nodes, stats, get state() { return { end, activeNode, activeEdge, activeLength, remainder }; } };
}

export function buildUkkonen(text, { trace = true } = {}) {
  if (!/^[a-z]*$/.test(text)) throw new Error('原串只接受小写字母，终止符由演示追加。');
  const engine = createUkkonen({ trace });
  for (const char of text) engine.append(char);
  engine.append('$');
  return engine;
}

// Normalize a display cursor without modifying the algorithm's stored tuple.
// After a suffix jump the tuple can span several edges until walk-down occurs.
export function activeLocus(frame) {
  const { tree } = frame;
  let node = frame.activeNode, a = frame.activeEdge, remaining = frame.activeLength;
  const passed = [];
  while (remaining > 0) {
    const edge = tree.edges.find(e => e.source === node && tree.t[e.l] === tree.t[a]);
    if (!edge) return { node, passed };
    const len = edge.r - edge.l;
    if (remaining < len) return { edge: edge.id, offset: remaining, passed };
    passed.push(edge.id); remaining -= len; a += len; node = edge.target;
  }
  return { node, passed };
}

// Read a suffix on the current snapshot, without advancing the construction.
// The view uses the same matched segments for edge sweeps and the moving dot.
export function inspectSuffix(tree, start) {
  if (!Number.isInteger(start) || start < 0 || start >= tree.t.length) return null;
  const word = tree.t.slice(start), segments = [];
  let node = 'root', consumed = 0;
  while (consumed < word.length) {
    const edge = tree.edges.find(e => e.source === node && tree.t[e.l] === word[consumed]);
    if (!edge) return { start, word, segments, found: false };
    const take = Math.min(word.length - consumed, edge.r - edge.l);
    if (tree.t.slice(edge.l, edge.l + take) !== word.slice(consumed, consumed + take)) return { start, word, segments, found: false };
    segments.push({ edge: edge.id, length: take, fraction: take / (edge.r - edge.l), source: edge.source, target: edge.target });
    consumed += take;
    if (take < edge.r - edge.l) {
      node = null;
      break;
    }
    node = edge.target;
  }
  const endNode = tree.nodes.find(n => n.id === node), earlier = tree.t.indexOf(word);
  return { start, word, segments, found: true, node, ownLeaf: endNode?.suffix === start, endKind: node ? endNode?.suffix !== undefined ? '叶子' : '内部节点' : '边内', earlier: earlier < start ? earlier : null };
}

export function activeParts(frame, state = frame) {
  const base = frame.tree.nodes.find(n => n.id === state.activeNode)?.path ?? '';
  const tail = state.activeLength ? frame.tree.t.slice(state.activeEdge, state.activeEdge + state.activeLength) : '';
  return { base, tail, word: base + tail };
}
