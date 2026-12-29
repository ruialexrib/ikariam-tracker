# Development status

- Android 0.2.3: read-only dashboard, latest measurements, 24-hour change, trend chart, paginated history, adaptive icon, branded splash and About screen.
- Android checks for private updates at launch and from About. The Worker requires an optional read-only GitHub release credential. No database changes. Verify installation on a device with two builds signed by the same key before rollout.
- Android distributions support explicit release signing with a dedicated local PKCS12 key kept outside Git and Docker build contexts. Debug signing stays separate. The 0.2.3 release APK was built locally and its embedded certificates match the release key. Independent full signature verification and device validation are pending; establish the release-signed installation before testing private upgrades.
- The Android shell script uses LF line endings on all platforms, and the Docker image normalizes it defensively for Windows working copies.
- Extension 0.2.5: opt-in passive DOM reader, exact per-server permissions, persistent queue, compact popup and diagnostics. Manual registration is not available.
- API: D1 schema, validation, idempotency, cursor pagination, scoped read-only tokens, local-only development credentials and bounded observation payloads.
- Verification: GitHub Actions passed the 33 Node/SQLite tests, Java update policy test, standalone Worker and Android builds, `npm ci`, dependency audit, strict type checking, ESLint and workspace builds. Local Wrangler/D1 integration and release APK device validation remain pending.
- The GitHub Actions dependency audit found 15 vulnerabilities in the previous pinned versions, including one critical advisory. Hono, Wrangler, Vite and typescript-eslint were updated to the audit-recommended versions. The next audit passed, and the exact audited lockfile was recovered, hash-verified and committed. Future CI requires the committed lockfile.
- No production deployment or releases are performed by the build commands.
- Private development notes and live installation configuration must stay under the ignored `secrets/` directory.
