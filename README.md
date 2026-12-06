# token-radar-20261206

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Tosenbergken/token-radar-20261206/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Tosenbergken/token-radar-20261206/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar: a comparable-sales radar for pre-token protocols. It reads a sealed DefiLlama snapshot, prices every protocol that records no token with the median market-cap-to-TVL multiple of the tightest comparable pool (category family first, market fallback), adjusted for seven-day growth and how long it has run with no token, ranks 226 protocols by implied value, and ships a static dashboard with per-protocol farm plans.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
