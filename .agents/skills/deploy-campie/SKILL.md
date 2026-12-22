---
name: deploy-campie
description: >-
  Use when the user asks to commit, push to dev, deploy dev to prod, check
  production deployment status, or troubleshoot a Dokploy / Cloudflare Worker
  deployment for Campie (cz.campie.app).
---

# Deploy Campie (Dev & Production)

Standardized release procedure for `cz.campie.app` covering Git (`dev` / `main`),
Dokploy (`api` + `app` compose stack), and Cloudflare Workers (`apps/web`).

## Pre-flight checks

1. Inspect `git status` and `git diff --stat` to confirm which files belong in
   this release (avoid silently committing unrelated dirty work from another
   agent without listing it first).
2. Run quality gates (using Node >= 26):
   - `pnpm check-types`
   - `pnpm lint`
   - `pnpm format:check` (or `pnpm format` if needed)
   - `pnpm build`
   - Relevant Vitest suites (run `apps/api` integration tests with
     `BypassSandbox: true` since they connect to local PostgreSQL).

## Env-var & Compose parity gate (prevents broken Dokploy builds)

Before pushing to `dev` or promoting `dev` to `main`:

1. Check whether `deploy/.env.example`, `deploy/compose.yaml`, or
   `apps/api/src/core/config/env.schema.ts` changed since the target branch
   (`git diff origin/<target> -- deploy/ apps/api/src/core/config/`).
2. If any new env vars were added:
   - Ensure safe non-secret defaults exist in `deploy/compose.yaml` where
     appropriate.
   - Use the `dokploy` MCP (`compose-one`) to verify whether the target Dokploy
     service already defines the required keys (check key names only; never
     print secret values).
   - If keys are missing, stop and list the exact variable names needed before
     triggering the deploy.

## Git commit & push (run outside sandbox)

Git writes (`.git/index.lock`, `.git/FETCH_HEAD`) and SSH (`git push` / `fetch`)
fail inside the sandbox on this machine. Run them with `BypassSandbox: true`:

- **Dev deploy:** `git add <files>`, `git commit -m "<conventional commit>"`,
  `git push origin dev`.
- **Prod promotion:** fast-forward `main` to `dev` (`git fetch origin`,
  `git merge --ff-only origin/dev` on `main` or `git fetch . dev:main`), then
  `git push origin main`.

## Verify live deployment

1. Check Dokploy deployment status with `dokploy` MCP
   (`deployment-allByCompose`, and `deployment-readLogs` if status is not
   `done`).
2. If `apps/web` changed and automatic Cloudflare Git builds are not enabled
   for the target branch, deploy via `pnpm --filter web run deploy:dev` or
   `deploy:production` (outside sandbox).
3. Run live HTTP health checks (outside sandbox):
   - `curl -fsSI https://campie.cz/`
   - `curl -fsSI https://app.campie.cz/`
   - Confirm 200/expected status (not 404 or 502) before reporting done.
