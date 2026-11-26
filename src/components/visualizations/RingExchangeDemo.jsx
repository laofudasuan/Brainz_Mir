import React, { useState } from 'react';
import './RingExchangeDemo.css';

const valley = value => ({ role: '谷', value });
const peak = value => ({ role: '峰', value });
const pairCases = [
  [[2, 4], [3, 5]],
  [[2, 5], [3, 4]],
];

function exchange(order, [left, right]) {
  const next = order.slice();
  [next[left], next[right]] = [order[right], order[left]];
  return next;
}

const initialPair = [valley(1), peak(6)];
const reversedPair = exchange(initialPair, [0, 1]);
const fiveSegments = [[3, 5], [3, 8], [6, 8], [6, 11], [9, 11]];

// Find the first valley followed by a peak among the segments that earn a gain.
function nextExchange(order) {
  let previous = -1;
  for (let i = 0; i < order.length; i++) {
    if (!order[i]) continue;
    if (previous >= 0 && order[previous].role === '谷' && order[i].role === '峰') return [previous, i];
    previous = i;
  }
  return null;
}

function buildSteps(initial) {
  const steps = [];
  let order = initial;
  while (true) {
    const next = nextExchange(order);
    steps.push({ order, next });
    if (!next) return steps;
    order = exchange(order, next);
  }
}

const steps = buildSteps([valley(1), peak(12), null, valley(2), peak(13)]);

function gain([u, v], token) {
  if (!token) return { value: 0, formula: '放弃' };
  if (token.role === '峰') return { value: token.value - v, formula: `${token.value} − ${v}` };
  return { value: u - token.value, formula: `${u} − ${token.value}` };
}

function ExchangeBoard({ segments, order, previous, next, cut }) {
  const gains = order.map((token, i) => gain(segments[i], token));
  const total = gains.reduce((sum, g) => sum + g.value, 0);
  const oldTotal = previous?.reduce((sum, token, i) => sum + gain(segments[i], token).value, 0);
  const hasPrevious = previous != null;
  return <>
    <div className="rex-board" style={{ '--columns': segments.length }}>
      {segments.map(([u, v], i) => <div className="rex-column" key={i} data-next={next?.includes(i)}>
        <strong>({u}, {v})</strong><small>和 {u + v}</small>
        <div className="rex-gain">{gains[i].formula}<br />= {gains[i].value}</div>
      </div>)}
      <div className="rex-tokens">{order.map((token, i) =>
        <div className="rex-token" data-role={token?.role} key={token?.value ?? 'skip'}
          style={{ transform: `translateX(${100 * i}%)` }}>
          <b>{token ? token.role + ' ' + token.value : '放弃'}</b>
        </div>)}</div>
      {cut != null && <div className="rex-cut" aria-hidden="true" style={{ left: `${100 * cut / segments.length}%` }} />}
    </div>
    <p className="rex-total" aria-live="polite">{hasPrevious
      ? <>总收益 {oldTotal} → <strong>{total}</strong>，本次变化 {total > oldTotal ? '+' : ''}{total - oldTotal}。</>
      : <>当前总收益 <strong>{total}</strong>。</>}
    </p>
  </>;
}

export default function RingExchangeDemo({ multiple = false }) {
  const [example, setExample] = useState(0);
  const [step, setStep] = useState(0);
  const [previous, setPrevious] = useState(null);
  const title = multiple ? '把峰逐个换到前面' : '交换一峰一谷';
  const segments = multiple ? fiveSegments : pairCases[example];
  const order = multiple ? steps[step].order : (step === 0 ? initialPair : reversedPair);
  const next = multiple ? steps[step].next : [0, 1];
  const cut = multiple && !next ? order.findLastIndex(t => t?.role === '峰') + 1 : null;
  function move(target) {
    setPrevious(order);
    setStep(target);
  }
  function reset() {
    setStep(0);
    setPrevious(null);
  }
  const sumLeft = segments[0][0] + segments[0][1];
  const sumRight = segments[1][0] + segments[1][1];
  return <section className="ring-difference rex-demo" aria-label={title}>
    <strong>{title}</strong>
    {!multiple && <label>端点 <select value={example} onChange={e => {
      setExample(Number(e.target.value));
      reset();
    }}>
      {pairCases.map((pair, i) => <option key={i} value={i}>{pair.map(([u, v]) => `(${u}, ${v})`).join(' 与 ')}</option>)}
    </select></label>}
    <ExchangeBoard segments={segments} order={order} previous={previous} next={multiple ? next : null} cut={cut} />
    {!multiple && previous && <p>端点和之差 {step ? sumRight : sumLeft} − {step ? sumLeft : sumRight} = {step ? sumRight - sumLeft : sumLeft - sumRight}，与本次收益变化相同。</p>}
    {multiple && <p>{next
      ? `第 ${next[0] + 1} 段拿谷，第 ${next[1] + 1} 段拿峰。交换这两段时，其余段的收益保持原值。`
      : `第 ${cut} 段后可以画一条线：左侧的峰、右侧的谷都在各自一边。把线移过中间放弃的一段也成立。`}</p>}
    <div className="rd-controls">
      {multiple && <button disabled={step === 0} onClick={() => move(step - 1)}>上一步</button>}
      <button disabled={multiple && !next} onClick={() => move(multiple ? step + 1 : 1 - step)}>
        {multiple ? '交换标出的两段' : '交换两段用途'}
      </button>
      <button onClick={reset}>重置</button>
    </div>
  </section>;
}
