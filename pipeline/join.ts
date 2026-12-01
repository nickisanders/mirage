import type { TokenSnapshot } from "./types.js";

/** What we take from CoinGecko's Solana onchain data. */
export interface GeckoToken {
  symbol: string;
  name: string;
  address: string;
  priceUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  volume7dAgoUsd: number | null;
  /** Actual width of the volume baseline window in days (7 when a full week exists). */
  volumeBaselineDays?: number | null;
  /** Deepest pool for this token, used for OHLCV history lookups. */
  mainPoolAddress?: string;
}

/** What we take from LunarCrush's coins list + time series. */
export interface LunarCoin {
  symbol: string;
  name: string;
  marketCapUsd: number | null;
  socialVolume24h: number;
  socialVolume7dAgo: number | null;
  altRank: number | null;
  altRank7dAgo: number | null;
  galaxyScore: number | null;
}

export interface JoinResult {
  tokens: TokenSnapshot[];
  dropped: { symbol: string; reason: string }[];
}

/**
 * Not long-tail subjects: stablecoins, wrapped majors, liquid staking tokens,
 * and LP tokens. Their social chatter is plumbing, not a crowd forming, and
 * their flow numbers drown the z-scores for everything else.
 */
export const EXCLUDED_SYMBOLS = new Set([
  "USDC", "USDT", "USDS", "USDG", "USD1", "PYUSD", "FDUSD", "USDE", "DAI",
  "JUPUSD", "USDCE", "USDH", "UXD", "XAUT", "PAXG",
  "SOL", "WSOL", "CBBTC", "WBTC", "WETH", "TBTC", "ZBTC",
  "JITOSOL", "MSOL", "BSOL", "JUPSOL", "INF", "LST", "STSOL",
  "JLP",
]);

/**
 * Join by symbol, then sanity-check by market cap: two unrelated tokens often
 * share a ticker, and a long-tail Solana token must not inherit the social
 * stats of a $2B token on another chain. When both sides report a cap, they
 * must be within 5x of each other; a side with no cap joins on symbol alone,
 * flagged in `capChecked`.
 */
export const joinUniverse = (
  gecko: GeckoToken[],
  lunar: LunarCoin[],
  liquidityHistory: Map<string, number> = new Map(),
): JoinResult => {
  const bySymbol = new Map<string, LunarCoin[]>();
  for (const coin of lunar) {
    const key = coin.symbol.toUpperCase();
    const list = bySymbol.get(key) ?? [];
    list.push(coin);
    bySymbol.set(key, list);
  }

  const tokens: TokenSnapshot[] = [];
  const dropped: { symbol: string; reason: string }[] = [];

  for (const g of gecko) {
    if (EXCLUDED_SYMBOLS.has(g.symbol.toUpperCase())) {
      dropped.push({ symbol: g.symbol, reason: "excluded: stablecoin, wrapped major, LST, or LP token" });
      continue;
    }
    const candidates = bySymbol.get(g.symbol.toUpperCase()) ?? [];
    if (candidates.length === 0) {
      dropped.push({ symbol: g.symbol, reason: "no LunarCrush coverage" });
      continue;
    }

    const gCap = g.marketCapUsd ?? g.fdvUsd;
    const match = candidates.find((c) => {
      if (gCap === null || c.marketCapUsd === null || c.marketCapUsd === 0) return true;
      const ratio = gCap / c.marketCapUsd;
      return ratio > 0.2 && ratio < 5;
    });
    if (!match) {
      dropped.push({ symbol: g.symbol, reason: "market cap mismatch (ticker collision)" });
      continue;
    }

    // Several mints often share a symbol (copycat launches). They would all
    // inherit the same social stats, so keep only the deepest mint per symbol.
    const prior = tokens.findIndex((t) => t.symbol.toUpperCase() === g.symbol.toUpperCase());
    if (prior !== -1) {
      const keep = tokens[prior];
      if (
        keep &&
        (keep.liquidityUsd > g.liquidityUsd ||
          (keep.liquidityUsd === g.liquidityUsd && keep.volume24hUsd >= g.volume24hUsd))
      ) {
        dropped.push({ symbol: g.symbol, reason: "duplicate symbol: a deeper mint was kept" });
        continue;
      }
      tokens.splice(prior, 1);
      dropped.push({ symbol: g.symbol, reason: "duplicate symbol: a deeper mint was kept" });
    }

    tokens.push({
      symbol: g.symbol,
      name: g.name,
      address: g.address,
      priceUsd: g.priceUsd,
      marketCapUsd: gCap,
      liquidityUsd: g.liquidityUsd,
      volume24hUsd: g.volume24hUsd,
      volume7dAgoUsd: g.volume7dAgoUsd,
      volumeBaselineDays: g.volumeBaselineDays ?? null,
      liquidity7dAgoUsd: liquidityHistory.get(g.address) ?? null,
      socialVolume24h: match.socialVolume24h,
      socialVolume7dAgo: match.socialVolume7dAgo,
      altRank: match.altRank,
      altRank7dAgo: match.altRank7dAgo,
      galaxyScore: match.galaxyScore,
    });
  }

  return { tokens, dropped };
};
