import { ringDifference } from './ringDifference.js';

export const ring = [2, -1, 8, 3, -1, 9, 7, 5, -1, 6];
export const scores = ringDifference(ring);
export const segments = scores.odd;
export const domain = Array.from({ length: ring.length }, (_, i) => i + 1);
const real = domain.filter(x => !ring.includes(x)).map(value => ({
  id: 'real-' + value,
  value,
  label: '真值 ' + value,
}));

// Keep the identity of each ticket so the lesson can show which segment gives up.
function makeScan(peak) {
  const order = segments.map((_, i) => i);
  if (!peak) order.reverse();
  let pool = real;
  let selected = [];
  let total = 0;
  let pointer = peak ? ring.length : 1;
  const counts = new Array(ring.length + 1).fill(0);
  for (const item of real) counts[item.value]++;
  const movePointer = () => {
    while (pointer >= 1 && pointer <= ring.length && counts[pointer] === 0) {
      pointer += peak ? -1 : 1;
    }
  };
  movePointer();
  return order.map((index, k) => {
    const cost = peak ? segments[index].v : segments[index].u;
    const ticket = { id: 'ticket-' + index, value: cost, label: `段${index + 1}券 ${cost}`, index };
    const best = pool.find(item => item.value === pointer);
    const before = { pool, selected, total, pointer };
    const takeOld = peak ? best.value > cost : best.value < cost;
    const winner = takeOld ? best : ticket;
    const stayed = takeOld ? ticket : best;
    if (takeOld) {
      pool = pool.map(item => item === best ? ticket : item);
      counts[best.value]--;
      counts[cost]++;
      movePointer();
    }
    selected = [...selected, winner];
    const delta = peak ? winner.value - cost : cost - winner.value;
    total += delta;
    const active = order.slice(0, k + 1).filter(i => !selected.some(item => item.index === i));
    return { index, ticket, best, winner, stayed, delta, active, before, after: { pool, selected, total, pointer } };
  });
}

export const scans = { peak: makeScan(true), valley: makeScan(false) };

// Each odd segment in this teaching ring has a single hole and a unique pair of endpoints.
const holePositions = segments.map(({ u, v }) => ring.findIndex((value, i) => {
  if (value !== -1) return false;
  const a = ring[(i + ring.length - 1) % ring.length];
  const b = ring[(i + 1) % ring.length];
  return Math.min(a, b) === u && Math.max(a, b) === v;
}));

export function cutChoices(cut) {
  const choices = holePositions.map(position => ({ position, role: '放弃', value: null }));
  function apply(round, role) {
    if (!round) return;
    const values = round.after.selected.filter(item => item.index == null);
    round.active.forEach((index, i) => {
      choices[index] = { position: holePositions[index], role, value: values[i].value };
    });
  }
  apply(scans.peak[cut - 1], '峰');
  apply(scans.valley[segments.length - cut - 1], '谷');
  return choices;
}

// Only reconstruct a maximizing cut. The neutral hole receives the remaining real value.
export function optimalCompletion(cut) {
  if (scores.totals[cut] !== scores.best) return null;
  const choices = cutChoices(cut);
  const remaining = real.filter(item => !choices.some(choice => choice.value === item.value));
  const filled = ring.slice();
  for (const choice of choices) {
    filled[choice.position] = choice.value ?? remaining.shift().value;
  }
  return filled;
}
