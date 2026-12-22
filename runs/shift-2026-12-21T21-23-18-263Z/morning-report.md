# Morning report: shift-2026-12-21T21-23-18-263Z

- Target: undici
- Window: 2026-12-21T21:23:18.277Z to 2026-12-22T04:24:42.247Z (7.02 h of wall-clock, 0 resume(s) after a stop)
- Full passes over the suite: 304
- Ledger: intact, 306 entries, head a12fd1cd178a

## Flaky files (8)

### sync-error-in-callback.js: failed 38 of 304 runs (12.5%)
- light load: 0/152, heavy load: 38/152

### h2c-client.js: failed 3 of 304 runs (1.0%)
- light load: 0/152, heavy load: 3/152
- `Should dispatch requests together on a new connection before SETTINGS arrive`: 3 failures

### connect-timeout.js: failed 1 of 304 runs (0.3%)
- light load: 1/152, heavy load: 0/152

### http2-request-never-settles.js: failed 1 of 304 runs (0.3%)
- light load: 0/152, heavy load: 1/152
- `test\\http2-request-never-settles.js`: 1 failures

### issue-5087.js: failed 1 of 304 runs (0.3%)
- light load: 0/152, heavy load: 1/152

### issue-803.js: failed 1 of 304 runs (0.3%)
- light load: 0/152, heavy load: 1/152

### parser-issues.js: failed 1 of 304 runs (0.3%)
- light load: 0/152, heavy load: 1/152
- `no crash when parser paused and socket ends (issue 5360)`: 1 failures

### tls-cert-leak.js: failed 1 of 304 runs (0.3%)
- light load: 0/152, heavy load: 1/152

## Always failing (4)

- cancel-unused-connect.js (304 of 304 runs): not flaky, broken in this environment
- h2-disconnect-guard.js (304 of 304 runs): not flaky, broken in this environment
- http2-max-concurrent-streams-zero-unref.js (304 of 304 runs): not flaky, broken in this environment
- servername-switch-while-connecting.js (304 of 304 runs): not flaky, broken in this environment
