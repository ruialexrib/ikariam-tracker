# Private Worker and D1 setup

This guide is for a private test deployment. Never commit your own Worker address, database identifier, tokens, private HTML or signing key.

## Cloudflare resources

- Create a new D1 database and execute `apps/api/migrations/0001_initial.sql` followed by `apps/api/migrations/0002_account_resources.sql` once each for that new database. For an existing database with migration 0001 already applied, back up and apply only 0002 before updating the Worker. The migration adds nullable columns and preserves previous observations.
- Create a Worker and bind D1 as `DB`.
- Add separate Worker secrets: `EXTENSION_TOKEN` (write and read), `ANDROID_TOKEN` and optional `DASHBOARD_TOKEN` (read only). Use independent randomly generated values. `TRACKER_TOKEN` is legacy compatibility for a private test; remove it from new deployments. `DEV_TOKEN` is local only.
- Leave `PASSIVE_COLLECTION` unset or false unless explicitly enabling the experimental live adapter. `PASSIVE_FIXTURES` is for the local demo only.
- Run `node scripts/build-worker.mjs` and use the generated `apps/api/dist/cloud/worker.js` in the private Worker. Do not publish from this repository automatically.
- If using Wrangler, use `apps/api/wrangler.cloud.toml` as an example. Copy its contents into a file in `secrets/` and set your own database ID and name; paths within that file must point to `../apps/api/src/index.ts` and `../apps/api/migrations`. Review your environment before any remote migration or deploy.

## Private clients

Create the ignored configuration files. The URL is not the authentication credential, but is kept outside public source and injected only into the private browser extension as an exact allowlisted destination when building:

```dotenv
# secrets/cloud.env (browser extension builds)
TRACKER_API_URL=https://your-worker.example.invalid
```

```dotenv
# secrets/local.env (Docker and local development)
DEV_TOKEN=replace-with-a-random-local-token
```

Never use the example token or host in a live deployment. Android cloud packages contain no deployment address; enter the HTTPS address of your own Worker and `ANDROID_TOKEN` in the app. The address and encrypted read-only credential are stored locally as one configuration and a changed address requires a freshly entered credential. No token is injected into a compiled package. The standalone Worker artifact contains no deployment credentials.

## API contract

All data routes require an `Authorization: Bearer <token>` header. Never place tokens in query strings or URLs. The service returns JSON and disables HTTP caching.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/observations` | Validate and persist an observation |
| GET | `/api/v1/accounts` | Account summaries and latest measurements |
| GET | `/api/v1/accounts/:id/history` | History, newest first; optional from/to, cursor and limit (1–100) |

Observations are idempotent by event UUID: 201 new, 200 identical retry, 409 conflicting UUID. Invalid data returns 400, unauthenticated requests 401, read-only credentials attempting writes 403, missing resources 404, and oversized observations 413.

Example of a fictional observation used in local contract testing:

```json
{"event_id":"00000000-0000-4000-8000-000000000011","account":{"community":"pt","server_id":"demo-alfa","player_id":"42","display_name":"Atena"},"kind":"account_seen","source":"manual","observed_at":"2025-01-02T10:05:00.000Z","scores":{"total":1234567,"generals":0}}
```

The extension does not provide manual registration. Passive data may only use account_seen, not login_confirmed. The eight optional metrics inside the existing `scores` object are `total`, `generals`, `scientists`, `rank` (rank starts at 1), `gold`, `trade_ships` (total owned), `freighters` (total owned), and `ambrosia`. All values must be non-negative safe integers, except rank. For example, submit `1234567` as a JSON number, not a formatted string. Resource fields are returned in summaries and history; the older score-only contract remains valid. Instants are UTC and displayed in Europe/Lisbon. History cursors are opaque and must be URL-encoded. Missing measurements are not zero and do not erase previous known values.

Official documentation: [D1](https://developers.cloudflare.com/d1/get-started/), [bindings](https://developers.cloudflare.com/d1/best-practices/remote-development/), [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).


## Private Android updates

Build the Worker with `node scripts/build-worker.mjs` and update it manually when ready. No D1 migration is needed. The public GitHub repository does not require `GITHUB_RELEASES_TOKEN` for release discovery or downloads. Optionally add a fine-grained token restricted to this repository with **Contents: read-only** to obtain authenticated API rate limits. Keep it out of Git, APKs and logs, and rotate it before expiry. Removing the token switches to public release access; unauthenticated GitHub requests have lower rate limits. Do not reuse the app's Android credential. See [GitHub release assets](https://docs.github.com/en/rest/releases/assets#get-a-release-asset).

Both routes require the existing `ANDROID_TOKEN` bearer credential. `GET /api/v1/android/update` returns the tag, filename, asset ID, byte size and digest, or 204 if no eligible release exists. An upstream GitHub failure returns 502. `GET /api/v1/android/update/{id}` streams only the current eligible APK, using a fixed public download URL when no repository token is configured. If the release changed, check again. The Worker never forwards either credential to the asset CDN. Account data remains private; revoke lost Android credentials.

For Android connectivity troubleshooting on Windows, run `powershell -NoProfile -File scripts/check-cloud-android.ps1` from the repository root. It reads the configured Worker address from the ignored configuration and prompts securely for the Android credential, sends only authenticated GET requests to the configured HTTPS Worker, refuses redirects, and prints HTTP status codes and a validated release tag only. It never outputs tokens, the private address, account data or raw response bodies.

If account requests return 500 or release checks return 502, deploy the rebuilt Worker (no further database migration after 0002). Account summaries use simple indexed SELECTs grouped into D1 batches. The diagnostic script displays only allowlisted stage codes returned by the Worker. A `github-rate-limit` response indicates GitHub throttling; configure a fine-grained read-only GitHub token in the Worker secret `GITHUB_RELEASES_TOKEN`. Other GitHub status codes identify the upstream response without exposing its contents.
