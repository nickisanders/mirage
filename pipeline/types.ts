/** A Solana token after joining CoinGecko onchain data with LunarCrush social data. */
export interface TokenSnapshot {
  symbol: string;
  name: string;
  /** Solana mint address (from CoinGecko onchain data). */
  address: string;
  priceUsd: number;
  marketCapUsd: number | null;
  /** Current pool liquidity (reserve USD, summed over top pools). */
  liquidityUsd: number;
  /** 24h trading volume across tracked pools. */
  volume24hUsd: number;
  /** 24h volume ~7 days ago, from pool OHLCV. Null until history exists. */
  volume7dAgoUsd: number | null;
  /** Actual width of the volume baseline window in days; young pools use their oldest full day. */
  volumeBaselineDays: number | null;
  /** Liquidity ~7 days ago, from our own snapshots. Null until history exists. */
  liquidity7dAgoUsd: number | null;
  /** LunarCrush social interactions, trailing 24h. */
  socialVolume24h: number;
  /** Social interactions ~7 days ago. */
  socialVolume7dAgo: number | null;
  /** LunarCrush AltRank (lower = more attention). */
  altRank: number | null;
  altRank7dAgo: number | null;
  galaxyScore: number | null;
}

export type DivergenceClass =
  | "mirage" // attention up, money flow flat or draining
  | "accumulation" // money flow up, attention flat: quiet buying
  | "aligned" // both up: a real rally (or both crowded)
  | "fading" // both down
  | "neutral"
  | "newborn"; // launched too recently to have a flow baseline; not scored

export interface ScoredToken extends TokenSnapshot {
  /** Log-change in social attention over ~7d. */
  attentionDelta: number;
  /** Log-change in money flow (volume, plus liquidity when history exists) over ~7d. */
  flowDelta: number;
  /** Cross-sectional z-score of attentionDelta. */
  attentionZ: number;
  /** Cross-sectional z-score of flowDelta. */
  flowZ: number;
  /** attentionZ - flowZ. High = hype without money behind it. */
  mirageScore: number;
  class: DivergenceClass;
}

export interface RadarData {
  generatedAt: string;
  universeSize: number;
  /** Tokens dropped during the join, with reasons, for transparency. */
  dropped: { symbol: string; reason: string }[];
  tokens: ScoredToken[];
  weeklyNote: string;
}
