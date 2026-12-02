# ORDERX | RC03 — backend checkpoint (Claude)

Branch `feat/orderx-rc03-access-backend`, baseline `5bfb7638b1cd5df627c14fc6afa913f00208f545`, contract `21-orderx-rc03-access.md`.
Checkpoints: `295466e` (backend + unit tests), `fa59edc` (end-to-end acceptance test, handoff, visual seed fix). Validated integrated tree: `295466e` + UI `28d3d41` (local merge, not published). No Railway action, no UI/design edits, no paths owned by GPT.

## Delivered (contract §Stable UI/backend interface, exact signatures)

| Path | Content |
|---|---|
| `src/backend/onboarding/actions.js` (`"use server"`) | `registerMerchant`, `loginAdmin`, `logoutAdmin`, `decideApplication(previousState, formData)`, `activateMerchant` — redirects/return values exactly as in the contract; fixed query states only, no form values in URLs or logs |
| `src/backend/onboarding/admin-view.js` (server-only) | `readAdminDashboard()` → `null` unless a valid admin session; `{username, ownerConfigured, applications[≤100, pending first]}` of plain objects; no secrets, hashes or commercial data |
| `src/backend/onboarding/repository.mjs` | Pure logic over node:sqlite (tested directly) |
| `src/backend/onboarding/cookie.mjs` | `orderx_admin` cookie: httpOnly, SameSite=Strict, Secure in production, 2 h |
| `src/backend/identity/session.js` | One identity per browser now also revokes the admin session (owner/team/admin, both directions) |
| `src/backend/persistence/sqlite.js` | `ensureOnboarding` added last (idempotent `CREATE IF NOT EXISTS`; no change to existing tables) |
| `scripts/configure-admin.mjs` | Offline admin provisioning `create`/`rotate` (env only; may initialise a fresh volume) |
| `scripts/preflight-auth.mjs`, `scripts/preflight-production.mjs` | Enrollment mode (below); legacy and owner rules unchanged |

## Security model (as implemented)

- **Admin identity independent**: own tables `admin_identity` (singleton), `admin_sessions` (digest `sha256('admin:'+token)`), `admin_attempts`, `admin_events`. Owner/team tables untouched; owner token is never an admin session and vice versa (tested). Shared scrypt KDF gate and 600 ms failure floor; 8 failures / 5 min lock per account bucket plus one shared unknown bucket; no admin provisioned → every login fails closed at the same cost. Rotation revokes all admin sessions. No public admin registration, no default credentials (template-like passwords refused).
- **Enrollment open only on a fresh single-store installation**: no owner, **no `SELLER_PASSWORD`**, no links/orders/catalogue records. Otherwise registration replies `recebido` and stores nothing; approvals and activations are refused.
- **Applications**: validated and canonicalised (phone `+258…`, lowercase email/username, no control/markup characters), duplicates (username/email with an open request) give the same public reply; rate 30 / 10 min and ≤100 pending (`indisponivel`).
- **Decision**: admin session checked inside the write transaction on every call; forged ids → `conflict`, no session/owner token → `forbidden`. At most one valid invitation (also enforced by a partial UNIQUE index) and never after an owner exists. Code = 32 random bytes → 64 lowercase hex, stored only as `sha256('invite:'+code)`, expires in 24 h, returned once. Expired invitations become `expired` (digest discarded) and free the next approval (controlled reissue).
- **Activation**: password derived outside the transaction (fresh salt, KDF gate); one `BEGIN IMMEDIATE` transaction consumes the invitation, inserts the singleton `identity_owner`, initialises `store_settings` from the request **only if absent**, marks `activated`, clears legacy sessions/owner counters (same effects as offline owner creation). Refused on owner present, legacy secret, commerce present, username mismatch or clash with a team/admin username, password <16 bytes or confirmation mismatch. Per-subject throttle (a stranger cannot lock the approved merchant). No automatic session: redirect `/gestao?estado=activado`.
- **Audit** `admin_events`: fixed actions, subject `account:<admin>`/`system`/`unknown`, application id; never codes, passwords, contact data or raw input.

## Tests executed (Node 24.22.3, disposable SQLite)

| Suite | Result |
|---|---|
| `tests/onboarding.test.mjs` (14 tests, real schema from `sqlite.js`, cross-process races via `onboarding_race_worker.mjs`) | PASS — validation/duplicates/closed installs; rate and queue bounds; admin provisioning, uniform failures, lock and expiry; session expiry/logout/rotation and no owner↔admin interchange; decisions (forbidden/forged/replay/second invitation/reject); expiry and reissue; activation success, single use and mismatches; no overwrite of owner/settings; legacy closed; per-subject throttle; team/admin username clash; 6 parallel approvals → 1 invitation, 5 parallel activations → 1 owner; dashboard bounds/shape/no secrets; bootstrap script + enrollment preflight |
| Full unit suite `tests/*.test.mjs tests/operations/*.test.mjs` | 220/220 PASS |
| `tests/rc03_access_browser.py` on the **integrated candidate** (this backend merged with UI `28d3d41`, `next build`, production server, no `SELLER_PASSWORD`) | PASS 14 checks — see file header; includes restart persistence, preflight enrollment→owner, logs without passwords/codes/contact data, no console errors |
| Integral browser regression on the integrated candidate (all `tests/*_browser.py`, disposable DB each; legacy `SELLER_PASSWORD` suites included) | 26 runs PASS: team security 15, login throttle 6, finance ON 9/OFF 2, attendance 6, courier ON 10/OFF 1, instance 6, navigation 3, commercial, checkout lifecycle 10, identity/session 9, receipt privacy 5, inventory write/persist, reservations ON 22/OFF 2, deliveries 9, inventory board 7, reports 8, customers, checkout, catalog (dev), review foundation (dev), maqueta, first link |

## Integration instructions (GPT / final candidate)

1. Merge `feat/orderx-rc03-access-backend` and `feat/orderx-rc03-access-ui` (`28d3d41`): merges cleanly (verified, merge commit not published).
2. `npm ci && CHECKOUT_DB=<tmp> npm run build`; `node --test tests/*.test.mjs tests/operations/*.test.mjs`.
3. `RC03_DIR=<empty scratch dir> CHROMIUM_PATH=... NODE_BIN=$(which node) python3 tests/rc03_access_browser.py` (starts its own servers on port 3160).

## Operations (Work) — fresh volume, enrollment mode

```
CHECKOUT_DB=/data/checkout.sqlite ORDERX_ADMIN_USERNAME=<admin> ORDERX_ADMIN_PASSWORD=<16+ chars, private channel> node scripts/configure-admin.mjs create
NODE_ENV=production CHECKOUT_DB=/data/checkout.sqlite node scripts/preflight-production.mjs   # expect auth=enrollment
```
Do **not** set `SELLER_PASSWORD` (it closes enrollment and selects legacy rules). After activation the preflight reports `auth=owner`. Rotation: same command with `rotate` (revokes admin sessions).

## Blockers / limits

- None for the backend. Railway deployment not performed (out of scope).
- Admin suspension/revocation UI and e-mail delivery deferred by contract. A lost invitation is reissued only after expiry (24 h) or by offline recovery; no early manual invalidation action exists in this delivery.
- `tests/visual/seed_demo.mjs` (visual harness) was broken since the RC02 `sqlite.js` layout change; fixed here (reads the `ensure*` order the same way as `tests/onboarding.test.mjs`).

## RC03 final fix — A01 / A02 (on top of `release/orderx-rc03` `faab7b4`)

Branch `feat/orderx-rc03-access-backend` fast-forwarded to `faab7b4` (descendant of `a360e9e`), fixes committed on top; the fix SHA is the commit that adds this section. Backend paths only (+ tests); no UI, design or feature changes.

**A01 — preexisting-installation guard.** The guard checked a non-existent `catalog_products` table, so a legacy database with catalogue `products` but no links/orders was treated as fresh. Now one shared list in `src/backend/onboarding/preexisting.mjs` (`products, product_links, links, orders, inventory_movements, stock_reservations, store_settings, team_members, sessions`) is used by the runtime guard (`enrollmentOpen`: registration, approval, activation) **and** by the preflight, which now names the tables found. Any row in any of them closes enrollment; the checks are read-only and never modify data. Behavioural consequence: an installation with existing `store_settings` is also preexisting, so activation never initialises over it (previously allowed when settings existed).

**A02 — admin logout failure path.** Previously `logoutAdmin` swallowed any exception and redirected as if successful, and a revocation exception left the cookies in place. Now `src/backend/identity/browser-identity.mjs` revokes each held identity independently and **always** deletes the `seller`, `orderx_team` and `orderx_admin` cookies (in `finally`), returning `{complete}`. `logoutAdmin` redirects to `/admin/login` only when every revocation was confirmed; otherwise to `/admin/login?erro=sessao` (the browser no longer holds the token; the server session expires within 2 h). Login paths fail closed (no new session) if the previous browser identity could not be revoked; owner/team logout raise instead of reporting success, as before, but now with cookies cleared. UI note for GPT: `/admin/login` currently shows its generic error notice for any `erro`; a dedicated message for `erro=sessao` ("Não foi possível confirmar o fim da sessão…") is optional UI work.

**Tests executed on the fix tree (Node 24.22.3, disposable SQLite):**

| Gate | Result |
|---|---|
| `tests/onboarding.test.mjs` | 20/20 (6 new: products-only legacy DB closed and byte-identical incl. preflight; each preexisting table closes enrollment at runtime and in preflight; fresh install stays open; revocation failure clears all cookies and reports incomplete; success only when every identity revoked; real locked-DB admin revocation fails then succeeds) |
| Full unit suite | 226/226 |
| `npm ci` + `next build` | OK |
| `tests/rc03_restart_gate.py` (Claude, production build, own servers) | 16/16 — adds A02 runtime (logout under an exclusive DB lock → `erro=sessao`, cookie removed, then normal logout) and A01 runtime (products-only DB: preflight fails naming `products`, `/registo` stores nothing, products identical across restart) |
| `tests/rc03_access_browser.py` (GPT, fresh disposable loopback server, admin provisioned offline, preflight `auth=enrollment`) | PASS (all 6 blocks); admin password absent from server log |
| Integral browser regression (all `tests/*_browser.py` except the RC03 gates above, disposable DB each, legacy `SELLER_PASSWORD` suites included) | 26/26 runs PASS on the fix build |
