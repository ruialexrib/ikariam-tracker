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
