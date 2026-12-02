# Fixtures

- `data/raw/` (gitignored, local only): live API responses recorded by `scripts/record-fixtures.mjs`. CoinGecko's
  terms allow publishing derived results, not raw data, so raw responses never enter git.
- `data/fixtures/` (committed): small synthetic responses in the same shape as the live ones, used by the tests.
  They are made up and say so in their `source` field; they are not market data.
