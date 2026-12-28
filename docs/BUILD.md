# Build and test

## Local development

Install Node.js 24 and Docker. Create an ignored `secrets/local.env` based on `.env.example`, with a strong development token. The Compose ports are bound to loopback. Run the local demo as described in the README.

For npm dependencies, generate the package lock and review the audit:

```sh
npm install --package-lock-only --ignore-scripts
npm ci
npm audit
npm run typecheck
npm run lint
npm run build
```

The Dockerfile uses `npm ci` when a lock exists. If npm is not available on the host, you may use the API build container; copy only a reviewed lockfile back into the repository. Never run a blind forced audit fix. The direct dependency versions have been moved to known patched versions, but transitive resolution and audit are not yet verified.

## Test commands

```sh
node --experimental-transform-types --test tests/*.test.ts
node scripts/check.mjs
node scripts/build-extension.mjs
node scripts/build-worker.mjs
npm run test:d1
```

The Node suite runs SQL migration and API contracts against SQLite, not actual D1. The fixture browser smoke test uses a locally installed Chromium/Playwright and needs the environment variables `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH`. The real game is not required for tests.

To test Android pagination without the SDK:

```sh
mkdir -p android/build/test-classes
javac -encoding UTF-8 -d android/build/test-classes android/HistoryPager.java tests/java/HistoryPagerTest.java
java -cp android/build/test-classes pt.ruialexrib.ikariamtracker.HistoryPagerTest
```

For Android APK generation, see the README. An exact HTTPS Worker URL is required for cloud mode; local mode uses the emulator loopback. Verify the signed APK and test on a device before distribution.

## Build privacy

Set `TRACKER_LOCAL_ONLY=1` for an extension build that cannot contact any cloud Worker. With a private `TRACKER_API_URL` in the environment or `secrets/cloud.env`, regular packages authorize that specific origin, and fixture packages remain local-only. No runtime credential is included in the client bundles. The Android Docker service receives only the explicitly configured Worker URL, not the extension or Android token.

Never commit the generated bundles, APKs, signing keys, real DOM captures, database files or private environment files. Use the public preflight instructions in SECURITY.md before committing or pushing.
