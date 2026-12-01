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

/**
 * 24h volume roughly 7 days ago for one token's main pool, from daily OHLCV.
 * Returns null when the pool is younger than a week.
 */
export const fetchVolume7dAgo = async (
  apiKey: string,
  poolAddress: string,
): Promise<number | null> => {
  const payload: any = await get(
    apiKey,
    `/onchain/networks/${NETWORK}/pools/${poolAddress}/ohlcv/day?aggregate=1&limit=8`,
  );
  const candles: unknown[][] = payload?.data?.attributes?.ohlcv_list ?? [];
  if (candles.length < 8) return null;
  // ohlcv_list is newest-first: [timestamp, o, h, l, c, volume]
  const oldest = candles[candles.length - 1];
  return oldest ? num(oldest[5]) : null;
};
