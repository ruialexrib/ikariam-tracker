# Development status

- Android 0.2.3: read-only dashboard, latest measurements, 24-hour change, trend chart, paginated history, adaptive icon, branded splash and About screen.
- Android checks for private updates at launch and from About. The Worker requires an optional read-only GitHub release credential. No database changes. Verify installation on a device with two builds signed by the same key before rollout.
- Android distributions support explicit release signing with a dedicated local PKCS12 key kept outside Git and Docker build contexts. Debug signing stays separate. The 0.2.3 release APK was built locally and its embedded certificates match the release key. Independent full signature verification and device validation are pending; establish the release-signed installation before testing private upgrades.
- The Android shell script uses LF line endings on all platforms, and the Docker image normalizes it defensively for Windows working copies.
- Extension 0.2.5: opt-in passive DOM reader, exact per-server permissions, persistent queue, compact popup and diagnostics. Manual registration is not available.
- API: D1 schema, validation, idempotency, cursor pagination, scoped read-only tokens, local-only development credentials and bounded observation payloads.
- Verification: the dependency-free Node/SQLite contract tests, Java pagination test, standalone Worker and extension build commands can run independently. Full npm dependency audit, reproducible lockfile, strict type checking, Wrangler/D1 integration and the latest Android build/device validation are still required.
- The GitHub Actions dependency audit found 15 vulnerabilities in the previous pinned versions, including one critical advisory. Hono, Wrangler, Vite and typescript-eslint have been updated to the audit-recommended versions; the new lockfile and audit results must be validated before release.
- No production deployment or releases are performed by the build commands.
- Private development notes and live installation configuration must stay under the ignored `secrets/` directory.
