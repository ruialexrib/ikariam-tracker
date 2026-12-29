# Private Worker and D1 setup

This guide is for a private test deployment. Never commit your own Worker address, database identifier, tokens, private HTML or signing key.

## Cloudflare resources

- Create a new D1 database and execute `apps/api/migrations/0001_initial.sql` once for that new database.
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

The extension does not provide manual registration. Passive data may only use account_seen, not login_confirmed. The four optional metrics are total, generals, scientists and rank (rank starts at 1). Instants are UTC and displayed in Europe/Lisbon. History cursors are opaque and must be URL-encoded. Missing measurements are not zero and do not erase previous known values.

Official documentation: [D1](https://developers.cloudflare.com/d1/get-started/), [bindings](https://developers.cloudflare.com/d1/best-practices/remote-development/), [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).


## Private Android updates

Build the Worker with `node scripts/build-worker.mjs` and update it manually when ready. No D1 migration is needed. In the Worker's secret settings add `GITHUB_RELEASES_TOKEN`, a fine-grained GitHub token restricted to this repository with **Contents: read-only**. Keep it out of Git, APKs and logs. Rotate it before expiry or remove it to disable updates. Do not reuse the app's Android credential. See [GitHub release assets](https://docs.github.com/en/rest/releases/assets#get-a-release-asset).

Both routes require the existing `ANDROID_TOKEN` bearer credential. `GET /api/v1/android/update` returns the tag, filename, asset ID, byte size and digest, or 204 if no eligible release exists. Missing GitHub configuration returns 503. `GET /api/v1/android/update/{id}` streams only the current eligible APK. If the release changed, check again. The Worker never forwards either credential to the asset CDN. Clients with the Android token can download the private APK, so revoke lost credentials.
