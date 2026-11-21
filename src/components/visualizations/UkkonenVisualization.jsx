import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import SuffixTreeCanvas from './SuffixTreeCanvas.jsx';
import { treeLayout } from './suffixTreeModel.js';
import { activeLocus, activeParts, buildUkkonen, inspectSuffix } from './ukkonenModel.js';
import data from '../../data/graphs/Ukkonen-Cases.json';
import './SuffixTreeVisualization.css';
import './UkkonenVisualization.css';

const events = { grow: '所有叶子延长', focus: '定位候选', compare: '检查新字符', hold: '路径存在，延后', split: '拆边', leaf: '新增叶子', link: '建立后缀链接', root: '根处去首字符', jump: '沿后缀链接跳转', walk: '跨过整条边', 'phase-end': '本轮完成' };
const name = n => n === 'root' ? '根' : n;
function useReduced() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const m = window.matchMedia('(prefers-reduced-motion: reduce)'); const update = () => setReduced(m.matches); m.addEventListener('change', update); return () => m.removeEventListener('change', update); }, []);
  return reduced;
}
function linkPath(a, b) {
  const c = data.linkStyle.curvature, x = (a.x + b.x) / 2 - (b.y - a.y) * c, y = (a.y + b.y) / 2 + (b.x - a.x) * c;
  return `M${a.x},${a.y} C${x},${y} ${x},${y} ${b.x},${b.y}`;
}

function OnlineTree({ frame, layout, reduced, links, mode, probe }) {
  const { tree } = frame, positions = layout.positions, scroll = useRef(null), duration = reduced ? 0 : .65;
  const locus = activeLocus(frame);
  const edgeAt = tree.edges.find(e => e.id === locus.edge);
  const ratio = edgeAt ? locus.offset / (edgeAt.r - edgeAt.l) : 0;
  const cursor = edgeAt ? { x: positions[edgeAt.source].x * (1 - ratio) + positions[edgeAt.target].x * ratio, y: positions[edgeAt.source].y * (1 - ratio) + positions[edgeAt.target].y * ratio } : positions[locus.node];
  const sceneTree = useMemo(() => ({ ...tree, edges: [...tree.edges, ...(links ? tree.links.map(e => ({ ...e, style: data.linkStyle })) : [])] }), [tree, links]);
  const canvasFrame = useMemo(() => ({ focus: probe?.node ?? frame.focus ?? frame.activeNode }), [frame, probe]);
  const probePoints = probe ? [positions.root, ...probe.segments.map(s => ({ x: positions[s.source].x * (1 - s.fraction) + positions[s.target].x * s.fraction, y: positions[s.source].y * (1 - s.fraction) + positions[s.target].y * s.fraction }))] : [];
  useEffect(() => {
    const viewport = scroll.current;
    const target = probePoints.at(-1) ?? positions[frame.focus] ?? cursor ?? positions.root;
    const reveal = () => { if (target.x < viewport.scrollLeft + 40 || target.x > viewport.scrollLeft + viewport.clientWidth - 40) viewport.scrollTo({ left: Math.max(0, target.x - viewport.clientWidth / 2), behavior: reduced ? 'instant' : 'smooth' }); };
    reveal(); const observer = new ResizeObserver(reveal); observer.observe(viewport);
    return () => observer.disconnect();
  }, [frame, positions, reduced, probe]);
  return <div className="st-tree-scroll" ref={scroll} role="region" tabIndex={0} aria-label="Ukkonen 树画布，可横向滚动"><div className="st-tree-surface" style={{ width: layout.width, height: layout.height }}>
    {!reduced && <div className="st-canvas" aria-hidden="true"><SuffixTreeCanvas tree={sceneTree} layout={layout} frame={canvasFrame} /></div>}
    <svg width={layout.width} height={layout.height} role="img" aria-label={`已读入 ${tree.t || '空串'}；${tree.nodes.length} 个节点；${tree.edges.map(e => `${name(e.source)} 经 ${tree.t.slice(e.l, e.r)} 到 ${name(e.target)}`).join('；')}`}>
      <AnimatePresence>{tree.edges.map(e => {
        const a = positions[e.source], b = positions[e.target], d = `M${a.x},${a.y} L${b.x},${b.y}`;
        const selected = !probe && frame.edge === e.id, growing = !probe && frame.phase === 'grow' && e.open;
        const probeIndex = probe?.segments.findIndex(s => s.edge === e.id) ?? -1;
        const color = growing ? data.colors.extend : frame.equal === false ? data.colors.compare : data.colors.active;
        const label = tree.t.slice(e.l, e.r), notation = `[${e.l},${e.open ? 'E' : e.r})`;
        const fraction = layout.labelFractions[e.target] ?? .5;
        const x = a.x * (1 - fraction) + b.x * fraction, y = a.y * (1 - fraction) + b.y * fraction;
        return <motion.g key={e.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration }}>
          {reduced && <path d={d} stroke="#7dd3fc" strokeWidth="3" fill="none" />}
          <motion.path d={d} initial={{ d, pathLength: 0 }} animate={{ d, pathLength: growing ? 1 : selected ? frame.offset === undefined ? 1 : frame.offset / (e.r - e.l) : 0, stroke: color }} transition={{ duration }} strokeWidth="5" fill="none" />
          {probeIndex >= 0 && <motion.path key={`probe-${probe.start}-${probe.replay}`} className="uk-probe-edge" d={d} initial={{ pathLength: 0 }} animate={{ pathLength: probe.segments[probeIndex].fraction }} transition={{ duration: reduced ? 0 : .55, delay: reduced ? 0 : probeIndex * .55, ease: 'linear' }} stroke="#f59e0b" strokeWidth="5" fill="none" />}
          <motion.g initial={false} animate={{ x, y }} transition={{ duration }}>
            <rect x={-Math.max(label.length * 4.2 + 8, 30)} y="-21" width={Math.max(label.length * 8.4 + 16, 60)} height="43" rx="8" fill={growing ? '#ecfdf5' : selected ? '#f5f0ff' : '#fff'} stroke="#dde8f4" />
            <AnimatePresence mode="wait" initial={false}><motion.text key={label} textAnchor="middle" y="-3" className="st-edge-label" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: duration / 3 }}>{label}</motion.text></AnimatePresence>
            <text textAnchor="middle" y="14" fontSize="11" fill={e.open ? '#059669' : '#64748b'}>{notation}</text>
          </motion.g>
        </motion.g>;
      })}</AnimatePresence>
      {links && tree.links.map(e => {
        const d = linkPath(positions[e.source], positions[e.target]), selected = frame.link?.[0] === e.source && frame.link?.[1] === e.target;
        return <g key={e.id}>{reduced && <path d={d} fill="none" stroke="#a78bfa" strokeWidth="2" />}{selected && <motion.path key={`${e.id}-${frame.phase}`} d={d} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reduced ? 0 : .9 }} stroke="#7c3aed" strokeWidth="5" fill="none" />}</g>;
      })}
      <AnimatePresence>{tree.nodes.map(n => {
        const p = positions[n.id], leaf = n.suffix !== undefined, fill = n.id === (frame.focus ?? frame.activeNode) ? '#fde68a' : leaf ? '#e0f2fe' : '#d1fae5';
        return <motion.g key={n.id} initial={{ x: p.x, y: p.y, opacity: 0 }} animate={{ x: p.x, y: p.y, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration }}>
          {reduced && (leaf ? <rect x="-18" y="-18" width="36" height="36" fill={fill} stroke="#a7d8c8" /> : <circle r="18" fill={fill} stroke="#a7d8c8" />)}
          <text textAnchor="middle" dominantBaseline="central" className="st-node-label">{leaf ? n.suffix : name(n.id)}</text>
        </motion.g>;
      })}</AnimatePresence>
      {!probe && mode !== 'growth' && cursor && <motion.circle className="uk-active-cursor" initial={false} animate={{ cx: cursor.x, cy: cursor.y, r: locus.node ? 24 : 7, fill: locus.node ? '#8b5cf600' : '#8b5cf6', stroke: locus.node ? '#8b5cf6' : '#ffffff', strokeWidth: locus.node ? 3 : 2 }} transition={{ duration }} />}
      {probe && <motion.circle key={`probe-dot-${probe.start}-${probe.replay}`} className="uk-probe-cursor" stroke="#f59e0b" strokeWidth="3" initial={{ cx: positions.root.x, cy: positions.root.y, r: 7, fill: '#f59e0b' }} animate={{ cx: reduced ? probePoints.at(-1).x : probePoints.map(p => p.x), cy: reduced ? probePoints.at(-1).y : probePoints.map(p => p.y), r: probe.node ? 24 : 7, fill: probe.node ? '#f59e0b00' : '#f59e0b' }} transition={{ duration: reduced ? 0 : probe.segments.length * .55, ease: 'linear' }} />}
    </svg>
  </div></div>;
}

function WordRow({ label, base = '', tail = '', removeFirst = false, reduced }) {
  return <div className="uk-word-row"><small>{label}</small><div>{[...base, ...tail].map((c, i) => <motion.span key={i} initial={false} animate={{ backgroundColor: removeFirst && i === 0 ? '#ffe4e6' : i < base.length ? '#fef3c7' : '#ede9fe' }} transition={{ duration: reduced ? 0 : .45 }} className={removeFirst && i === 0 ? 'uk-removed' : ''}>{c}</motion.span>)}{!base && !tail && <span>∅</span>}</div></div>;
}

function ProbeResult({ probe, frame, showEarlier }) {
  if (!probe) return null;
  return <div className="uk-probe-result"><strong>检查 {probe.start}: {probe.word}</strong><p>从根读出 {probe.word}，停在{probe.endKind}。{probe.ownLeaf ? '已有自己的叶子，下轮随 E 自动延长。' : '能读出，但没有自己的叶子；下轮仍要检查能否接新字符。'}</p>
    {showEarlier && probe.earlier !== null && <div className="uk-occurrences"><small>同一串的两次出现（可重叠）</small>{[probe.earlier, probe.start].map((start, k) => <div key={k}><small>{k ? '当前后缀' : '更早位置'}</small>{[...frame.tree.t].map((c, i) => <span className={i >= start && i < start + probe.word.length ? 'uk-hit' : ''} key={i}><small>{i}</small>{c}</span>)}</div>)}<p>再去掉首字符，两个位置仍读出同一段更短的串。点击下一个候选，在树上核对。</p></div>}
  </div>;
}

function StepRelation({ frame, advanced, reduced }) {
  const now = activeParts(frame), before = frame.before && activeParts(frame, frame.before);
  const moving = before && ['root', 'jump', 'walk'].includes(frame.phase);
  if (moving) return <div className="uk-relation"><strong>{frame.phase === 'walk' ? '同一位置，换一种记法' : '为下一个候选去掉首字符'}</strong><WordRow label="操作前" {...before} removeFirst={frame.phase !== 'walk'} reduced={reduced} /><WordRow label="操作后" {...now} reduced={reduced} /><p>{frame.phase === 'walk' ? '整串不变；一段紫色片段并入黄色根路径。紫色光点留在原处，金色基点沿边前进。' : '划掉的只有首字符，后面的已知路径继续复用。'}</p></div>;
  if (advanced && frame.phase === 'link') {
    const [from, to] = frame.link.map(id => frame.tree.nodes.find(n => n.id === id).path);
    return <div className="uk-relation"><strong>这条指针连接哪两个节点？</strong><WordRow label="源节点路径" base={from} removeFirst reduced={reduced} /><WordRow label="目标节点路径" base={to} reduced={reduced} /><p>删去首字符后，正好是目标节点的根路径；这一步建指针，还没有沿它移动。</p></div>;
  }
  if (['focus', 'compare', 'split', 'leaf'].includes(frame.phase)) return <div className="uk-relation"><strong>当前候选 {frame.tree.t.slice(frame.start)}</strong><WordRow label="已经读到" base={advanced ? now.base : ''} tail={advanced ? now.tail : now.word} reduced={reduced} /><div className="uk-next-char">再接 <b>{frame.tree.t[frame.pos]}</b>{frame.phase === 'compare' && <span>旧路径下一字符 <b>{frame.tree.t[frame.compareIndex]}</b> {frame.equal ? '＝' : '≠'} <b>{frame.tree.t[frame.pos]}</b></span>}</div></div>;
  return null;
}

export default function UkkonenVisualization({ mode = 'build' }) {
  const growth = mode === 'growth', advanced = mode === 'links';
  const examples = growth ? data.cases.filter(c => ['abcd', 'aaaa'].includes(c.id)).reverse() : advanced ? data.cases : data.cases.filter(c => c.id !== 'abcabxabcd');
  const [caseId, setCaseId] = useState(mode === 'links' ? 'abcabxabcd' : examples[0].id), [step, setStep] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1), [expanded, setExpanded] = useState(false), [showLinks, setShowLinks] = useState(mode === 'links');
  const reduced = useReduced(), section = useRef(null), expandButton = useRef(null), returnFocus = useRef(null);
  const [inspection, setInspection] = useState(null);
  const example = examples.find(c => c.id === caseId);
  const engine = useMemo(() => buildUkkonen(example.text), [example.text]);
  const frames = useMemo(() => growth ? engine.frames.filter(f => ['input', 'read', 'grow', 'phase-end'].includes(f.phase)) : advanced ? engine.frames : engine.frames.filter(f => f.phase !== 'link'), [engine, growth, advanced]);
  const frame = frames[step], finalTree = useMemo(() => engine.snapshot(), [engine]);
  const layout = useMemo(() => {
    const result = treeLayout(finalTree, data.layout), labelFractions = {};
    for (const node of finalTree.nodes) finalTree.edges.filter(e => e.source === node.id).sort((a, b) => result.positions[a.target].x - result.positions[b.target].x).forEach((e, i) => { labelFractions[e.target] = i % 2 ? .68 : .32; });
    return { ...result, labelFractions };
  }, [finalTree]);
  const seek = i => { setPlaying(false); setInspection(null); setStep(Math.max(0, Math.min(frames.length - 1, i))); };
  const canInspect = ['phase-end', 'hold'].includes(frame.phase);
  const probe = useMemo(() => inspection && canInspect && inspection.step === step ? { ...inspectSuffix(frame.tree, inspection.start), replay: inspection.replay } : null, [inspection, canInspect, step, frame]);
  const inspect = start => { setPlaying(false); setInspection(old => ({ start, step, replay: (old?.replay ?? 0) + 1 })); };
  useEffect(() => {
    if (!playing) return;
    if (step === frames.length - 1) { setPlaying(false); return; }
    const timer = setTimeout(() => setStep(s => Math.min(s + 1, frames.length - 1)), 2400 / speed);
    return () => clearTimeout(timer);
  }, [playing, step, frames.length, speed]);
  useEffect(() => {
    if (!expanded) return;
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; expandButton.current?.focus();
    const key = e => {
      if (e.key === 'Escape') setExpanded(false);
      if (e.key === 'Tab') {
        const list = [...section.current.querySelectorAll('button:not(:disabled), select, input, [tabindex="0"]')], first = list[0], last = list.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', key); returnFocus.current?.focus(); };
  }, [expanded]);
  const pending = Array.from({ length: frame.remainder }, (_, i) => frame.end - frame.remainder + i);
  const active = frame.tree.nodes.find(n => n.id === frame.activeNode);
  const pendingText = frame.activeLength ? frame.tree.t.slice(frame.activeEdge, frame.activeEdge + frame.activeLength) : '';
  const known = activeParts(frame).word;
  const simpleDetail = frame.phase === 'root' ? `新叶子已建好，R：${frame.before.remainder} → ${frame.remainder}。下一候选少了首字符，已知部分从 ${activeParts(frame, frame.before).word || '空串'} 变为 ${known || '空串'}。` : frame.phase === 'hold' ? `光点继续读入 ${frame.tree.t[frame.pos]}，当前候选已经能读出。R 保留 ${frame.remainder}；点候选清单，检查更短后缀为什么也不用改树。` : frame.detail;
  const growthDetail = frame.phase === 'grow' ? `只把 E 从 ${frame.end - 1} 改为 ${frame.end}，所有绿色叶子边都多出 ${frame.tree.t.at(-1)}；内部边不变。本轮还没结束，下一步补上尚缺的分支。` : frame.phase === 'phase-end' ? `已读入 ${frame.tree.t}。每个后缀都可以读出；没有独立叶子的后缀暂时停在旧路径上。下一节追踪怎样处理它们。` : frame.detail;
  const card = <section ref={section} className={`st-vis uk-vis${expanded ? ' uk-expanded' : ''}`} data-vis="ukkonen" aria-label={`Ukkonen 演示：${mode}`}>
    <header><div><small>{growth ? '01 / 共享右端点' : mode === 'links' ? '03 / 后缀链接与跨边' : '02 / 延后与拆边'}</small><strong>{growth ? '一个 E，让所有叶子一起延长' : mode === 'links' ? '换一个后缀，怎样复用已经走过的路？' : '当前后缀 → 检查 → 分叉或延后 → 下一个后缀'}</strong></div><button ref={expanded ? expandButton : returnFocus} onClick={() => setExpanded(v => !v)} title={expanded ? '缩小（Esc）' : '放大演示'} aria-label={expanded ? '缩小 Ukkonen 演示' : '放大 Ukkonen 演示'}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={expanded ? 'M3 9h6V3m12 12h-6v6M3 3l6 6m12 12-6-6' : 'M8 3H3v5m13 13h5v-5M3 3l7 7m11 11-7-7'} /></svg></button></header>
    <div className="st-body">
      <div className="st-tabs">{examples.map(c => <button key={c.id} aria-pressed={c.id === caseId} onClick={() => { setCaseId(c.id); seek(0); }}>{c.title}</button>)}</div>
      <p className="st-purpose">{example.purpose}</p>
      <div className="st-input"><span>追加顺序</span>{[...example.text, '$'].map((c, i) => <span className={`st-char${i === frame.pos ? ' st-char-focus' : ''}${i >= frame.end ? ' uk-unread' : ''}${advanced && i >= frame.activeEdge && i < frame.activeEdge + frame.activeLength ? ' uk-known-char' : ''}`} key={i}><small>{i}</small><b>{c}</b></span>)}</div>
      <div className="st-controls"><button disabled={!step} onClick={() => seek(step - 1)}>← 上一步</button><button className="st-primary" disabled={step === frames.length - 1} onClick={() => seek(step + 1)}>下一步 →</button><button disabled={step === frames.length - 1} onClick={() => setPlaying(v => !v)}>{playing ? '暂停' : '播放'}</button><button onClick={() => seek(0)}>重置</button><label>速度 <select aria-label="Ukkonen 演示速度" value={speed} onChange={e => setSpeed(Number(e.target.value))}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></label><span>步骤 {step} / {frames.length - 1}</span></div>
      {!growth && <details className="uk-bookmarks"><summary>已熟悉前面步骤？定位到关键操作</summary><div className="st-tabs">{(advanced ? ['hold', 'split', 'link', 'jump', 'walk'] : ['hold', 'split']).map(phase => { const index = frames.findIndex(f => f.phase === phase); return <button key={phase} disabled={index < 0} onClick={() => seek(index)}>首次{events[phase]}</button>; })}<select aria-label="定位到某一轮开始" value={frames.findIndex(f => f.phase === 'read' && f.pos === frame.pos)} onChange={e => seek(Number(e.target.value))}><option value="-1">选择某一轮开始</option>{frames.map((f, i) => f.phase === 'read' && <option key={i} value={i}>第 {f.pos + 1} 轮：追加 {example.text[f.pos] ?? '$'}</option>)}</select></div><p>跳转直接展示此前各轮按顺序执行后的状态；可用“上一步”追溯来源。</p></details>}
      <div className="uk-state-bar"><span>已读入 <b>{frame.tree.t || '∅'}</b></span><span>公共右端点 <b>E = {frame.end}</b></span>{!growth && <><span>候选数 <b>R = {frame.remainder}</b></span><span>本步 <b>{events[frame.phase] ?? (frame.phase === 'read' ? '读新字符' : '准备')}</b></span></>}</div>
      <div className="st-graph-options"><span>蓝线：字符边；方形：叶子（标起点）；圆形：内部节点{!growth && '；紫点：活动位置'}</span>{advanced && <label><input type="checkbox" checked={showLinks} onChange={e => setShowLinks(e.target.checked)} /> 紫色箭头：后缀链接</label>}</div>
      <div className="st-stage uk-stage">
        <OnlineTree key={caseId} frame={frame} layout={layout} reduced={reduced} links={advanced && showLinks} mode={mode} probe={probe} />
        <aside className="st-story" aria-live="polite"><div className="st-explanation"><strong>{frame.title}</strong><p>{growth ? growthDetail : advanced ? frame.detail : simpleDetail}</p></div>
          {!growth && <StepRelation frame={frame} advanced={advanced} reduced={reduced} />}
          {advanced && <div className="st-ledger uk-active"><strong>活动位置 (v, a, L)</strong>{!['root', 'jump', 'walk', 'focus', 'compare', 'split', 'leaf'].includes(frame.phase) && <WordRow label="黄色根路径 + 紫色已知片段" base={active?.path} tail={pendingText} reduced={reduced} />}<div className="uk-tuple"><span>基点 v <b>{name(frame.activeNode)}</b>（{active?.path || '∅'}）</span><span>片段起点 a <b>{frame.activeLength ? frame.activeEdge : '—'}</b></span><span>片段长度 L <b>{frame.activeLength}</b></span></div>{frame.pendingLink && <p>待补链接：{frame.pendingLink}（目标未确定）</p>}</div>}
          {!growth && !advanced && !['focus', 'compare', 'split', 'leaf', 'root'].includes(frame.phase) && <div className="uk-relation"><WordRow label="紫色光点已读到" tail={known} reduced={reduced} /></div>}
          <div className="uk-pending"><strong>{growth ? '本轮目标：让这些后缀都能读出' : `候选起点（R = ${frame.remainder}）`}</strong><div className="st-suffixes">{(growth ? [...frame.tree.t].map((_, i) => i) : pending).map(i => canInspect ? <button aria-pressed={probe?.start === i} aria-label={`检查后缀 ${i}: ${frame.tree.t.slice(i)}`} onClick={() => inspect(i)} key={i}>{i}: {frame.tree.t.slice(i)}</button> : <span className={!growth && i === pending[0] ? 'st-current-suffix' : ''} key={i}>{i}: {frame.tree.t.slice(i)}</span>)}{!(growth ? frame.end : pending.length) && <span>无</span>}</div><p>{canInspect && (growth ? frame.end : pending.length) ? '点击一个后缀：橙色光点从根读到终点，只检查路径，不推进构造。' : growth ? '本轮完成后可点击后缀，核对它是否有自己的叶子。' : pending.length ? `起点从 E − R = ${frame.end} − ${frame.remainder} = ${frame.end - frame.remainder} 开始，按从长到短处理。` : '当前没有候选需要继续检查。'}</p>{probe && <><ProbeResult probe={probe} frame={frame} showEarlier={!growth} /><button onClick={() => setInspection(null)}>结束路径检查</button></>}</div>
        </aside>
      </div>
      {advanced && <details className="uk-cost"><summary>观察操作总次数（不计动画开销）</summary><div className="uk-state-bar">{[['phases','追加字符'],['leaves','新增叶子'],['holds','本轮提前停止'],['walks','跨整条边'],['links','沿后缀链接'],['compares','新字符比较']].map(([key,label]) => <span key={key}>{label} <b>{frame.stats[key]}</b></span>)}</div><div className="uk-budget"><strong>L 的增加量去了哪里？</strong><div className="uk-budget-track" role="img" aria-label={`累计增加 ${frame.stats.holds}，已经减少 ${frame.stats.holds - frame.activeLength}，当前 L 为 ${frame.activeLength}`}><motion.div className="uk-budget-spent" initial={false} animate={{ width: `${100 * (frame.stats.holds - frame.activeLength) / (example.text.length + 1)}%` }} transition={{ duration: reduced ? 0 : .6 }} /><motion.div className="uk-budget-left" initial={false} animate={{ width: `${100 * frame.activeLength / (example.text.length + 1)}%` }} transition={{ duration: reduced ? 0 : .6 }} /></div><p>累计 +1：{frame.stats.holds} 次 ＝ 已减少 {frame.stats.holds - frame.activeLength} ＋ 当前 L：{frame.activeLength}。</p><p>浅蓝：根处去首字符、跨边已经消耗的长度；紫色：还剩的长度。沿后缀链接不改变 L。每次跨边至少消耗 1。</p></div><p>次数来自当前运行，不能替代正文的总次数证明。</p></details>}
      <p className="st-note">[l,E) 的 E 共享，固定 [l,r) 不共享。画面边长不表示字符数；算法只处理已经读入的前缀。动画快照适用于短串，不计入算法复杂度。</p>
    </div>
  </section>;
  return expanded ? createPortal(<div className="st-overlay" role="dialog" aria-modal="true" aria-label="Ukkonen 放大演示">{card}</div>, document.body) : card;
}
