// Index i denotes the number of odd segments allowed an extra peak.
export function ringDifference(input) {
  const n = input.length;
  const p = input.slice();
  if (p.every(value => value === -1)) p[0] = 1;
  const fixed = [];
  const used = new Uint8Array(n + 1);
  p.forEach((value, index) => {
    if (value !== -1) {
      fixed.push(index);
      used[value] = 1;
    }
  });
  const high = new Int32Array(n + 1);
  const low = new Int32Array(n + 1);
  for (let x = 1; x <= n; x++) high[x] = low[x] = 1 - used[x];

  const groups = new Array(2 * n + 1);
  let baseline = 0;
  let slots = 0;
  fixed.forEach((left, i) => {
    const right = fixed[(i + 1) % fixed.length];
    const length = (right - left - 1 + n) % n;
    const u = Math.min(p[left], p[right]);
    const v = Math.max(p[left], p[right]);
    baseline += v - u;
    slots += Math.floor(length / 2);
    if (length % 2) {
      (groups[u + v] ??= []).push({ u, v });
    } else if (length > 0) {
      high[u]++;
      low[v]++;
    }
  });
  const odd = groups.flat();
  function scan(bucket, peak) {
    const direction = peak ? -1 : 1;
    let ptr = peak ? n : 1;
    let base = 0;
    function skipEmpty() {
      while (ptr >= 1 && ptr <= n && bucket[ptr] === 0) ptr += direction;
    }
    for (let j = 0; j < slots; j++) {
      skipEmpty();
      base += ptr;
      bucket[ptr]--;
    }
    const gain = new Array(odd.length + 1).fill(0);
    for (let t = 0; t < odd.length; t++) {
      const j = peak ? t : odd.length - 1 - t;
      const cost = peak ? odd[j].v : odd[j].u;
      skipEmpty();
      const delta = peak ? ptr - cost : cost - ptr;
      const prev = peak ? j : j + 1;
      const next = peak ? j + 1 : j;
      gain[next] = gain[prev] + Math.max(0, delta);
      if (delta > 0) {
        bucket[ptr]--;
        bucket[cost]++;
      }
    }
    return { base, gain };
  }
  const peaks = scan(high, true);
  const valleys = scan(low, false);
  const base = baseline + 2 * (peaks.base - valleys.base);
  const totals = peaks.gain.map((v, i) => base + 2 * (v + valleys.gain[i]));
  return { odd, base, pre: peaks.gain, suf: valleys.gain, totals, best: totals.reduce((a, b) => Math.max(a, b)) };
}
