# Decisions

Format: date, decision, reason, source. Dates are Asia/Kolkata.

| Date | Decision | Reason | Source |
| --- | --- | --- | --- |
| 2026-12-27 | The copy of the specification in `docs/prompt.md` has the two family first names replaced by `[owner 1]` and `[owner 2]`. Nothing else is changed. | S2 says no real name is in the repo, the repo is public (N2), and N11 says docs/ holds the prompt. N1 puts safety first. | docs/prompt.md S2, N1, N2, N11 |
| 2026-12-27 | The S2 scan (to be built in P1) must skip the pattern words where they are quoted as rule text in `docs/prompt.md` and `CLAUDE.md`. Awaiting owner confirmation of the method. | N2 lists the literal strings "private_key" and "BEGIN PRIVATE KEY"; N11 requires N2 to be copied into both files, so a plain scan would always fail. | docs/prompt.md N2, N11 |

## Open checks (C4). To be done in P2, not verified yet

| ID | Question | Answer | Source and date |
| --- | --- | --- | --- |
| V1 | Workers free plan limits (requests per day, CPU time per request) | not verified | |
| V2 | Header name and key-set URL for validating a Cloudflare Access login token in a Worker | not verified | |
| V3 | Does RS256 signing of the service-account token with WebCrypto fit the free plan CPU limit | not verified | |
| V4 | Current stable versions of React, Vite, Wrangler and the test tools | not verified | |
| V5 | GOOGLEFINANCE can be delayed or error at any time | accepted as a risk; handled by F1 and N10 | docs/prompt.md C4 |
