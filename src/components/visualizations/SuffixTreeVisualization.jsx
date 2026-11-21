import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import SuffixTreeCanvas from './SuffixTreeCanvas.jsx';
import data from '../../data/graphs/SuffixTree-Cases.json';
import { buildApplicationTrace, buildCompressionTrace, buildSuffixTree, querySuffixTree, treeLayout } from './suffixTreeModel.js';
import './SuffixTreeVisualization.css';

const titles = { compression: '把不分叉的路径压成一条边', build: '插入后缀：沿边走，在分歧处拆开', query: '模式串在哪里结束？出现位置在哪里？', applications: '让路径、叶子与公式一起变化' };
const tasks = { distinct: '数不同子串', repeat: '找最长重复', lcp: '两条路径的 LCP', sa: '读出后缀数组' };

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(preference.matches);
    update(); preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  return reduced;
}

function TreePicture({ tree, layout, frame, intervals, reduced, query }) {
  const duration = reduced ? 0 : .55, positions = layout.positions;
  const scroll = useRef(null);
  useEffect(() => {
    const viewport = scroll.current;
    if (!viewport) return;
    const edge = tree.edges.find(e => e.id === (frame.reveal?.edge ?? frame.edge));
    const ratio = frame.reveal ? 1 : edge ? (frame.offset ?? (edge.r - edge.l) / 2) / (edge.r - edge.l) : 0;
    const x = frame.phase === 'report' ? positions[frame.focus]?.x : edge ? positions[edge.source].x * (1 - ratio) + positions[edge.target].x * ratio : positions[frame.focus ?? 'root']?.x;
    const reveal = () => {
      if (x !== undefined && (x < viewport.scrollLeft + 45 || x > viewport.scrollLeft + viewport.clientWidth - 45)) {
        viewport.scrollTo({ left: Math.max(0, x - viewport.clientWidth / 2), behavior: reduced ? 'instant' : 'smooth' });
      }
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [tree, frame, positions, reduced]);
  const matches = new Set(frame.occurrences ?? []);
  return <div ref={scroll} className="st-tree-scroll" tabIndex={0} role="region" aria-label="后缀树画布，可横向滚动">
    <div className="st-tree-surface" style={{ width: layout.width, height: layout.height }}>
      {!reduced && <div className="st-canvas" aria-hidden="true"><SuffixTreeCanvas tree={tree} layout={layout} frame={frame} /></div>}
      <svg width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={tree.edges.map(e => `${tree.nodes.find(n => n.id === e.source)?.path || '根'} 经 ${tree.t.slice(e.l, e.r)} 到 ${e.target.startsWith('leaf:') ? `叶子 ${e.target.slice(5)}` : tree.nodes.find(n => n.id === e.target)?.path}`).join('；') || '当前只有根节点'}>
        <AnimatePresence>
          {tree.edges.map(e => {
            const a = positions[e.source], b = positions[e.target], selected = frame.edge === e.id;
            const passed = frame.passed?.includes(e.id), branch = frame.branches?.includes(e.id), failure = ['fail', 'mismatch', 'exclude'].includes(frame.phase);
            const progress = selected && frame.offset !== undefined ? frame.offset / (e.r - e.l) : 1;
            const label = intervals ? `[${e.l},${e.r})` : tree.t.slice(e.l, e.r);
            const color = branch ? '#f59e0b' : selected ? failure ? data.colors.mismatch : data.colors.focus : passed ? query ? data.colors.focus : data.colors.matched : data.edgesStyle.stroke;
            const d = `M${a.x},${a.y} L${b.x},${b.y}`;
            const revealing = frame.reveal?.edge === e.id, collected = frame.collected?.includes(e.id);
            const from = revealing ? frame.reveal.from : selected ? progress : 0;
            const revealStart = { x: a.x + (b.x - a.x) * from, y: a.y + (b.y - a.y) * from };
            const labelX = a.x * .42 + b.x * .58, labelY = a.y * .42 + b.y * .58;
            return <motion.g key={e.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration }}>
              {reduced && <path d={d} stroke={data.edgesStyle.stroke} fill="none" strokeWidth="3" />}
              <motion.path d={d} initial={{ d, pathLength: 0, stroke: color }} animate={{ d, pathLength: selected ? progress : passed || branch ? 1 : 0, stroke: color }} transition={{ duration }} fill="none" strokeWidth="5" strokeLinecap="round" />
              {(revealing || collected) && <motion.path key={`report-${e.id}`} d={`M${revealStart.x},${revealStart.y} L${b.x},${b.y}`} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reduced ? 0 : .8 }} stroke={data.colors.matched} fill="none" strokeWidth="5" />}
              {revealing && <motion.circle key={`walk-${e.id}`} r="5" fill={data.colors.matched} stroke="white" strokeWidth="2" initial={{ cx: revealStart.x, cy: revealStart.y }} animate={{ cx: b.x, cy: b.y }} transition={{ duration: reduced ? 0 : .8 }} />}
              <motion.g initial={false} animate={{ x: labelX, y: labelY }} transition={{ duration }}>
                <motion.rect x={-label.length * 4.4 - 7} y="-13" width={label.length * 8.8 + 14} height="26" rx="7" animate={{ fill: selected ? '#f0e7ff' : '#ffffff', stroke: selected ? '#c4b5fd' : '#deebf5' }} transition={{ duration }} />
                <AnimatePresence mode="wait" initial={false}><motion.text key={label} textAnchor="middle" dominantBaseline="central" className="st-edge-label" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: duration / 3 }}>{label}</motion.text></AnimatePresence>
              </motion.g>
              {selected && frame.offset !== undefined && <motion.circle r="6" fill={failure ? data.colors.mismatch : data.colors.focus} stroke="white" strokeWidth="2" initial={false} animate={{ cx: a.x + (b.x - a.x) * progress, cy: a.y + (b.y - a.y) * progress }} transition={{ duration }} />}
              {frame.transfer?.includes(e.id) && <motion.g key={`transfer-${frame.focus}`} initial={{ x: b.x, y: b.y }} animate={{ x: a.x, y: a.y }} transition={{ duration: reduced ? 0 : 1 }}><circle r="13" fill="#fde68a" /><text textAnchor="middle" dominantBaseline="central" className="st-node-label">{frame.counts[e.target]}</text></motion.g>}
            </motion.g>;
          })}
        </AnimatePresence>
        <AnimatePresence>
          {tree.nodes.map(n => {
            const p = positions[n.id], leaf = n.suffix !== undefined;
            const focused = frame.focus === n.id || matches.has(n.suffix), fill = matches.has(n.suffix) ? '#a7f3d0' : focused ? data.colors.activeNode : leaf ? data.colors.leaf : data.nodesStyle.fill;
            const label = n.id === 'root' ? '根' : leaf ? `${n.suffix}` : `d${n.depth}`;
            // GraphCanvas owns topology and fill animations; SVG supplies accessible labels and a precise character cursor.
            return <motion.g key={n.id} initial={{ x: p.x, y: p.y - 14, opacity: 0, scale: .6 }} animate={{ x: p.x, y: p.y, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .6 }} transition={{ duration }}>
              {reduced && (leaf ? <rect x="-18" y="-18" width="36" height="36" rx="7" fill={fill} stroke="#94c5d9" /> : <circle r="18" fill={fill} stroke="#9bcbbb" />)}
              <text textAnchor="middle" dominantBaseline="central" className="st-node-label">{label}</text>
              {frame.counts?.[n.id] !== undefined && <g className="st-count-badge"><rect x="16" y="-29" width="30" height="20" rx="8" fill="#fef3c7" /><text x="31" y="-15" textAnchor="middle" fontSize="11">{frame.counts[n.id]} 次</text></g>}
            </motion.g>;
          })}
        </AnimatePresence>
      </svg>
    </div>
  </div>;
}

export default function SuffixTreeVisualization({ mode = 'compression', application }) {
  const examples = mode === 'compression' ? data.cases.filter(c => ['aba', 'aaaa', 'abcd'].includes(c.id)) : data.cases;
  const [caseIndex, setCaseIndex] = useState(mode === 'query' || ['repeat', 'lcp'].includes(application) ? 1 : 0), [patternIndex, setPatternIndex] = useState(0);
  const [step, setStep] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1);
  const [intervals, setIntervals] = useState(false), [expanded, setExpanded] = useState(false);
  const [chosenTask, setTask] = useState('distinct'), [pair, setPair] = useState(application === 'lcp' ? [1, 3] : [0, 2]);
  const task = application ?? chosenTask;
  const reduced = useReducedMotion(), closeButton = useRef(null), trigger = useRef(null);
  const example = examples[caseIndex], pattern = example.patterns[patternIndex];
  const built = useMemo(() => mode === 'compression' ? buildCompressionTrace(example.text) : buildSuffixTree(example.text, { trace: mode === 'build' }), [example, mode]);
  const safePair = pair.map(i => Math.min(i, example.text.length - 1));
  const result = useMemo(() => mode === 'query' ? querySuffixTree(built.tree, pattern) : mode === 'applications' ? buildApplicationTrace(built.tree, task, pair.map(i => Math.min(i, example.text.length - 1))) : built, [built, mode, pattern, task, pair, example.text.length]);
  const frames = result.frames, frame = frames[Math.min(step, frames.length - 1)], tree = ['query', 'applications'].includes(mode) ? built.tree : frame.tree;
  const layout = useMemo(() => mode === 'compression' ? treeLayout(built.frames[0].tree, { ...data.layout, levelGap: 76 }, true) : treeLayout(built.tree, data.layout), [built, mode]);
  useEffect(() => {
    if (!playing) return;
    if (step >= frames.length - 1) { setPlaying(false); return; }
    const timer = setTimeout(() => setStep(s => Math.min(s + 1, frames.length - 1)), Math.max(1200, 1800 / speed));
    return () => clearTimeout(timer);
  }, [playing, step, frames.length, speed]);
  useEffect(() => {
    if (!expanded) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const onKey = event => {
      if (event.key === 'Escape') setExpanded(false);
      if (event.key === 'Tab') {
        const dialog = closeButton.current?.closest('[role="dialog"]');
        const focusable = [...(dialog?.querySelectorAll('button:not(:disabled), select, input, [tabindex="0"]') ?? [])];
        const first = focusable[0], last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', onKey); trigger.current?.focus(); };
  }, [expanded]);
  const reset = () => { setStep(0); setPlaying(false); };
  const move = delta => { setPlaying(false); setStep(s => Math.max(0, Math.min(frames.length - 1, s + delta))); };
  const currentEdge = tree.edges.find(e => e.id === frame.edge);
  const textIndices = new Set(frame.pair ?? (frame.textIndex === undefined ? [] : [frame.textIndex]));
  const content = <section className={`st-vis${expanded ? ' st-expanded' : ''}`} data-vis="suffix-tree" data-application={mode === 'applications' ? task : undefined} aria-label={`后缀树演示：${mode}${mode === 'applications' ? `-${task}` : ''}`}>
    <header><div><small>{mode === 'compression' ? '01 / 压缩' : mode === 'build' ? '02 / 构造' : mode === 'query' ? '03 / 查询' : '应用'}</small><strong>{mode === 'applications' ? tasks[task] : titles[mode]}</strong></div><button type="button" ref={expanded ? closeButton : trigger} onClick={() => setExpanded(v => !v)} aria-label={expanded ? '缩小后缀树演示' : '放大后缀树演示'} title={expanded ? '缩小（Esc）' : '放大演示'}><svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" fill="none" strokeWidth="1.8" aria-hidden="true"><path d={expanded ? 'M3 9h6V3m12 12h-6v6M3 3l6 6m12 12-6-6' : 'M8 3H3v5m13 13h5v-5M3 3l7 7m11 11-7-7'} /></svg></button></header>
    <div className="st-body">
      <div className="st-tabs">{examples.map((c, i) => <button key={c.id} type="button" aria-pressed={i === caseIndex} onClick={() => { setCaseIndex(i); setPatternIndex(0); reset(); }}>{['compression', 'build'].includes(mode) ? c.text : c.title}</button>)}</div>
      {mode === 'applications' && !application && <div className="st-tabs st-task-tabs">{Object.entries(tasks).map(([id, label]) => <button key={id} aria-pressed={task === id} onClick={() => { setTask(id); reset(); }}>{label}</button>)}</div>}
      <p className="st-purpose">{mode === 'compression' ? `从已经存好 ${example.text}$ 全部后缀的 Trie 开始。下一步先定位一个中间点，再检查能否压缩；切换案例重新开始。` : mode === 'build' ? `从空树开始，按起点 0 到 ${example.text.length} 插入后缀；切换案例或重置会清空树。` : mode === 'applications' ? `直接展示 ${example.text}$ 已建好的树，只运行“${tasks[task]}”。切换案例或重置会清空本次统计，从头演示。` : `直接展示 ${example.text}$ 已建好的树。选择模式串，先预测能否读完及停在哪里；切换后从根重新查询。`}</p>
      {mode === 'applications' && task === 'lcp' && <div className="st-pair">{safePair.map((value, k) => <label key={k}>后缀 {k + 1} <select aria-label={`后缀 ${k + 1} 起点`} value={value} onChange={e => { setPair(old => old.map((v, i) => i === k ? Number(e.target.value) : v)); reset(); }}>{[...example.text].map((_, i) => <option key={i} value={i}>{i}: {example.text.slice(i)}</option>)}</select></label>)}</div>}
      <div className="st-input"><span>T =</span>{[...built.tree.t].map((c, i) => <span className={`st-char${textIndices.has(i) ? ' st-char-focus' : ''}${i === example.text.length ? ' st-terminal' : ''}`} key={i}><small>{i}</small><b>{c}</b></span>)}</div>
      {mode === 'query' && <div className="st-query-input"><label>模式串 <select aria-label="选择模式串" value={patternIndex} onChange={e => { setPatternIndex(Number(e.target.value)); reset(); }}>{example.patterns.map((p, i) => <option value={i} key={p}>{p}</option>)}</select></label><div className="st-input"><span>P =</span>{[...pattern].map((c, i) => <span key={i} className={`st-char${i < (frame.consumed ?? 0) ? ' st-char-match' : ''}${i === frame.patternIndex && frame.equal === false ? ' st-char-fail' : ''}`}><small>{i}</small><b>{c}</b></span>)}</div></div>}
      <div className="st-controls"><button type="button" onClick={() => move(-1)} disabled={!step}>← 上一步</button><button type="button" className="st-primary" onClick={() => move(1)} disabled={step === frames.length - 1}>下一步 →</button><button type="button" onClick={() => setPlaying(v => !v)} disabled={step === frames.length - 1}>{playing ? '暂停' : '播放'}</button><button type="button" onClick={reset}>重置</button><label>速度 <select aria-label="演示速度" value={speed} onChange={e => setSpeed(Number(e.target.value))}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></label><span>步骤 {step} / {frames.length - 1}</span></div>
      {mode === 'build' && <div className="st-insertion-seek"><label>复习时定位 <select aria-label="定位到一次插入开始" value={frames.findIndex(f => f.phase === 'focus' && f.start === frame.start)} onChange={e => { if (Number(e.target.value) < 0) return; setPlaying(false); setStep(Number(e.target.value)); }}><option value="-1">选择一次插入</option>{frames.map((f, i) => f.phase === 'focus' && <option key={i} value={i}>第 {f.start + 1} 次：{built.tree.t.slice(f.start)}</option>)}</select></label><small>选择一项，会跳到该次插入之前；此前的后缀已按顺序插好。</small></div>}
      <div className="st-graph-options">{mode !== 'compression' && <label><input type="checkbox" checked={intervals} onChange={e => setIntervals(e.target.checked)} /> 边标签显示原串区间 [l,r)</label>}<span>圆形：{mode === 'compression' ? '根／中间节点' : '根／分叉点'}　方形：后缀起点　d：从根读过的字符数；窄屏可横向滚动</span></div>
      <div className="st-stage">
        <TreePicture key={`${example.id}-${mode}`} tree={tree} layout={layout} frame={frame} intervals={intervals} reduced={reduced} query={mode === 'query'} />
        <aside className="st-story" aria-live="polite">
          <div className={`st-explanation${frame.phase === 'fail' ? ' st-explanation-fail' : ''}`}><strong>{frame.title}</strong><p>{frame.detail}</p></div>
          {mode === 'applications' && <div className="st-ledger">
            <span>{task === 'distinct' ? '已找到的不同子串' : task === 'sa' ? '已输出的 SA' : task === 'repeat' ? '当前最长重复长度' : '当前公共前缀'}</span>
            {task === 'repeat' ? <strong className="st-metric">{frame.best ?? 0}</strong> : task === 'lcp' ? <strong className="st-metric">{frame.common || '∅'}</strong> : <div className="st-tokens"><AnimatePresence initial={false}>{frame.items?.map(item => <motion.span key={item} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .4 }}>{item}</motion.span>)}</AnimatePresence>{!frame.items?.length && <small>尚未记录</small>}</div>}
            {frame.value && <div className={`st-current-word${frame.phase === 'exclude' ? ' st-crossed' : ''}`}>{frame.value}{frame.phase === 'exclude' ? ' ×' : ' ✓'}</div>}
            {task === 'distinct' && <b>累计 {frame.total ?? 0} 种</b>}
          </div>}
          {mode === 'query' && frame.occurrences?.length > 0 && <div className="st-occurrence-rows">{frame.occurrences.map(i => <div key={i}><small>起点 {i}</small>{[...example.text].map((c, j) => <span key={j} className={j >= i && j < i + pattern.length ? 'st-hit' : ''}>{c}</span>)}</div>)}</div>}
        </aside>
      </div>
      {['build', 'query'].includes(mode) && <details className="st-details"><summary>查看当前边与{mode === 'query' ? '出现位置' : '后缀清单'}</summary><div className="st-bottom">
        <div className="st-edge-info"><strong>当前边</strong><p>{currentEdge ? `${tree.t.slice(currentEdge.l, currentEdge.r)} = T[${currentEdge.l}, ${currentEdge.r})；长度 ${currentEdge.r - currentEdge.l}` : '尚未选择边。'}{currentEdge && frame.offset !== undefined ? `；已匹配 ${frame.offset} 个字符` : ''}</p></div>
        {mode === 'query' ? <div><strong>出现位置（从 0 开始）</strong><p>{frame.phase === 'success' ? `${frame.occurrences.join('、')}；共 ${frame.occurrences.length} 次，图中以绿色叶子表示。` : frame.phase === 'fail' ? '没有匹配位置。' : frame.occurrences?.length ? `已找到：${frame.occurrences.join('、')}；继续沿下方分支查找。` : '读完模式串后，沿下方分支逐个寻找。'}</p></div> : <div><strong>按起点顺序插入的后缀</strong><div className="st-suffixes">{[...built.tree.t].map((_, i) => <span key={i} className={frame.start === i ? 'st-current-suffix' : ''}>{i}: {built.tree.t.slice(i)}</span>)}</div></div>}
      </div></details>}
      <p className="st-note">{mode === 'compression' ? '叶子编号保持不变；压缩只删去没有分叉、也不是终点的中间节点。' : mode === 'build' ? '每次从根插入一条完整后缀；这里演示的是朴素构造。' : mode === 'query' ? '紫色光点：已匹配的位置；绿色路线：向下寻找出现位置，走到叶子后才记录起点。图上边长不代表字符长度。' : '紫色：当前路径／位置；绿色：已走过的公共路径／匹配叶子；橙色：分开的分支。图上边长不代表字符长度。'}</p>
    </div>
  </section>;
  return expanded ? createPortal(<div className="st-overlay" role="dialog" aria-modal="true" aria-label="后缀树放大演示">{content}</div>, document.body) : content;
}
