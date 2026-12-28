# Security and privacy

Ikariam Tracker is experimental software intended for a private self-hosted installation. Public source code does not imply a public API, authorization from the game provider, or production readiness.

## Before publishing source

1. Keep all live URLs, database IDs, credentials, signing material, captured pages and private notes under `secrets/`, which is ignored by Git and Docker. Do not commit generated client packages or APKs. A public configuration template may contain only fictional placeholders.
2. Run `node scripts/check-public.mjs` from the repository root. Inspect the files that will be committed with `git status --short`, `git diff --cached --name-only`, and `git ls-files`. Use `git check-ignore -v secrets/cloud.env secrets/local.env secrets/android-signing/debug.jks secrets/imports/conta.html` to verify exclusions.
3. Review the entire Git history, not just the working directory. If a password or token was committed, rotate or revoke it before considering history cleanup. See [GitHub's recovery guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).
4. Generate and review `package-lock.json`, run `npm audit`, and resolve serious advisories before publishing a release. See [npm auditing guidance](https://docs.npmjs.com/auditing-package-dependencies-for-security-vulnerabilities/).
5. Enable GitHub secret scanning and push protection where available. Do not publish private installation artifacts or debug signing keys. Decide on an appropriate license before inviting reuse.

The preflight is a targeted local check, not a complete security scanner, penetration test or guarantee. Git history must be accessible to certify what is committed. A source publication does not deploy the Worker or publish an APK.

## Known limitations

- API uses manually configured bearer tokens, including separate read-only Android/dashboard tokens. Dedicated revocation per device, robust rotation workflow and abuse-rate controls are not yet implemented.
- Treat extension local storage as private to the browser profile; it is not equivalent to a hardware-backed secret vault. Android uses Android Keystore encryption.
- Local demo credentials must not be used in the cloud. Only the exact private HTTPS API URL is allowed in cloud clients. Never expose the local development services publicly.
- The private live adapter must be explicitly enabled and is not authorized by Gameforge. It never silently navigates the game. Only data already visible in a configured own account is collected.
- The updated direct dependency versions address known advisories, including [Wrangler](https://github.com/advisories/GHSA-36p8-mvp6-cv38), [Hono](https://github.com/advisories/GHSA-f23p-vx2j-j53r) and [Vite](https://github.com/advisories/GHSA-9jrq-w75r-8gcw). Full lockfile resolution and transitive auditing remain pending.

## Reporting security issues

Please contact the maintainer, [Rui Ribeiro](https://github.com/ruialexrib), privately where possible. Do not put live credentials, captured pages or personal account information in a public issue.
