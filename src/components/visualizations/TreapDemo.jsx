import React, { useEffect, useMemo, useRef, useState } from 'react';
import DemoFrame, { DemoSelect, DemoSteps } from '../courseware/DemoFrame.jsx';
import GraphCanvas from '../animation/GraphCanvas.jsx';
import { interpolateVisual } from './mouseHoleMotion.js';
import { batchCallLevels, batchCostLayers, batchPointHistory, cuts, intervals, lessonFrames, neighbourFrames, neighbourOps, original, sequence } from './treapLesson.js';
import { versionGraph } from './treapVersionGraph.js';
import './TreapDemo.css';

const titles = { split: '分出前 k 项', merge: '把两组接回一棵树', reverse: '分两次，翻一段，再接回', versions: '同一个位置，两个版本', batch: '用小树的中点分开大树' };
const nodeStyle = { type: 'circle', size: 48, fill: '#def1ff', stroke: '#8cbace', labelFill: '#19384e', lineWidth: 1 };
const edgeStyle = { directional: false, lineWidth: 2, stroke: '#76a4bf', color: '#76a4bf' };

// A detached segment keeps its root at the depth it had in the original example.
const originalDepth = new Map();
function recordDepth(node, depth) {
  if (!node) return;
  originalDepth.set(node.value, depth);
  recordDepth(node.left, depth + 1);
  recordDepth(node.right, depth + 1);
}
recordDepth(original, 0);

function diagram(frame, width, anchors) {
  const nodes = [], edges = [];
  let index = 0;
  const gap = frame.reversal || frame.batch ? 0 : .65;
  const size = frame.batch ? Math.max(24, Math.min(nodeStyle.size, (width - 8) / 8)) : nodeStyle.size;
  const margin = frame.batch ? size / 2 + 3 : frame.reversal ? 43 : 27;
  const total = frame.trees.reduce((sum, root) => sum + root.size, 0) + gap * (frame.trees.length - 1);
  function walk(node, depth) {
    if (!node) return;
    walk(node.left, depth + 1);
    const mark = node.rev ? '↺' : '';
    const id = String(node.value);
    const position = anchors?.get(id) ?? { x: margin + index * (width - 2 * margin) / Math.max(1, total - 1), y: 30 + depth * 65 };
    index++;
    const fill = frame.cue?.members?.includes(node.value) ? '#a7e8cd' : frame.focus.includes(node.value)
      ? '#ffe29a' : node.rev ? '#dfd4ff' : nodeStyle.fill;
    nodes.push({ id, ...position, label: node.value + mark + '\np' + node.priority, style: { ...nodeStyle, size, fill } });
    for (const child of [node.left, node.right].filter(Boolean)) {
      const caption = frame.reversal?.labels[node.value + '/' + child.value];
      const stroke = caption === '断开' ? '#af5219' : caption?.startsWith('仍') ? '#725198' : '#157658';
      edges.push({ id: node.value + '-' + child.value, source: String(node.value), target: String(child.value), caption,
        style: caption ? { ...edgeStyle, lineWidth: 3, stroke, color: stroke } : edgeStyle });
    }
    walk(node.right, depth + 1);
  }
  for (const root of frame.trees) { walk(root, frame.reversal ? originalDepth.get(root.value) : 0); index += gap; }
  return { nodes, edges };
}

function TreeSurface({ graph, graphs, width, height, reduced }) {
  // Retain graph IDs across back/next. A disappearing edge can be recalled mid-fade.
  const pool = useMemo(() => {
    const nodes = new Map(), edges = new Map();
    for (const snapshot of graphs) {
      snapshot.nodes.forEach(n => nodes.set(n.id, n));
      snapshot.edges.forEach(e => edges.set(e.id, e));
    }
    return { nodes: [...nodes.values()], edges: [...edges.values()] };
  }, [graphs]);
  const drawing = useMemo(() => ({
    nodes: pool.nodes.map(n => graph.nodes.find(v => v.id === n.id) ?? (graph.pointers
      ? { ...n, label: ' ', style: { ...n.style, size: .01, fill: '#ffffff', lineWidth: 0 } } : { ...n, x: width + 60 })),
    edges: pool.edges.map(e => graph.edges.find(v => v.id === e.id) ?? { ...e, style: { ...edgeStyle, lineWidth: 0 } })
  }), [pool, graph, width]);
  const initial = useRef(drawing), painted = useRef(drawing);
  const [controller, setController] = useState(null);
  useEffect(() => {
    if (!controller || reduced) return;
    const old = painted.current;
    drawing.nodes.forEach(({ id, x, y, label }) => controller.updateNode({ id, x, y, label }));
    const start = performance.now();
    let handle;
    function paint(now) {
      const t = Math.min(1, (now - start) / 320);
      const nodes = drawing.nodes.map((n, i) => {
        const fill = interpolateVisual(old.nodes[i].style.fill, n.style.fill, t);
        const previous = old.nodes[i].style;
        const size = interpolateVisual(previous.size, n.style.size, t);
        const lineWidth = interpolateVisual(previous.lineWidth, n.style.lineWidth, t);
        if (previous.fill !== n.style.fill || previous.size !== n.style.size || previous.lineWidth !== n.style.lineWidth) {
          controller.updateNode({ id: n.id, style: { fill, size, lineWidth } });
        }
        return { ...n, style: { ...n.style, fill, size, lineWidth } };
      });
      const edges = drawing.edges.map((e, i) => {
        const lineWidth = interpolateVisual(old.edges[i].style.lineWidth, e.style.lineWidth, t);
        const stroke = interpolateVisual(old.edges[i].style.stroke, e.style.stroke, t);
        if (old.edges[i].style.lineWidth !== e.style.lineWidth || old.edges[i].style.stroke !== e.style.stroke) {
          controller.updateEdge({ id: e.id, style: { lineWidth, stroke, color: stroke } });
        }
        return { ...e, style: { ...e.style, lineWidth, stroke } };
      });
      painted.current = { nodes, edges };
      if (t < 1) handle = requestAnimationFrame(paint);
    }
    paint(start);
    return () => cancelAnimationFrame(handle);
  }, [controller, drawing, reduced]);
  if (reduced) {
    const byId = new Map(graph.nodes.map(n => [n.id, n]));
    return <svg width={width} height={height} aria-hidden="true">
      {graph.edges.map(e => { const a = byId.get(e.source), b = byId.get(e.target);
        return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={e.style.stroke} strokeWidth={e.style.lineWidth} />; })}
      {graph.nodes.map(n => <g key={n.id} transform={'translate(' + n.x + ',' + n.y + ')'}>
        {n.style.type === 'square' ? <rect x="-21" y="-21" width="42" height="42" fill={n.style.fill} stroke={n.style.stroke} />
          : <circle r={n.style.size / 2} fill={n.style.fill} stroke={n.style.stroke} />}
        <text textAnchor="middle" fill={nodeStyle.labelFill}>
          {n.label.split('\n').map((line, i) => <tspan key={i} x="0" y={i ? 12 : -3}>{line}</tspan>)}
        </text></g>)}
    </svg>;
  }
  return <GraphCanvas graphData={initial.current} width={width} height={height} onInit={setController}
    enableDrawing={false} backgroundColor={0xffffff} />;
}



function RecursionPath({ graph, cue, width, height }) {
  const id = React.useId().replace(/:/g, '');
  if (!cue) return null;
  const waiting = cue.waiting ?? [];
  const slot = cue.slot ?? (cue.phase === 'base' ? waiting.at(-1) : null);
  const nodes = new Map(graph.nodes.map(n => [Number(n.id), n]));
  function path(parentSlot, childId, returning) {
    const parent = nodes.get(parentSlot.parent);
    const child = nodes.get(childId);
    const target = child ?? { x: parent.x + (parentSlot.side === 'left' ? -28 : 28), y: parent.y + 53 };
    const dx = target.x - parent.x, dy = target.y - parent.y, length = Math.hypot(dx, dy);
    const point = (p, dist) => ({ x: p.x + dx * dist / length, y: p.y + dy * dist / length });
    const a = point(parent, 25), b = point(target, child ? -25 : -10);
    return { target, a, b, d: returning ? 'M' + b.x + ' ' + b.y + ' L' + a.x + ' ' + a.y
      : 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y };
  }
  const returning = cue.phase === 'receive' || cue.phase === 'attach';
  const target = slot && (returning ? cue.returned : slot.child);
  const line = slot && path(slot, target, returning);
  const color = returning ? '#137650' : '#265e9e';
  const direction = slot?.side === 'left' ? '左' : '右';
  const label = returning ? (cue.phase === 'attach' ? '已接' : '接') + direction : '进' + direction;
  return <svg className="tr-route" width={width} height={height} aria-hidden="true">
    <defs><marker id={id} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0 0 L7 3 L0 6 Z" fill={color} /></marker></defs>
    {waiting.filter(s => s.child != null && s !== slot).map(s =>
      <path key={s.parent} d={path(s, s.child, false).d} className="tr-waiting" />)}
    {line && <g key={[cue.phase, slot.parent, target].join('-')} data-phase={cue.phase} data-parent={slot.parent}
      data-side={slot.side} data-child={target ?? 'empty'}>
      {target == null && <text className="tr-null" x={line.target.x} y={line.target.y + 5} textAnchor="middle">∅</text>}
      <path className="tr-direction" d={line.d} stroke={color} pathLength="1" markerEnd={'url(#' + id + ')'} />
      <text className="tr-route-label" fill={color} textAnchor="middle"
        x={(line.a.x + line.b.x) / 2 + (slot.side === 'left' ? -12 : 12)}
        y={(line.a.y + line.b.y) / 2 - 6}>{cue.phase === 'base' ? '到空' : label}</text>
    </g>}
  </svg>;
}

function EdgeLabels({ graph }) {
  const points = new Map(graph.nodes.map(n => [n.id, n]));
  return <div className="tr-edge-labels" aria-hidden="true">
    {graph.pointers && <svg className="tr-pointer-tips" aria-hidden="true">{graph.edges.map(e => {
      const a = points.get(e.source), b = points.get(e.target);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const radius = b.style.size / 2 + 1;
      const x = b.x - radius * Math.cos(angle), y = b.y - radius * Math.sin(angle);
      return <path key={e.id} d="M0 0 L-7 -3.5 L-7 3.5 Z" fill={e.style.stroke}
        transform={'translate(' + x + ',' + y + ') rotate(' + angle * 180 / Math.PI + ')'} />;
    })}</svg>}
    {graph.edges.map(e => {
    const a = points.get(e.source), b = points.get(e.target);
    return <span key={e.id} data-edge={e.id} style={{ color: e.labelColor ?? e.style.stroke,
      transform: 'translate(' + (a.x + b.x) / 2 + 'px,' + (a.y + b.y) / 2 + 'px)' }}>
      {e.caption && <b>{e.caption}</b>}
    </span>;
  })}</div>;
}

function Forest({ frames, frame, recursive }) {
  const host = useRef(null);
  const [width, setWidth] = useState(0);
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const obs = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    obs.observe(host.current);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(media.matches);
    media.addEventListener('change', change);
    return () => { obs.disconnect(); media.removeEventListener('change', change); };
  }, []);
  const graphs = useMemo(() => {
    if (frames[0].versions) return frames.map(f => versionGraph(f.versions, width, nodeStyle, edgeStyle));
    if (!recursive) return frames.map(f => diagram(f, width));
    const template = diagram({ trees: [original], focus: [] }, width - 32);
    const anchors = new Map(template.nodes.map(n => [n.id, { x: n.x + 16, y: n.y }]));
    return frames.map(f => diagram(f, width, anchors));
  }, [frames, width, recursive]);
  const height = Math.max(...graphs.flatMap(g => g.nodes.map(n => n.y))) + (recursive ? 68 : 30);
  const graph = graphs[frames.indexOf(frame)];
  const describe = root => root ? root.value + '（左 ' + describe(root.left) + '，右 ' + describe(root.right) + '）' : '空';
  return <div ref={host} className="tr-forest" role="img" aria-label={graph.description ?? frame.trees.map(describe).join('；')} style={{ minHeight: height }}>
    {width > 0 && <TreeSurface key={width + '-' + reduced} graph={graph} graphs={graphs} width={width} height={height} reduced={reduced} />}
    {width > 0 && recursive && <RecursionPath graph={graph} cue={frame.cue} width={width} height={height} />}
    {width > 0 && (frame.reversal || frame.versions) && <EdgeLabels graph={graph} />}
  </div>;
}

const input = sequence(original);
function ReverseReadout({ frame }) {
  const { l, r, phase, cutsShown, joins, output } = frame.reversal;
  const reading = phase === 'read' || phase === 'read-push' || phase === 'check';
  const current = reading ? output : frame.trees.flatMap(sequence);
  return <div className="tr-reverse-rows">
    <small>原序列</small>{input.map((v, i) => <span key={'in' + v} data-middle={i + 1 >= l && i + 1 <= r}
      data-cut-left={cutsShown >= 1 && i + 1 === l} data-cut-right={cutsShown === 2 && i + 1 === r}>{v}</span>)}
    <small>{reading ? '中序输出' : '按标记读'}</small>{input.map((_, i) => <span key={i}
      data-current={reading && i === output.length - 1} data-middle={!reading && i + 1 >= l && i + 1 <= r}
      data-cut-left={!reading && joins === 0 && cutsShown >= 1 && i + 1 === l && !(phase === 'cut-preview' && cutsShown === 1)}
      data-cut-right={!reading && joins < 2 && cutsShown === 2 && i + 1 === r && phase !== 'cut-preview'}>{current[i] ?? '·'}</span>)}
  </div>;
}

function VersionReadout({ versions }) {
  return <div className="tr-version-output">{['v0', 'v1'].map(v =>
    <div key={v} aria-label={v + ' 中序输出'} data-version={v}>
      <small>{v} 中序</small>{Array.from({ length: original.size + 1 }, (_, i) =>
        <span key={i} data-current={versions.reading === v && versions.output[v].length === i + 1}>
          {versions.output[v][i] ?? '·'}
        </span>)}
    </div>)}</div>;
}

export default function TreapDemo({ mode }) {
  const [choice, setChoice] = useState(0), [step, setStep] = useState(0);
  const frames = useMemo(() => lessonFrames(mode, choice), [mode, choice]);
  const frame = frames[step];
  const options = mode === 'reverse' ? intervals.map(([l, r]) => '[' + l + ', ' + r + ']') : cuts.map(k => '前 ' + k + ' 项');
  const note = <span className="tr-note">
    <span className="tr-note-sizer" aria-hidden="true">{frames.map((f, i) => <span key={i}>{f.note}</span>)}</span>
    <span>{frame.note}</span>
  </span>;
  return <DemoFrame title={titles[mode]} expandable className={mode === 'reverse' || mode === 'versions' ? 'tr-stepped' : ''}
    tools={(mode === 'split' || mode === 'merge' || mode === 'reverse') && <DemoSelect label={mode === 'reverse' ? '翻转区间' : '切分位置'} value={choice}
      onChange={e => { setChoice(Number(e.target.value)); setStep(0); }}>
      {options.map((label, i) => <option key={label} value={i}>{label}</option>)}</DemoSelect>}
    note={note}
    controls={<DemoSteps step={step} count={frames.length} nextLabel={frames[step + 1]?.reversal?.action ?? frames[step + 1]?.versions?.action}
      onBack={() => setStep(s => Math.max(0, s - 1))}
      onNext={() => setStep(s => Math.min(frames.length - 1, s + 1))} onReset={() => setStep(0)} />}>
    <Forest key={choice} frames={frames} frame={frame} recursive={mode === 'split' || mode === 'merge'} />
    {frame.batch ? <div className="tr-batch-order" aria-label="各组中序">
      {frame.trees.flatMap(root => sequence(root).map((v, i) =>
        <span key={v} data-start={i === 0} data-current={frame.focus.includes(v)}>{v}</span>))}
    </div> : frame.versions ? <VersionReadout versions={frame.versions} /> : frame.reversal ? <ReverseReadout frame={frame} /> : frame.cue?.pair ? <div className="tr-sequence">
      <small>{frame.cue.phase === 'groups' ? '切分结果' : frame.cue.phase === 'receive' ? '孩子返回' : '本层返回'}</small>
      {frame.cue.pair.map((root, i) => <span key={i} data-take={frame.cue.phase === 'receive' &&
        (frame.cue.slot.side === 'right' ? i === 0 : i === 1)}>{i === 0 ? '左' : '右'} · {sequence(root).join(' ') || '空'}</span>)}
    </div> : <div className="tr-sequence"><small>各树中序</small>
      {frame.trees.map(root => <span key={root.value}>{sequence(root).join('　')}</span>)}
    </div>}
  </DemoFrame>;
}

const binaryExample = [0, 0, 1, 0, 0, 1, 1];
function BatchCallGrid({ calls, root, depth, visible = true, terms }) {
  return <div className="tr-call-grid" data-visible={visible} aria-hidden={!visible}
    style={{ gridTemplateColumns: 'repeat(' + root.keys.length + ', minmax(0, 1fr))' }}>
    {calls.map((call, i) => <div key={call.keys[0]} className="tr-call-group" data-base={call.pivot === null}
      style={{ gridColumn: (root.keys.indexOf(call.keys[0]) + 1) + ' / span ' + call.keys.length }}>
      <div className="tr-call-keys">{call.keys.map(key =>
        <b key={key} data-pivot={key === call.pivot}>{key}{depth === 0 &&
          <small className="tr-key-source">{call.smallKeys.includes(key) ? 'A' : 'B'}</small>}</b>)}</div>
      <small>{terms ? terms[i] : call.keys.length + ' 键'}</small>
    </div>)}
  </div>;
}

export function TreapBatchLevels() {
  const levels = useMemo(batchCallLevels, []);
  const [step, setStep] = useState(0);
  const root = levels[0][0];
  const notes = [
    '黄色下划线标出中点 ' + root.pivot + '。沿它切开后，下一行的两个调用各分到哪些键？中点会落在哪一组？',
    '沿同一列往下看，每个键最多落入一组。' + root.pivot + ' 留在父调用，等左右两边返回。再按各组的中点切一次。',
    '这四处的小树序列都已用完，各自直接返回手里的大树片段。每处只返回一个根指针，花常数时间。'
  ];
  const actions = ['分到下一层', '查看直接返回'];
  return <DemoFrame title="同一批键，每层分给哪些调用？" expandable className="tr-stepped"
    note={<span className="tr-note"><span className="tr-note-sizer" aria-hidden="true">
      {notes.map((note, i) => <span key={i}>{note}</span>)}</span><span>{notes[step]}</span></span>}
    controls={<DemoSteps step={step} count={levels.length} nextLabel={actions[step]}
      onBack={() => setStep(i => Math.max(0, i - 1))}
      onNext={() => setStep(i => Math.min(levels.length - 1, i + 1))} onReset={() => setStep(0)} />}>
    {levels.map((calls, depth) => {
      const visible = depth <= step;
      const sizes = calls.map(call => call.keys.length);
      const sum = sizes.reduce((a, b) => a + b, 0);
      return <div className="tr-call-layer" key={depth}>
        <div className="tr-layer-heading"><strong>第 {depth} 层</strong>
          <small>{!visible ? '待展开' : depth === 0 ? '1 个调用' :
            sizes.join(' + ') + ' = ' + sum + ' 个键'}</small></div>
        <BatchCallGrid calls={calls} root={root} depth={depth} visible={visible} />
      </div>;
    })}
  </DemoFrame>;
}

function BatchProofFrame({ title, tools, step, setStep, actions, notes, children }) {
  return <DemoFrame title={title} tools={tools} expandable className="tr-stepped tr-proof"
    note={<span className="tr-note"><span className="tr-note-sizer" aria-hidden="true">
      {notes.map((note, i) => <span key={i}>{note}</span>)}</span><span>{notes[step]}</span></span>}
    controls={<DemoSteps step={step} count={notes.length} nextLabel={actions[step]}
      onNext={() => setStep(s => Math.min(notes.length - 1, s + 1))}
      onBack={() => setStep(s => Math.max(0, s - 1))} onReset={() => setStep(0)} />}>
    {children}
  </DemoFrame>;
}

export function TreapBatchSum() {
  const [step, setStep] = useState(0);
  const levels = useMemo(batchCallLevels, []);
  const layers = useMemo(() => batchCostLayers(levels), [levels]);
  const notes = [
    '沿用上图的全部调用，累计从 0 开始。先看最下面一行：直接返回一次，常数开销记作 1。',
    '四个片段各返回一个根指针，先把四个 1 合在一起。下一行有两个调用，每个收到几个键？',
    '两组各有 3 个键，各加 log₂(3 + 2)。再向上一层，只剩一个调用，它收到全部七个键。',
    '根调用加 log₂(7 + 2)。从第 1 层到第 0 层，调用从两个减到一个，每项从 log₂5 增到 log₂9，增加还不到 1。'
  ];
  return <BatchProofFrame title="从最深层往上加" step={step} setStep={setStep} notes={notes}
    actions={layers.map(row => '计入第 ' + row.depth + ' 层')}>
    {levels.map((calls, depth) => {
      const order = levels.length - 1 - depth, row = layers[order];
      const counted = order < step;
      return <div className="tr-call-layer tr-cost-layer" key={depth} data-counted={counted}
        data-current={order === step - 1}>
        <div className="tr-layer-heading"><strong>第 {depth} 层</strong>
          <small>{counted ? '已计入　+ ' + row.expression : '待计入'}</small></div>
        <BatchCallGrid calls={calls} root={levels[0][0]} depth={depth} terms={counted ? row.terms : undefined} />
      </div>;
    })}
    <div className="tr-proof-result"><small>累计上界项</small>
      <strong>{step === 0 ? '0' : layers.slice(0, step).map((row, i) =>
        <span className="tr-added" key={row.depth}>{i > 0 && ' + '}{row.expression}</span>)}</strong></div>
  </BatchProofFrame>;
}

export function TreapPointCharge() {
  const [key, setKey] = useState(6), [step, setStep] = useState(0);
  const root = useMemo(() => batchCallLevels()[0][0], []);
  const history = useMemo(() => batchPointHistory(root, key), [root, key]);
  // Preview the next pair before charging it. The final frame cancels the ledger.
  const done = Math.min(history.length, Math.floor((step + 1) / 2));
  const settled = step === 1 || step >= 3;
  const current = history[step < 2 ? 0 : 1];
  const members = settled ? current.after : current.before;
  const final = step === 4;
  const log = n => 'log₂' + n;
  const bound = log(root.keys.length) + ' − ' + log(1);
  const total = done ? history[done - 1].total : 0;
  const allPaid = history.every(event => event.paid);
  const notes = [
    '从单点 ' + key + ' 开始。先让它和同一棵输入树里的其余键合并。比较蓝色与紫色两组的大小，再点「记第一笔」。',
    '点 ' + key + ' 在小树中。这一笔等于合并后的对数减去合并前的对数；下方色带标出了这段增长。',
    '现在正是前图的 A 与 B 合并。先找到点 ' + key + ' 所在的一侧：这次该给它分摊费用吗？',
    history[1].paid ? '点在小树中，再记一笔。看看第一笔的终点和第二笔的起点，哪个对数可以约去？' :
      '点在大树中，这一笔记 0。它所在集合仍有增长，斜线标出这段未收费的增长。',
    allPaid ? '两笔首尾相接，中间的对数抵消。把同样的抵消一直做到大小 n，每个点至多分到 log₂n 的费用（略去共同常数）。' :
      '把未收费的一段也加进去，才得到从 1 到 7 的全部对数增长。因此实际分摊小于这段总增长。'
  ];
  return <BatchProofFrame title="一个点在合并中分到多少费用？" step={step} setStep={setStep}
    actions={['记第一笔', '查看下次合并', '记第二笔', '核对总费用']} notes={notes}
    tools={<DemoSelect label="跟踪点" value={key} onChange={e => { setKey(Number(e.target.value)); setStep(0); }}>
      {[6, 8].map(v => <option key={v} value={v}>{v}</option>)}</DemoSelect>}>
    <div className="tr-point-keys" aria-label={'跟踪点 ' + key}>{root.keys.map(v =>
      <b key={v} data-own={members.includes(v)} data-other={!settled && current.partner.includes(v)}
        data-point={v === key}>{v}</b>)}</div>
    <div className="tr-point-legend"><span>点所在集合 · {members.length} 键</span>
      <span>{settled ? '已合并' : '另一集合 · ' + current.partner.length + ' 键'}</span></div>
    <small>所在集合的对数增长</small>
    <div className="tr-growth" aria-label="所在集合的对数增长">
      {history.map((e, i) => <div className="tr-growth-piece" key={i} style={{ flexGrow: e.growth }}
        data-filled={i < done} data-paid={e.paid}>
        <span>{i < done ? (e.paid ? '已分摊' : '未收费') : '　'}</span>
      </div>)}
    </div>
    <div className="tr-growth-scale"><span>{log(1)}</span>{history.map((e, i) =>
      <span key={i} style={{ left: (100 * Math.log2(e.after.length) / Math.log2(root.keys.length)) + '%' }}>
        {log(e.after.length)}</span>)}</div>
    <div className="tr-ledger">{history.map((e, i) => {
      const cancelStart = final && allPaid && i > 0, cancelEnd = final && allPaid && i < history.length - 1;
      return <div key={i}><small>第 {i + 1} 笔</small>
        <span>{i < done ? e.before.length + ' → ' + e.after.length : '待合并'}</span>
        <strong>{i >= done ? '—' : !e.paid ? '0' : <>
          <span data-cancel={cancelEnd}>{log(e.after.length)}</span> − <span data-cancel={cancelStart}>{log(e.before.length)}</span>
        </>}</strong></div>;
    })}</div>
    <div className="tr-proof-result"><small>累计分摊</small><strong>
      {final ? (allPaid ? bound + ' ≈ ' + total.toFixed(2) : log(history[0].after.length) + ' < ' + bound) :
        total ? '≈ ' + total.toFixed(2) : '0'}
    </strong></div>
  </BatchProofFrame>;
}

export function TreapRuns() {
  const [choice, setChoice] = useState(0), [step, setStep] = useState(0);
  const frames = useMemo(() => neighbourFrames(binaryExample, neighbourOps[choice]), [choice]);
  const frame = frames[step];
  return <DemoFrame title="一次同步运算移动了哪些边界？" expandable
    tools={<DemoSelect label="运算" value={choice} onChange={e => { setChoice(Number(e.target.value)); setStep(0); }}>
      {neighbourOps.map((op, i) => <option key={op.label} value={i}>{op.label}</option>)}</DemoSelect>}
    note={<span className="tr-note">{frames.map((f, i) => <span key={i} aria-hidden={i !== step} style={{ visibility: i === step ? 'visible' : 'hidden' }}>{f.note}</span>)}</span>}
    controls={<DemoSteps step={step} count={frames.length} onNext={() => setStep(s => Math.min(3, s + 1))}
      onBack={() => setStep(s => Math.max(0, s - 1))} onReset={() => setStep(0)} />}>
    {[binaryExample, frame.bits].map((bits, row) => <div className="tr-bits" key={row}>
      <small>{row ? '当前' : '旧值'}</small>{bits.map((bit, i) =>
        <b key={i} data-one={bit === 1} data-change={row === 1 && frame.changed?.[i]}
          data-cut={row === 1 && frame.grouped && i > 0 && bit !== bits[i - 1]}>{bit}</b>)}</div>)}
  </DemoFrame>;
}
