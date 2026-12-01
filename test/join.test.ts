import { describe, expect, it } from "vitest";
import { joinUniverse, type GeckoToken, type LunarCoin } from "../pipeline/join.js";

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

describe("joinUniverse", () => {
  it("joins by symbol case-insensitively", () => {
    const { tokens, dropped } = joinUniverse([gecko({ symbol: "abc" })], [lunar({ symbol: "ABC" })]);
    expect(tokens).toHaveLength(1);
    expect(dropped).toHaveLength(0);
  });

  it("drops tokens without social coverage", () => {
    const { tokens, dropped } = joinUniverse([gecko({ symbol: "NOCOV" })], [lunar({})]);
    expect(tokens).toHaveLength(0);
    expect(dropped[0]?.reason).toContain("no LunarCrush coverage");
  });

  it("drops ticker collisions on market cap mismatch", () => {
    const { tokens, dropped } = joinUniverse(
      [gecko({ marketCapUsd: 5_000_000, fdvUsd: null })],
      [lunar({ marketCapUsd: 2_000_000_000 })],
    );
    expect(tokens).toHaveLength(0);
    expect(dropped[0]?.reason).toContain("ticker collision");
  });

  it("joins on symbol alone when a side has no market cap", () => {
    const { tokens } = joinUniverse(
      [gecko({ marketCapUsd: null, fdvUsd: null })],
      [lunar({ marketCapUsd: 2_000_000_000 })],
    );
    expect(tokens).toHaveLength(1);
  });

  it("threads liquidity history by address", () => {
    const history = new Map([["addr1", 321_000]]);
    const { tokens } = joinUniverse([gecko({})], [lunar({})], history);
    expect(tokens[0]?.liquidity7dAgoUsd).toBe(321_000);
  });

  it("prefers the market-cap-compatible candidate among collisions", () => {
    const { tokens } = joinUniverse(
      [gecko({ marketCapUsd: 10_000_000, fdvUsd: null })],
      [
        lunar({ marketCapUsd: 3_000_000_000, socialVolume24h: 999 }),
        lunar({ marketCapUsd: 9_000_000, socialVolume24h: 123 }),
      ],
    );
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.socialVolume24h).toBe(123);
  });
});
