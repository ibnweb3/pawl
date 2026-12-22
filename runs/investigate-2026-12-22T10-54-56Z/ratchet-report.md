# Ratchet report: investigate-2026-12-22T10-54-56Z

- Jobs: 1 (1 flaky, 0 speed, 0 types)
- Patches ready for a human to review: 1 of 1 decided. Nothing was merged.
- Resumed after a stop: 0 time(s)
- Ledger: intact, 7 entries, head 162c794f6dde
- Job order: chosen by model: There is only one candidate provided, so it is selected by default.

## Flaky ratchet: failures under load

### sync-error-in-callback.js: READY FOR REVIEW
- failed 39 of 40 runs under load -> 0 of 50
- changed lines: 35
- reviewer (advice only, medium risk): The new implementation removes the fixed timeout and now awaits a promise that resolves only when the `uncaughtException` handler is called. If the handler is never invoked, the test could hang indefinitely, potentially causing CI timeouts.
- patch: patches/flaky-sync-error-in-callback.patch

## Summary (written by a model; the sections above are authoritative)

The array contains 1 verdict. The change modified 35 lines. Before the edit there were 40 runs with 39 failures, and after it reports 50 runs with 0 failures.
