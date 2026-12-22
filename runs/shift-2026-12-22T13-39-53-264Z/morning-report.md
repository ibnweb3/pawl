# Morning report: shift-2026-12-22T13-39-53-264Z

- Target: undici
- Window: 2026-12-22T13:39:53.370Z to 2026-12-22T20:40:41.173Z (7.01 h of wall-clock, 0 resume(s) after a stop)
- Full passes over the suite: 231
- Ledger: intact, 256 entries, head 3b942198f18b

## Flaky files (13)

### sync-error-in-callback.js: failed 69 of 231 runs (29.9%)
- light load: 2/115, heavy load: 67/116

### h2c-client.js: failed 9 of 231 runs (3.9%)
- light load: 0/115, heavy load: 9/116
- `Should dispatch requests together on a new connection before SETTINGS arrive`: 9 failures

### parser-issues.js: failed 5 of 231 runs (2.2%)
- light load: 0/115, heavy load: 5/116
- `no crash when parser paused and socket ends (issue 5360)`: 5 failures

### http2-pipelining-default.js: failed 3 of 231 runs (1.3%)
- light load: 0/115, heavy load: 3/116
- `Pool restores connection fan-out when ALPN selects h1`: 3 failures
- `Pool waits for ALPN instead of fanning out cold h2 bursts`: 1 failures

### http2-goaway-refusal-storm.js: failed 2 of 231 runs (0.9%)
- light load: 2/115, heavy load: 0/116
- `a refused h2 origin must not starve unrelated work in the process`: 2 failures

### issue-386.js: failed 2 of 231 runs (0.9%)
- light load: 1/115, heavy load: 1/116
- `the caller's abort does not cancel a background revalidation`: 2 failures

### issue-5087.js: failed 2 of 231 runs (0.9%)
- light load: 0/115, heavy load: 2/116

### issue-803.js: failed 2 of 231 runs (0.9%)
- light load: 0/115, heavy load: 2/116

### pool.js: failed 2 of 231 runs (0.9%)
- light load: 0/115, heavy load: 2/116
- `pool connect with clientTtl specified`: 2 failures

### tls-cert-leak.js: failed 2 of 231 runs (0.9%)
- light load: 1/115, heavy load: 1/116

### http2-pool-saturation.js: failed 1 of 231 runs (0.4%)
- light load: 0/115, heavy load: 1/116

### http2-unresponsive-connection.js: failed 1 of 231 runs (0.4%)
- light load: 0/115, heavy load: 1/116
- `h2: a connection that went silent is replaced after a stream times out`: 1 failures

### proxy-agent.js: failed 1 of 231 runs (0.4%)
- light load: 0/115, heavy load: 1/116

## Always failing (4)

- cancel-unused-connect.js (231 of 231 runs): not flaky, broken in this environment
- h2-disconnect-guard.js (231 of 231 runs): not flaky, broken in this environment
- http2-max-concurrent-streams-zero-unref.js (231 of 231 runs): not flaky, broken in this environment
- servername-switch-while-connecting.js (231 of 231 runs): not flaky, broken in this environment

## Agent checks

- 23 checks; fix order taken from the model 23 times, status note kept 22 times
- Last note (written by a model; the sections above are authoritative): The dataset lists 13 files, each run 230 times (afterRound 230).  
Failure totals vary from 69 to 1.  
sync-error-in-callback.js leads with 69 failures, h2c-client.js follows with 9, and parser-issues.js with 5.  
http2-pipelining-default.js recorded 3 failures, and five files—including http2-goaway-refusal-storm.js and issue-386.js—each had 2 failures.  
The remaining 3 files—http2-pool-saturation.js, http2-unresponsive-connection.js, and proxy-agent.js—each reported 1 failure.
