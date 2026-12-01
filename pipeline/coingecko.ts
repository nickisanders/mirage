// CoinGecko onchain (GeckoTerminal) client for the Solana network.
// Docs: https://docs.coingecko.com/docs/querying-onchain-data
import type { GeckoToken } from "./join.js";

const BASE = "https://pro-api.coingecko.com/api/v3";
const NETWORK = "solana";

const headers = (apiKey: string): Record<string, string> => ({
  accept: "application/json",
  "x-cg-pro-api-key": apiKey,
});

const get = async (apiKey: string, path: string): Promise<unknown> => {
  const res = await fetch(`${BASE}${path}`, { headers: headers(apiKey) });
  if (!res.ok) {
    throw new Error(`CoinGecko ${path} -> HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  return res.json();
};

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : 0;
};

const numOrNull = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

interface PoolRow {
  tokenAddress: string;
  tokenSymbol: string;
  tokenName: string;
  poolAddress: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const parsePoolsPage = (payload: any): PoolRow[] => {
  const included = new Map<string, any>();
  for (const inc of payload.included ?? []) included.set(inc.id, inc);

  const rows: PoolRow[] = [];
  for (const pool of payload.data ?? []) {
    const attrs = pool.attributes ?? {};
    const baseRel = pool.relationships?.base_token?.data?.id;
    const base = baseRel ? included.get(baseRel) : undefined;
    const baseAttrs = base?.attributes ?? {};
    const address: string | undefined = baseAttrs.address;
    if (!address) continue;
    rows.push({
      tokenAddress: address,
      tokenSymbol: String(baseAttrs.symbol ?? "").trim(),
      tokenName: String(baseAttrs.name ?? "").trim(),
      poolAddress: String(attrs.address ?? ""),
      priceUsd: num(attrs.base_token_price_usd),
      liquidityUsd: num(attrs.reserve_in_usd),
      volume24hUsd: num(attrs.volume_usd?.h24),
      marketCapUsd: numOrNull(attrs.market_cap_usd),
      fdvUsd: numOrNull(attrs.fdv_usd),
    });
  }
  return rows;
};

/**
 * Pull the top Solana pools by 24h volume and aggregate them per base token.
 * Several pools for one token sum liquidity and volume; price and caps come
 * from the deepest pool.
 */
export const fetchSolanaUniverse = async (
  apiKey: string,
  universeSize: number,
): Promise<GeckoToken[]> => {
  const pages = Math.ceil(universeSize / 20); // onchain endpoints return 20 pools/page
  const rows: PoolRow[] = [];
  for (let page = 1; page <= pages; page++) {
    const payload = await get(
      apiKey,
      `/onchain/networks/${NETWORK}/pools?page=${page}&sort=h24_volume_usd_desc&include=base_token`,
    );
    const parsed = parsePoolsPage(payload);
    if (parsed.length === 0) break;
    rows.push(...parsed);
  }

  const byToken = new Map<string, GeckoToken & { bestLiquidity: number }>();
  for (const row of rows) {
    if (!row.tokenSymbol) continue;
    const existing = byToken.get(row.tokenAddress);
    if (!existing) {
      byToken.set(row.tokenAddress, {
        symbol: row.tokenSymbol,
        name: row.tokenName,
        address: row.tokenAddress,
        priceUsd: row.priceUsd,
        marketCapUsd: row.marketCapUsd,
        fdvUsd: row.fdvUsd,
        liquidityUsd: row.liquidityUsd,
        volume24hUsd: row.volume24hUsd,
        volume7dAgoUsd: null,
        mainPoolAddress: row.poolAddress,
        bestLiquidity: row.liquidityUsd,
      });
    } else {
      existing.liquidityUsd += row.liquidityUsd;
      existing.volume24hUsd += row.volume24hUsd;
      if (row.liquidityUsd > existing.bestLiquidity) {
        existing.bestLiquidity = row.liquidityUsd;
        existing.priceUsd = row.priceUsd;
        existing.marketCapUsd = row.marketCapUsd;
        existing.fdvUsd = row.fdvUsd;
        existing.mainPoolAddress = row.poolAddress;
      }
    }
  }

  return [...byToken.values()].map(({ bestLiquidity: _ignored, ...token }) => token);
};

export interface VolumeBaseline {
  volumeUsd: number;
  /** How many days back the baseline candle sits (7 for a full week). */
  daysAgo: number;
}

/**
 * Pick the baseline candle from a newest-first daily OHLCV list: 7 days back
 * when the pool has a full week, otherwise the pool's oldest FULL day. The
 * very oldest candle of a young pool is its partial launch day, so it is
 * skipped. Pools with fewer than two full days have no usable baseline.
 */
export const pickVolumeBaseline = (candles: unknown[][]): VolumeBaseline | null => {
  if (candles.length < 3) return null;
  const idx = Math.min(7, candles.length - 2);
  const candle = candles[idx];
  if (!candle) return null;
  return { volumeUsd: num(candle[5]), daysAgo: idx };
};

/**
 * 24h volume roughly 7 days ago for one token's main pool, from daily OHLCV
 * (see pickVolumeBaseline for the young-pool fallback).
 */
export const fetchVolume7dAgo = async (
  apiKey: string,
  poolAddress: string,
): Promise<VolumeBaseline | null> => {
  const payload: any = await get(
    apiKey,
    `/onchain/networks/${NETWORK}/pools/${poolAddress}/ohlcv/day?aggregate=1&limit=10`,
  );
  // ohlcv_list is newest-first: [timestamp, o, h, l, c, volume]
  return pickVolumeBaseline(payload?.data?.attributes?.ohlcv_list ?? []);
};
