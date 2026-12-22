# Run logs

Each folder holds one shift: `ledger.jsonl` (hash-chained; check it with
`node src/cli.js verify-ledger --dir <folder>`), `rounds/`, and `morning-report.md`.

## shift-2026-12-21T21-23-18-263Z

The clean unattended run: 21:23 to 04:24 UTC (7.02 h), 304 passes, no stops.

One caveat. Between about 21:55 and 22:30 UTC the same machine was also being
used to build Pawl (Tirion coding tasks, model smoke tests, local test runs).
The extra load shows: of the 8 heavy-load rounds in that window,
`sync-error-in-callback.js` failed all 8, and the only failures of
`issue-5087.js`, `issue-803.js`, `parser-issues.js` and `tls-cert-leak.js` in the
whole run are there. Outside the window, across 144 heavy rounds,
`sync-error-in-callback.js` failed 30 times, `h2c-client.js` twice and
`http2-request-never-settles.js` once. Treat the one-off failures from the window
as weak evidence.

## shift-2026-12-21T09-25-32-550Z

The first run, kept because it is what happened. It ran from 09:25 to 15:11 UTC,
when the PC lost power. It was resumed from its checkpoint at 19:11 and ran to
20:09 UTC; the ledger records the resume and the deadline extension. It has no
`finished` entry. Ratchet development tests ran alongside it around 12:35 to
12:43 UTC.

## Failing on every pass

`cancel-unused-connect.js`, `h2-disconnect-guard.js`,
`http2-max-concurrent-streams-zero-unref.js` and
`servername-switch-while-connecting.js` failed in all 304 passes of the clean
run. They are broken in this environment (Windows), not flaky, and Pawl reports
them separately.
