# PeptideStock Roadmap

Practice and portfolio backend (NestJS 11, TypeORM, MySQL, pnpm). Fake data only.
Hours are estimates. Pace: about 20 h/week (1 h weekdays, 8 to 9 h weekend days).

_Last updated: 2026-12-02_

## Done

- [x] Product module (create, update, get-one, list, soft delete)
- [x] Inventory module (ledger, `applyStockChange` helper, set-stock, threshold, history, initial stock)
- [x] Rate limiting (`@nestjs/throttler`) + e2e tests
- [x] Helmet + CORS
- [x] TypeORM migrations (`synchronize: false`, data source in `src/database/data-source.ts`)

## Phase order

| # | Phase | Est. | Target |
|---|---|---|---|
| 0 | Cleanup: small leftovers ✅ | ~1 h | Week 1 |
| 1 | Docker (Lessons 2 to 9) | 12 to 15 h | Weeks 1 to 2 |
| 2 | Hardening ✅ | 3 to 4 h | Week 2 |
| 3 | Better Auth (manual checks; automated tests are a separate task) ✅ done, in PR | | Weeks 3 to 4 |
| 4 | AWS learning + first deploy | 40 to 70 h | Weeks 5 to 8 (first deploy ~late Dec) |
| 5 | Sales rep foundation | 8 to 12 h | January |
| 6 | Orders | 30 to 40 h | |
| 7 | Commission | 25 to 40 h | |
| 8 | Frontend + portfolio polish | 30 to 50 h | |

### Why this order

- **Cleanup first:** small, quick fixes and a proof that the compiled build (`node dist/main`) runs, since that's what Docker will run.
- **Docker before Better Auth:** the Dockerfile and Compose setup don't depend on auth, and Docker gives a throwaway MySQL to test the auth migrations safely.
- **Better Auth before AWS:** it will likely change the user id type (`created_by`, `performed_by` FKs) and move to cookies (CORS `credentials`, cookie flags, CSRF). Doing that on a deployed database is much harder, so deploy once with the final auth.
- **Deploy before orders:** every later feature then also practices deploys, logs and debugging, and it gives a live project to show on the KPI board.
- **Reps → orders → commission:** commission rules can't be tested without real orders.

## Phase 0: Cleanup

- [x] Proof the build runs: `pnpm build` → `node dist/main` starts
- [x] Fix `signup` not awaiting `save` (`users.service.ts`)
- [x] Pin `@nestjs/mapped-types` (was `"*"`)
- [x] Keep one hashing lib (removed unused `argon2`, kept `bcrypt`)
- [x] Remove unused imports (35 in 25 files)
- [ ] `console.log`s: kept for now on purpose; remove before deploy (Phase 4)
- [ ] 7 unused variables (`updatedProduct`, `_`, `productId`, ...): optional

### Nice to have (not a blocker)

- [ ] Replace `from 'src/...'` with relative paths (26 files on 2026-11-24), then remove `paths` from `tsconfig.json` and the Jest `moduleNameMapper`
  - Verified 2026-11-24: `nest build` rewrites `src/...` into relative paths in `dist/` (0 `require("src/...")` left), so Docker is **not** blocked. Plain `tsc` would not rewrite them.

## Phase 1: Docker

- [x] 1. Mental model + first containers
- [x] 2. Env vars, ports, volumes (MySQL in a container)
- [x] 3. First Dockerfile + `.dockerignore`
- [x] 4. Layer caching (copy manifests first, `pnpm install --frozen-lockfile`)
- [x] 5. Docker Compose (app + MySQL)
- [x] 6. Compose networking (`DB_HOST` = service name) + healthchecks + `depends_on`
- [x] 7. Multi-stage build, pinned Node version (try 24.9+, see unit-test item in Phase 2), non-root user (watch `bcrypt` native build)
- [x] 8. Migrations in containers (separate step before app start; compiled data source, no ts-node)
- [x] 9. Debugging drills

Rules: no `.env` in the image, secrets only at run time.

## Phase 2: Hardening ✅ (done 2026-12-02)

- [x] Env validation: Zod schema in `src/config/env.schema.ts`, used by `ConfigModule` (`validationSchema`) and `data-source.ts` (`.pick()` for migrations)
- [x] Global exception filter (`APP_FILTER`): one shape `{ statusCode, error, message, path, timestamp }`, `ER_DUP_ENTRY` → 409, 500s logged with stack, extra `details` when a body has no `message`
- [x] `GET /health`: `@nestjs/terminus` DB ping, no JWT guard, `@SkipThrottle()`
- [x] `app.set('trust proxy', 1)` for running behind a load balancer
- ➡️ Unit tests moved to the start of Phase 3 (see below)

## Phase 3: Better Auth

Detailed plan: [AUTH_PLAN.md](AUTH_PLAN.md) (branch `husnain/better-auth`).

Order:

1. [x] Write the plan together (points below)
2. [x] Manual check script (`.http` / `curl`) for the auth flows, run after every step. Automated tests moved to a separate task (see below).
3. [x] Refactor to Better Auth (all steps in AUTH_PLAN §7 done; unhappy flows tested 2026-12-14)

Points to cover in the plan:

- Current auth: `JwtAuthGuard`, `RolesGuard`, `@Roles`, `@CurrentUser()`, `CurrentUserInterceptor`, numeric `user.id`
- User id type change and its effect on `created_by` / `performed_by` FKs + migrations
- Cookies: CORS `credentials: true` with explicit origins, `httpOnly` / `secure` / `sameSite`, CSRF
- Throttled routes (`/auth/signin`, `/auth/signup`) and their e2e tests
- Don't delete the current auth first; migrate step by step

Known bugs to fix here (found during Docker lessons):

- [x] ⚠️ `POST /users/signup` saves passwords **unhashed** and has no guard (found 2026-11-26). Fixed: route removed with the old auth
- [x] `/auth/signup` returns `user: {}` (nested object has no `@Expose`; needs a `UserResponseDto` + `@Type`). Fixed: route removed (no sign-up; invite only)
- [x] Failed sign-in / sign-up return `201` with `success: false`; should be `401` / `409` (found 2026-12-01). Fixed: Better Auth sign-in returns `401`

## Separate task: Test setup

Moved out of Phase 3 on 2026-12-03 so auth isn't blocked.

Findings (2026-12-03):

- The v12 `@nestjs/*` packages (`config`, `jwt`, `typeorm`) are **ESM-only**; Jest runs CommonJS → 10 of 13 suites fail with `Must use import to load ES Module`.
- `transformIgnorePatterns` (pnpm-aware: `/node_modules/(?!(\\.pnpm/)?@nestjs)`) + ts-jest `allowJs` fixes `config` and `jwt`.
- `@nestjs/typeorm` still fails: `dist/common/typeorm-compat.js` uses `import.meta.url`, which ts-jest can't turn into CommonJS.
- **Recommended fix: switch to Vitest** (native ESM; `unplugin-swc` + `@swc/core` for decorator metadata). Better Auth is ESM-only too, so this avoids the same problem again.

Tasks:

- [ ] Set up Vitest (`vitest.config.ts`, test scripts), remove Jest config
- [ ] Delete the 13 placeholder specs (only `should be defined`, 0 real tests)
- [ ] E2E tests for auth: turn the manual check script from Phase 3 into tests
- [ ] One unit test for `envSchema` (pure function)
- [ ] Port the existing throttler e2e tests

## Phase 4: AWS

Account safety (MFA, budget alert) first. Then IAM, VPC, ECR, RDS MySQL (private), ECS Fargate, ALB + ACM (HTTPS), Secrets Manager or SSM, CloudWatch, migrations as a pre-start deploy step, GitHub Actions with OIDC. Check current AWS pricing before creating resources.

Notes from Phase 2:

- [ ] Make `trust proxy` configurable (`TRUST_PROXY` env: `0` local, `1` behind ALB). `1` is only safe when the app is reachable **only** via the ALB (security group).
- [ ] Hide DB `message` / `code` (internal IP:port) in the public `/health` response
- [ ] Decide the ALB health check path: liveness (no DB) vs readiness (DB ping), to avoid restart loops when the DB is down

Notes from Phase 3 (Better Auth rate limiting, `src/auth/better-auth.ts`):

- [ ] Rate-limit **storage**: the default `memory` store is per process, so with 2+ ECS tasks each counts separately (attacker gets N× attempts) and a restart resets counts. Use `rateLimit.storage: 'database'` (needs a `rateLimit` table migration) or Redis (`secondary-storage`).
- [ ] Rate-limit **client IP**: Better Auth reads the IP from `x-forwarded-for`. Set `advanced.ipAddress.trustedProxies` for the ALB so the real client IP is used and client-sent fake headers are ignored. Without a trusted IP it falls back to **one shared counter per path** (log: "falling back to a single shared per-path bucket"), so one attacker could lock everyone out of sign-in.
- [ ] Same for the **Nest throttler** (`@nestjs/throttler`, used for the stricter `POST /invitations/accept` limit and the global 100/min): its default store is also in-memory per process. With 2+ ECS tasks use a shared store (e.g. Redis storage for the throttler).

## Phases 5 to 8

- **Sales reps:** waiting on the SOW. Open questions: admin + rep at once, hierarchy depth, % or fixed commission, who sets rates, when commission is payable, what reps can see, how returns reverse commission.
- **Orders:** snapshot rows (`unitPrice`, discount), `unitCost` on sale ledger rows, stock through `applyStockChange` with source `sale`, low-stock email.
- **Commission:** append-only commission ledger, rep + upline share.
- **Frontend + polish:** React on S3 + CloudFront, README with architecture, demo video.

## Open decisions

- Allow deleting a product with `currentStock > 0`? (recommended: allow, confirm on the frontend)
- Threshold DTO: drop `null` since `0` = off?
- Queues (SQS): skip unless a real need appears
