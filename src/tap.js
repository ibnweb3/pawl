// Reads node:test's TAP output and returns the names of tests that failed.
// A suite fails when any child fails, so only the deepest failing names are kept.
export function parseTap(text) {
  const failed = [];
  const stack = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = /^(\s*)(not ok|ok) \d+ - (.*?)(?: # (SKIP|TODO).*)?$/.exec(raw);
    if (!m) continue;
    const depth = m[1].length / 4;
    stack.length = depth;
    stack[depth] = m[3];
    if (m[2] === "not ok" && !m[4]) failed.push({ depth, name: stack.slice(0, depth + 1).join(" > ") });
  }
  const names = failed.map((f) => f.name);
  return names.filter((n) => !names.some((o) => o !== n && o.startsWith(n + " > ")));
}
