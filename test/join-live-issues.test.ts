// Regression tests for the issues the first live run surfaced.
import { describe, expect, it } from "vitest";
import { EXCLUDED_SYMBOLS, joinUniverse, type GeckoToken, type LunarCoin } from "../pipeline/join.js";
import { pickVolumeBaseline } from "../pipeline/coingecko.js";

const gecko = (overrides: Partial<GeckoToken>): GeckoToken => ({
  symbol: "TKN",
  name: "Token",
  address: "addr1",
  priceUsd: 1,
  marketCapUsd: 10_000_000,
  fdvUsd: 12_000_000,
  liquidityUsd: 500_000,
  volume24hUsd: 250_000,
  volume7dAgoUsd: null,
  ...overrides,
});

const lunar = (overrides: Partial<LunarCoin>): LunarCoin => ({
  symbol: "TKN",
  name: "Token",
  marketCapUsd: 11_000_000,
  socialVolume24h: 5_000,
  socialVolume7dAgo: 4_000,
  altRank: 700,
  altRank7dAgo: 650,
  galaxyScore: 50,
  ...overrides,
});

describe("exclusions", () => {
  it("drops stablecoins and wrapped majors regardless of social coverage", () => {
    const { tokens, dropped } = joinUniverse(
      [gecko({ symbol: "USDC" }), gecko({ symbol: "cbBTC", address: "addr2" })],
      [lunar({ symbol: "USDC" }), lunar({ symbol: "CBBTC" })],
    );
    expect(tokens).toHaveLength(0);
    expect(dropped.every((d) => d.reason.includes("excluded"))).toBe(true);
  });

  it("keeps the exclusion list upper-cased for lookups", () => {
    for (const s of EXCLUDED_SYMBOLS) expect(s).toBe(s.toUpperCase());
  });
});

describe("pickVolumeBaseline", () => {
  const candle = (vol: number): unknown[] => [0, 1, 1, 1, 1, vol];

  it("uses the 7-days-back candle for a mature pool", () => {
    const candles = Array.from({ length: 10 }, (_, i) => candle(100 + i));
    expect(pickVolumeBaseline(candles)).toEqual({ volumeUsd: 107, daysAgo: 7 });
  });

  it("falls back to the oldest full day for a young pool, skipping the launch candle", () => {
    // 4 candles = today + 3 days; oldest (index 3) is the partial launch day
    const candles = [candle(900), candle(800), candle(700), candle(50)];
    expect(pickVolumeBaseline(candles)).toEqual({ volumeUsd: 700, daysAgo: 2 });
  });

  it("returns null for pools without two full days", () => {
    expect(pickVolumeBaseline([candle(1), candle(2)])).toBeNull();
    expect(pickVolumeBaseline([])).toBeNull();
  });
});

describe("duplicate mints sharing a symbol", () => {
  it("keeps only the deepest mint", () => {
    const { tokens, dropped } = joinUniverse(
      [
        gecko({ symbol: "STEADY", address: "mint-shallow", liquidityUsd: 1_000 }),
        gecko({ symbol: "STEADY", address: "mint-deep", liquidityUsd: 900_000 }),
        gecko({ symbol: "steady", address: "mint-mid", liquidityUsd: 50_000 }),
      ],
      [lunar({ symbol: "STEADY" })],
    );
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.address).toBe("mint-deep");
    expect(dropped.filter((d) => d.reason.includes("duplicate"))).toHaveLength(2);
  });

  it("ties on liquidity break by volume", () => {
    const { tokens } = joinUniverse(
      [
        gecko({ symbol: "DUP", address: "a", liquidityUsd: 0, volume24hUsd: 9_000_000 }),
        gecko({ symbol: "DUP", address: "b", liquidityUsd: 0, volume24hUsd: 100 }),
      ],
      [lunar({ symbol: "DUP" })],
    );
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.address).toBe("a");
  });
});
