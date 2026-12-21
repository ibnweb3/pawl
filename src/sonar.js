export function compareIssues(issues, job) {
  let beforeCount = 0;
  let afterCount = 0;
  const counts = new Map(); // rule -> { before, after }

  for (const issue of issues) {
    if (!issue || !issue.component || !issue.rule) continue;
    const comp = issue.component;
    const marker = `candidates/${job}/`;
    const idx = comp.indexOf(marker);
    if (idx === -1) continue;
    
    const subPath = comp.slice(idx + marker.length);
    let isBefore = false;
    let isAfter = false;
    if (subPath.startsWith("before/")) {
      isBefore = true;
    } else if (subPath.startsWith("after/")) {
      isAfter = true;
    }
    if (!isBefore && !isAfter) continue;

    const rule = issue.rule;
    if (!counts.has(rule)) {
      counts.set(rule, { before: 0, after: 0 });
    }
    const entry = counts.get(rule);
    if (isBefore) {
      entry.before++;
      beforeCount++;
    } else {
      entry.after++;
      afterCount++;
    }
  }

  const introduced = [];
  for (const [rule, entry] of counts.entries()) {
    if (entry.after > entry.before) {
      introduced.push({
        rule,
        before: entry.before,
        after: entry.after
      });
    }
  }

  return {
    ok: introduced.length === 0,
    introduced
  };
}

export async function fetchPrIssues(pr, { fetchImpl = fetch, project = "ibnweb3_pawl" } = {}) {
  const url = `https://sonarcloud.io/api/issues/search?componentKeys=${encodeURIComponent(project)}&pullRequest=${encodeURIComponent(pr)}&resolved=false&ps=500`;
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }
  const data = await response.json();
  const issues = data.issues || [];
  const total = data.paging && typeof data.paging.total === "number" ? data.paging.total : issues.length;
  if (total > issues.length) {
    throw new Error(`Paging total (${total}) exceeds returned issues (${issues.length})`);
  }
  return issues;
}

export async function waitForAnalysis(pr, sha, { fetchImpl = fetch, project = "ibnweb3_pawl", tries = 40, delayMs = 15000 } = {}) {
  const url = `https://sonarcloud.io/api/project_pull_requests/list?project=${encodeURIComponent(project)}`;
  for (let i = 0; i < tries; i++) {
    try {
      const response = await fetchImpl(url);
      if (response.ok) {
        const data = await response.json();
        const prs = data.pullRequests || [];
        const targetPr = prs.find(p => String(p.key) === String(pr));
        if (targetPr && targetPr.commit && targetPr.commit.sha === sha) {
          return true;
        }
      }
    } catch (e) {
      // ignore transient fetch errors during polling
    }
    if (i < tries - 1) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
  return false;
}
