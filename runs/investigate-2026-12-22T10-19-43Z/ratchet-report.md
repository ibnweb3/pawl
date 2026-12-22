# Ratchet report: investigate-2026-12-22T10-19-43Z

- Jobs: 3 (2 flaky, 1 speed, 0 types)
- Patches ready for a human to review: 1 of 3 decided. Nothing was merged.
- Resumed after a stop: 0 time(s)
- Ledger: intact, 17 entries, head a80efec29a47
- Job order: chosen by model: Speed regressions typically impact user experience directly and should be addressed before flaky tests, which are generally less urgent. Among the flaky candidates, there is no evidence indicating a difference in severity, so they are ordered alphabetically by file name for consistency.

## Flaky ratchet: failures under load

### h2c-client.js: REJECTED
- failed 2 of 40 runs under load -> not re-measured
- changed lines: 0
- why it was rejected: no change was made

### sync-error-in-callback.js: REJECTED
- failed 29 of 40 runs under load -> not re-measured
- changed lines: 0
- why it was rejected: no change was made

## Speed ratchet: seconds per file

### issue-4880.js: READY FOR REVIEW
- 14.9 s -> 3.4 s (77% faster)
- changed lines: 6
- reviewer (advice only, medium risk): The test now uses a 1 ms delay instead of the original 2.5 s delay, which may no longer adequately simulate a slow response scenario. This could cause the test to miss the race condition it is intended to catch.
- patch: patches/speed-issue-4880.patch
