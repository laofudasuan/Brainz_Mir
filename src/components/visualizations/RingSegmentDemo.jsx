import React, { useState } from 'react';
import './RingSegmentDemo.css';

// Each path is a witness for one local choice, not a prescribed global optimum.
// The three-slot examples keep the same base pair and vary the extra value.
const cases = {
  even: [
    { path: [5, 1, 3, 7] },
    { path: [5, 9, 8, 7] },
    { path: [5, 9, 1, 7] },
    { path: [5, 1, 9, 2, 3, 7] },
    { path: [5, 4, 1, 9, 8, 7] },
  ],
  odd: [
    { path: [5, 9, 2, 6, 7], extra: 6 },
    { path: [5, 9, 2, 8, 7], extra: 8 },
    { path: [5, 1, 9, 2, 7], extra: 1 },
    { path: [5, 9, 2, 8, 3, 6, 7], extra: 6 },
  ],
};

const sum = values => values.reduce((a, b) => a + b, 0);
const distance = values => sum(values.slice(1).map((v, i) => Math.abs(v - values[i])));
const joined = values => values.join(' + ') || '0';
const bankFor = path => path.slice(1, -1).sort((a, b) => a - b);

function segmentState({ path, extra }, step) {
  const last = path.length - 1;
  const u = path[0], v = path[last];
  const bank = bankFor(path);
  const points = path.map((value, i) => {
    const fixed = i === 0 || i === last;
    let role = '';
    if (fixed && extra === undefined) {
      if (i === 0 && u > path[1]) role = '峰';
      if (i === last && v < path[last - 1]) role = '谷';
    } else if (!fixed) {
      const coefficient = Math.sign(value - path[i - 1]) + Math.sign(value - path[i + 1]);
      role = coefficient > 0 ? '峰' : coefficient < 0 ? '谷' : '平';
    }
    const base = role !== '' && role !== '平' && value !== extra;
    const placed = fixed || step >= (base ? 2 : 3);
    return { value, i, fixed, role, base, placed };
  });
  const basePeaks = points.filter(p => p.base && p.role === '峰').map(p => p.value);
  const baseValleys = points.filter(p => p.base && p.role === '谷').map(p => p.value);
  const extraRole = points.find(p => p.value === extra)?.role;
  const bonus = extraRole === '峰' ? extra - v : extraRole === '谷' ? u - extra : 0;
  const extraFormula = extraRole === '峰' ? `(${extra} − ${v})` : extraRole === '谷' ? `(${u} − ${extra})` : '0';
  const formula = `${v - u} + 2 × [(${joined(basePeaks)}) − (${joined(baseValleys)})${extraRole ? ' + ' + extraFormula : ''}]`;
  const withoutRemainder = points.filter(p => p.fixed || p.base).map(p => p.value);
  const remaining = points.filter(p => !p.fixed && !p.base);
  const shortened = distance(withoutRemainder);
  return {
    bank, points, remaining, basePeaks, baseValleys, extraRole, shortened, formula,
    score: v - u + 2 * (sum(basePeaks) - sum(baseValleys) + bonus),
  };
}

function SegmentPlot({ model, step }) {
  const { points, bank } = model;
  const last = points.length - 1;
  const x = i => 26 + 312 * i / last;
  const y = value => 193 - 10 * value;
  const visible = points.filter(p => p.placed);
  const pathEdges = new Set(visible.slice(1).map((p, i) => visible[i].i + '-' + p.i));
  // Include shortcuts as well as final edges so insertion can fade the old edge out.
  const edges = [];
  for (let i = 0; i < last; i++) {
    for (let j = i + 1; j <= last; j++) {
      const id = i + '-' + j;
      edges.push(<line key={id} x1={x(i)} y1={y(points[i].value)} x2={x(j)} y2={y(points[j].value)}
        pathLength="1" className="rs-edge" data-on={pathEdges.has(id)} />);
    }
  }
  return <svg className="rs-chart" viewBox="0 0 364 234" role="img"
    aria-label={'当前路径 ' + points.map(p => p.placed ? p.value : '空位').join('、') +
      '。待填的数 ' + (points.filter(p => !p.placed).map(p => p.value).join('、') || '已全部填入')}>
    <text x="12" y="32" className="rs-caption">待填的数</text>
    <line x1="12" y1="58" x2="352" y2="58" className="rs-rule" />
    {points.map(p => <g key={p.i}>
      <line x1={x(p.i)} x2={x(p.i)} y1="83" y2="198" className="rs-guide" />
      <text x={x(p.i)} y="218" textAnchor="middle" className="rs-caption">
        {p.fixed ? (p.i === 0 ? '左端' : '右端') : '空位 ' + p.i}
      </text>
    </g>)}
    {edges}
    {points.map(p => {
      const tx = p.placed ? x(p.i) : 126 + 46 * bank.indexOf(p.value);
      const ty = p.placed ? y(p.value) : 28;
      const marked = (p.base && step >= 2) || (!p.fixed && step >= 3);
      const tag = marked ? (p.fixed ? '计作' + p.role : p.role === '平' ? '系数 0' : (!p.base ? '额外' : '') + p.role) : '';
      return <g key={p.value} className="rs-piece" style={{ transform: `translate(${tx}px, ${ty}px)` }}
        data-value={p.value} data-role={marked ? p.role : ''} data-placed={p.placed}>
        {p.fixed ? <rect x="-13" y="-13" width="26" height="26" rx="5" /> : <circle r="13" />}
        <text className="rs-value" textAnchor="middle" dy="5">{p.value}</text>
        <text className="rs-tag" textAnchor="middle" y="-19">{tag}</text>
      </g>;
    })}
  </svg>;
}

function Notes({ model, item, step }) {
  const { remaining, points, bank, extraRole, shortened } = model;
  const { path, extra } = item;
  const u = path[0], v = path.at(-1);
  if (step === 0) return <>方块是固定端点，虚线标出填数的位置。先看从 {u} 直接到 {v} 的距离 {v - u}。</>;
  if (step === 1) {
    if (extra !== undefined) return <>这一组用 {model.basePeaks.join('、')} 作峰，{model.baseValleys.join('、')} 作谷。把剩下的 {extra} 与两端 {u}、{v} 比一比。</>;
    const substitutes = points.filter(p => p.fixed && p.base);
    if (!substitutes.length) return <>待填数中，{bank.at(-1)} 可作峰，{bank[0]} 可作谷。看看这两个名额能否都由它们承担。</>;
    if (bank.length === 2 && substitutes[0].i === 0) return <>峰取大值。左端 {u} 比两个待填数都大，试着把它记作峰，让 {bank[0]} 作谷。方块仍在左端。</>;
    if (bank.length === 2) return <>谷取小值。右端 {v} 比两个待填数都小，试着把它记作谷，让 {bank.at(-1)} 作峰。方块仍在右端。</>;
    return <>{substitutes.map(p => `试用固定的 ${p.value} 承担一个${p.role}名额`).join('，')}。先看方块的位置，再看下一步哪几个圆点还留在上方。</>;
  }
  if (step === 2) {
    if (!remaining.length) return <>峰和谷各用了一个待填数，两个空位都已填满。沿折线核对这段距离。</>;
    return <>当前折线长 {shortened}。上方还有 {remaining.map(p => p.value).join('、')}，下方仍有空位。填进去后，折线会多走一段吗？</>;
  }
  if (step === 3) {
    if (extraRole === '峰') return <>经过 {extra} 后要折回 {v}，比原路多走 2 × ({extra} − {v})。</>;
    if (extraRole === '谷') return <>先从 {u} 下探到 {extra} 再折回，比原路多走 2 × ({u} − {extra})。</>;
    const triples = remaining.map(({ i }) => path.slice(i - 1, i + 2).join(' → '));
    return <>{triples.join('；')} 都沿同一方向走。填入前后距离都为 {shortened}，这些位置的系数为零。</>;
  }
  return <>沿折线逐边相加为 {path.slice(1).map((a, i) => Math.abs(a - path[i])).join(' + ')} = {distance(path)}。按名额计算也得到 {model.formula} = {model.score}。</>;
}

export default function RingSegmentDemo({ parity }) {
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(0);
  const examples = cases[parity];
  const item = examples[index];
  const model = segmentState(item, step);
  const title = parity === 'even' ? '偶数个空位怎样填' : '奇数个空位怎样填';
  const actions = ['看候选值', '放入基础峰谷', '填入剩余的数', '核对距离'];
  const following = step === 2 && !model.remaining.length ? 4 : Math.min(step + 1, 4);
  return <section className="ring-difference rs-demo" aria-label={title}>
    <strong>{title}</strong>
    <label>案例 <select value={index} onChange={e => { setIndex(Number(e.target.value)); setStep(0); }}>
      {examples.map(({ path }, i) => <option key={i} value={i}>{path.length - 2} 个空位 · 待填 {bankFor(path).join('、')}</option>)}
    </select></label>
    <SegmentPlot key={index} model={model} step={step} />
    {step >= 2 && <div className="rs-ledger"><span>基础峰　{model.basePeaks.join('、')}</span>
      <span>基础谷　{model.baseValleys.join('、')}</span></div>}
    <p aria-live="polite"><Notes model={model} item={item} step={step} /></p>
    <div className="rd-controls">
      <button disabled={step === 0} onClick={() => setStep(step === 4 && !model.remaining.length ? 2 : step - 1)}>上一步</button>
      <button disabled={step === 4} onClick={() => setStep(following)}>{actions[following - 1]}</button>
      <button onClick={() => setStep(0)}>重置</button>
    </div>
  </section>;
}
