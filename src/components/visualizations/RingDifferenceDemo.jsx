import React, { useState } from 'react';
import RingCutDemo from './RingCutDemo';
import RingRegretDemo from './RingRegretDemo';
import './RingDifferenceDemo.css';

const paths = [[1, 5, 2, 6, 3, 4], [1, 2, 3, 4]];

function Wave({ values, step }) {
  const coefficients = values.map(() => 0);
  let distance = 0;
  for (let i = 0; i < step; i++) {
    const j = (i + 1) % values.length;
    const sign = Math.sign(values[j] - values[i]);
    coefficients[i] -= sign;
    coefficients[j] += sign;
    distance += Math.abs(values[j] - values[i]);
  }
  const from = step - 1;
  const to = step % values.length;
  return <>
    <div className="rd-bars">{values.map((value, i) => <div key={i} data-active={step > 0 && (i === from || i === to)}>
      <b>{value}</b>
      <i style={{ height: value * 12, background: coefficients[i] > 0 ? '#a78bfa' : coefficients[i] < 0 ? '#39bdf1' : '#cbd5e1' }} />
      <small>系数 {coefficients[i] > 0 ? '+' : ''}{coefficients[i]}</small>
    </div>)}</div>
    <p aria-live="polite">{step
      ? `第 ${step} 条边（${values[from]} → ${values[to]}），大数记 +1，小数记 −1。已计距离 ${distance}。`
      : '从最左一根柱开始，逐边记账，最后从右端回到左端。'}</p>
  </>;
}

export default function RingDifferenceDemo({ mode }) {
  if (mode === 'regret') return <RingRegretDemo />;
  if (mode === 'cut') return <RingCutDemo />;
  return <WaveDemo />;
}

function WaveDemo() {
  const [example, setExample] = useState(0);
  const [step, setStep] = useState(0);
  return <section className="ring-difference" aria-label="逐边拆贡献">
    <strong>逐边拆贡献</strong>
    <label>案例 <select value={example} onChange={event => {
      setExample(Number(event.target.value));
      setStep(0);
    }}>
      {paths.map((row, i) => <option key={i} value={i}>{row.map(value => value === -1 ? '?' : value).join(' · ')}</option>)}
    </select></label>
    <Wave values={paths[example]} step={step} />
    <div className="rd-controls">
      <button disabled={step === 0} onClick={() => setStep(step - 1)}>上一步</button>
      <button disabled={step === paths[example].length} onClick={() => setStep(step + 1)}>计入下一条边</button>
      <button onClick={() => setStep(0)}>重置</button>
    </div>
  </section>;
}
