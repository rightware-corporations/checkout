# R20 — encerramento funcional, 18/12/2026

Baseline R19 363dd1a72e5f0d67fd70c1068b0008c1dc6e1616, CI 49860084615: 271/271 unit, build PASS, Chromium PASS, 198 responsive. R18 VEXEL remains unchanged.

## Lote 1
- Draft duplication: confirmation required, independent new ID, paused, zero stock, no bump, no active Pixel, photo copied only within the same tenant. No auto-publication.
- Comparative metrics, ticket average and product ranking based on order creation dates in Maputo (not accounting receipts). Exclude cancelled orders from ranking; count extra units.
- Daily stock demand summary by product/state/period, including extra units. It does not change physical movements or existing stock policy.
- Discount display for optional additional offer.
- Unit tests and existing CI. Latest SHA must pass before acceptance.

## Gates still open
1. Functional parity: recover exact ORDER/ORDERX Lovable references; VendaPro subscription restricts verification. No claims of parity until comparison and acceptance.
2. Orders: explicit state history, richer filters and order detail; stock reports and controlled corrections. Existing transactional stock remains authoritative.
3. Financial: independent cash checker, return/refund workflow, costs and margin only with actual cost data, filtered exports; no automated charges.
4. Meta: no client ID required for development; isolated lab PASS, but external attribution and domain verification pending. CAPI production transport, revocation, secrets and event retry/dedup need review and authorised credentials. Keep external gate disabled.
5. Settings: external notifications (opt-in, provider and credentials), verified email recovery, data protection.
6. Operations: backup off-host, restore rehearsal, monitoring, abuse protection at ingress, legal/privacy review, production host economics.
7. Release: visual/manual QA with fictional stores and client UAT; VEXEL write access currently false; backup Railway DB before release; rollback rehearsal; production data only after acceptance.

No merge, deploy, payment or production data modification authorised or performed in this batch. Do not confuse green CI with production approval.
