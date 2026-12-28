# Ikariam Tracker

## Objective

Build a private tool for tracking my Ikariam accounts in Chrome and Firefox. I need to know when I accessed each account, how its score evolved and when its most recent synchronization was made. Records must survive browser or computer changes.

Use European Portuguese in the interface and English in this repository's Markdown documentation and agent responses. Use English identifiers in code. Display dates and numbers in pt-PT format and use Europe/Lisbon by default. Store instants in UTC.

## First release

Start by inspecting the repository, local instructions and existing commands. Preserve user changes. If the repository is empty, create the minimal structure below. When asked to start the project, implement a complete and testable workflow in the local environment.

1. Create the D1 schema and shared types. Prepare two fictional accounts with the same name on different servers.
2. Implement the private API for recording observations and querying history.
3. Create a passive collection extension for the configured accounts. Do not provide manual observation creation or editing in the popup or through internal messages. Tests may use fictional observations through the API.
4. Show in the dashboard the latest observation, most recent confirmed login, latest score and evolution for each account.
5. Demonstrate the workflow from the extension to the dashboard using local D1. Document installation and tests in README.md.

The first version must work without opening the game. Use fictional pages to test passive reading. Defer cities, troops, resources, alerts and forecasts until the history is reliable.

## Collection and limits

- Passive automatic collection is a project goal. Consult the applicable rules and record in docs/ the date, consulted sources and technical limits. It is not necessary to contact support or obtain prior written authorization. Test selectors with fictional data or sanitized excerpts before using them with a real account.
- Limit reading to data from my own accounts that are already presented on the page. Enable it through a user option and only for the necessary domains. Allow it to be suspended.
- Never automate authentication, clicks, navigation, page refreshes or game actions. Do not make additional requests to the Ikariam servers.
- Never collect passwords, cookies, game tokens, private messages, complete HTML or URLs with session parameters. Send only fields explicitly defined by the contract.
- If account context is ambiguous, stop collection and show a clear indication. Do not invent selectors or associate data with the last account used by default.

## Structure and tools

For a new repository, use npm workspaces and TypeScript in strict mode. Keep the dependency lockfile in the repository. Adapt these choices when the project already follows equivalent conventions.

| Directory | Responsibility |
| --- | --- |
| apps/extension | WebExtensions, Manifest V3, passive reading, local queue and API communication |
| apps/api | Hono Cloudflare Worker, authentication, validation and D1 access through the DB binding |
| apps/api/migrations | Numbered and versioned SQL migrations |
| apps/dashboard | React and Vite, account list and history |
| packages/shared | Contracts, runtime validation and shared formatting |
| tests/fixtures | Fictional data and pages without personal information |

Generate separate Chrome and Firefox packages from the same code. Isolate manifest and background-runtime differences. Keep the Cloudflare Worker separate from the extension background code. The extension and dashboard communicate exclusively with the API.

## Data model

- `accounts` contains `id`, `community`, `server_id`, `player_id` and `display_name`. Use a uniqueness constraint over `community`, `server_id` and `player_id`. Store external identifiers as text. A name change preserves history.
- `observations` contains `event_id`, `account_id`, `kind`, `source`, `observed_at` and `received_at`. Use `event_id` as a unique identifier generated once at the source. The server assigns `received_at`. Distinguish the manual origin from passive reading.
- `scores` contains one row per observation, linked by `event_id`. It includes `total`, `generals`, `scientists` and `rank`. Missing values are allowed. Zero is valid for points. Rank starts at 1.
- Use foreign keys and an index by account and observation date. Store the observation and its scores in one atomic operation. Use parameterized queries and paginate history.

### What counts as access

- Use `login_confirmed` only when the user confirms that they logged in or explicit, authorized evidence exists for that event. An already-authenticated page generates only `account_seen`. A historical score entry may be `score_only`.
- Calculate latest access from `login_confirmed` and `account_seen`. Calculate latest login only from `login_confirmed`. If none exists, show “Unknown”. Never infer logout time from closing a tab.
- Sort by `observed_at`. A delayed submission must not move the latest access backward. Show the latest successful synchronization time separately.
- For each metric, show the latest known value and its date. For 24-hour evolution, compare the latest measurement with the latest one available no more than 24 hours before that measurement. Show both dates and indicate “Insufficient data” if a reference is missing.

## API and synchronization

Use the `/api/v1` prefix. Document requests, responses and errors in README.md.

| Method and route | Behavior |
| --- | --- |
| POST `/observations` | Validate account identity, event and optional scores. Create or update the account and save the record |
| GET `/accounts` | List accounts with summaries and relevant dates |
| GET `/accounts/:id/history` | Return observations and scores with period filters and cursor pagination |

- Validate types, limits, dates and allowed fields in the Worker. Reject ambiguous values. Document in README.md how to submit 1,234,567 points.
- Accept identical retries with the same `event_id` without duplicating data. Return 201 for creation, 200 for a repeat and 409 if the same identifier has different content.
- Store pending events in persistent local extension storage before submission. Preserve the original identifier. Retry temporary failures with increasing intervals and respect `Retry-After`. For authentication or validation errors, show the problem and allow the credential to be corrected or diagnostics to be reviewed without manually editing the observation.
- Show the states “Pending”, “Synced” and “Error”. Avoid redundant records caused by repeated changes on the same page.

## Privacy and environments

- Protect all data routes. For the first local test, use a development credential configured outside source code and entered by the user. Before publication, implement private authentication with revocable device credentials and authenticated dashboard access.
- Never include secrets in packages, Git, URLs or diagnostic logs. Provide configuration examples with fictional values. Exclude local credentials, Wrangler state and real exports from Git.
- Restrict permissions and origins to what is necessary. Do not request access to every site. Validate extension internal messages and pin allowed API destinations. Use HTTPS outside the local environment.
- Use Wrangler and local D1 for tests. Keep environments separate. Do not publish, apply remote migrations or delete real data without explicit authorization.

## Acceptance criteria

Create root commands for reproducible installation, local migrations, demonstration data, development, linting, type checking, tests and builds. Document effective commands and the package directories to load in each browser.

Test at least these cases.

1. Two same-named accounts in different worlds keep independent histories. Renaming an account preserves its records.
2. An observation at 10:00 and an update at 10:05 must not produce two login confirmations. Without confirmation, latest login remains unknown.
3. Two measurements of 1,000 and 1,250 points, separated by 24 hours, show +250. A missing field must not erase the previous value.
4. A network failure followed by restart and retry saves a single observation. An older observation received later preserves chronological order.
5. Requests without authentication or with invalid data must not change D1. Retrying an identifier with different data must produce a conflict.
6. Both packages are built. Verify configuration, synchronization and history queries in Chrome and Firefox when available.

Before finishing each task, run the relevant checks. State what changed, tests executed, limitations found and how to reproduce the result. Distinguish build results from tests actually performed in each browser.

## Official references

- [Ikariam rules](https://forum.ikariam.gameforge.com/forum/thread/284-regras-do-jogo/) and [scripts and add-ons clarification](https://forum.ikariam.gameforge.com/forum/thread/20581-sobre-utiliza%C3%A7%C3%A3o-de-scripts-e-addons/)
- [Cloudflare Workers](https://developers.cloudflare.com/workers/) and [D1 integration](https://developers.cloudflare.com/d1/get-started/)
- [Chrome permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions) and [Firefox background execution](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Background_scripts)

## Continuity between sessions

Read docs/estado.md and docs/cloudflare.md before resuming. Maintain the visual identity shared with MaravilhaBasket and Denarius, and update docs/estado.md after relevant changes. Use Docker for environments and never include secrets/ or their values in Git, packages or responses. The user configures Cloudflare resources and must explicitly confirm any publication or remote migration.

## Current Android app preferences

- Observation history: maximum of ten records per page, with previous/next navigation and page numbering; chart independent from pagination.
- Icons on buttons while keeping labels clear. About menu in the MaravilhaBasket style with installed version, “Developed by Rui Ribeiro” credit and GitHub @ruialexrib. Brief splash with the same visual identity, icon, version and credits.

## Code publication

Keep the public README in English, following the MaravilhaBasket structure. Do not include real addresses, D1 identifiers, credentials, captured HTML or compiled artifacts. Store installation configuration in secrets/ and run node scripts/check-public.mjs before publication. An inconclusive result for Git or dependencies prevents final approval.
