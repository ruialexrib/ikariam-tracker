# Passive collection

The live adapter is experimental and opt-in. It is not authorized by or affiliated with Gameforge. Review the [game rules](https://forum.ikariam.gameforge.com/forum/thread/284-regras-do-jogo/) and [add-on clarification](https://forum.ikariam.gameforge.com/forum/thread/20581-sobre-utiliza%C3%A7%C3%A3o-de-scripts-e-addons/) before using it. There is no individual authorization or guarantee against sanctions.

## Boundaries

- Only read the visible DOM of an explicitly configured own account, with an exact server origin and matching player identity.
- Do not automate login, game actions, clicks, navigation, page refresh or game requests.
- Do not collect cookies, credentials, private messages, session URLs, raw HTML or other player values.
- The city view can establish account presence; the own ranking row provides values already displayed. Total and overall rank are read in the total category; other categories are read when displayed. If identity is ambiguous, stop collection.
- Do not treat a visible authenticated page as a confirmed login.
- The extension requests permission only for configured game origins and has an explicit pause control. Local DOM checks and privately authenticated uploads do not send extra requests to the game.
- The fictional packages are restricted to the local demonstration page and local API.

Metric deduplication is based on the account and recent measurement. Different categories may appear at different times. Missing fields are not inferred. The API has a separate live-collection switch and the default local environment uses fictional data only.

The total-ranking adapter has been exercised on an owned account. Further real-world validation is needed for generals/scientists categories and overall rank across server variants. No raw gameplay fixtures are included in the repository.

## Account resource measurements

Gold, total owned merchant ships, total owned freighters and ambrosia are optional integer measurements. The fictional adapter reads them from its own account fixture. On 2026-12-29, selectors were verified against an own-account city DOM supplied privately by the user. The live reader uses the uniquely configured server and visible own-account name for global header resources, which belong to the authenticated account; rankings still require matching stable player ID. The maximum ship counters, not available or occupied counters, are used. If the gold headline is abbreviated, the header tooltip can be used when visible. As of extension 0.2.7 the user can also open the finances view manually. The reader checks the visible own-account finances panel, the unique `Quantidade de ouro` label and its visible value cell, then reads the exact decimal text already attached as the cell tooltip (like an exact score title). It rounds to the nearest whole gold unit, consistent with the header, and records the balance once per opening; identical retries remain deduplicated. It does not read other financial rows or programmatically open details. Missing, hidden, duplicated or non-exact fields are omitted. No game requests, synthetic clicks or tooltip activation are performed. The private excerpt is excluded from Git; tests use fictional values.

Rules reviewed on 2026-12-29: the linked official game rules prohibit scripts that create advantage over other players; the add-on clarification warns that tolerated modifications can still result in sanctions. This experimental private tracker is limited to passive reading of own-account data, with no game action or additional game request. No claim of authorization is made.
