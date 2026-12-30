<div align="center">

<img src="docs/assets/ikariam-tracker.png" width="96" alt="Ikariam Tracker temple and green growth chart">

# Ikariam Tracker

### A private dashboard for tracking your own Ikariam accounts.

![Android 0.2.6](https://img.shields.io/badge/Android-v0.2.6-16835f?logo=android&logoColor=white)
![Extension 0.2.7](https://img.shields.io/badge/Extension-v0.2.7-16835f)
![Android 8 or later](https://img.shields.io/badge/Android-8%2B-16835f?logo=android&logoColor=white)
![Cloudflare D1](https://img.shields.io/badge/Cloudflare-D1-F38020?logo=cloudflare&logoColor=white)

**Source code and local builds · Experimental private deployment**

Developed by [Rui Ribeiro](https://github.com/ruialexrib)

</div>

Ikariam Tracker records observations of the accounts you configure across different game servers. The browser extension reads data already displayed in your own account, saves observations to a private Cloudflare Worker and D1 database, and retries interrupted uploads. The Android app and local web dashboard let you review the resulting history. The clients are in European Portuguese.

## Account tracking

- Keep accounts with the same player name on different servers separate.
- Record the last time your account was observed, the latest successful synchronization, and available scores and account resources (gold, total merchant ships, total freighters and ambrosia). The resource selectors were confirmed against an own-account city DOM excerpt; live browser validation remains pending. Open the gold finances details to record the account balance; the extension reads the exact value attached to the visible balance and rounds to whole gold units, as in the game header. It records at most one finance balance per opening.
- Read total score and overall rank from the visible total ranking, and generals and scientists when their own ranking entries are displayed. These latter views still require real-world validation.
- Collect observations automatically in authorized open tabs, without refreshing or navigating the game. There is no manual observation form in the extension.
- Review estimated change over 24 hours when both dated measurements are available. The Android history has ten observations per page and an independent trend chart. Pull down from the top of the overview or an account's detail screen and release to refresh its data.

A visible authenticated page is not proof of a new login. The app deliberately leaves the last confirmed login unknown unless an explicit confirmed event exists.

## Privacy and game rules

Collection is opt-in and disabled by default. Grant permission only for your own server and configure the exact player identity. The extension does not perform game actions, automate logins, click, refresh pages, navigate or request game data from the server. It sends only the account identifiers, observation time, and available metric values; it does not transmit passwords, cookies, session URLs, private messages or full HTML.

This is an independent project, not affiliated with or endorsed by Gameforge. The [game rules](https://forum.ikariam.gameforge.com/forum/thread/284-regras-do-jogo/) and [add-on clarification](https://forum.ikariam.gameforge.com/forum/thread/20581-sobre-utiliza%C3%A7%C3%A3o-de-scripts-e-addons/) should be reviewed before using the experimental live adapter. There is no individual authorization or guarantee of compliance. Use the fictional local environment by default.

## Get started

Build the clients for your own private API; no public APK or browser-store release is currently provided.

1. [Set up a private server](#set-up-a-private-server-on-cloudflare) or [run the local demo](#run-the-local-demo).
2. Build the browser extension with Node.js 24:

   ```sh
   node scripts/build-extension.mjs
   ```

3. Load `apps/extension/dist/chrome` as an unpacked extension in Chrome or Opera. In Firefox, load `apps/extension/dist/firefox/manifest.json` through `about:debugging#/runtime/this-firefox`.
4. In **Settings**, enter your own Worker URL and private extension token. Under **Manage accounts**, configure each account and explicitly enable collection.
5. [Build the Android APK](#build-the-android-app) or install the signed release when available. Enter your own HTTPS Worker address and a separate read-only token in the app. Open the dashboard and select **View progress** for an account.

The desktop dashboard is intended for local development. Extension cloud builds authorize only the HTTPS API address configured at build time. The Android APK is generic: its user selects their own HTTPS Worker at runtime. Credentials are entered at runtime and are never embedded in the packages.

## Set up a private server on Cloudflare

One person sets up the Worker and database for their own accounts.

> [!IMPORTANT]
> This is a private experimental project, not a production-ready public service. Do not share a live deployment or apply migrations to an existing database without reviewing its contents and security configuration.

1. **Create D1.** In the [Cloudflare dashboard](https://dash.cloudflare.com/), create a D1 database. For a new empty database, run `apps/api/migrations/0001_initial.sql` followed by `apps/api/migrations/0002_account_resources.sql`. For an existing installation with migration 0001 applied, apply only migration 0002 once, before updating the Worker. Review and back up the database first.
2. **Create a Worker.** Add a D1 binding named `DB` connected to your database.
3. **Configure secrets.** Set independent, randomly generated `EXTENSION_TOKEN` and `ANDROID_TOKEN` secrets. Optionally add a separate `DASHBOARD_TOKEN`. Do not reuse tokens or use a development token in the cloud. The older shared `TRACKER_TOKEN` is supported for legacy private installations; do not set it in new deployments.
4. **Build the Worker.** Run `node scripts/build-worker.mjs`, then use `apps/api/dist/cloud/worker.js` in your private Worker's code editor. This build command does not deploy anything.
5. **Configure the clients.** Create the ignored configuration files in `secrets/`. Set `TRACKER_API_URL` to your own HTTPS Worker address in `secrets/cloud.env` for extension builds. In Android, enter the address and the read-only credential in the app; do not include either in its build.
6. **Enable the experimental live adapter only if appropriate.** The server must have `PASSIVE_COLLECTION=true` to accept live passive observations. Leave it disabled when testing with fictional data.

[Server setup and API](docs/cloudflare.md) · [Collection limits](docs/collecte.md) · [Security notes](SECURITY.md)

## Run the local demo

Requirements: Node.js 24 and Docker with its Linux engine.

Create the private `secrets/local.env` file from `.env.example` and replace the example development token with a random value.

```sh
docker compose --env-file secrets/local.env up --build -d
node scripts/seed.mjs
node scripts/build-extension.mjs
node scripts/fixtures-server.mjs
```

- API: `http://127.0.0.1:8787`
- Local web dashboard: `http://127.0.0.1:5173`
- Fictional account page: `http://127.0.0.1:8790/fixtures/local-account.html`

Use the separately built `chrome-fixture` or `firefox-fixture` extension package for the fictional DOM. Enter the local API address and development token, then enable fictional collection. The fixture never contacts the game or the cloud Worker.

Stop without deleting the local data volume:

```sh
docker compose --env-file secrets/local.env down
```

## Build the Android app

The cloud APK is built without a Worker address or token. Each user enters their own HTTPS Worker address and read-only credential in the app's settings. Only the explicitly saved destination receives that credential; changing it requires entering a new credential. Plain HTTP is unavailable in cloud builds.

```sh
docker compose --env-file secrets/local.env --profile android run --rm --build android cloud
```

The test APK is written to `android/build/IkariamTracker-0.2.6-cloud.apk`. Use the same private signing key to update an existing installation. For emulator testing, replace `cloud` with `local` and use the local API at `http://10.0.2.2:8787`.

The default build uses a private debug signing key. Do not distribute debug APKs or the debug key. For a distribution build, place a dedicated PKCS12 keystore (alias `ikariam-release`) at `secrets/android-signing/release.p12` and its matching store/key password in `secrets/android-signing/release.pass`. Keep the signing material private and back it up securely. The build will fail if either file is missing; it never creates or replaces the release key.

```sh
docker compose --env-file secrets/local.env --profile android run --rm --build android cloud release
```

The signed generic distribution APK is written separately to `android/build/release/IkariamTracker-0.2.6-cloud.apk` and its signature is verified by the build. Do not distribute older installation-specific APKs. A debug-signed installation cannot be upgraded directly using a different release certificate. Before switching, preserve any required settings; install the release-signed baseline manually and retain the same release key for subsequent versions. Account history is stored in the private API, not the APK.

### Private Android updates

Install a generic signed release manually once. A configured app checks for newer stable Android releases in the background on launch. Use **Sobre → Verificar atualizações** to retry. The app asks before downloading, verifies size, SHA-256, application ID, version name, increasing version code and the signing certificate, then hands off to the Android installer. Declining an update or a failed check leaves the dashboard usable.

1. [Enable the private update routes](docs/cloudflare.md#private-android-updates) on the Worker. Use the Android read-only credential in the app. Public releases can be checked and downloaded without a GitHub token; an optional read-only GitHub token raises API rate limits.
2. For each new version, increase both manifest versions and update the APK filename in the build script. Keep the same signing certificate and application ID. Use a generic distribution build; never distribute the test key, debug APK or an installation-specific APK.
3. Publish a stable release tagged `android-vX.Y.Z` with the signed generic asset `IkariamTracker-X.Y.Z-cloud.apk` and GitHub's SHA-256 digest. The Worker checks the 100 most recent release records and selects the highest eligible numeric version. Drafts, pre-releases, browser releases and local APKs are ignored.

To verify on a test device, install the baseline, configure the test Worker, then provide a higher signed version. Check cancellation, refusal of installation permission, manual retry, confirmation and preservation of settings. Repeat with an unrelated signing certificate and verify rejection. No release is created by the tests.

## Development and verification

```sh
node --experimental-transform-types --test tests/*.test.ts
node scripts/check.mjs
node scripts/build-extension.mjs
node scripts/build-worker.mjs
node scripts/check-public.mjs
```

Use `npm run test:d1` for the running local D1 instance. The dependency-free Node tests use SQLite with the actual SQL migrations, not the Wrangler runtime. Install the pinned dependency tree with `npm ci` and run `npm audit` before each release. Review lockfile changes and findings when dependencies are updated.

| Directory | Purpose |
| --- | --- |
| `apps/api` | Cloudflare Worker API and D1 migrations |
| `apps/extension` | Chrome, Opera and Firefox extension |
| `apps/dashboard` | React/Vite local dashboard |
| `android` | Native Android app |
| `packages/shared` | Shared contracts and formatting |
| `tests` | Fictional fixtures, tests and Android pagination checks |

[Build and test instructions](docs/BUILD.md) · [Security policy](SECURITY.md) · [Development status](docs/estado.md)

