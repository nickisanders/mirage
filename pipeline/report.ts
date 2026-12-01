import type { RadarData, ScoredToken } from "./types.js";

const fmtUsd = (n: number | null): string => {
  if (n === null) return "n/a";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
};

const line = (t: ScoredToken): string =>
  `- **${t.symbol}** (${t.name}): mirage score ${t.mirageScore.toFixed(2)}, ` +
  `attention z ${t.attentionZ.toFixed(2)} vs flow z ${t.flowZ.toFixed(2)}, ` +
  `liquidity ${fmtUsd(t.liquidityUsd)}, 24h volume ${fmtUsd(t.volume24hUsd)}`;

/**
 * Auto-written weekly note: the "media" half of the product. Deterministic
 * template, no LLM, so the numbers are always exactly the pipeline's numbers.
 */
export const writeWeeklyNote = (data: Omit<RadarData, "weeklyNote">): string => {
  const mirages = data.tokens.filter((t) => t.class === "mirage").slice(0, 5);
  const accumulation = data.tokens
    .filter((t) => t.class === "accumulation")
    .sort((a, b) => a.mirageScore - b.mirageScore)
    .slice(0, 5);
  const aligned = data.tokens.filter((t) => t.class === "aligned").slice(0, 3);

  const date = data.generatedAt.slice(0, 10);
  const parts: string[] = [
    `# Mirage weekly: Solana attention vs. money flow (${date})`,
    "",
    `Universe: top ${data.universeSize} Solana tokens by onchain volume, ` +
      `${data.tokens.length} with social coverage.`,
    "",
  ];

  parts.push("## Hype without money behind it");
  parts.push(
    mirages.length > 0
      ? "Attention is climbing while onchain flow is flat or draining. Historically the exit-liquidity zone.\n\n" +
          mirages.map(line).join("\n")
      : "No strong mirages this week: attention and money are moving together.",
  );
  parts.push("");

  parts.push("## Quiet accumulation");
  parts.push(
    accumulation.length > 0
      ? "Money is flowing in faster than anyone is talking about it.\n\n" +
          accumulation.map(line).join("\n")
      : "No quiet accumulation stood out this week.",
  );
  parts.push("");

  if (aligned.length > 0) {
    parts.push("## Moving together");
    parts.push(aligned.map(line).join("\n"));
    parts.push("");
  }

  const newborns = data.tokens.filter((t) => t.class === "newborn").slice(0, 5);
  if (newborns.length > 0) {
    parts.push("## Fresh out of the trenches");
    parts.push(
      "Launched since yesterday: too young to score, moving too much money to ignore.\n\n" +
        newborns
          .map(
            (t) =>
              `- **${t.symbol}** (${t.name}): ${fmtUsd(t.volume24hUsd)} volume on day one, ` +
              `liquidity ${fmtUsd(t.liquidityUsd)}` +
              (t.altRank ? `, AltRank ${t.altRank}` : ""),
          )
          .join("\n"),
    );
    parts.push("");
  }

  parts.push("---");
  parts.push(
    "Methodology: attention = 7d change in LunarCrush social interactions blended with AltRank movement; " +
      "flow = 7d change in CoinGecko onchain volume and pool liquidity; both z-scored across the universe. " +
      "Mirage score = attention z minus flow z.",
  );
  parts.push("");
  parts.push("Market data by [CoinGecko](https://www.coingecko.com). Social data by [LunarCrush](https://lunarcrush.com).");

  return parts.join("\n");
};
