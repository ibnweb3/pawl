# Morning report: shift-2026-12-21T09-25-32-550Z

- Target: undici
- Window: 2026-12-21T09:25:32.616Z to 2026-12-21T20:08:59.715Z (10.72 h of wall-clock, 2 resume(s) after a stop)
- Full passes over the suite: 170
- Ledger: intact, 176 entries, head cd3d02290094

## Flaky files (32)

### sync-error-in-callback.js: failed 62 of 170 runs (36.5%)
- light load: 0/85, heavy load: 62/85

### parser-issues.js: failed 20 of 170 runs (11.8%)
- light load: 0/85, heavy load: 20/85
- `no crash when parser paused and socket ends (issue 5360)`: 19 failures

### h2c-client.js: failed 18 of 170 runs (10.6%)
- light load: 1/85, heavy load: 17/85
- `Should dispatch requests together on a new connection before SETTINGS arrive`: 18 failures

### issue-5087.js: failed 10 of 170 runs (5.9%)
- light load: 0/85, heavy load: 10/85

### pool.js: failed 8 of 170 runs (4.7%)
- light load: 0/85, heavy load: 8/85
- `pool connect with clientTtl specified`: 7 failures

### tls-cert-leak.js: failed 7 of 170 runs (4.1%)
- light load: 1/85, heavy load: 6/85

### issue-803.js: failed 6 of 170 runs (3.5%)
- light load: 1/85, heavy load: 5/85

### connect-timeout.js: failed 4 of 170 runs (2.4%)
- light load: 2/85, heavy load: 2/85

### http2-unresponsive-connection.js: failed 4 of 170 runs (2.4%)
- light load: 0/85, heavy load: 4/85
- `h2: a connection that went silent is replaced after a stream times out`: 4 failures

### client-wasm-unavailable.js: failed 3 of 170 runs (1.8%)
- light load: 0/85, heavy load: 3/85
- `HTTP/1 WebAssembly support: deleted`: 3 failures
- `HTTP/1 WebAssembly support: normal`: 3 failures
- `HTTP/1 WebAssembly support: undefined`: 2 failures
- `HTTP/1 WebAssembly support: jitless`: 2 failures
- `HTTP/1 WebAssembly support: no-simd`: 2 failures

### http2-goaway-refusal-storm.js: failed 3 of 170 runs (1.8%)
- light load: 0/85, heavy load: 3/85
- `a refused h2 origin must not starve unrelated work in the process`: 3 failures

### http2-pipelining-default.js: failed 2 of 170 runs (1.2%)
- light load: 0/85, heavy load: 2/85
- `Pool restores connection fan-out when ALPN selects h1`: 2 failures

### http2-pool-saturation.js: failed 2 of 170 runs (1.2%)
- light load: 0/85, heavy load: 2/85

### http2-timeout.js: failed 2 of 170 runs (1.2%)
- light load: 0/85, heavy load: 2/85
- `http2 bodyTimeout does not fire while a controller-API handler is paused`: 2 failures
- `http2 bodyTimeout applies again after the consumer resumes`: 1 failures

### issue-4880.js: failed 2 of 170 runs (1.2%)
- light load: 1/85, heavy load: 1/85

### issue-6141.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### max-response-size.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### milo.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-agent.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-client.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-delayed-abort.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-errors.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-interceptor-unused-assertions.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-interceptor.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-pool.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### mock-utils.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### no-strict-content-length.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### node-platform-objects.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### pipeline-pipelining.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### pool-connection-error-memory-leak.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### pool-retired-clients.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

### proxy-agent.js: failed 1 of 170 runs (0.6%)
- light load: 0/85, heavy load: 1/85

## Always failing (4)

- cancel-unused-connect.js (170 of 170 runs): not flaky, broken in this environment
- h2-disconnect-guard.js (170 of 170 runs): not flaky, broken in this environment
- http2-max-concurrent-streams-zero-unref.js (170 of 170 runs): not flaky, broken in this environment
- servername-switch-while-connecting.js (170 of 170 runs): not flaky, broken in this environment
