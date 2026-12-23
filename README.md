# Pawl

Overnight maintenance for a test suite. An AI proposes patches, plain code
decides which ones survive, and every step goes into a tamper-evident log.

**[Watch the demo (2 minutes)](https://youtu.be/TARhLumM-qE)**

A pawl is the catch that lets a ratchet turn one way only. Pawl has three
ratchets, each a number that may only go down:

| Ratchet | Number | A patch passes only if |
|---|---|---|
| Flaky | failures under load | 0 failures in 50 reruns with other test files running |
| Speed | seconds per test file | at least 20% faster, same tests pass, still stable |
| Types | loose `any` in a type file | the count drops and `tsd` and `tsc` still pass |

Nothing is merged. A passing patch is written out for a person to review.

## What it did on nodejs/undici

Every figure below comes from the logs in [`runs/`](runs/). The same results are
on one page in [`report/index.html`](report/index.html) (download it and open it
in a browser).

- **Unattended run with agents:** 7.01 hours, 231 full passes over the test
  suite, 23 agent check-ins, no stops. 13 flaky files and 4 files that fail on
  every run.
- **An earlier run at night, without agents:** 7.02 hours, 304 passes, 8 flaky
  files.
- **A flaky test fixed:** `sync-error-in-callback.js` failed 39 of 40 reruns
  before the patch and 0 of 50 after. The test waited a fixed 100 ms and then
  removed its own error handler.
- **Two slow files:** `retry-handler.js` 21.0 s to 11.0 s, `retry-handler2.js`
  20.5 s to 12.0 s.
- **Two type files:** `errors.d.ts` 7 `any` to 0, `websocket.d.ts` 10 to 0.
- **Pull the plug:** the whole process tree was killed during a fix, then
  restarted. Finished jobs were not run again.

These patches are ready for review, not merged and not sent upstream.

### What went wrong

- The judge approved a "92% faster" patch that had cut a test from 10,000
  requests to 100. A rule now rejects that, and the case is recorded in
  [`runs/README.md`](runs/README.md). The newer patch for the same file still
  needs a careful look.
- The flaky ratchet first found nothing, because rerunning one file alone does
  not reproduce what a busy suite does.
- The verifier once read only unstaged changes, so a staged or committed edit
  could get past it.
- The first overnight run was cut short when the PC lost power. It was resumed,
  and both runs are kept.

## How it works

```
survey        run every test file over and over, light and heavy load     (code)
measure       record the number for one job                               (code)
propose       Tirion edits one file in an isolated git worktree           (Tirion)
judge         reject other files, weaker assertions, longer waits         (code)
verify        measure again                                               (code)
second look   SonarQube pull request; a reviewer agent adds advice        (Sonar, Omega)
ledger        SHA-256 chain over every step                               (code)
```

**Omega** ([Future AGI](https://futureagi.com)) runs it: the survey and the
ratchets are checkpointed workflows that resume after a kill, Tirion runs as a
supervised subagent with a time limit and no secrets in its environment, and
three small agents order the jobs, comment on diffs and summarise the run. During
a survey, two of them look in every 10 rounds: one orders the flaky files found so
far and one writes a status note, both recorded in the ledger. The earlier
night run was made before this was added. The
agents only advise. A reviewer's concern never fails a patch, and a summary
with a number that is not in the data is thrown away.

**SonarQube Cloud** analyses this repository on every push. With `PAWL_SONAR=1`
it also checks each passing patch: Pawl opens a short-lived pull request holding
the file before and after, rejects the patch if it adds issues, and closes the
pull request. The first real one is
[#1](https://github.com/ibnweb3/pawl/pull/1).

## Run it

Tested on Windows 11 with Node 24. You need Git,
Tirion installed with a model configured, and
for the SonarQube check the `gh` CLI and your own SonarQube Cloud project.

```bash
npm ci
git clone https://github.com/nodejs/undici target/undici
npm --prefix target/undici install

node src/cli.js start --hours 7        # survey
node src/cli.js resume                 # after a stop
node src/cli.js investigate            # the three ratchets
node src/cli.js report                 # latest survey report
node src/cli.js dashboard              # build report/index.html from the logs
node src/cli.js verify-ledger          # check the hash chain
npm test
```

Optional settings: `GROQ_API_KEY` in a `.env` file turns on the three agents,
`--crew 0` runs a survey without them,
`NS_TIRION` points to the Tirion program, `NS_TARGET` to another checkout.

## Limits

- Tested on one project on one Windows laptop.
- Five test files are skipped because they hang on this machine.
- A patch that passes is not proven safe.
- The fixer ran on a free-tier model and often needed narrow instructions.

## Who wrote what

- **Claude Code** wrote the first scaffold: the survey, ledger, TAP parser,
  reports, the investigation workflow and the first verifier rules. It also
  wrote the task prompts Tirion ran, reviewed the results, and drafted this
  README and the review notes.
- **Tirion** wrote the SonarQube integration, the three agents and their wiring,
  most of the tests, the HTML report generator and most later fixes. The report's
  stylesheet (`src/dashboard.css`) was written by Claude Code.
- The agent checks during the survey (`src/crew.js`) were written by Claude Code,
  after Tirion's free daily limit ran out.
- **Google Antigravity** did one final audit pass: input checks in the command
  line tool, a test that left empty folders behind, and polish on the report page.
- Hand corrections to Tirion's work are named in the commit messages.

The `git log` shows which commit is which.

## License

[Apache-2.0](LICENSE)
