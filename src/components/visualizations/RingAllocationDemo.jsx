import React, { useState } from 'react';
import './RingAllocationDemo.css';

const rings = [
  [2, -1, -1, 7, -1, 4, -1],
  [5, -1, -1, 7, -1, 6, -1],
];

function describe(ring) {
  const missing = Array.from({ length: ring.length }, (_, i) => i + 1).filter(x => !ring.includes(x));
  const fixed = ring.flatMap((v, i) => v === -1 ? [] : [i]);
  const segments = fixed.map((start, i) => {
    const end = fixed[(i + 1) % fixed.length];
    const length = (end - start - 1 + ring.length) % ring.length;
    const path = Array.from({ length: length + 2 }, (_, j) => (start + j) % ring.length);
    const u = Math.min(ring[start], ring[end]), v = Math.max(ring[start], ring[end]);
    return { path, length, u, v, pairs: Math.floor(length / 2), extra: length % 2 };
  });
  function candidates(peak) {
    const tokens = missing.map(value => ({ value, source: null }));
    segments.forEach(({ length, extra, u, v }, i) => {
      if (length && !extra) tokens.push({ value: peak ? u : v, source: i + 1 });
    });
    return tokens.sort((a, b) => peak ? b.value - a.value : a.value - b.value);
  }
  return { ring, missing, segments, peaks: candidates(true), valleys: candidates(false) };
}

const examples = rings.map(describe);

function Candidates({ title, tokens, selected }) {
  return <div className="ra-candidates"><strong>{title}</strong><div>{tokens.map(({ value, source }, i) =>
    <span key={i} data-picked={i < selected}>
      {i < selected && '✓ '}{value}<small>{source ? `段${source}端点` : '缺失值'}</small>
    </span>)}</div></div>;
}

export default function RingAllocationDemo() {
  const [example, setExample] = useState(0);
  const [step, setStep] = useState(0);
  const { ring, missing, segments, peaks, valleys } = examples[example];
  const scanned = segments.slice(0, step);
  const pairs = scanned.reduce((sum, s) => sum + s.pairs, 0);
  const extras = scanned.reduce((sum, s) => sum + s.extra, 0);
  const baseline = scanned.reduce((sum, s) => sum + s.v - s.u, 0);
  const lists = step > segments.length;
  const picked = step === segments.length + 2;
  const current = lists ? null : scanned.at(-1);
  const selected = picked ? pairs : 0;
  const used = [...peaks.slice(0, selected), ...valleys.slice(0, selected)];
  const left = missing.filter(x => !used.some(t => t.source === null && x === t.value));
  const neutral = used.filter(t => t.source !== null).length;
  const sumFirst = tokens => tokens.slice(0, selected).reduce((sum, t) => sum + t.value, 0);
  const show = pos => ring[pos] === -1 ? '?' : ring[pos];
  return <section className="ring-difference ra-demo" aria-label="逐段汇总名额">
    <strong>逐段汇总名额</strong>
    <label>环 <select value={example} onChange={e => { setExample(Number(e.target.value)); setStep(0); }}>
      {rings.map((r, i) => <option key={i} value={i}>{r.map(x => x === -1 ? '?' : x).join(' ')}</option>)}
    </select></label>
    <div className="ra-ring" aria-label="从首位向右绕一圈">{ring.map((v, i) =>
      <b key={i} data-active={current?.path.includes(i)}>{show(i)}</b>)}<small>↺</small></div>
    <p>全环缺失值　{missing.join('、')}</p>
    <div className="ra-rows">{scanned.map((s, i) => <div key={i}>
      <span>{s.path.map(show).join(' → ')}</span>
      <span>{s.pairs} 对峰谷 · {s.extra} 个额外位置</span>
    </div>)}</div>
    <p>已累计　基础峰 {pairs} 个，基础谷 {pairs} 个，额外位置 {extras} 个。</p>
    {lists && <>
      <Candidates title="峰表 · 从大到小" tokens={peaks} selected={selected} />
      <Candidates title="谷表 · 从小到大" tokens={valleys} selected={selected} />
    </>}
    <p aria-live="polite">{picked ? <>
      基础价值 {baseline} + 2 × ({sumFirst(peaks)} − {sumFirst(valleys)}) = {baseline + 2 * (sumFirst(peaks) - sumFirst(valleys))}。
      余下的真实值 {left.join('、')} 要填 {extras} 个奇数段位置{neutral ? `和偶数段的 ${neutral} 个零系数位置` : ''}。
    </> : lists ? <>端点卡标有来源，只能替本段记账。两张表各有 {pairs} 个基础名额，预测会选中哪些卡。</>
      : current ? <>刚计入第 {scanned.length} 段，空位数 {current.length} = 2 × {current.pairs} + {current.extra}，端点差累计 {baseline}。</>
      : <>先从首位走到下一个固定值，数一数中间有几个空位。</>}</p>
    <div className="rd-controls">
      <button disabled={!step} onClick={() => setStep(step - 1)}>上一步</button>
      <button disabled={picked} onClick={() => setStep(step + 1)}>{step < segments.length ? '计入下一段' : lists ? '选基础名额' : '列出候选'}</button>
      <button onClick={() => setStep(0)}>重置</button>
    </div>
  </section>;
}
