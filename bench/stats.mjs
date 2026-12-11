// Metrics used by agent and model benchmarks, computed per case over n trials with c successes.

const choose = (n, k) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};

/** pass@k (Chen et al. 2021, HumanEval): chance that at least one of k sampled trials succeeds. */
export const passAtK = (n, c, k) => (n === 0 ? 0 : 1 - choose(n - c, k) / choose(n, k));

/** pass^k (Yao et al. 2024, tau-bench): chance that all k sampled trials succeed, i.e. reliability. */
export const passHatK = (n, c, k) => (n === 0 ? 0 : choose(c, k) / choose(n, k));

export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// Seeded so the same results always give the same interval.
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Percentile bootstrap 95% CI of the mean of paired per-case differences. */
export function bootstrapCi(diffs, { iterations = 2000, seed = 42 } = {}) {
  if (diffs.length < 2) return null;
  const rand = rng(seed);
  const means = Array.from({ length: iterations }, () => mean(Array.from(diffs, () => diffs[Math.floor(rand() * diffs.length)]))).sort((a, b) => a - b);
  return [means[Math.floor(0.025 * iterations)], means[Math.floor(0.975 * iterations)]];
}
