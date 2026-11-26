import React, { useState } from 'react';
import { domain, scans, segments } from './ringScanExample';
import './RingRegretDemo.css';

const rowLabels = ['本轮新券', '未选集合', '已选集合'];

function CandidatePools({ state, incoming, comparing }) {
  const rows = [incoming ? [incoming] : [], state.pool, state.selected];
  return <div className="rr-pools">
    {rows.map((items, row) => <div key={row} className="rr-row">
      <strong>{rowLabels[row]}</strong>{!items.length && <small>空</small>}
    </div>)}
    {rows.flatMap((items, row) => items.map((item, slot) =>
      <div className="rr-piece" key={item.id} data-row={rowLabels[row]}
        data-compare={item === comparing || item === incoming}
        style={{ transform: `translate(${100 * slot}%, calc(${row} * var(--rr-row)))` }}>
        <span data-ticket={item.index != null}>{item.label}</span>
      </div>))}
  </div>;
}

function PointerStrip({ state, peak }) {
  return <div className="rr-pointer">
    <small>未选{peak ? '最大' : '最小'}值　{state.pointer}</small>
    <div className="rr-scale">
      {domain.map(value => <span key={value} data-present={state.pool.some(token => token.value === value)}>{value}</span>)}
      <i aria-hidden="true" style={{ transform: `translateX(${100 * (state.pointer - 1)}%)` }}>▲</i>
    </div>
  </div>;
}

export default function RingRegretDemo() {
  const [side, setSide] = useState('peak');
  const [step, setStep] = useState(0);
  const [guess, setGuess] = useState(null);
  const peak = side === 'peak';
  const rounds = scans[side];
  const round = rounds[Math.max(0, Math.ceil(step / 2) - 1)];
  const predicting = step % 2 === 1;
  const revealed = step > 0 && !predicting;
  const state = revealed ? round.after : round.before;
  const completed = Math.floor(step / 2);
  const index = peak ? completed : rounds.length + 1 - completed;
  const symbol = peak ? 'pre' : 'suf';
  const history = [rounds[0].before.pointer, ...rounds.slice(0, completed).map(r => r.after.pointer)];
  function go(target) {
    if (!(predicting && target === step + 1)) setGuess(null);
    setStep(target);
  }
  return <section className="ring-difference rr-demo" aria-label="预测前后缀收益">
    <strong>预测前后缀收益</strong>
    <label>扫描方向 <select value={side} onChange={e => {
      setSide(e.target.value); setStep(0); setGuess(null);
    }}>
      <option value="peak">前缀 · 从左向右取峰</option>
      <option value="valley">后缀 · 从右向左取谷</option>
    </select></label>
    <div className="rr-segments">{segments.map(({ u, v }, i) =>
      <span key={i} data-current={step > 0 && round.index === i}>段 {i + 1} · ({u}, {v})</span>)}</div>
    <CandidatePools key={'pools-' + side} state={state} incoming={predicting ? round.ticket : null} comparing={predicting ? round.best : null} />
    <PointerStrip key={side} state={state} peak={peak} />
    <p className="rr-status" aria-live="polite">
      {step === 0 && <>还没有加入奇数段。先从{peak ? '左' : '右'}端加入一段。</>}
      {predicting && <>段 {round.index + 1} 增加一个名额。{peak ? '峰侧选较大值' : '谷侧选较小值'}，你猜谁会进入已选集合？</>}
      {revealed && <>{guess && (guess === round.winner.id ? '猜对了。' : '看看两张牌的数值。')}
        {round.winner.label} 入选，{round.stayed.label} 留在未选集合。
        本轮增加 {peak ? round.winner.value : round.ticket.value} − {peak ? round.ticket.value : round.winner.value} = {round.delta}。
      </>}
    </p>
    {predicting && <div className="rr-guesses" aria-label="我的预测">
      {[round.best, round.ticket].map(token => <button key={token.id} aria-pressed={guess === token.id}
        onClick={() => setGuess(token.id)}>{token.label}</button>)}
    </div>}
    <p><strong>{symbol}<sub>{index}</sub> = {state.total}</strong>
      {revealed && <>　累计 {round.before.total} + {round.delta} = {state.total}。
        {state.selected.filter(item => item.index == null).map((item, i) =>
          <span key={item.id}>真值 {item.value} 现给段 {round.active[i] + 1}。</span>)}
      </>}
    </p>
    {completed === rounds.length && <p>三轮中，未选{peak ? '最大' : '最小'}值依次为 {history.join(' → ')}。指针只需{peak ? '左移' : '右移'}或停留。</p>}
    <div className="rd-controls">
      <button disabled={step === 0} onClick={() => go(step - 1)}>上一步</button>
      <button disabled={step === 2 * rounds.length} onClick={() => go(step + 1)}>{predicting ? '下一步 · 揭晓选择' : '加入下一段'}</button>
      <button onClick={() => {setStep(0); setGuess(null);}}>重置</button>
    </div>
  </section>;
}
