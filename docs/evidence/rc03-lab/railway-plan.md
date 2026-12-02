# RC03 production lab

Deployment remains gated on the integrated RC03 SHA and its onboarding acceptance. No partial branch is deployable. Docker command is absent in this cloud environment. Use the exact validated GitHub SHA as the build source. deploy/package-release.sh also produces a deterministic source archive with commit and checksum, excluding untracked databases and secrets. This is a source package, not a precompiled Docker image.

Target configuration to verify in Railway after account access is available:
- Node 24; npm ci; npm run build; npm start -- --hostname 0.0.0.0 with PORT provided by the host.
- One service replica and one persistent volume mounted at /data; CHECKOUT_DB=/data/checkout.sqlite. Confirm filesystem ownership and SQLite WAL persistence after restart.
- NODE_ENV=production, ORDERX_REVIEW=0, NEXT_TELEMETRY_DISABLED=1. Feature flags require the release's approved configuration. No credentials in source or build logs.
- Provision the independent administrator using the integrated RC03 offline command. Follow its preflight contract for an installation without a merchant owner. Never substitute the RC02 legacy password bootstrap.
- Private access until registration, approval, activation, login, merchant/buyer, admin isolation, restart persistence and perimeter gates pass. Validate proxy trust and throttling at the actual Railway ingress.
- Reuse the repository snapshot/backup procedure. Store encrypted backups outside the service volume, with separately protected recovery material. Restore into an isolated volume and validate integrity, foreign keys and business counts before any traffic. Retain the previous executable SHA and snapshot for rollback; avoid concurrent writers during recovery.

Railway connection, target service, volume and costs are not configured or verified. No Railway connector or private HTTP tunnel capability was exposed during discovery. Local loopback is available. The runtime requires Node SQLite; the static/Worker Sites host does not provide an equivalent deployment without changing application architecture.
