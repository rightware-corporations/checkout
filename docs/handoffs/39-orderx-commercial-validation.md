# ORDERX — Handoff 39 | Commercial implementation and evidence checkpoint
Date: 16 December 2026. Branch: work/orderx-final-f02-f05. Initial commercial HEAD: 0ac1bce898288b2c5c56c2bbd996345e5af603eb. Application/test candidate: e91013c0149f0fcc10d1a113e7e907aa17a73833. This documentation-only commit does not alter that candidate. Original commercial branch and main are untouched. No public deployment, paid service, real customer messaging or automated charging.

## Published commits
- 1a46119a9022b6a6879620ebfed3895bf227cd11 — ci(orderx): isolated Node 24 commercial laboratory
- 5c702d575aadb7c00d060084023c4f482db18a23 — feat(orderx): assisted recovery core and credential/replay guards (lab candidate)
- 0a8eeb4c7d6d65dd0710fca18adf26e3699cd15a — feat(orderx): persistent photo upload, checkout limits, order continuity and audit
- e277a3d108056e2eb0d89d49ee078c0462c5234d — feat(orderx): gated recovery screens, photo regressions and handoff 38
- eff9bc66baf5321508a9f3a381e78a7d4f15c9ae — test(orderx): replace invalid PNG fixture with verified image
- db85e58b9cd53b0a2fb2eae5019471bedbce4bef — feat(orderx): tenant-scoped secondary operations and stock ledger
- 58b7cbcab58e1b3a18b71d1f9e88a7424a26cedf — test(orderx): extend commercial browser matrix to six viewports
- 57656a2562ce72f1fa2356f30c626456c6ed1c6e — feat(orderx): tenant-scoped manual COD cash reconciliation
- 5ecc23ac24772998d3dc52c08daf75a60a68409d — test(commercial): bound disposable server shutdown and expose crash recovery fallback
- e91013c0149f0fcc10d1a113e7e907aa17a73833 — fix(commercial): close collection ledger table constraint

## Changed files (relative to initial commercial HEAD)
- .github/workflows/orderx-commercial-lab.yml
- docs/handoffs/38-orderx-implementation-ci.md
- scripts/commercial-db.mjs
- src/app/admin/recuperacao/page.js
- src/app/entrar/page.js
- src/app/fotografia/[id]/route.js
- src/app/loja/[vista]/page.js
- src/app/loja/exportar/[tipo]/route.js
- src/app/operar/route.js
- src/app/recuperar/confirmar/page.js
- src/app/recuperar/page.js
- src/backend/commercial/collections.mjs
- src/backend/commercial/core.mjs
- src/backend/commercial/photos.mjs
- src/backend/commercial/recovery-delivery.js
- src/backend/commercial/recovery.mjs
- src/backend/commercial/reports.mjs
- src/frontend/commercial/admin.js
- src/frontend/commercial/common.js
- src/frontend/commercial/operations.js
- src/frontend/commercial/photo-input.js
- tests/commercial.test.mjs
- tests/commercial_photos.test.mjs
- tests/commercial_recovery.test.mjs
- tests/commercial_v13_browser.py
- docs/handoffs/39-orderx-commercial-validation.md
- deploy/COMMERCIAL-CANDIDATE.md

## Evidence, exact revisions
- Run 49784370964 / 1a46119: Node 24.22.3, npm ci, 253/253, production build PASS; browser reached restore but final console assertion FAIL (connection refused). Artifact 16991668835.
- Run 49784580502 / 5c702d5: 255/255, build PASS; recovery tests PASS, browser final console assertion FAIL. Artifact 16992629604.
- Run 49785052462 / 0a8eeb4: 255/255 and build PASS; browser FAIL at logout because pages were deliberately quiesced. Artifact 16991564354.
- Run 49785373501 / e277a3d: cancelled before completion; no validation claimed.
- Run 49785433687 / eff9bc6: 257/257 and build PASS, photo decoding/MIME/resize, isolation, expiry continuity and checkout throttle unit tests PASS; browser photo uploaded/served and restart persistence checkpoint PASS, logout harness FAIL. Artifact 16994360062.
- Run 49786011215 / db85e58: 257/257, build PASS; stock movements, reporting and export regression PASS, browser FAIL at same harness issue. Artifact 16993717028.
- Run 49786138524 / 58b7cbc: 257/257, build PASS, 126/126 responsive checks across 320/390/768/820/1024/1440, 11 named functional checkpoints including persistence PASS, database backup/restore commands PASS. Browser suite FAIL at second stop (10-second graceful shutdown timeout); no final browser PASS. 144 files uploaded to https://github.com/rightware-corporations/checkout/actions/runs/49786138524/artifacts/16993945747 (3-day retention; visual review not performed individually).
- Run 49786387911 / 57656a2: FAIL, 244/247 test entries, 3 commercial test files failed to initialise due to SQLite syntax error in new collection constraint. Build/browser skipped. 5ecc23a has shutdown harness correction but also inherited syntax error, so not a validated revision.
- e91013c0149f0fcc10d1a113e7e907aa17a73833: SQL constraint closing parenthesis fixed. Latest run observed: 49787009379: in_progress/not concluded. No success claim before actual logs.
- Browser harness now navigates back after quiescence, preserves strict page/console assertions, waits up to 35 seconds for disposable process termination and explicitly logs forced crash recovery fallback if needed. Forced fallback is not evidence of graceful production shutdown.

## Functionality status
F02: recovery channel attestation, one-use hashed token, 15-minute expiry, limits, session revocation, restore invalidation, gated UI and private HTTPS delivery adapter. Unit tests on earlier exact revision PASS. External provider/identity procedure and live recovery test BLOCKED; administrator recovery separate.
F03: direct photo upload JPEG/PNG/WebP, verified decode, 4MB/16MP input, WebP <=1600px <=1MiB, BLOB storage, replacement/removal and tenant-scoped read. Prior unit/browser checkpoints PASS. Latest full suite not confirmed.
F04: additive stock movement ledger, cancellation restock, tenant reports and CSV, contacts restricted to owner, audit, owner secondary operations, manual COD declare/check with revision and replay protection. Previous reporting tests PASS; new cash ledger needs successful CI. No automatic charge. Same owner/finance operator can declare/check, not enforced maker-checker. Pending: stock correction approval, post-delivery returns, two-phase custody, persistent notifications and old data migration; old single-shop paths preserved, not asserted commercial equivalents.
F05: login race guard, activation limit, checkout contact/product limit, payload idempotency, expiry continuity for existing orders, metadata audit. Prior regression PASS; trusted ingress/IP limits, independent security review and operational data controls remain.
F06: six viewport matrix PASS on 58b7cbc; complete browser gate FAIL, repeat on fixed candidate. No manual screenshot review.
F07: no infrastructure provisioned. See deployment candidate guide. SQLite single durable volume recommended for private pilot, not serverless filesystem. Free hosting not approved as commercial production. 
F08/release: NO-GO public or pre-production opening until exact candidate full regression and ingress/security/recovery/hosting gates pass. No merge. Official plans and manual subscription confirmation unchanged.

## Next action
Read https://github.com/rightware-corporations/checkout/actions/runs/49787009379 and exact head logs, fix any failing tests and record next numbered handoff. Check unit cash ledger, build, all responsive paths, backup/restore, sessions, suspension, logout and forced/graceful shutdown distinctly. Keep the last passing tested revision separate from the newest source. Validate a private durable volume, restore, two-store isolation and operator policy before requesting explicit public deployment authority.
