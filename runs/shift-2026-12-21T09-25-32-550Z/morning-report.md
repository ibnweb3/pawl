# Morning report: shift-2026-12-21T09-25-32-550Z

- Target: undici
- Window: 2026-12-21T09:25:32.616Z to 2026-12-21T12:03:06.725Z (2.63 h of wall-clock, 0 resume(s) after a stop)
- Full passes over the suite: 63
- Ledger: intact, 65 entries, head e696bbd4d2fa

## Flaky files (15)

### sync-error-in-callback.js: failed 25 of 63 runs (39.7%)
- light load: 0/31, heavy load: 25/32

### parser-issues.js: failed 11 of 63 runs (17.5%)
- light load: 0/31, heavy load: 11/32
- `no crash when parser paused and socket ends (issue 5360)`: 11 failures

### h2c-client.js: failed 9 of 63 runs (14.3%)
- light load: 0/31, heavy load: 9/32
- `Should dispatch requests together on a new connection before SETTINGS arrive`: 9 failures

### pool.js: failed 4 of 63 runs (6.3%)
- light load: 0/31, heavy load: 4/32
- `pool connect with clientTtl specified`: 4 failures

### client-wasm-unavailable.js: failed 3 of 63 runs (4.8%)
- light load: 0/31, heavy load: 3/32
- `HTTP/1 WebAssembly support: deleted`: 3 failures
- `HTTP/1 WebAssembly support: normal`: 3 failures
- `HTTP/1 WebAssembly support: undefined`: 2 failures
- `HTTP/1 WebAssembly support: jitless`: 2 failures
- `HTTP/1 WebAssembly support: no-simd`: 2 failures

### http2-goaway-refusal-storm.js: failed 3 of 63 runs (4.8%)
- light load: 0/31, heavy load: 3/32
- `a refused h2 origin must not starve unrelated work in the process`: 3 failures

### http2-unresponsive-connection.js: failed 3 of 63 runs (4.8%)
- light load: 0/31, heavy load: 3/32
- `h2: a connection that went silent is replaced after a stream times out`: 3 failures

### issue-5087.js: failed 3 of 63 runs (4.8%)
- light load: 0/31, heavy load: 3/32

### issue-803.js: failed 3 of 63 runs (4.8%)
- light load: 1/31, heavy load: 2/32

### tls-cert-leak.js: failed 3 of 63 runs (4.8%)
- light load: 1/31, heavy load: 2/32

### http2-pool-saturation.js: failed 2 of 63 runs (3.2%)
- light load: 0/31, heavy load: 2/32

### connect-timeout.js: failed 1 of 63 runs (1.6%)
- light load: 1/31, heavy load: 0/32

### http2-pipelining-default.js: failed 1 of 63 runs (1.6%)
- light load: 0/31, heavy load: 1/32
- `Pool restores connection fan-out when ALPN selects h1`: 1 failures

### http2-timeout.js: failed 1 of 63 runs (1.6%)
- light load: 0/31, heavy load: 1/32
- `http2 bodyTimeout does not fire while a controller-API handler is paused`: 1 failures
- `http2 bodyTimeout applies again after the consumer resumes`: 1 failures

### issue-4880.js: failed 1 of 63 runs (1.6%)
- light load: 1/31, heavy load: 0/32

## Always failing (4)

- cancel-unused-connect.js (63 of 63 runs): not flaky, broken in this environment
- h2-disconnect-guard.js (63 of 63 runs): not flaky, broken in this environment
- http2-max-concurrent-streams-zero-unref.js (63 of 63 runs): not flaky, broken in this environment
- servername-switch-while-connecting.js (63 of 63 runs): not flaky, broken in this environment
