# Development status

- Android 0.2.2: read-only dashboard, latest measurements, 24-hour change, trend chart, paginated history, adaptive icon, branded splash and About screen.
- Extension 0.2.5: opt-in passive DOM reader, exact per-server permissions, persistent queue, compact popup and diagnostics. Manual registration is not available.
- API: D1 schema, validation, idempotency, cursor pagination, scoped read-only tokens, local-only development credentials and bounded observation payloads.
- Verification: the dependency-free Node/SQLite contract tests, Java pagination test, standalone Worker and extension build commands can run independently. Full npm dependency audit, reproducible lockfile, strict type checking, Wrangler/D1 integration and the latest Android build/device validation are still required.
- No production deployment or releases are performed by the build commands.
- Private development notes and live installation configuration must stay under the ignored `secrets/` directory.
