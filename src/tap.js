// Reads node:test's TAP output and returns the full names of tests that failed.
// node:test prints a suite's children before the suite's own "not ok" line, so names come from the
// "# Subtest:" headers that precede them. A suite fails when any child fails, so only the deepest
// failing names are kept.
export function parseTap(text) {
  const stack = [];
  const failed = [];
  for (const raw of text.split(/\r?\n/)) {
    const header = /^([ ]*)# Subtest: (.*)$/.exec(raw);
    if (header) {
      const depth = header[1].length / 4;
      stack.length = depth;
      stack[depth] = header[2];
      continue;
    }
    const m = /^([ ]*)not ok \d+ - (.*?)(?: # (SKIP|TODO).*)?$/.exec(raw);
    if (!m || m[3]) continue;
    const depth = m[1].length / 4;
    failed.push([...stack.slice(0, depth), m[2]].join(" > "));
  }
  return failed.filter((n) => !failed.some((o) => o !== n && o.startsWith(n + " > ")));
}
