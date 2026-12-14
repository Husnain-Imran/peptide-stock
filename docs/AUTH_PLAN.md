# Auth Plan (Phase 3: Better Auth)

_Created: 2026-12-02_

Scope: sign-in, seeding the first admin, invites, onboarding, suspend.
Hierarchy and commission are **out of scope** (they belong to the reps module, Phase 5+).

## 1. Roles

| Role | Who | How they get an account |
|---|---|---|
| `admin` | Internal staff | First one: seed script. Others: invited by an admin |
| `sales_rep` | Sales reps | Invited by an admin |

- **Invite-only system.** No public sign-up.
- Remove `/auth/signup` and `POST /users/signup` (the second also fixes the unhashed-password bug).
- Drop the old `user` role from the bookstore SOW.

| Action | admin | sales_rep |
|---|---|---|
| Invite admin / sales_rep | ✅ | ❌ (later, in reps module) |
| Resend / revoke invite | ✅ | ❌ |
| Suspend / unsuspend user | ✅ | ❌ |
| Sign in | ✅ | ✅ |

## 2. Seeding the first admin

- One-off command: `pnpm seed:admin`, run as a deploy step like `migration:run`. **Not** in `bootstrap()`.
- Reads `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` only while it runs; not needed by the app at runtime.
- **Idempotent**: if the email already exists, do nothing and exit 0.
- Seeds only **one** admin. Every other admin comes through the invite flow.
- Sets onboarding state to `completed` (no onboarding steps).
- Why not a bootstrap hook: runs on every start, and several containers (ECS tasks) can race.
- Why not a key-protected sign-up API: a public endpoint that creates admins, protected by a long-lived secret.

## 3. Invitation

### Table: `invitation`

| Column | Notes |
|---|---|
| `id` | PK |
| `email` | Lowercased. Becomes the user's identity; cannot change later |
| `role` | `admin` \| `sales_rep` |
| `firstName`, `lastName` | Required |
| `phone` | Optional |
| `invitedBy` | FK → user. Raw data for the hierarchy module later |
| `tokenHash` | SHA-256 of the token. The plain token is **never** stored |
| `expiresAt` | Created + 72 h |
| `acceptedAt` | Set once; single-use |
| `acceptedUserId` | FK → user, nullable. The account this invite created (audit trail) |
| `revokedAt` | Set on revoke or resend |
| `createdAt` | |

### Token rules

- 32 random bytes (`crypto.randomBytes`), sent as base64url in the link.
- Lookup by hash; compare in constant time.
- Valid only if: not expired, not accepted, not revoked, and the inviter is still active.
- **Resend** = revoke the old invite + create a new one (old link stops working).
- **One working invite per email.** `create()` and `resend()` both refuse (`409`) when another pending invite exists for that email.
  - Both run under a **per-email lock** (MySQL `GET_LOCK('invite:<sha256(email)>')`) taken before their transaction and released after the commit, so two admins clicking at the same moment wait in line and the second one gets `409` (PR #7 review). `GET_LOCK` is held by one DB connection and is **not** released by `COMMIT`, hence a dedicated `QueryRunner`.
- Link delivery: returned in the API response **only when** `RETURN_INVITE_LINK=true` (never in prod). Email comes later.

### Endpoints (admin only)

- `POST /invitations`: create
- `GET /invitations`: list (filter by status)
- `POST /invitations/:id/resend`
- `POST /invitations/:id/revoke`

## 4. Onboarding

Applies to **both roles** (`admin` and `sales_rep`) who join by invite. The seeded admin skips it: the seed script sets the state to `completed`.

### States (on the user)

```
basic_info → completed
```

No `set_password` state: the user row only exists once the password is set (accepting the invite creates it). "Has set a password" = `invitation.acceptedAt` / `acceptedUserId` (one source of truth).

| Step | Endpoint | What happens |
|---|---|---|
| Check link | `GET /invitations/check?token=` (public) | Returns email + pre-filled info, or a clear error. Named `check` (not `accept`) so it isn't confused with `POST /invitations/accept` |
| 1. Set password | `POST /invitations/accept` (public) | Claims the invite atomically, creates user + account, signs the user in. User starts at `basic_info` (column default, see below). DTO needs `@MinLength(8)`: the admin plugin's `createUser` doesn't check `minPasswordLength` |
| 2. Basic info | `PATCH /onboarding/basic-info` (signed in) | Confirm/edit `firstName`, `lastName`, `phone`. Email is read-only. State → `completed` |

### Accepting an invite safely (atomic claim)

Better Auth uses its own DB connection, so it **can't** join a TypeORM transaction. Instead:

1. **Claim** the invite in one statement (MySQL runs a single `UPDATE` atomically):
   ```sql
   UPDATE invitation SET acceptedAt = NOW()
   WHERE tokenHash = ? AND acceptedAt IS NULL AND revokedAt IS NULL AND expiresAt > NOW();
   ```
   - 1 row changed → this request owns the invite, continue.
   - 0 rows changed → look up why and return `409` / `410` (double-click, expired, revoked).
2. **Create** user + account through Better Auth, then save `acceptedUserId` on the invite.
3. **Undo on failure** (compensating action): if step 2 fails, set `acceptedAt` back to `NULL` so the link still works.
4. Unique `user.email` is the last safety net.
5. **Stuck claims self-heal** (PR #7 review): if the server crashes between step 1 and step 2 (or the undo itself fails), the invite stays claimed with no account. Before any status read (check, accept, list, revoke, resend, create), a claim **older than 5 minutes** with **no `acceptedUserId`** and **no user with that email** gets `acceptedAt = NULL` again. A real accept takes about a second, so an older claim was interrupted. If the account was created and only the linking step failed, the invite stays accepted.

- Access is **automatic** after `completed` (no admin approval).
- The backend decides the next step; the frontend only redirects based on `nextStep`.

### Sign-in response

| User state | Result |
|---|---|
| Suspended | `403` `BANNED_USER` (Better Auth admin plugin code; message set via `bannedUserMessage`) |
| Onboarding not finished | `200` + session (Better Auth's own response, no `nextStep`) |
| Completed | `200` + session |

After sign-in the frontend calls **`GET /me`** to get `onboardingStatus` and `nextStep` (`null` when completed). `GET /me` is allowed during onboarding.

### Onboarding lock (inside `SessionGuard`)

- Not a separate global guard: global guards run **before** `SessionGuard`, so they wouldn't know who the user is yet. The check lives in `SessionGuard`, right after it loads the session.
- If onboarding isn't completed, every signed-in route returns `403 { code: 'ONBOARDING_INCOMPLETE', nextStep }` (our filter puts `code`/`nextStep` under `details`).
- Opt-out: routes marked `@AllowIncompleteOnboarding()` (the onboarding controller and `GET /me`) skip the check. The guard reads the mark with `Reflector.getAllAndOverride` (method first, then class).
- Sign-out is a Better Auth route (no `SessionGuard`), so it always works.

## 5. Account status

- `active` / `suspended` (use Better Auth admin plugin's `banned`).
- Suspend → revoke **all** sessions at once.
- Suspending the inviter also invalidates their pending invites (checked at accept time).
- The last active admin cannot be suspended or demoted.

## 5b. Cookies, CORS and CSRF (decided in lesson 7)

- Session cookie (Better Auth): `HttpOnly`, `SameSite=Lax`, 7 days. `Secure` is added automatically when `BETTER_AUTH_URL` is `https://` (must stay off on `http://localhost`).
- CORS: exact origins from `CORS_ORIGINS` (never `*`) + `credentials: true`. The frontend must call with `credentials: 'include'` (axios: `withCredentials: true`).
- CSRF, three layers (no CSRF token):
  1. `SameSite=Lax`: the browser doesn't send the cookie on POST/PATCH/DELETE started by **another site**.
  2. **`OriginGuard`** (global guard, `src/common/guards/origin.guard.ts`, PR #7 review): `SameSite` treats sibling subdomains (`blog.peptidestock.com`) as the **same site**, and a plain HTML form needs no CORS preflight, so a hacked sibling could still submit writes with the admin's cookie. For POST/PUT/PATCH/DELETE on our routes: an `Origin` not in `CORS_ORIGINS` (including `Origin: null`) → `403 ORIGIN_NOT_ALLOWED`. No `Origin` = not a browser (curl, Postman, `.http`) → allowed. GET/HEAD/OPTIONS aren't checked.
  3. Better Auth checks `Origin` on its own `/api/auth/*` routes (`INVALID_ORIGIN`).
  - `CORS_ORIGINS` is the single list for CORS **and** `OriginGuard`: add a new frontend there (and restart).
- Better Auth's `/update-user` is **closed** (`disabledPaths`): it skips our DTO rules (empty/huge names, junk phone, `name` out of sync). Found in 8b (2026-12-14). Profile edits go through our routes only. `role` / `banned` / `onboardingStatus` were already refused by Better Auth (`input: false`).
- Rule: `GET` routes never change data (`Lax` still sends the cookie on top-level `GET` links).
- If the frontend moves to a different **site** (not just another subdomain, e.g. `*.vercel.app` + `api.peptidestock.com`), revisit: that needs `SameSite=None; Secure`; `OriginGuard` then becomes the main CSRF defence (consider a CSRF token as well).

## 6. Unhappy flows (each one needs a test)

All cases tested end to end on 2026-12-14 (lesson 8b), plus extra probes (role injection on accept, closed Better Auth routes, `update-user`).

| Case | Expected |
|---|---|
| Invite email already has an account | `409` |
| Invite email has a pending invite | `409` (use resend instead) |
| Token expired | `410` `INVITE_EXPIRED` |
| Token already used | `409` `INVITE_ALREADY_ACCEPTED` |
| Token revoked (incl. after resend) | `410` `INVITE_REVOKED` |
| Token unknown / tampered | `404` `INVITE_NOT_FOUND` |
| Inviter suspended before accept | `410` `INVITE_REVOKED` |
| Double-click on accept (two requests) | One user created; second gets `409` (unique email + transaction) |
| Weak password | `400` (min length, Zod/DTO) |
| Step 2 called before step 1 / after completed | `409` |
| Non-onboarding route while onboarding | `403` `ONBOARDING_INCOMPLETE` |
| Admin still onboarding tries to invite | `403` `ONBOARDING_INCOMPLETE` |
| Suspended user signs in | `403` `BANNED_USER` |
| Suspended user's old session used | `401` |
| Wrong password / unknown email | `401`, **same message for both** |
| Suspend the last admin | `400` `CANNOT_SUSPEND_SELF`: the caller is an active admin and can't suspend themselves, so at least one admin always remains (two admins suspending each other at the same instant is the only gap) |
| Non-admin calls invite endpoints | `403` |
| Too many sign-in / accept attempts | `429` (throttler) |

## 7. Order of work

1. [x] Write a manual check script (`.http` / `curl`) for the auth flows; run it after every step. Automated tests are a separate task (see roadmap).
2. [x] Install Better Auth + admin plugin; migrations for its tables (generate SQL with the Better Auth CLI, paste into a TypeORM migration). Data is fake, so:
   - drop the `book` table (legacy from the bookstore SOW)
   - delete old user rows; set `created_by` / `performed_by` to `NULL`
   - change those FK columns from `int` to `varchar(36)` (user id is now a string)
3. [x] Seed script.
4. [x] Invitation module + token rules.
   - **Before writing `expiresAt` (4c): store all times in UTC.** Found 2026-12-07: the app writes local time (Mac UTC+5, e.g. `session.createdAt` 12:35 for a 07:35 GMT sign-in) while MySQL defaults (`CURRENT_TIMESTAMP`, `NOW()`) use UTC (`category.created_at` 09:51). The invite claim compares `expires_at > NOW()`, so invites would live 5 h too long. Fix: `timezone: 'Z'` on the TypeORM data source (app + migrations) and on the Better Auth `createPool`; then check existing rows (fake data, can be re-seeded).
5. [x] Accept invite (step 1) + basic info (step 2) + onboarding lock (in `SessionGuard`).
6. [x] Suspend + session revoke.
7. [x] Remove old JWT auth and the sign-up routes.
8. [x] Cookies: CORS `credentials: true` with explicit origins, `httpOnly` / `secure` / `sameSite`, CSRF check (`OriginGuard`).

All steps done (2026-12-14). Migrate step by step; don't delete the current auth until the new one passes the manual checks.

## 8. Later (not in this phase)

- Reps inviting reps (with commission lower than their own)
- `parentId` / hierarchy tree and its queries
- Commission % on invite (add with a migration in the reps module)
- Sending real emails (invite, password reset)
- Forgot / reset password
- `PATCH /me`: let users edit their profile after onboarding (DTO like `BasicInfoDto`, keeps `name` in sync). Needed because Better Auth's `/update-user` is closed.
- Audit log (who invited / suspended whom, and when)
- `super_admin` role (seeded, can't be suspended; only it can manage admins). Decided 2026-12-03 to keep one equal `admin` role for now.

## 9. Open questions → current behavior

What we built (2026-12-14). Change later if the business needs something else.

- Invite expiry: **72 h**. Admin can resend a pending or expired invite.
- Password rules: **8 to 128 characters**, nothing else (DTO on accept; Better Auth `minPasswordLength: 8`).
- Un-suspend: **yes** (`POST /users/:id/unsuspend`), and the user **keeps** their onboarding state (tested).
- Session length: **7 days** (Better Auth default), no "remember me".
