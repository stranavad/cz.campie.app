---
name: episode-handoff
description: >-
  Use when turning a completed grill-with-docs design or set of issues in
  docs/issues/ into an implementation prompt or starting multi-issue episode
  execution, so each issue runs in an isolated subagent instead of one huge
  session.
---

# Multi-Issue Episode Handoff

Use this workflow after writing 2 or more issues in `docs/issues/` to prevent
context bloat, compactions, and late-session test loops.

## Rules

1. **One issue per subagent.** Never instruct a single agent to implement 3+
   issues sequentially in one flat conversation. Use an orchestrator pattern
   (`invoke_subagent` with `TypeName: "self"`) where each subagent implements
   one issue, runs its checks, commits, and returns a concise summary.
2. **Independent review per issue.** After each issue's implementer finishes,
   run a focused review subagent (`TypeName: "research"` or `code-review`
   skill) on `git diff` against `AGENTS.md` and the issue acceptance criteria.
   If calling an external CLI reviewer (e.g. `claude`), explicitly note that it
   must run with `BypassSandbox: true`.
3. **Include machine environment facts in every subagent brief:**
   - Repo root path (absolute).
   - Required commands that need `BypassSandbox: true` (`apps/api` integration
     tests, `git add`/`commit`/`push`, external CLIs).
   - Do not guess file paths: list the target module directory with `ls` or
     `rg --files` before calling `read_file`.
4. **End-of-episode deploy gate.** Include a final checklist item to verify
   `deploy/.env.example` / `deploy/compose.yaml` parity before pushing to `dev`.

## Prompt template to generate

When the user asks for an implementation prompt for issues `#A` through `#B`:

- Name the exact issue files (`docs/issues/<id>-*.md`) and execution order
  respecting `Blocked by:`.
- Instruct the lead agent to spawn one `self` subagent per issue, wait for its
  verification (`check-types`, `lint`, `test`, `format:check`), run a review
  gate, and only then advance to the next issue.
- Specify that the lead agent itself stays thin (coordination, diff check,
  final Dokploy env-var check, and git push).
