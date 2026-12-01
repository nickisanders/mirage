import type { DivergenceClass, ScoredToken, TokenSnapshot } from "./types.js";

/** Log-change that tolerates zeros and missing history. */
export const logDelta = (now: number, before: number | null): number => {
  if (before === null) return 0;
  return Math.log1p(Math.max(0, now)) - Math.log1p(Math.max(0, before));
};

export const mean = (xs: number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;

export const stdev = (xs: number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

const zScores = (xs: number[]): number[] => {
  const m = mean(xs);
  const s = stdev(xs);
  if (s === 0) return xs.map(() => 0);
  return xs.map((x) => (x - m) / s);
};

/**
 * AltRank improvement as a bounded attention signal: rank 200 -> 50 is a big
 * move, 5000 -> 4850 is noise. Log-ratio of ranks captures that.
 */
export const altRankDelta = (now: number | null, before: number | null): number => {
  if (now === null || before === null || now <= 0 || before <= 0) return 0;
  return Math.log(before / now);
};

export const classify = (attentionZ: number, flowZ: number): DivergenceClass => {
  const gap = attentionZ - flowZ;
  if (attentionZ > 0.5 && gap > 1) return "mirage";
  if (flowZ > 0.5 && gap < -1) return "accumulation";
  if (attentionZ > 0.5 && flowZ > 0.5) return "aligned";
  if (attentionZ < -0.5 && flowZ < -0.5) return "fading";
  return "neutral";
};

/**
 * Score a universe of tokens cross-sectionally.
 *
 * Attention = social interactions change blended with AltRank improvement.
 * Flow = trading volume change, blended with liquidity change once our own
 * snapshot history exists (CoinGecko reports current reserves, not history,
 * so the pipeline builds that history by running daily).
 */
export const scoreUniverse = (universe: TokenSnapshot[]): ScoredToken[] => {
  // A token with no flow baseline at all (launched since yesterday) cannot
  // diverge yet: it gets the "newborn" class instead of a fake z-score, and
  // stays out of the cross-section so its zero deltas don't distort the mean.
  const tokens = universe.filter(
    (t) => t.volume7dAgoUsd !== null || t.liquidity7dAgoUsd !== null,
  );
  const newborns: ScoredToken[] = universe
    .filter((t) => t.volume7dAgoUsd === null && t.liquidity7dAgoUsd === null)
    .map((t) => ({
      ...t,
      attentionDelta: 0,
      flowDelta: 0,
      attentionZ: 0,
      flowZ: 0,
      mirageScore: 0,
      class: "newborn" as const,
    }))
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd);

  const attentionDeltas = tokens.map((t) => {
    const social = logDelta(t.socialVolume24h, t.socialVolume7dAgo);
    const rank = altRankDelta(t.altRank, t.altRank7dAgo);
    return social + 0.5 * rank;
  });
  const flowDeltas = tokens.map((t) => {
    const volume = logDelta(t.volume24hUsd, t.volume7dAgoUsd);
    const liquidity = logDelta(t.liquidityUsd, t.liquidity7dAgoUsd);
    return volume + liquidity;
  });

  const attZ = zScores(attentionDeltas);
  const flowZ = zScores(flowDeltas);

  const scored = tokens
    .map((t, i) => {
      const a = attZ[i] ?? 0;
      const f = flowZ[i] ?? 0;
      return {
        ...t,
        attentionDelta: attentionDeltas[i] ?? 0,
        flowDelta: flowDeltas[i] ?? 0,
        attentionZ: a,
        flowZ: f,
        mirageScore: a - f,
        class: classify(a, f),
      };
    })
    .sort((x, y) => y.mirageScore - x.mirageScore);

  return [...scored, ...newborns];
};
