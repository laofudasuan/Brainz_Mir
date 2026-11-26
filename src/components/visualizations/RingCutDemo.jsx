import React, { useEffect, useState } from 'react';
import GraphCanvas from '../animation/GraphCanvas.jsx';
import { cutChoices, optimalCompletion, ring, scores, segments } from './ringScanExample';
import './RingCutDemo.css';

const count = segments.length;
const cuts = scores.totals.map((_, i) => i);
const bestCuts = cuts.filter(i => scores.totals[i] === scores.best);
const plans = cuts.map(cutChoices);
const witnesses = cuts.map(optimalCompletion);
const fillOrder = plans[0].map(c => c.position).sort((a, b) => a - b);
const colors = { 峰: '#d9c5ff', 谷: '#a9e5ff', 放弃: '#e3edf0' };
const nodeStyle = { type: 'circle', size: 30, fill: '#fff0b6', stroke: '#8097a5', lineWidth: 1, labelFill: '#223f52', labelFontSize: 15 };
const edgeStyle = { directional: false, color: '#bdd1dc', stroke: '#bdd1dc', lineWidth: 2 };
const graph = {
  nodesStyle: nodeStyle, edgesStyle: edgeStyle,
  nodes: ring.map((value, i) => {
    const angle = 2 * Math.PI * i / ring.length - Math.PI / 2;
    return { id: String(i), label: value === -1 ? '?' : String(value),
      x: 121 + 95 * Math.cos(angle), y: 115 + 94 * Math.sin(angle),
      style: { ...nodeStyle, type: value === -1 ? 'square' : 'circle' } };
  }),
  edges: ring.map((_, i) => ({ id: 'edge' + i, source: String(i), target: String((i + 1) % ring.length), style: edgeStyle })),
};

function OriginalRing({ choices, values, edgesDone, lastFill }) {
  const [controller, setController] = useState(null);
  const labels = values.map((v, i) => v === -1 ? '段' + (choices.findIndex(c => c.position === i) + 1) : String(v));
  useEffect(() => {
    if (!controller) return;
    choices.forEach(({ position, role }, i) => {
      const value = values[position];
      controller.updateNode({ id: String(position), label: value === -1 ? '段' + (i + 1) : String(value),
        style: { fill: colors[role] } });
    });
    graph.edges.forEach((edge, i) => {
      const color = i === edgesDone - 1 ? '#387ba4' : i < edgesDone ? '#77bfae' : edgeStyle.color;
      controller.updateEdge({ id: edge.id, style: { color, stroke: color, lineWidth: i < edgesDone ? 4 : 2 } });
    });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const edge = graph.edges[edgesDone - 1];
    const cue = edge ? { type: 'edge-pulse', target: edge.target, source: edge.source, color: '#356cab' }
      : lastFill != null ? { type: 'pulse', target: String(lastFill), size: 18, color: '#8b5dc4', repeatCount: 1 } : null;
    if (cue) {
      const id = edge ? 'walk-' + edge.id : 'fill-' + lastFill;
      controller.addIndicator({ ...cue, id, duration: 480 });
      return () => controller.removeIndicator(id);
    }
  }, [controller, choices, edgesDone, lastFill, values]);
  return <div className="rc-ring" role="img" aria-label={'从顶部顺时针：' + labels.join('、')}>
    <GraphCanvas width={242} height={230} graphData={graph} onInit={setController} enableDrawing={false} backgroundColor={0xffffff} />
  </div>;
}

function GainTable({ cut, seen }) {
  const rows = [
    ['分界 i', cuts],
    [<>pre<sub>i</sub></>, scores.pre],
    [<>suf<sub>i+1</sub></>, scores.suf],
    ['价值', scores.totals.map((v, i) => i <= seen ? v : '—')],
  ];
  return <table className="rc-table" aria-label="按分界位置对齐的前后缀收益"><tbody>
    {rows.map(([label, values], row) => <tr key={row}><th scope="row">{label}</th>{values.map((value, i) =>
      <td key={i} data-current={i === cut}>{value}</td>)}</tr>)}
  </tbody></table>;
}

export default function RingCutDemo() {
  const [cut, setCut] = useState(0);
  const [seen, setSeen] = useState(0);
  // null explores cuts; steps 1..K fill the holes, then steps K+1..K+n walk the edges.
  const [step, setStep] = useState(null);
  const choices = plans[cut];
  const filled = step === null ? 0 : Math.min(step, count);
  const edgesDone = Math.max(0, (step ?? 0) - count);
  const values = ring.slice();
  for (const position of fillOrder.slice(0, filled)) values[position] = witnesses[cut][position];
  const lastFill = filled > 0 ? fillOrder[filled - 1] : null;
  const lastSegment = choices.findIndex(c => c.position === lastFill);
  const lengths = values.slice(0, edgesDone).map((v, i) => Math.abs(v - values[(i + 1) % ring.length]));
  const walked = lengths.reduce((a, b) => a + b, 0);
  function move(i) {
    setCut(i);
    setSeen(Math.max(seen, i));
    setStep(null);
  }
  return <section className="ring-difference rc-demo" aria-label="枚举分界并填回原环">
    <strong>枚举分界并填回原环</strong>
    <GainTable cut={cut} seen={seen} />
    <div className="rc-segments">
      {choices.map(({ role, value }, i) => <div key={i} data-role={role}>
        <small>段 {i + 1}</small><span>({segments[i].u}, {segments[i].v})</span>
        <b>{role}{value != null && ' ' + value}</b>
      </div>)}
      <i aria-hidden="true" style={{ left: (100 * cut / count) + '%' }} />
    </div>
    <p>分界 {cut}　pre<sub>{cut}</sub> = {scores.pre[cut]}，suf<sub>{cut + 1}</sub> = {scores.suf[cut]}。本列价值 {scores.base} + 2 × ({scores.pre[cut]} + {scores.suf[cut]}) = <strong>{scores.totals[cut]}</strong>。</p>
    <OriginalRing choices={choices} values={values} edgesDone={edgesDone} lastFill={lastFill} />
    <div aria-live="polite" className="rc-notes">
      {step === null && (seen === count
        ? <>四列已比较完。分界 {bestCuts.join('、')} 并列最优，任选一个填回，目标值都是 {scores.best}。</>
        : <>从顶部的 {ring[0]} 顺时针读。方块是原环的空位，段号与上方卡片对应。</>)}
      {step === 0 && <>选定分界 {cut}。从顶部顺时针，依次填三个方块。</>}
      {filled > 0 && edgesDone === 0 && <>段 {lastSegment + 1}（{segments[lastSegment].u}, {segments[lastSegment].v}）：
        {choices[lastSegment].value == null ? '放弃额外收益，把剩下的数' : '把' + choices[lastSegment].role + '值'} {values[lastFill]} 填入原环。
        {choices[lastSegment].value == null && '它在两个端点之间。'}
        {filled === count && '三个空位均已填好，从顶部开始逐边计数。'}</>}
      {edgesDone > 0 && <>第 {edgesDone} 条边　{values[edgesDone - 1]} → {values[edgesDone % ring.length]}，
        距离 {lengths.at(-1)}。累计 {walked - lengths.at(-1)} + {lengths.at(-1)} = {walked}。
        {edgesDone === ring.length && <>已回到起点。逐边相加 {lengths.join(' + ')} = {walked}，
          {walked === scores.best ? '与枚举得到的最优值一致。' : '与枚举值不符。'}</>}</>}
    </div>
    <div className="rd-controls">
      {step === null ? <>
        <button disabled={cut === 0} onClick={() => move(cut - 1)}>分界左移</button>
        <button disabled={cut === count} onClick={() => move(cut + 1)}>分界右移</button>
        {seen === count && bestCuts.map(i => <button key={i} onClick={() => { setCut(i); setStep(0); }}>按分界 {i} 填回</button>)}
      </> : <>
        <button disabled={step === 0} onClick={() => setStep(step - 1)}>上一步</button>
        <button disabled={edgesDone === ring.length} onClick={() => setStep(step + 1)}>{filled < count ? '填入下一个数' : '计入下一条边'}</button>
        <button onClick={() => setStep(null)}>返回分界</button>
      </>}
      <button onClick={() => { setCut(0); setSeen(0); setStep(null); }}>重置</button>
    </div>
  </section>;
}
