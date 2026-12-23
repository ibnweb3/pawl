# Run logs

Each folder holds one shift: `ledger.jsonl` (hash-chained; check it with
`node src/cli.js verify-ledger --dir <folder>`), `rounds/`, and `morning-report.md`.

## shift-2026-12-23T10-12-37-831Z

A 15-minute run made to record the pull-the-plug test. After round 1 the window
and every process under it were ended with `taskkill /T /F`, during round 2.
`resume` carried on from the checkpoint: round 2 was run again and round 1 was not.
10 rounds, ledger intact.

## shift-2026-12-22T13-39-53-264Z

The run with the agents in it: 13:39 to 20:40 UTC (7.01 h), 231 passes, 23 agent
checks, no stops or resumes. Nobody touched it while it ran.

Read it with these caveats:

- All 23 fix orders came from the model and passed the code check. 22 status notes
  were kept and 1 was thrown away.
- A kept note can still be wrong. The last one says five files had 2 failures
  each; six did. The code check compares digits, so a count written as a word
  gets through.
- The PC ran on battery for the first part of the run, and it was a daytime run on
  a machine in normal use. Passes were slower than the night before (231 in 7 h
  against 304), and more files failed (13 against 8). Treat the one-off failures
  as weak evidence.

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

## investigate-2026-12-22T09-21-55Z

The first full ratchet run on real targets, with a deliberate pull-the-plug test.
At 09:31:03 UTC the whole process tree was killed (`taskkill /T /F`) while Tirion
was fixing the second speed job. It was restarted at 09:31:24. The ledger shows
`resumed`, the interrupted fix starting again, and nothing finished earlier being
redone.

Read the results with these caveats, found on review after the run:

- `speed-issue-4880.patch` was marked ready for review and should not have been.
  It gets its 92% by cutting the test from 10,000 requests to 100, so the test
  proves much less. The judge had no rule for that.
- `summary.txt` (written by a model) says every type change passed the type
  tests. That is false: `snapshot-agent.d.ts` failed them and was rejected. The
  code check on the summary only looks at numbers.
- The three flaky files never failed in their reruns, so no fix was asked for.
  The reruns only loaded the machine with copies of the same file, which did not
  reproduce what the overnight survey saw. The report lists them as "Not
  finished"; "not reproduced" is what happened.

The files here are left as the run wrote them.

## investigate-2026-12-22T10-19-43Z

A rerun after the two fixes above. With other test files running alongside,
`sync-error-in-callback.js` failed 29 of 40 reruns and `h2c-client.js` 2 of 40.
Tirion left no change for either (its `h2c-client.js` reply claims one; the
worktree was clean), so both were rejected.

`speed-issue-4880.patch` keeps the 10,000 requests this time but lowers the
server delay from 2500 ms to 1 ms. The judge accepts that because it is a wait.
It may stop the test reaching the race it was written for, as the reviewer agent
says. Do not merge it without checking that the test still fails without the fix
it guards.

## investigate-2026-12-22T10-54-56Z

Third attempt at `sync-error-in-callback.js`, after the fixer was told that the
failing runs hung and reported no error. It failed 39 of 40 reruns before the
patch and 0 of 50 after. Tirion replaced two fixed 100 ms sleeps, after which the
test removed its own `uncaughtException` handler, with a wait for the handler to
run. The assertions are unchanged. It also adds a variable, `uncaughtError`, that
is written and never read. Ready for a human to review; not merged, not sent
upstream.

The SonarQube check was run on this patch afterwards, by calling the gate
directly, so it is not in that run's ledger. It opened
https://github.com/ibnweb3/pawl/pull/1, SonarCloud analysed the file before and
after and found no issues in either, and the pull request was closed
(`sonar-pr-check.json`). The branch had to be deleted by hand because of a
cleanup-order bug, since fixed.
