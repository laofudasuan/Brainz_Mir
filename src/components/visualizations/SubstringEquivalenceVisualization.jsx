import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import GraphCanvas from '../animation/GraphCanvas.jsx';
import { cartesianTree, equivalenceCases, equivalenceTrace } from './substringEquivalenceModel.js';
import './SubstringEquivalenceVisualization.css';

const nodeStyle = { size: 42, type: 'circle', fill: '#e0f2fe', stroke: '#bae6fd', lineWidth: 1.5, labelFill: '#173849', labelFontSize: 14 };
const edgeStyle = { stroke: '#7dd3fc', lineWidth: 3, directional: false };
const emptyGraph = { nodes: [], edges: [], nodesStyle: nodeStyle, edgesStyle: edgeStyle };
const titles = { reflection: '候选字符分组：把关系翻回已知区域', fallback: '失败跳转：窗口改变，同一距离重新解释', window: '前驱越过窗口，距离怎样变化？', tree: '从单调栈到笛卡尔树', palindrome: '回文约束：成功扩展与失败边界', suffix: '等价后缀：公共前缀只数一次' };
const blend = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

function Tree({ values, count, focus, reduced }) {
  const [controller, setController] = useState(null);
  const scene = useRef({ nodes: new Map(), edges: new Map(), serial: 0 });
  const tree = useMemo(() => cartesianTree(values.slice(0, count)), [values, count]);
  const width = Math.max(400, values.length * 85 + 40), height = values.length * 58 + 45;
  const positions = {}, edges = [];
  const visit = (u, depth) => {
    if (u < 0) return;
    positions[u] = { x: 55 + u * 85, y: 35 + depth * 58 };
    for (const child of [tree.nodes[u].left, tree.nodes[u].right]) if (child >= 0) {
      edges.push({ source: u, target: child }); visit(child, depth + 1);
    }
  };
  visit(tree.root, 0);
  useEffect(() => {
    if (!controller || reduced) return;
    const current = scene.current, wanted = new Set(edges.map(e => `${e.source}-${e.target}`));
    for (const [key, id] of current.edges) if (!wanted.has(key)) { controller.deleteEdge(id); current.edges.delete(key); }
    for (const [key, entry] of current.nodes) if (!positions[key]) { controller.deleteNode(entry.id); current.nodes.delete(key); }
    const colors = [];
    for (const node of tree.nodes) {
      const style = { ...nodeStyle, fill: focus === node.id ? '#fde68a' : '#e0f2fe' };
      if (!current.nodes.has(node.id)) {
        const id = `eq-node-${++current.serial}`; current.nodes.set(node.id, { id, fill: style.fill });
        controller.addNode({ id, ...positions[node.id], label: `${node.id + 1}: ${node.value}`, style });
      } else {
        const entry = current.nodes.get(node.id);
        controller.updateNode({ id: entry.id, ...positions[node.id] });
        if (entry.fill !== style.fill) colors.push({ entry, from: entry.fill, to: style.fill });
      }
    }
    for (const edge of edges) {
      const key = `${edge.source}-${edge.target}`;
      if (!current.edges.has(key)) {
        const id = `eq-edge-${++current.serial}`; current.edges.set(key, id);
        controller.addEdge({ id, source: current.nodes.get(edge.source).id, target: current.nodes.get(edge.target).id, style: edgeStyle });
      }
    }
    let raf, start;
    const tick = now => {
      start ??= now;
      const progress = Math.min(1, (now - start) / 550);
      for (const { entry, from, to } of colors) {
        entry.fill = blend(from, to, progress);
        controller.updateNode({ id: entry.id, style: { fill: entry.fill } });
      }
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    if (colors.length) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [controller, tree, focus, reduced]);
  const description = tree.nodes.length ? `根为位置 ${tree.root + 1}；${edges.map(e => `${e.source + 1} 连到 ${e.target + 1}`).join('；')}` : '当前为空树';
  return <div className="eq-scroll" tabIndex={0} role="region" aria-label="笛卡尔树，可横向滚动"><div style={{ width, height }} role="img" aria-label={description}>
    {!reduced ? <GraphCanvas width={width} height={height} graphData={emptyGraph} onInit={setController} enableDrawing={false} backgroundColor={0xffffff} /> : <svg width={width} height={height}>
      {edges.map(e => <line key={`${e.source}-${e.target}`} x1={positions[e.source].x} y1={positions[e.source].y} x2={positions[e.target].x} y2={positions[e.target].y} stroke="#7dd3fc" strokeWidth="3" />)}
      {tree.nodes.map(n => <g key={n.id} transform={`translate(${positions[n.id].x},${positions[n.id].y})`}><circle r="21" fill={focus === n.id ? '#fde68a' : '#e0f2fe'} /><text textAnchor="middle" dominantBaseline="central">{n.id + 1}: {n.value}</text></g>)}
    </svg>}
  </div><p className="eq-caption">{description}。节点文字为“位置: 数值”。</p></div>;
}

function CharacterPicture({ example, frame, raw, mode, duration }) {
  const { text } = example, width = Math.max(400, text.length * 62 + 40), x = i => 48 + i * 62;
  let l = -1, r = -1;
  if (mode === 'window') { l = example.left; r = example.right; }
  else { l = example.center - frame.radius + (example.even ? 0 : 1); r = example.center + frame.radius - 1; }
  return <div className="eq-scroll" tabIndex={0} role="region" aria-label="字符与对应关系，可横向滚动"><svg width={width} height={mode === 'window' ? 230 : 180} role="img" aria-label={mode === 'window' ? `窗口 ${l + 1} 至 ${r + 1}；已写入 ${frame.output.join(', ') || '空'}` : `当前回文半径 ${frame.radius}`}>
    {l <= r && <motion.rect initial={false} animate={{ x: x(l) - 26, width: (r - l) * 62 + 52 }} y="48" height="55" rx="12" fill={mode === 'window' ? '#ecfdf5' : '#f3e8ff'} stroke={mode === 'window' ? '#6ee7b7' : '#c4b5fd'} transition={{ duration }} />}
    {Array.from(text, (char, i) => <g key={i} transform={`translate(${x(i)},0)`}>
      <text y="32" textAnchor="middle" className="eq-index">{i + 1}</text>
      <motion.rect x="-21" y="55" width="42" height="40" rx="8" initial={false} animate={{ fill: frame.focus === i || frame.pair?.includes(i) ? frame.failed ? '#ffe4e6' : '#fef3c7' : '#ffffff' }} transition={{ duration }} />
      <text y="81" textAnchor="middle" className="eq-letter">{char}</text>
      {mode === 'window' && <><text y="153" textAnchor="middle" className="eq-index">{raw[i]}</text>{i >= example.left && i <= example.right && <motion.text key={`${i}-${frame.output[i - example.left]}`} y="208" textAnchor="middle" className="eq-value" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration }}>{frame.output[i - example.left] ?? '·'}</motion.text>}</>}
    </g>)}
    {mode === 'window' && frame.pre >= 0 && <motion.path key={`${frame.focus}-${frame.pre}`} d={`M${x(frame.pre)},109 Q${(x(frame.pre) + x(frame.focus)) / 2},170 ${x(frame.focus)},109`} fill="none" stroke={frame.pre < example.left ? '#f43f5e' : '#8b5cf6'} strokeWidth="3" strokeDasharray={frame.pre < example.left ? '5 4' : undefined} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration }} />}
    {mode === 'palindrome' && frame.pair && <motion.path key={frame.pair.join('-')} d={`M${x(frame.pair[0])},112 L${x(frame.pair[1])},112`} stroke={frame.failed ? '#f43f5e' : '#8b5cf6'} strokeWidth="3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration }} />}
    {mode === 'window' ? <><text x="15" y="176" className="eq-index">↑ 全串距离</text><text x="15" y="227" className="eq-index">↑ 窗口编码（· 表示尚未处理）</text></> : <text x="20" y="155" className="eq-index">紫框：已经验证的回文；黄格：正在比较；粉色 + ≠：失败</text>}
  </svg></div>;
}

function MatchingPicture({ example, trace, frame, duration }) {
  const gap = 58, x = i => 66 + i * gap, width = (example.text.length + example.pattern.length) * gap + 80;
  const end = example.text.length - 1;
  return <div className="eq-scroll" tabIndex={0} role="region" aria-label="主串与模式对齐，可横向滚动"><svg width={width} height="245" role="img" aria-label={`模式从主串位置 ${frame.start + 1} 对齐，已匹配 ${frame.q} 项`}>
    <text x="10" y="78" className="eq-index">主串</text>
    <text x="10" y="175" className="eq-index">模式</text>
    <motion.rect initial={false} animate={{ x: x(frame.start) - 23, width: (end - frame.start) * gap + 46 }} y="48" height="51" rx="10" fill="#ecfdf5" stroke="#6ee7b7" transition={{ duration }} />
    {Array.from(example.text, (c, i) => <g key={i} transform={`translate(${x(i)},0)`}><text y="30" textAnchor="middle" className="eq-index">{i + 1}</text><rect x="-20" y="55" width="40" height="36" rx="7" fill={i === end ? '#fef3c7' : '#fff'} /><text y="80" textAnchor="middle" className="eq-letter">{c}</text><text y="120" textAnchor="middle" className="eq-index">d={trace.raw[i]}</text></g>)}
    <motion.text key={`${frame.q}-${frame.local}`} x={x(end)} y="138" textAnchor="middle" className="eq-index" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration }}>{frame.local === undefined ? '待解释' : `局部=${frame.local}`}</motion.text>
    <motion.g initial={false} animate={{ x: frame.start * gap }} transition={{ duration }}>{Array.from(example.pattern, (c, i) => <g key={i} transform={`translate(${x(i)},0)`}><rect x="-20" y="150" width="40" height="36" rx="7" fill={i < frame.q ? '#ede9fe' : '#f8fafc'} /><text y="175" textAnchor="middle" className="eq-letter">{c}</text><text y="208" textAnchor="middle" className="eq-index">E={trace.code[i]}</text></g>)}</motion.g>
    <text x="12" y="238" className="eq-index">绿框：当前候选窗口；紫色模式格：已匹配；黄格：这次加入的字符</text>
  </svg></div>;
}

function ReflectionPicture({ example, trace, frame, duration }) {
  const { text, a, b } = example, x = i => 48 + i * 62, width = Math.max(400, text.length * 62 + 40), last = text.length - 1;
  const shown = frame.phase !== 'ready', result = frame.phase === 'result';
  return <div className="eq-scroll" tabIndex={0} role="region" aria-label="回文反射关系，可横向滚动"><svg width={width} height="250" role="img" aria-label={frame.detail}>
    <rect x={x(a + 1) - 25} y="50" width={(last - a - 1) * 62 + 50} height="55" rx="12" fill="#ede9fe" stroke="#c4b5fd" />
    {shown && trace.q > 0 && <motion.rect key="interior" x={x(a + 1) - 22} y="54" width={(trace.q - 1) * 62 + 44} height="47" rx="8" fill="#d1fae5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration }} />}
    {Array.from(text, (c, i) => <g key={i} transform={`translate(${x(i)},0)`}><text y="30" textAnchor="middle" className="eq-index">{i + 1}</text><rect x="-20" y="58" width="40" height="36" rx="7" fill={i === a || i === b ? '#fef3c7' : '#ffffff'} /><text y="82" textAnchor="middle" className="eq-letter">{c}</text>{(i === a || i === b) && <text y="126" textAnchor="middle" className="eq-index">候选 {i === a ? 'a' : 'b'}</text>}</g>)}
    {trace.q > 0 && <line x1={x(b + 1) - 20} x2={x(last) + 20} y1="109" y2="109" stroke="#8b5cf6" strokeWidth="3" />}
    {shown && !(trace.q === 0 && frame.phase === 'inside') && <g>
      <motion.path key={`${frame.phase}-arc`} d={`M${x(frame.source)},140 Q${(x(frame.source) + x(frame.destination)) / 2},205 ${x(frame.destination)},140`} stroke={result ? trace.equal ? '#10b981' : '#f43f5e' : '#8b5cf6'} strokeWidth="3" fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration }} />
      {!result && <motion.circle key={`${frame.phase}-point`} cy="140" r="6" fill="#8b5cf6" initial={{ cx: x(frame.source) }} animate={{ cx: x(frame.destination) }} transition={{ duration }} />}
      {result && <text x={(x(a) + x(trace.reflected)) / 2} y="198" textAnchor="middle" className="eq-value">{trace.equal ? '=' : '≠'}</text>}
    </g>}
    <text x="15" y="225" className="eq-index">紫框：长回文后缀；下划线：短回文后缀；黄格：两个候选位置</text>
    <text x="15" y="245" className="eq-index">{trace.q ? '先翻转内部，再翻转候选字符，最后检查一个更早的区间。' : '空后缀没有字符，不画下划线；反射内部也为空。'}</text>
  </svg></div>;
}

export default function SubstringEquivalenceVisualization({ mode = 'window' }) {
  const [caseIndex, setCaseIndex] = useState(0), [step, setStep] = useState(0), [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotion(), duration = reduced ? 0 : .55;
  const trigger = useRef(null), close = useRef(null);
  const example = equivalenceCases[mode][caseIndex];
  const trace = useMemo(() => equivalenceTrace(mode, example), [mode, example]);
  const frame = trace.frames[Math.min(step, trace.frames.length - 1)];
  useEffect(() => {
    if (!expanded) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; close.current?.focus();
    const keydown = event => {
      if (event.key === 'Escape') setExpanded(false);
      if (event.key === 'Tab') {
        const items = [...close.current.closest('[role="dialog"]').querySelectorAll('button:not(:disabled),select,[tabindex="0"]')];
        const first = items[0], last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener('keydown', keydown); trigger.current?.focus(); };
  }, [expanded]);
  const content = <section className="eq-vis" data-vis="substring-equivalence" data-mode={mode} aria-label={titles[mode]}>
    <header><strong>{titles[mode]}</strong><button type="button" ref={expanded ? close : trigger} onClick={() => setExpanded(!expanded)} aria-label={expanded ? '缩小演示' : '放大演示'} title={expanded ? '缩小（Esc）' : '放大演示'}>{expanded ? '↙' : '⛶'}</button></header>
    <div className="eq-body">
      <label className="eq-case">案例 <select aria-label="选择演示案例" value={caseIndex} onChange={event => { setCaseIndex(Number(event.target.value)); setStep(0); }}>{equivalenceCases[mode].map((c, i) => <option value={i} key={c.label}>{c.label}</option>)}</select></label>
      <p className="eq-caption">切换案例会重新开始；初始状态不自动播放。</p>
      <div className="eq-controls"><button type="button" disabled={step === 0} onClick={() => setStep(s => Math.max(0, s - 1))}>上一步</button><button type="button" disabled={step === trace.frames.length - 1} onClick={() => setStep(s => Math.min(trace.frames.length - 1, s + 1))}>下一步</button><button type="button" onClick={() => setStep(0)}>重置</button><span>步骤 {step} / {trace.frames.length - 1}</span></div>
      <div className="eq-explanation" aria-live="polite"><strong>{frame.title}</strong><p>{frame.detail}</p></div>
      {mode === 'reflection' ? <ReflectionPicture example={example} trace={trace} frame={frame} duration={duration} /> : mode === 'fallback' ? <MatchingPicture example={example} trace={trace} frame={frame} duration={duration} /> : mode === 'tree' ? <>
        <div className="eq-token-row">{example.values.map((v, i) => <span key={i} className={frame.focus === i ? 'eq-current' : ''}><small>位置 {i + 1}</small><b>{v}</b><small>D = {i < frame.count ? trace.code[i] : '·'}</small></span>)}</div>
        <p>当前栈（从底到顶，存位置）：{frame.stack.map(i => i + 1).join(' → ') || '空'}</p>
        <Tree key={`${caseIndex}-${expanded}-${reduced}`} values={example.values} count={frame.count} focus={frame.focus} reduced={reduced} />
      </> : mode === 'suffix' ? <div className="eq-scroll" tabIndex={0} role="region" aria-label="等价后缀统计表，可横向滚动"><table><thead><tr><th>起点／后缀</th><th>独立编码</th><th>公共前缀</th><th>新增</th></tr></thead><tbody>{trace.rows.map((row, i) => <tr key={row.start} className={i === frame.focus ? 'eq-current' : ''}><td>{row.start + 1} / {row.text}</td><td className="eq-code">{row.code.map((d, j) => <span key={j} className={(i < frame.count || i === frame.focus) && j < row.shared ? 'eq-shared' : i < frame.count ? 'eq-new' : ''}>{d}</span>)}</td><td>{i < frame.count || i === frame.focus ? row.shared : '·'}</td><td>{i < frame.count ? row.added : '·'}</td></tr>)}</tbody></table><p>紫色 + 下划线：已计数的公共前缀；绿色：本行新增。</p><motion.p className="eq-total" key={`${caseIndex}-${frame.total}`} initial={{ opacity: .5, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration }}>{frame.phase === 'add' ? `${frame.previous} + ${frame.added} → ` : '累计 '}<b>{frame.total}</b> 类</motion.p></div> : <CharacterPicture example={example} frame={frame} raw={trace.raw} mode={mode} duration={duration} />}
    </div>
  </section>;
  return expanded ? <><button type="button" ref={trigger} className="eq-return" onClick={() => setExpanded(false)}>演示已放大 · 返回正文</button>{createPortal(<div className="eq-modal" role="dialog" aria-modal="true" aria-label={titles[mode]}>{content}</div>, document.body)}</> : content;
}
