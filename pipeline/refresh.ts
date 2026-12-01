// Orchestrator: pull CoinGecko onchain + LunarCrush social data, join, score,
// and write site/data.json plus a weekly note.
//
//   npm run refresh            live APIs (needs COINGECKO_API_KEY + LUNARCRUSH_API_KEY)
//   npm run refresh:sample     offline, uses fixtures/ (no keys needed)
import "dotenv/config";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join as joinPath } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchSolanaUniverse, fetchVolume7dAgo } from "./coingecko.js";
import { fetchLunarCoins, fetchSocialHistory } from "./lunarcrush.js";
import { joinUniverse, type GeckoToken, type LunarCoin } from "./join.js";
import { scoreUniverse } from "./score.js";
import { writeWeeklyNote } from "./report.js";
import type { RadarData } from "./types.js";

const ROOT = joinPath(dirname(fileURLToPath(import.meta.url)), "..");
const HISTORY_DIR = joinPath(ROOT, "history");
const SAMPLE = process.argv.includes("--sample");

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name} (or run with --sample)`);
  return value;
};

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

/** Oldest liquidity snapshot between 5 and 10 days old, per token address. */
const loadLiquidityHistory = (): Map<string, number> => {
  mkdirSync(HISTORY_DIR, { recursive: true });
  const files = readdirSync(HISTORY_DIR).filter((f) => /^liquidity-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  const now = Date.now();
  for (const file of files) {
    const date = file.slice("liquidity-".length, -".json".length);
    const ageDays = (now - Date.parse(date)) / 86_400_000;
    if (ageDays >= 5 && ageDays <= 10) {
      return new Map(Object.entries(readJson<Record<string, number>>(joinPath(HISTORY_DIR, file))));
    }
  }
  return new Map();
};

const saveLiquiditySnapshot = (tokens: GeckoToken[]): void => {
  mkdirSync(HISTORY_DIR, { recursive: true });
  const today = new Date().toISOString().slice(0, 10);
  const snapshot = Object.fromEntries(tokens.map((t) => [t.address, t.liquidityUsd]));
  writeFileSync(joinPath(HISTORY_DIR, `liquidity-${today}.json`), JSON.stringify(snapshot, null, 2));
};

/** Run `fn` over items with a small concurrency cap, tolerating per-item failures. */
const mapLimit = async <T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<(R | null)[]> => {
  const results: (R | null)[] = new Array(items.length).fill(null);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      const item = items[i];
      if (item === undefined) continue;
      try {
        results[i] = await fn(item);
      } catch (err) {
        console.warn(`  warn: ${(err as Error).message}`);
      }
    }
  });
  await Promise.all(workers);
  return results;
};

const loadData = async (): Promise<{ gecko: GeckoToken[]; lunar: LunarCoin[] }> => {
  if (SAMPLE) {
    console.log("sample mode: reading fixtures/, no API calls");
    return {
      gecko: readJson<GeckoToken[]>(joinPath(ROOT, "fixtures", "gecko-sample.json")),
      lunar: readJson<LunarCoin[]>(joinPath(ROOT, "fixtures", "lunar-sample.json")),
    };
  }

  const geckoKey = required("COINGECKO_API_KEY");
  const lunarKey = required("LUNARCRUSH_API_KEY");
  const universeSize = Number(process.env.MIRAGE_UNIVERSE_SIZE ?? 150);

  console.log(`pulling top ${universeSize} Solana pools from CoinGecko...`);
  const gecko = await fetchSolanaUniverse(geckoKey, universeSize);
  console.log(`  ${gecko.length} distinct tokens`);

  console.log("pulling 7d-ago volume from pool OHLCV...");
  await mapLimit(gecko, 5, async (t) => {
    if (!t.mainPoolAddress) return;
    const baseline = await fetchVolume7dAgo(geckoKey, t.mainPoolAddress);
    if (baseline) {
      t.volume7dAgoUsd = baseline.volumeUsd;
      t.volumeBaselineDays = baseline.daysAgo;
    }
  });

  console.log("pulling LunarCrush coins list...");
  const lunar = await fetchLunarCoins(lunarKey);
  console.log(`  ${lunar.length} coins with social data`);

  // Social history only for symbols that exist on both sides.
  const geckoSymbols = new Set(gecko.map((t) => t.symbol.toUpperCase()));
  const joined = lunar.filter((c) => geckoSymbols.has(c.symbol.toUpperCase()));
  console.log(`pulling 7d social history for ${joined.length} overlapping coins...`);
  await mapLimit(joined, 5, async (c) => {
    const h = await fetchSocialHistory(lunarKey, c.symbol);
    c.socialVolume7dAgo = h.socialVolume7dAgo;
    if (h.altRank7dAgo !== null) c.altRank7dAgo = h.altRank7dAgo;
  });

  return { gecko, lunar };
};

const { gecko, lunar } = await loadData();

const liquidityHistory = SAMPLE ? new Map<string, number>() : loadLiquidityHistory();
const { tokens, dropped } = joinUniverse(gecko, lunar, liquidityHistory);
const scored = scoreUniverse(tokens);

const base: Omit<RadarData, "weeklyNote"> = {
  generatedAt: new Date().toISOString(),
  universeSize: gecko.length,
  dropped,
  tokens: scored,
};
const data: RadarData = { ...base, weeklyNote: writeWeeklyNote(base) };

writeFileSync(joinPath(ROOT, "site", "data.json"), JSON.stringify(data, null, 2));
const noteName = `weekly-${data.generatedAt.slice(0, 10)}.md`;
mkdirSync(joinPath(ROOT, "reports"), { recursive: true });
writeFileSync(joinPath(ROOT, "reports", noteName), data.weeklyNote);
if (!SAMPLE) saveLiquiditySnapshot(gecko);

console.log(`\nscored ${scored.length} tokens (${dropped.length} dropped in join)`);
for (const cls of ["mirage", "accumulation", "aligned", "fading", "neutral", "newborn"] as const) {
  console.log(`  ${cls}: ${scored.filter((t) => t.class === cls).length}`);
}
console.log(`wrote site/data.json and reports/${noteName}`);
