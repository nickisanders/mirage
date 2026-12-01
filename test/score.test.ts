import { describe, expect, it } from "vitest";
import { altRankDelta, classify, logDelta, scoreUniverse } from "../pipeline/score.js";
import type { TokenSnapshot } from "../pipeline/types.js";

const token = (overrides: Partial<TokenSnapshot>): TokenSnapshot => ({
  symbol: "TKN",
  name: "Token",
  address: "addr",
  priceUsd: 1,
  marketCapUsd: 1_000_000,
  liquidityUsd: 100_000,
  volume24hUsd: 100_000,
  volume7dAgoUsd: 100_000,
  volumeBaselineDays: 7,
  liquidity7dAgoUsd: null,
  socialVolume24h: 10_000,
  socialVolume7dAgo: 10_000,
  altRank: 500,
  altRank7dAgo: 500,
  galaxyScore: 50,
  ...overrides,
});

describe("logDelta", () => {
  it("is zero with no history", () => {
    expect(logDelta(100, null)).toBe(0);
  });
  it("is positive for growth, negative for decay", () => {
    expect(logDelta(200, 100)).toBeGreaterThan(0);
    expect(logDelta(50, 100)).toBeLessThan(0);
  });
  it("tolerates zeros", () => {
    expect(logDelta(0, 0)).toBe(0);
    expect(Number.isFinite(logDelta(1000, 0))).toBe(true);
  });
});

describe("altRankDelta", () => {
  it("rank improvement (lower rank) is positive", () => {
    expect(altRankDelta(50, 500)).toBeGreaterThan(0);
  });
  it("rank decay is negative", () => {
    expect(altRankDelta(500, 50)).toBeLessThan(0);
  });
  it("missing ranks are neutral", () => {
    expect(altRankDelta(null, 100)).toBe(0);
    expect(altRankDelta(100, null)).toBe(0);
  });
});

describe("classify", () => {
  it("high attention + flat flow = mirage", () => {
    expect(classify(2, 0)).toBe("mirage");
  });
  it("high flow + flat attention = accumulation", () => {
    expect(classify(0, 2)).toBe("accumulation");
  });
  it("both high = aligned", () => {
    expect(classify(1.5, 1.2)).toBe("aligned");
  });
  it("both low = fading", () => {
    expect(classify(-1, -1.2)).toBe("fading");
  });
  it("middle = neutral", () => {
    expect(classify(0.1, -0.2)).toBe("neutral");
  });
});

describe("scoreUniverse", () => {
  it("ranks a hyped illiquid token above a quietly accumulating one", () => {
    const universe = [
      token({
        symbol: "HYPE",
        socialVolume24h: 1_000_000,
        socialVolume7dAgo: 10_000,
        altRank: 40,
        altRank7dAgo: 900,
        volume24hUsd: 90_000, // volume shrinking
        volume7dAgoUsd: 120_000,
      }),
      token({
        symbol: "QUIET",
        socialVolume24h: 10_500, // social flat
        volume24hUsd: 800_000, // volume exploding
        volume7dAgoUsd: 90_000,
      }),
      token({ symbol: "FLAT1" }),
      token({ symbol: "FLAT2" }),
    ];
    const scored = scoreUniverse(universe);
    expect(scored[0]?.symbol).toBe("HYPE");
    expect(scored[scored.length - 1]?.symbol).toBe("QUIET");
    expect(scored[0]?.mirageScore).toBeGreaterThan(0);
  });

  it("classes tokens without any flow baseline as newborn and keeps them out of the cross-section", () => {
    const universe = [
      token({ symbol: "OLD1", volume24hUsd: 500_000, volume7dAgoUsd: 100_000 }),
      token({ symbol: "OLD2", volume24hUsd: 80_000, volume7dAgoUsd: 120_000 }),
      token({ symbol: "DAYONE", volume24hUsd: 9_000_000, volume7dAgoUsd: null, volumeBaselineDays: null, liquidity7dAgoUsd: null, socialVolume7dAgo: null }),
    ];
    const scored = scoreUniverse(universe);
    const newborn = scored.find((t) => t.symbol === "DAYONE");
    expect(newborn?.class).toBe("newborn");
    expect(newborn?.mirageScore).toBe(0);
    // the two measurable tokens are z-scored against each other only
    expect(scored.find((t) => t.symbol === "OLD1")?.attentionZ).not.toBeNaN();
    expect(scored.filter((t) => t.class !== "newborn")).toHaveLength(2);
    // newborns sort after scored tokens
    expect(scored[scored.length - 1]?.symbol).toBe("DAYONE");
  });

  it("returns zeros for a degenerate universe", () => {
    const scored = scoreUniverse([token({}), token({ symbol: "B" })]);
    for (const t of scored) {
      expect(t.attentionZ).toBe(0);
      expect(t.flowZ).toBe(0);
      expect(t.class).toBe("neutral");
    }
  });
});
