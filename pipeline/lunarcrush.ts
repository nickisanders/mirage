// LunarCrush API v4 client.
// Note: the API answers 403 without a User-Agent header.
import type { LunarCoin } from "./join.js";

const BASE = "https://lunarcrush.com/api4";

const get = async (apiKey: string, path: string): Promise<unknown> => {
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "User-Agent": "mirage-radar/0.1 (+https://github.com/nickisanders/mirage)",
    },
  });
  if (!res.ok) {
    throw new Error(`LunarCrush ${path} -> HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  return res.json();
};

const numOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Full coins list with current social stats. One call, covers thousands of
 * coins; we join against it by symbol.
 */
export const fetchLunarCoins = async (apiKey: string): Promise<LunarCoin[]> => {
  const payload: any = await get(apiKey, "/public/coins/list/v1?limit=0");
  const coins: LunarCoin[] = [];
  for (const row of payload?.data ?? []) {
    if (!row?.symbol) continue;
    coins.push({
      symbol: String(row.symbol),
      name: String(row.name ?? row.symbol),
      marketCapUsd: numOrNull(row.market_cap),
      socialVolume24h: numOrNull(row.interactions_24h) ?? 0,
      socialVolume7dAgo: null, // filled by fetchSocialHistory for joined tokens only
      altRank: numOrNull(row.alt_rank),
      altRank7dAgo: numOrNull(row.alt_rank_previous),
      galaxyScore: numOrNull(row.galaxy_score),
    });
  }
  return coins;
};

/**
 * Daily time series for one coin: social interactions and AltRank ~7 days
 * ago. Only called for tokens that survived the join, to stay well under
 * rate limits.
 */
export const fetchSocialHistory = async (
  apiKey: string,
  symbol: string,
): Promise<{ socialVolume7dAgo: number | null; altRank7dAgo: number | null }> => {
  const payload: any = await get(
    apiKey,
    `/public/coins/${encodeURIComponent(symbol)}/time-series/v2?bucket=day&interval=1w`,
  );
  const rows: any[] = payload?.data ?? [];
  if (rows.length === 0) return { socialVolume7dAgo: null, altRank7dAgo: null };
  const oldest = rows[0];
  return {
    socialVolume7dAgo: numOrNull(oldest?.interactions),
    altRank7dAgo: numOrNull(oldest?.alt_rank),
  };
};
