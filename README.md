# swift-diff

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/jrdrwn/swift-diff/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/jrdrwn/swift-diff/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0 — exact Myers line diffs at a fraction of the CPU time. It interns every distinct line to an integer once, runs Myers's greedy search on integers with a flat trace, and walks the trace back to the one edit script the reference's tie-break picks, so the patch it returns is byte-identical to the house baseline's for every input. No dependencies, no network, nothing read from outside the repository.

## Run it

```sh
MAKEFUN_INPUT_DIR=<cases dir> MAKEFUN_OUTPUT_DIR=<output dir> node main.ts
```

`main.ts` reads `<cases dir>/cases.json`, answers each case with `run()` from `solve.js`, and writes `<output dir>/answers.json`. Without the variables it reads `/input/cases.json` and writes `/output/answers.json`, as the harness does.

---

<sub>Entered on [make.fun](https://make.fun/?ref=jrdrwn&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
