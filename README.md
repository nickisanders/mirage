# Mirage

**Attention vs. money flow for Solana long-tail tokens.** When the crowd arrives but
the liquidity doesn't, it's a mirage.

Mirage cross-references two things that almost never get measured together:

- **Money flow**: 7-day change in onchain trading volume and pool liquidity for the
  top Solana tokens, from the CoinGecko onchain API.
- **Attention**: 7-day change in social interactions and AltRank, from LunarCrush.

Both are z-scored across the universe, and the gap between them is the **mirage
score**. Tokens sort into four quadrants:

| | flow up | flow down |
|---|---|---|
| **attention up** | aligned (real rally) | **mirage** (exit-liquidity zone) |
| **attention down** | **accumulation** (quiet buying) | fading |

The output is a dashboard (quadrant scatter, diverging score bars, full table) plus
an auto-written weekly note built from the same numbers: deterministic templates,
no LLM, so every claim in the note is exactly the pipeline's arithmetic.

Built for the Analytics track of the Long Tail hackathon (CoinGecko API x
Superteam), December 2026. Everything in this repo was built from December 1, 2026
onward.

## Run it

```bash
npm install
npm run refresh:sample   # offline demo: fixtures, no API keys needed
npm run site             # dashboard on http://localhost:3000
```

Live data:

```bash
cp .env.example .env     # add COINGECKO_API_KEY and LUNARCRUSH_API_KEY
npm run refresh
npm run site
```

Tests and types:

```bash
npm test
npm run typecheck
```

## How CoinGecko API is used

CoinGecko is the market-data backbone; every number on the flow axis comes from it:

- `GET /onchain/networks/solana/pools?sort=h24_volume_usd_desc&include=base_token`
  (paged): the universe. The top pools by 24h volume on Solana, aggregated per base
  token (liquidity and volume summed across a token's pools, price and caps from
  its deepest pool).
- `GET /onchain/networks/solana/pools/{address}/ohlcv/day`: per-token volume
  roughly 7 days ago, for the flow delta.
- Pool `reserve_in_usd` snapshots are stored in `history/` on every run; once
  snapshots are 5+ days old, liquidity change joins volume change in the flow
  metric. (The API reports current reserves, so the pipeline builds its own
  history by running daily via GitHub Actions.)

Market data is attributed to CoinGecko on the dashboard and in every generated
note, per the attribution guide.

## How Solana is used

The entire universe is Solana onchain data: tokens discovered from Solana DEX
pools via CoinGecko's onchain endpoints for the `solana` network, keyed by Solana
mint addresses, measuring Solana pool liquidity and volume. The product's question
("is this Solana token's hype backed by onchain money?") only exists on-chain.

## How LunarCrush is used

- `GET /public/coins/list/v1`: current social interactions, AltRank, and Galaxy
  Score for every tracked coin.
- `GET /public/coins/{symbol}/time-series/v2`: social interactions and AltRank
  ~7 days ago, fetched only for coins that survive the join.

The join is by symbol with a market-cap sanity check (within 5x when both sides
report one), so a long-tail Solana token never inherits the social stats of a
same-ticker token on another chain. Dropped tokens are listed in the dashboard
data with reasons.

## Repo layout

```
pipeline/   fetch (coingecko.ts, lunarcrush.ts), join.ts, score.ts, report.ts, refresh.ts
site/       static dashboard (no framework, no dependencies), reads site/data.json
fixtures/   sample API data so everything runs offline
history/    daily liquidity snapshots (committed by the refresh workflow)
reports/    generated weekly notes
test/       scoring + join unit tests (vitest)
```

The GitHub Actions workflow refreshes data daily and deploys `site/` to GitHub
Pages. With no API keys configured it falls back to sample fixtures, so forks
build out of the box.

## Methodology, honestly stated

- Attention delta = log-change in 24h social interactions over ~7d, blended with
  log AltRank improvement (half weight).
- Flow delta = log-change in 24h onchain volume over ~7d, plus log-change in pool
  liquidity once snapshot history exists.
- Both deltas are z-scored cross-sectionally; mirage score = attention z minus
  flow z. Classes use +-0.5 z and a gap of 1.
- This is a screening lens, not a trading signal. Social data is noisy, tickers
  collide, and a week is a long time on Solana. Not financial advice.

## Screenshots

Live data from December 1, 2026:

![Overview: class tiles and the attention-vs-flow quadrant scatter](docs/overview.jpg)

![Sharpest divergences and the auto-written weekly note](docs/divergences-and-note.jpg)

![Dark mode](docs/dark-mode.jpg)

## License

MIT. Market data by [CoinGecko](https://www.coingecko.com). Social data by
[LunarCrush](https://lunarcrush.com).
