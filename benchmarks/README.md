# Benchmarks

Evidence that Archora Context reduces architectural debt in AI-authored changes.

- [`RESULTS.md`](./RESULTS.md) — latest run.

## Reproduce

```bash
npm run benchmark                       # default repo set (local Archora repos)
node scripts/benchmark.mjs <repo> ...   # your own repos
```

## What it measures

An architecture-blind agent adds imports without knowing the layer graph. Using
the exact `archora_check_edit` classification (cycle / layer / server→client
leak), per repo:

1. **Guardrail completeness** — of the architectural defects already in the repo
   (every cycle and layer-violation edge), how many `check_edit` would have
   flagged at the moment the agent wrote them.
2. **Blind-agent debt rate** — of N plausible new imports (uniform random over
   non-existing module pairs, seeded for reproducibility), how many introduce
   debt. With Context every one is flagged before the file is written; without
   it they ship and surface at review / CI.

The script's edge classification is identical to `src/tools/checkEdit.ts`; each
run includes a parity check that compares a sample of its verdicts against the
live MCP server.

## Honest caveats

- Candidate imports are sampled uniformly over module pairs. Real agent edits
  skew toward "import this useful thing", which includes more upward/cross-layer
  attempts — so the field debt rate is plausibly higher, not lower.
- On non-FSD repos, folders are not layers, so layer rules are sparse and cycle
  detection carries the guardrail. Layer overrides raise coverage there.
