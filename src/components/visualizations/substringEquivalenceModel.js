// Model indices are zero-based. Courseware and traces display one-based positions.
export function previousDistance(values) {
  const last = new Map();
  return Array.from(values, (x, i) => {
    const d = last.has(x) ? i - last.get(x) : 0;
    last.set(x, i);
    return d;
  });
}

export function cartesianDistance(values) {
  const stack = [], code = [];
  values.forEach((x, i) => {
    while (stack.length && values[stack.at(-1)] < x) stack.pop();
    code.push(stack.length ? i - stack.at(-1) : 0);
    stack.push(i);
  });
  return code;
}

export const normalizeDistance = (d, length) => d >= length ? 0 : d;
export const normalizePalindrome = (d, length) => d > length ? 0 : d;

export function encodedMatches(textCode, patternCode, normalize = normalizeDistance) {
  if (!patternCode.length) return [];
  const pi = Array(patternCode.length).fill(0), hits = [];
  const extend = (q, d) => {
    while (q && normalize(d, q + 1) !== patternCode[q]) q = pi[q - 1];
    if (normalize(d, q + 1) === patternCode[q]) q++;
    return q;
  };
  for (let i = 1; i < patternCode.length; i++) pi[i] = extend(pi[i - 1], patternCode[i]);
  let q = 0;
  textCode.forEach((d, i) => {
    q = extend(q, d);
    if (q === patternCode.length) { hits.push(i - q + 1); q = pi[q - 1]; }
  });
  return hits;
}

// Sparse AC: normalize again after every failure, including during construction.
export function encodedAutomaton(patterns, normalize = normalizeDistance) {
  const nodes = [{ next: new Map(), fail: 0, depth: 0, terminal: false, count: 0 }];
  for (const code of patterns) {
    let u = 0;
    for (const d of code) {
      if (!nodes[u].next.has(d)) {
        nodes[u].next.set(d, nodes.length);
        nodes.push({ next: new Map(), fail: 0, depth: nodes[u].depth + 1, terminal: false, count: 0 });
      }
      u = nodes[u].next.get(d);
    }
    if (code.length) nodes[u].terminal = true;
  }
  const advance = (u, d) => {
    while (u && !nodes[u].next.has(normalize(d, nodes[u].depth + 1))) u = nodes[u].fail;
    return nodes[u].next.get(normalize(d, nodes[u].depth + 1)) ?? 0;
  };
  const queue = [...nodes[0].next.values()];
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i];
    nodes[u].count = Number(nodes[u].terminal) + nodes[nodes[u].fail].count;
    for (const [d, v] of nodes[u].next) {
      nodes[v].fail = advance(nodes[u].fail, d);
      queue.push(v);
    }
  }
  return { nodes, scan(code) {
    let u = 0;
    return code.map(d => { u = advance(u, d); return nodes[u].count; });
  } };
}

export function cartesianTree(values) {
  const nodes = values.map((value, i) => ({ id: i, value, left: -1, right: -1 })), stack = [];
  values.forEach((value, i) => {
    let last = -1;
    while (stack.length && values[stack.at(-1)] < value) last = stack.pop();
    if (stack.length) nodes[stack.at(-1)].right = i;
    nodes[i].left = last;
    stack.push(i);
  });
  return { nodes, root: stack[0] ?? -1 };
}

export function palindromeRadii(text) {
  const odd = [], even = [];
  for (let i = 0; i < text.length; i++) {
    let k = 1;
    while (i - k >= 0 && i + k < text.length && text[i - k] === text[i + k]) k++;
    odd.push(k);
    k = 0;
    while (i - k - 1 >= 0 && i + k < text.length && text[i - k - 1] === text[i + k]) k++;
    even.push(k);
  }
  return { odd, even };
}

// Eertree with per-character direct links: O(alphabet * n), no long failure walks.
// shortest[v] is the shortest nontrivial palindromic suffix of palindrome v.
export function palindromeProfile(text, alphabetSize = 26) {
  const nodes = [
    { len: -1, fail: 0, next: new Map(), direct: new Map(), shortest: 0 },
    { len: 0, fail: 0, next: new Map(), direct: new Map(), shortest: 0 },
  ];
  let last = 1, ways = 1n;
  const code = [], factors = [], candidates = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i], v = nodes[last], before = i - v.len - 1;
    const letters = new Set(v.direct.keys());
    if (before >= 0) letters.add(text[before]);
    const factor = letters.has(c) ? 1 : alphabetSize - letters.size;
    factors.push(factor); candidates.push([...letters]); ways = ways * BigInt(factor) % 1000000007n;
    const base = before >= 0 && text[before] === c ? last : (v.direct.get(c) ?? 0);
    if (!nodes[base].next.has(c)) {
      const len = nodes[base].len + 2;
      const fail = len === 1 ? 1 : nodes[nodes[base].direct.get(c) ?? 0].next.get(c);
      const direct = new Map(nodes[fail].direct);
      direct.set(text[i - nodes[fail].len], fail);
      const id = nodes.length;
      nodes.push({ len, fail, next: new Map(), direct, shortest: nodes[fail].len >= 2 ? nodes[fail].shortest : len >= 2 ? len : 0 });
      nodes[base].next.set(c, id);
    }
    last = nodes[base].next.get(c);
    code.push(nodes[last].shortest);
  }
  return { code, ways, factors, candidates };
}

export function equivalentSuffixes(text) {
  const rows = Array.from(text, (_, start) => ({ start, text: text.slice(start), code: previousDistance(text.slice(start)) }));
  const lcp = (a, b) => { let k = 0; while (k < Math.min(a.length, b.length) && a[k] === b[k]) k++; return k; };
  rows.sort((a, b) => { const k = lcp(a.code, b.code); return k === Math.min(a.code.length, b.code.length) ? a.code.length - b.code.length : a.code[k] - b.code[k]; });
  let total = 0;
  return rows.map((row, i) => {
    const shared = i ? lcp(row.code, rows[i - 1].code) : 0;
    const added = row.code.length - shared;
    total += added;
    return { ...row, shared, added, total };
  });
}

export const equivalenceCases = {
  reflection: [
    { label: 'abacab · 同一候选组', text: 'abacab', a: 0, b: 4 },
    { label: 'xbacab · 不同候选组', text: 'xbacab', a: 0, b: 4 },
    { label: 'ab · 包含空后缀', text: 'ab', a: 0, b: 1 },
  ],
  fallback: [
    { label: 'abca / abcd · 跳转后清零', text: 'abca', pattern: 'abcd' },
    { label: 'aaaa / xyx · 缩到一个字符', text: 'aaaa', pattern: 'xyx' },
    { label: 'ababa / xyx · 重叠命中', text: 'ababa', pattern: 'xyx' },
  ],
  window: [
    { label: 'abacaba · 越界前驱', text: 'abacaba', left: 2, right: 6 },
    { label: 'aaaa · 相等边界', text: 'aaaa', left: 1, right: 3 },
    { label: 'abcd · 全部首次出现', text: 'abcd', left: 1, right: 3 },
  ],
  tree: [
    { label: '3,1,2 · 弹栈与重接', values: [3, 1, 2] },
    { label: '2,2,3 · 相等时不弹', values: [2, 2, 3] },
    { label: '4,2,5,1,3 · 两侧子树', values: [4, 2, 5, 1, 3] },
  ],
  palindrome: [
    { label: 'abacaba · 奇回文', text: 'abacaba', center: 3, even: false },
    { label: 'cabbad · 偶回文与失败边界', text: 'cabbad', center: 3, even: true },
    { label: 'abcd · 扩展立即失败', text: 'abcd', center: 1, even: false },
  ],
  suffix: [
    { label: 'aba · 公共前缀去重', text: 'aba' },
    { label: 'aaaa · 每种长度一类', text: 'aaaa' },
    { label: 'abac · 结构分叉', text: 'abac' },
  ],
};

export function equivalenceTrace(mode, example) {
  if (mode === 'reflection') {
    const { text, a, b } = example, h = text.length, q = h - b - 1, reflected = a + q + 1;
    const equal = text[a] === text[b];
    return { q, reflected, equal, frames: [
      { phase: 'ready', title: '从同一个旧前缀中选两个候选位置', detail: `已知位置 ${a + 1}、${b + 1} 后面的后缀都回文${q === 0 ? '，后者为空后缀' : ''}。现在只研究它们是否属于同一候选组，不追加新字符。` },
      { phase: 'inside', title: '把短回文后缀翻到长回文的左端', source: h - 1, destination: a + 1, detail: q ? `短后缀长度 q = ${q}。沿长回文的中心反射，得到位置 ${a + 2} 到 ${a + q + 1} 的回文；这是待检查小区间的内部。` : '短后缀为空，反射后内部仍为空；两个相邻端点相等就能组成长度 2 的回文。' },
      { phase: 'letter', title: '再反射短后缀左边的候选字符', source: b, destination: reflected, detail: `位置 ${b + 1} 映到 ${reflected + 1}，两处字符都为 ${text[b]}。所以比较位置 ${a + 1} 与 ${b + 1}，等价于比较 ${a + 1} 与 ${reflected + 1}。` },
      { phase: 'result', title: equal ? '同组关系由一个旧回文确定' : '不同组关系也由旧结构确定', source: a, destination: reflected, detail: `区间 [${a + 1},${reflected + 1}] 的内部已知回文，两端 ${text[a]} ${equal ? '=' : '≠'} ${text[reflected]}，所以它${equal ? '是' : '不是'}回文。换成任何回文等价的前缀，这个判断都会保留。` },
    ] };
  }
  if (mode === 'fallback') {
    const { text, pattern } = example, raw = previousDistance(text), code = previousDistance(pattern);
    const pi = Array(code.length).fill(0);
    const advance = (q, d) => {
      while (q && normalizeDistance(d, q + 1) !== code[q]) q = pi[q - 1];
      return normalizeDistance(d, q + 1) === code[q] ? q + 1 : q;
    };
    for (let j = 1; j < code.length; j++) pi[j] = advance(pi[j - 1], code[j]);
    let q = 0;
    const earlier = [];
    for (let j = 0; j < text.length - 1; j++) {
      q = advance(q, raw[j]);
      if (q === code.length) { earlier.push(j - q + 2); q = pi[q - 1]; }
    }
    const i = text.length - 1, d = raw[i];
    const frames = [{ q, start: i - q, title: `先前已读完 ${text.slice(0, i)}，q = ${q}`, detail: `已按 KMP 从左到右扫描前 ${i} 项${earlier.length ? `，此前命中起点 ${earlier.join('、')}，命中后已退到等价 border` : ''}。图中对齐的是当前保留的 ${q} 项；最后的 ${text[i]} 尚未处理。`, phase: 'ready' }];
    for (;;) {
      const local = normalizeDistance(d, q + 1), equal = local === code[q];
      frames.push({ q, start: i - q, local, expected: code[q], phase: 'compare', title: `在长度 ${q + 1} 的候选窗口里比较`, detail: `原距离 d = ${d}，局部编号 k = ${q + 1}，解释为 ${local}；模式第 ${q + 1} 项为 ${code[q]}，${equal ? '相同，可以接入。' : '不同，当前对齐失败。'}` });
      if (equal) {
        frames.push({ q: q + 1, start: i - q, local, phase: 'accept', title: q + 1 === code.length ? '模式完整命中' : `接入成功，q 变为 ${q + 1}`, detail: q + 1 === code.length ? `记录起点 ${i - q + 1}。若继续扫描，应令 q = π[${code.length}] = ${pi.at(-1)}，保留重叠出现。` : `保留窗口 ${text.slice(i - q, i + 1)}。只有当前匹配长度改变，原串距离 d = ${d} 没有改变。` });
        break;
      }
      const old = q;
      q = pi[q - 1];
      frames.push({ q, start: i - q, phase: 'shift', title: `失败跳转：q 从 ${old} 退到 ${q}`, detail: `保留旧匹配的最长真等价 border，窗口左端右移 ${old - q} 格。最后一个字符尚未接入，下一步必须用新的局部编号重新解释 d = ${d}。` });
    }
    return { raw, code, pi, frames };
  }
  if (mode === 'window') {
    const { text, left, right } = example, raw = previousDistance(text), output = [];
    const frames = [{ title: '从窗口左端点重新编码', detail: `全串距离已预处理。现在单独处理窗口 [${left + 1},${right + 1}]，从位置 ${left + 1} 开始；窗口内尚未写入任何编码。`, output: [] }];
    for (let i = left; i <= right; i++) {
      const d = raw[i], pre = d ? i - d : -1, local = i - left + 1;
      const value = normalizeDistance(d, local);
      const detail = !d ? '全串中也没有前驱，写入 0。' : pre < left ? `前驱 ${pre + 1} 已在窗口外：${d} ≥ ${local}，将距离改为 0。` : `前驱 ${pre + 1} 仍在窗口内：${d} < ${local}，保留距离 ${d}。`;
      frames.push({ focus: i, pre, output: [...output], title: `定位位置 ${i + 1}，局部编号 ${local}`, detail, phase: 'locate' });
      output.push(value);
      frames.push({ focus: i, pre, output: [...output], title: `写入 ${value}`, detail: `窗口编码：${output.join(', ')}。${detail}`, phase: 'write' });
    }
    return { raw, frames };
  }
  if (mode === 'tree') {
    const { values } = example, stack = [], code = cartesianDistance(values);
    const frames = [{ count: 0, stack: [], title: '从空树与空栈开始', detail: '按原数组从左到右处理。栈内位置对应当前树的最右侧路径；等值元素保留在栈中。' }];
    for (let i = 0; i < values.length; i++) {
      frames.push({ count: i, focus: i, stack: [...stack], title: `准备插入位置 ${i + 1}：${values[i]}`, detail: `此前只插入了前 ${i} 项。弹出栈顶值严格小于 ${values[i]} 的位置。` });
      while (stack.length && values[stack.at(-1)] < values[i]) {
        const popped = stack.pop();
        frames.push({ count: i, focus: popped, stack: [...stack], title: `位置 ${popped + 1} 退出右链`, detail: `${values[popped]} < ${values[i]}。节点仍保留在树中；最后弹出的节点稍后成为新节点的左孩子。` });
      }
      const pre = stack.at(-1);
      stack.push(i);
      frames.push({ count: i + 1, focus: i, stack: [...stack], title: `接入节点，D[${i + 1}] = ${code[i]}`, detail: pre === undefined ? '栈已空：新节点成为根，原树接到它的左侧。' : `最近的不小于它的位置是 ${pre + 1}，距离 ${i - pre}。新节点接到该位置的右侧；被弹出的部分接到新节点左侧。` });
    }
    return { code, frames };
  }
  if (mode === 'palindrome') {
    const { text, center: c, even } = example;
    let radius = even ? 0 : 1;
    const frames = [{ radius, title: '从中心重新开始扩展', detail: even ? `中心在位置 ${c} 与 ${c + 1} 之间，初始半径 0，尚未包含字符。` : `中心是位置 ${c + 1}，初始半径 1，只包含中心字符。` }];
    for (;;) {
      const l = c - radius - Number(even), r = c + radius;
      if (l < 0 || r >= text.length) {
        frames.push({ radius, title: `到达串边界，半径为 ${radius}`, detail: '一侧已没有字符。此处不产生字符不等的约束。' }); break;
      }
      frames.push({ radius, pair: [l, r], title: `比较位置 ${l + 1} 与 ${r + 1}`, detail: `当前内部已是回文，只有两端 ${text[l]} 与 ${text[r]} 是否相同决定能否继续。` });
      if (text[l] !== text[r]) {
        frames.push({ radius, pair: [l, r], failed: true, title: `扩展失败，半径保持 ${radius}`, detail: `${text[l]} ≠ ${text[r]}。等价串也必须在这一对位置不等，否则会多出一个回文。` }); break;
      }
      radius++;
      frames.push({ radius, pair: [l, r], title: `两端相等，半径增加到 ${radius}`, detail: '加入这对对称位置后仍是回文；下一步再向两侧各移动一格。' });
    }
    return { radii: palindromeRadii(text), frames };
  }
  const rows = equivalentSuffixes(example.text);
  return { rows, frames: [
    { count: 0, total: 0, title: '已独立编码并排好所有后缀', detail: '每个后缀都从自己的起点重新编码。现在从最小的编码开始计数，尚未加入任何非空前缀。' },
    ...rows.flatMap((row, i) => [
      { count: i, focus: i, phase: 'compare', total: row.total - row.added, title: `先比较起点 ${row.start + 1} 的后缀`, detail: i ? `与前一行逐项对齐，前 ${row.shared} 项相同。这些长度已经出现过，先标为紫色；累计值暂不改变。` : '这是第一行，没有更早的编码；公共前缀长度记为 0，尚未把本行加入答案。' },
      { count: i + 1, focus: i, phase: 'add', previous: row.total - row.added, added: row.added, total: row.total, title: `加入起点 ${row.start + 1} 的新前缀`, detail: `长度 ${row.code.length}，与前一行公共前缀长 ${row.shared}；新增 ${row.code.length} − ${row.shared} = ${row.added} 类，累计 ${row.total - row.added} → ${row.total} 类。` },
    ]),
  ] };
}
