import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import GraphCanvas from '../animation/GraphCanvas.jsx';
import { interpolateVisual } from './mouseHoleMotion.js';
import { bag, batch, bitFrames, interval, letters, locate, paddedTree, queryFrames, ranges, routeBatch, snacks, table, tree } from './catTreeModel.js';
import DemoFrame, { DemoButton, DemoSelect, DemoSteps } from '../courseware/DemoFrame.jsx';
import './CatTreeDemo.css';

const routes = routeBatch(letters, batch);
// Let the longest wrapped instruction size the shared line at the current reading width.
const routeNoteSizer = <span className="ct-route-note-sizer" aria-hidden="true">
  {routes.map((frame, index) => <span key={index}>{frame.note}</span>)}
</span>;
const titles = { query: '两端在哪里会合？', bits: '从编号找到表中的两格', offline: '四条询问各在哪一层结算？', bag: '把热量分给中点两侧' };
const nodeStyle = { type: 'circle', size: 40, labelFill: '#19344a', fill: '#edf5fb', stroke: '#c1d8e6', lineWidth: 1 };
const edgeStyle = { directional: false, color: '#c8d8e4', lineWidth: 2 };
const graphId = node => node.l === node.r ? 'leaf-' + node.l : 'branch-' + node.id;

function treePoint(width, size, { l, r, depth }) {
  const margin = width < 400 ? 18 : 32;
  return { x: margin + ((l + r) / 2 - 1) * (width - 2 * margin) / (size - 1), y: 28 + depth * 54 };
}

function layout(width, structure, numbered, frame) {
  const size = structure.nodes[1].r;
  const nodes = structure.nodes.filter(Boolean).map(node => {
    const { id, l, r } = node;
    const focus = id === frame.nodeId || (node === frame.a && node === frame.b);
    const fill = focus ? '#a9eccb' : node === frame.a ? '#9edfff' : node === frame.b ? '#d5beff' : l > letters.length ? '#f5f5f5' : nodeStyle.fill;
    const label = l === r ? l + ' ' + (letters[l - 1] ?? '空') : l + '–' + r;
    return { id: graphId(node), ...treePoint(width, size, node), label: numbered ? '#' + id : label,
      style: { ...nodeStyle, fill, size: width < 400 ? 30 : 40 } };
  });
  const edges = structure.nodes.filter(node => node && node.id > 1).map(node => {
    const child = graphId(node), parent = graphId(structure.nodes[Math.floor(node.id / 2)]);
    const downward = frame.nodeId !== undefined;
    const [source, target] = downward ? [parent, child] : [child, parent];
    const active = frame.edges.includes(node.id);
    const stroke = !active ? edgeStyle.color : downward && node.id % 2 ? '#9172c2' : '#5397b6';
    return { id: source + '/' + target, source, target, active, style: { ...edgeStyle, stroke, color: stroke, lineWidth: active ? 3 : 2 } };
  });
  return { nodesStyle: nodeStyle, edgesStyle: edgeStyle, nodes, edges };
}

function TreeSurface({ frame, width, structure, numbered }) {
  const graph = useMemo(() => layout(width, structure, numbered, frame), [width, structure, numbered, frame]);
  const initial = useRef(graph);
  const previous = useRef(initial.current);
  const fills = useRef(new Map());
  const [controller, setController] = useState(null);
  useEffect(() => {
    if (!controller) return;
    const old = previous.current;
    previous.current = graph;
    const moving = [];
    for (const [i, node] of graph.nodes.entries()) {
      const prior = old.nodes[i];
      if (prior.label !== node.label) controller.updateNode({ id: node.id, label: node.label });
      const from = fills.current.get(node.id) ?? prior.style.fill;
      if (from !== node.style.fill) moving.push({ id: node.id, from, to: node.style.fill });
    }
    const cues = [];
    for (const [i, edge] of graph.edges.entries()) {
      if (old.edges[i].active === edge.active) continue;
      controller.updateEdge({ id: edge.id, style: edge.style });
      if (edge.active) cues.push(edge);
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let handle;
    const paint = now => {
      const t = reduced ? 1 : Math.min(1, (now - start) / 340);
      for (const { id, from, to } of moving) {
        const fill = interpolateVisual(from, to, t);
        fills.current.set(id, fill);
        controller.updateNode({ id, style: { fill } });
      }
      if (moving.length && t < 1) handle = requestAnimationFrame(paint);
    };
    paint(start);
    if (!reduced) cues.forEach(e => controller.addIndicator({ id: 'walk-' + e.id, type: 'edge-pulse', source: e.source, target: e.target, color: e.style.stroke, duration: 430 }));
    return () => { cancelAnimationFrame(handle); if (!reduced) cues.forEach(e => controller.removeIndicator('walk-' + e.id)); };
  }, [controller, graph]);
  return <GraphCanvas width={width} height={220} graphData={initial.current} onInit={setController} enableDrawing={false} backgroundColor={0xffffff} />;
}

function TreeView({ frame, structure = tree, numbered = false, bridge }) {
  const host = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const at = node => (numbered ? '#' + node.id + ' ' : '') + interval(node.l, node.r);
  const description = frame.locations ? '当前处理 ' + interval(frame.l, frame.r) + '。' + frame.locations.map((id, i) =>
    '询问 ' + (i + 1) + ' 在 ' + at(tree.nodes[id])).join('，') : '左端在 ' + at(frame.a) + '，右端在 ' + at(frame.b);
  return <div className="ct-canvas" data-routing={Boolean(frame.locations)} ref={host} role="img" aria-label={description}>
    {width > 0 && (bridge ? [tree, paddedTree].map((shape, j) => {
      const visible = shape === structure;
      const origin = { a: shape.leaves[bridge[0]], b: shape.leaves[bridge[1]], edges: [] };
      return <div key={j} className="ct-tree-layer" data-visible={visible} aria-hidden={!visible}>
        <TreeSurface key={width} frame={visible ? frame : origin} width={width} structure={shape} numbered={visible && numbered} />
      </div>;
    }) : <TreeSurface key={width} frame={frame} width={width} structure={structure} numbered={numbered} />)}
    {width > 0 && frame.locations && <RouteMarkers width={width} frame={frame} />}
  </div>;
}
const querySteps = ranges.map(([l, r]) => queryFrames(l, r));
function Query({ frame, l, r }) {
  return <>
    <TreeView frame={frame} />
    <div className="ct-cells">{letters.map((ch, j) => {
      const i = j + 1, shown = frame.row && i >= frame.lo && i <= frame.hi;
      return <div key={i} data-side={shown ? i <= frame.a.mid ? 'left' : 'right' : ''} data-read={frame.read && (i === l || i === r)}>
        <small>{i === l && i === r ? '两端' : i === l ? '左端' : i === r ? '右端' : ''}{i}</small><b>{ch}</b><span key={shown ? 'on' : 'off'}>{shown ? frame.row[i] : '·'}</span>
      </div>;
    })}</div>
  </>;
}

const binarySteps = ranges.map(([l, r]) => bitFrames(l, r));

function BitLines({ l, r, frame }) {
  const { x, y, k } = locate(table.size, l, r);
  const length = table.height + 1, compared = frame.phase !== 'number' && l !== r;
  const lines = [
    { label: '左叶 #' + x, value: x, side: 'left' },
    { label: '右叶 #' + y, value: y, side: 'right' },
  ];
  if (compared) lines.push({ label: '异或', value: x ^ y, side: 'xor' });
  return <div className="ct-bits">{lines.map(({ label, value, side }) => {
    const bits = value.toString(2).padStart(length, '0').split('');
    return <div key={side} data-side={side}><small>{label}</small>{bits.map((bit, i) =>
      <b key={i} data-high={compared && i === length - k}
        data-dropped={side !== 'xor' && i >= length - frame.drop}>{bit}</b>)}
      {side === 'xor' ? <span>第 {k} 位</span> : <span>→ #{value >> frame.drop}</span>}
    </div>;
  })}</div>;
}

function LayerRead({ frame, l, r }) {
  const { a: node, phase } = frame;
  const read = phase === 'cells' || phase === 'merge';
  const row = table.rows[node.depth];
  return <>
    <div className="ct-scroll"><table className="ct-grid ct-layer">
      <caption>节点 #{node.id} · {interval(node.l, node.r)} → 第 {node.depth} 行</caption>
      <thead><tr><th>原位置</th>{Array.from({ length: table.size }, (_, j) => <th key={j}
        data-side={read && j + 1 === l ? 'left' : read && j + 1 === r ? 'right' : ''}>{j + 1}</th>)}</tr></thead>
      <tbody>{table.rows.map((values, d) => <tr key={d} data-current={d === node.depth}><th>第 {d} 层</th>
        {Array.from({ length: table.size }, (_, j) => {
          const i = j + 1, block = d === node.depth && i >= node.l && i <= node.r;
          return <td key={i} data-group={j > 0 && j % (table.size / 2 ** d) === 0}
            data-block={block} data-mid={block && i === node.mid + 1}
            data-side={block && read && i === l ? 'left' : block && read && i === r ? 'right' : ''}>{values[i] ?? '—'}</td>;
        })}</tr>)}</tbody>
    </table></div>
    {read && <div className="ct-equation"><span data-side="left">T[{node.depth},{l}] · {row[l]}</span><b>∘</b>
      <span data-side="right">T[{node.depth},{r}] · {row[r]}</span>
      {phase === 'merge' && <strong>= {row[l] + row[r]}</strong>}</div>}
  </>;
}

function Bits({ frame, l, r }) {
  const { phase } = frame;
  const padded = phase !== 'input', numbered = padded && phase !== 'pad';
  const reading = ['layer', 'cells', 'merge'].includes(phase);
  return <>
    <TreeView frame={frame} structure={padded ? paddedTree : tree} numbered={numbered} bridge={[l, r]} />
    <div className="ct-cells ct-positions">{Array.from({ length: padded ? table.size : letters.length }, (_, j) => {
      const i = j + 1, role = i === l && i === r ? '两端' : i === l ? '左端' : i === r ? '右端' : '';
      return <div key={i} data-side={i === l ? 'left' : i === r ? 'right' : ''} data-read={phase === 'single' && l === i}>
        <small>{role || '位置'}{i}</small><b>{letters[j] ?? '空'}</b>{numbered && <span>#{paddedTree.leaves[i].id}</span>}
      </div>;
    })}</div>
    {numbered && <BitLines l={l} r={r} frame={frame} />}
    {reading && <LayerRead frame={frame} l={l} r={r} />}
  </>;
}
function RouteMarkers({ frame, width }) {
  return frame.locations.map((nodeId, id) => {
    const siblings = batch.map((_, i) => i).filter(i => frame.locations[i] === nodeId);
    const { x, y } = treePoint(width, letters.length, tree.nodes[nodeId]);
    const dx = (siblings.indexOf(id) - (siblings.length - 1) / 2) * 20;
    const done = frame.answers[id] !== null;
    return <span key={id} aria-hidden="true" className="ct-route-marker" data-node={nodeId} data-done={done}
      style={{ transform: 'translate(' + (x + dx - 9) + 'px, ' + (y - (width < 400 ? 21 : 26)) + 'px)' }}>
      {id + 1}
    </span>;
  });
}

function Offline({ frame }) {
  const leaf = frame.l === frame.r;
  const pair = batch[frame.reading];
  return <>
    <div className="ct-route-heading"><strong>当前节点 {interval(frame.l, frame.r)}</strong>
      <small>{leaf ? '叶子' : '中点 ' + frame.mid}</small></div>
    <TreeView frame={frame} />
    <div className="ct-cells">{letters.map((ch, j) => {
      const i = j + 1, inside = i >= frame.l && i <= frame.r;
      const picked = pair?.includes(i) || (frame.phase === 'single' && i === frame.l);
      return <div key={i} data-side={inside && !leaf ? i <= frame.mid ? 'left' : 'right' : ''}
        data-read={Boolean(picked)} data-mid={!leaf && i === frame.mid + 1}>
        <small>{i}</small><b>{ch}</b>
        <span className="ct-route-value" key={frame.row ? 'read' : 'empty'}>{frame.row && (inside ? frame.row[i] : '·')}</span>
      </div>;
    })}</div>
    <div className="ct-queries ct-route-cards">{batch.map(([l, r], id) => {
      const owner = tree.nodes[frame.locations[id]];
      const active = frame.ids.includes(id);
      const done = frame.answers[id] !== null;
      let status = '等待 ' + interval(owner.l, owner.r), side = '';
      if (done) status = frame.answers[id];
      else if (active && owner.id !== frame.nodeId) {
        side = owner.id % 2 ? 'right' : 'left';
        status = (side === 'left' ? '↙ 左儿子 ' : '↘ 右儿子 ') + interval(owner.l, owner.r);
      } else if (active) {
        if (frame.phase !== 'visit') side = 'here';
        status = frame.phase === 'visit' ? (leaf ? '等待读取' : '待分流') : '留在本层';
      }
      return <div key={id} data-active={active} data-side={side} data-done={done}>
        <small>询问 {id + 1}{done ? ' · 已答' : ''}</small><b>{interval(l, r)}</b><span key={status}>{status}</span>
      </div>;
    })}</div>
  </>;
}

const limit = 4, leftBag = bag(snacks.slice(0, 2), limit), rightBag = bag(snacks.slice(2), limit);
const bagFrames = [{ action: '查看小吃', note: '每格是（热量，美味度）。上限为 4，先试试把全部额度留给右侧。' }];
for (let c = 0; c <= limit; c++) {
  const gain = leftBag[c] + rightBag[limit - c];
  const best = Math.max(bagFrames.at(-1).best ?? 0, gain);
  bagFrames.push({ action: c ? '给左侧再分一份' : '全部分给右侧', c, gain, best,
    note: '左侧限额 ' + c + '，右侧限额 ' + (limit - c) + '。美味度 ' + leftBag[c] + ' + ' + rightBag[limit - c] + ' = ' + gain + '，目前最大为 ' + best + '。' });
}
function Bag({ frame }) {
  return <>
    <div className="ct-cells">{snacks.map(([heat, taste], i) => <div key={i} data-side={i < 2 ? 'left' : 'right'}><small>{i < 2 ? '左' : '右'} · 店 {i + 1}</small><b>({heat}, {taste})</b></div>)}</div>
    <table className="ct-grid"><thead><tr><th>限额</th>{leftBag.map((_, i) => <th key={i}>{i}</th>)}</tr></thead>
      <tbody>{[leftBag, rightBag].map((row, j) => <tr key={j}><th>{j ? '右' : '左'}侧最优</th>{row.map((v, i) => <td key={i} data-read={i === (j ? limit - frame.c : frame.c)}>{v}</td>)}</tr>)}</tbody></table>
  </>;
}

const matrices = [[[1, 4], [2, 0]], [[3, 1], [2, 5]]];
export function MatrixProduct() {
  const [swapped, setSwapped] = useState(false);
  const [cell, setCell] = useState([0, 0]);
  const order = swapped ? [1, 0] : [0, 1];
  const [a, b] = order.map(i => matrices[i]);
  const [row, col] = cell;
  const sums = a[row].map((v, k) => v + b[k][col]);
  return <DemoFrame title="逐格查看矩阵积" className="ct-demo"
    tools={<DemoButton onClick={() => setSwapped(v => !v)}>交换左右矩阵</DemoButton>}
    note={<>左矩阵第 {row + 1} 行配右矩阵第 {col + 1} 列。min({a[row][0]} + {b[0][col]}, {a[row][1]} + {b[1][col]}) = {Math.min(...sums)}。</>}>
    <div className="ct-scroll"><div className="ct-matrices">{order.map((id, side) => <React.Fragment key={side}>
      {side === 1 && <span>∘</span>}
      <div><small>{id ? 'B' : 'A'}</small><div className="ct-square">{matrices[id].flatMap((line, i) => line.map((v, j) =>
        <span key={i + '-' + j} data-pick={(side ? j === col : i === row) ? side ? 'right' : 'left' : ''}>{v}</span>))}</div></div>
    </React.Fragment>)}<span>=</span><div><small>点选一格</small><div className="ct-square">{a.flatMap((line, i) => line.map((_, j) =>
      <DemoButton variant="cell" key={i + '-' + j} aria-label={'第 ' + (i + 1) + ' 行第 ' + (j + 1) + ' 列'} aria-pressed={row === i && col === j}
        onClick={() => setCell([i, j])}>{Math.min(...a[i].map((v, k) => v + b[k][j]))}</DemoButton>))}</div></div></div></div>

  </DemoFrame>;
}

function subsequences(values, offset) {
  const choices = [];
  for (let mask = 1; mask < 2 ** values.length; mask++) {
    const entries = values.map((v, i) => ({ v, pos: offset + i + 1 })).filter((_, i) => mask & (1 << i));
    if (entries.every((entry, i) => i === 0 || entries[i - 1].v <= entry.v)) choices.push(entries);
  }
  return choices;
}
const sequenceCases = [[1, 1, 2, 1], [2, 1, 2, 1]];
export function JoinSequences() {
  const [choice, setChoice] = useState(0), [left, setLeft] = useState(null), [right, setRight] = useState(null);
  const values = sequenceCases[choice];
  const sides = [subsequences(values.slice(0, 2), 0), subsequences(values.slice(2), 2)];
  const indices = [left, right], selections = sides.map((seqs, j) => seqs[indices[j]]);
  const [end, start] = [selections[0]?.at(-1).v, selections[1]?.[0].v];
  const valid = end <= start;
  return <DemoFrame title="拼一条跨中点的子序列" className="ct-demo"
    tools={<DemoSelect label="案例" value={choice} onChange={e => {
      setChoice(Number(e.target.value)); setLeft(null); setRight(null);
    }}>{sequenceCases.map((s, j) => <option key={j} value={j}>{s.slice(0, 2).join(' ')} | {s.slice(2).join(' ')}</option>)}</DemoSelect>}
    note={end == null || start == null ? '各点选一个非空方案，比较接缝处的两个数。' :
      '左末值 ' + end + (valid ? ' ≤ ' : ' > ') + '右首值 ' + start + (valid ? '，拼成 ' + selections.flat().map(x => x.v).join(' → ') + '。' : '，这对方案不能拼接。')}>
    <div className="ct-cells">{values.map((v, i) => <div key={i} data-side={i < 2 ? 'left' : 'right'} data-read={selections.some(s => s?.some(x => x.pos === i + 1))}><small>位置 {i + 1}</small><b>{v}</b></div>)}</div>
    {sides.map((seqs, side) => <div key={side} className="ct-choices"><small>{side ? '右段' : '左段'}</small>{seqs.map((seq, i) =>
      <DemoButton key={i} aria-pressed={indices[side] === i} onClick={() => (side ? setRight : setLeft)(i)}>取位置 {seq.map(x => x.pos).join('、')}</DemoButton>)}</div>)}

  </DemoFrame>;
}

const QueryContext = createContext(null);

export function CatQueryLesson({ children, initialBitsPhase = 'input' }) {
  const state = useState(() => ({ choice: 0, query: 0, bits: Math.max(0, binarySteps[0].findIndex(f => f.phase === initialBitsPhase)) }));
  return <QueryContext.Provider value={state}>{children}</QueryContext.Provider>;
}

export default function CatTreeDemo({ mode }) {
  const shared = useContext(QueryContext);
  const local = useState({ choice: 0, [mode]: 0 });
  const [player, setPlayer] = shared ?? local;
  const { choice } = player, step = player[mode];
  const setStep = fn => setPlayer(p => ({ ...p, [mode]: typeof fn === 'function' ? fn(p[mode]) : fn }));
  const frames = { query: querySteps[choice], bits: binarySteps[choice], offline: routes, bag: bagFrames }[mode];
  const [l, r] = ranges[choice], frame = frames[step];
  const View = { query: Query, bits: Bits, offline: Offline, bag: Bag }[mode];
  const tools = (mode === 'query' || mode === 'bits') && <DemoSelect label="询问" value={choice}
    onChange={e => setPlayer({ choice: Number(e.target.value), query: 0, bits: 0 })}>
    {ranges.map(([a, b], j) => <option key={j} value={j}>{interval(a, b)}</option>)}
  </DemoSelect>;
  const controls = <DemoSteps step={step} count={frames.length} nextLabel={frames[step + 1]?.action}
    onBack={() => setStep(s => Math.max(0, s - 1))} onNext={() => setStep(s => Math.min(s + 1, frames.length - 1))}
    onReset={() => setStep(0)}>
    {frame.phase === 'xor' && <DemoButton onClick={() => setStep(frames.findIndex(f => f.phase === 'layer') - 1)}>按最高位直达祖先</DemoButton>}
  </DemoSteps>;
  const offline = mode === 'offline';
  const note = offline ? <span className="ct-route-note">{routeNoteSizer}<span>{frame.note}</span></span> : frame.note;
  return <DemoFrame className={offline ? 'ct-demo ct-offline' : 'ct-demo'} title={titles[mode]} tools={tools} expandable note={note} controls={controls}>
    <View frame={frame} l={l} r={r} />
  </DemoFrame>;
}

