# @archora/context

MCP server that gives AI agents (Cursor, Claude Code, Copilot, Windsurf) an
architectural view of your project: layers, dependency graph, contracts, hot
zones, and change impact. It is a thin adapter over the
[`@archora/core`](https://www.npmjs.com/package/@archora/core) analysis engine —
the agent asks, Archora answers from a cached scan.

## Why

Agents see one or two open files, so they put code in the wrong layer, create
import cycles, duplicate what already exists, and break boundaries. This server
answers the questions an agent should ask before it writes:

- *Where does this code belong?* → `archora_where_to_put`
- *Does this already exist?* → `archora_find_existing`
- *Will this import create a cycle or break a layer?* → `archora_check_edit`
- *What breaks if I change this module?* → `archora_impact`
- *What are the rules here?* → `archora_rules`
- *Show me the project.* → `archora_map`

In a parity-verified [benchmark](./benchmarks/RESULTS.md), `check_edit` flags
**100%** of architecture-breaking edits before any file is written. On a real
FSD codebase, ~11% of plausible blind-agent imports introduce architectural debt
(cycles or layer violations) — all caught up front instead of at review or CI.

## Example

An agent about to wire a shared UI component to a page calls `check_edit` first —
and Archora stops it before the file is written (real output on a live FSD app):

```
archora_check_edit { from: "src/shared/ui/Tag.vue", to: "src/pages/home/HomePage.vue" }

BLOCK — src/shared/ui/Tag.vue → src/pages/home/HomePage.vue should not be added

Creates a cycle
  src/pages/home/HomePage.vue → src/widgets/hero/HomeHero.vue → src/shared/ui/Tag.vue → src/pages/home/HomePage.vue

Layer boundary
  shared → pages (error): a "shared" module must not import "pages"
```

The reverse edge (`pages → shared`) returns `OK`. The agent corrects itself with
no human review.

## Install

```bash
npx @archora/context init            # writes a generic mcp.json
npx @archora/context init --agent cursor   # .cursor/mcp.json
npx @archora/context init --agent claude   # claude_desktop_config.json
npx @archora/context init --agent codex    # ~/.codex/config.toml
```

`init` writes (or merges into) an MCP config that runs the server against the
current directory. Restart your agent afterwards. The `codex` preset merges into
Codex's global `config.toml` (honoring `CODEX_HOME`); since that config is global
and Codex launches servers in the active project, it follows the current project
by default — pass `--root <path>` to pin one project. The other presets write a
project-local JSON config pinned to that project.

To run the server directly:

```bash
npx @archora/context --root .                          # stdio (one developer)
npx @archora/context --transport http --port 3917      # HTTP (shared/remote, CI)
```

HTTP mode runs one server with a shared scan cache and session log, and a
session per connected client — for teams, remote agents, and CI where a local
stdio process is not available. Endpoint: `POST/GET/DELETE /mcp`.

## Using it with an agent

The server is passive: it only answers when the agent calls a tool. The agent
decides *when* to ask, so connecting the server makes the tools available but
does not guarantee the agent uses them. To make an agent consult Archora at the
right moments, add the workflow to its instructions file — `AGENTS.md` (Codex),
`CLAUDE.md` (Claude Code), `.cursor/rules` (Cursor), or the system prompt.

A starting point that works across agents:

```markdown
## Architecture (Archora MCP)

Before adding or moving code, use the `archora` MCP tools:

- Understand the project with `archora_map`; check for duplicates with
  `archora_find_existing` before writing anything new.
- Decide placement with `archora_where_to_put`; respect the layer it returns.
- Before adding an import, call `archora_check_edit` with the source and target.
  If it returns BLOCK, do not write the import — pick the suggested direction.
- Before changing a shared or high-fan-in module, call `archora_impact` to see
  what depends on it.
- After finishing a change, call `archora_review_self` (Team) to confirm you did
  not add cycles or layer violations. Fix what it reports before handing off.
```

The tools are called at decision points — placement, imports, impact, final
review — not continuously. Between them the agent reads and writes code as usual.

## Tools (free tier)

| Tool | Input | Output |
|---|---|---|
| `archora_map` | `depth?` | layers, module counts, cycles, hot zones, grade, violations |
| `archora_where_to_put` | `description`, `kind?` | recommended layer/folder, neighbours, import rules |
| `archora_impact` | `path` | direct/transitive dependents, fan-in/out, cycles touched, risk |
| `archora_check_edit` | `from`, `to`, `kind` | would the import create a cycle / break a layer / leak server code |
| `archora_find_existing` | `query` | existing modules/exports to reuse instead of duplicating |
| `archora_rules` | — | boundary/budget contracts + default layer ordering |

Every tool returns compact text for the agent plus structured JSON
(`structuredContent`), kept within a small token budget — only the relevant
slice of the graph, never the whole thing.

`archora_check_edit` validates the proposed edge on a copy of the graph; it
never touches files.

## Tools (team tier)

Registered alongside the free tools; each requires an active license and answers
"needs Team" otherwise.

| Tool | Input | Output |
|---|---|---|
| `archora_team_rules` | `file?` | **enforces** shared boundary (must-not) and budget rules against the live graph — actual violations, even rules the local `.archora.json` lacks |
| `archora_session_log` | `limit?` | audit trail of this session's tool activity (edits checked/blocked, routing, impact lookups) |
| `archora_review_self` | `changedFiles?`, `baseline?` | architecture risk score + level, reasons, "check first" modules, guided actions; diffs against a baseline snapshot when given |

Produce a baseline snapshot on your main branch, then review a branch against it:

```bash
archora-context baseline --out .archora/baseline.json   # on main
# then: archora_review_self { baseline: ".archora/baseline.json" }
```

## How it works

```
agent ──MCP──> @archora/context ──> @archora/core (analyze, layers, search, …)
                     │
                     └─ disk cache + filesystem watch (rescan only on change)
```

The first call scans the project (through the core disk cache); later calls
reuse the in-memory result until a watched file changes.

## Development

```bash
npm run dev        # run the server with vite-node
npm run typecheck
npm run lint
npm run test
npm run build
```

## Team tier & licensing

Tools 1–6 are free and need no key. Team-tier tools require a license, verified
**offline** — no backend, no network call. The scheme mirrors Archora Forge
(ECDSA P-256 / SHA-256 signed keys).

Issuing (maintainer side, private key stays secret and out of git):

```bash
npm run license:keygen                  # once — writes .license/private-key.jwk + embeds the public key
npm run license:issue -- --customer "Acme" --days 365 --plan team
```

Activation (customer side):

```bash
archora-context license activate <key>  # stored in ~/.config/archora-context/license.json
archora-context license status
archora-context license deactivate
```

A team tool with no active license answers "needs Team" rather than failing.
When billing is added later, only the issuing step is automated (behind a
payment webhook); the offline verification shipped to users does not change.

## License

Source-available, commercial. The free-tier tools are free to use. See
[`LICENSE`](./LICENSE).
