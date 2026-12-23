import { AgentWorkflowRunner, ChatCompletionsCompatibleProvider, OmegaRuntime, ProviderRegistry, ToolRegistry, agent, agentStep, defineWorkflow, inputStep, outputStep } from "@future-agi/omega-core";

const getProvider = () => {
  if (!process.env.GROQ_API_KEY) return null;
  try {
    return new ChatCompletionsCompatibleProvider({
      id: "groq",
      model: "openai/gpt-oss-120b",
      apiKey: process.env.GROQ_API_KEY,
      baseUrl: "https://api.groq.com/openai/v1"
    });
  } catch {
    return null;
  }
};

export async function askAgent(name, instructions, input) {
  if (!process.env.GROQ_API_KEY) return "";
  try {
    const provider = getProvider();
    if (!provider) return "";
    const providers = new ProviderRegistry().register(provider);
    const a = agent({ name, instructions, model: "groq", tools: [] });
    const wf = defineWorkflow({
      id: `ask-${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      name: `ask-${name}`,
      steps: [inputStep(), agentStep("agent-step", a, { inline: true }), outputStep()]
    }).workflow;
    const runner = new AgentWorkflowRunner({
      runtime: new OmegaRuntime({ providers, tools: new ToolRegistry() }),
      agents: [a.spec ?? a]
    });
    const r = await runner.run(wf, { input });
    if (r && r.status === "succeeded" && r.output && typeof r.output.content === "string") {
      return r.output.content;
    }
    return "";
  } catch {
    return "";
  }
}

function parseJSON(text) {
  if (!text || typeof text !== "string") return null;
  try {
    return JSON.parse(text);
  } catch {
    // Try finding first { and last } or first [ and last ]
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(text.substring(firstBrace, lastBrace + 1));
      } catch {
        // continue
      }
    }
    const firstBracket = text.indexOf('[');
    const lastBracket = text.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(text.substring(firstBracket, lastBracket + 1));
      } catch {
        // continue
      }
    }
    return null;
  }
}

export async function triage(candidates, { ask = askAgent } = {}) {
  const ids = candidates.map(c => c.id);
  const instructions = "You are a triage agent. Given candidates as JSON, return a JSON object with keys \"order\" (array of candidate ids) and \"reason\" (string explanation).";
  const input = JSON.stringify(candidates);
  const raw = await ask("Triage", instructions, input);
  const parsed = parseJSON(raw);
  
  if (parsed && Array.isArray(parsed.order)) {
    const order = parsed.order;
    const reason = typeof parsed.reason === "string" ? parsed.reason : "";
    if (order.length === ids.length && order.every(id => ids.includes(id)) && new Set(order).size === ids.length) {
      return { order, reason, source: "model" };
    }
  }
  
  return { order: [...ids], reason: "model answer unusable, kept code order", source: "code" };
}

export async function review(job, diffText, { ask = askAgent } = {}) {
  const truncatedDiff = typeof diffText === "string" ? diffText.substring(0, 6000) : "";
  const instructions = "You are a code review agent. Given a job and diff text, return a JSON object with keys \"risk\" (\"low\", \"medium\", or \"high\") and \"concerns\" (array of strings).";
  const input = JSON.stringify({ job, diff: truncatedDiff });
  const raw = await ask("Review", instructions, input);
  const parsed = parseJSON(raw);

  if (parsed && typeof parsed === "object" && ["low", "medium", "high"].includes(parsed.risk) && Array.isArray(parsed.concerns)) {
    return {
      risk: parsed.risk,
      concerns: parsed.concerns.map(c => String(c)),
      source: "model"
    };
  }

  return { risk: "unknown", concerns: [], source: "code" };
}

export async function scribe(verdicts, { ask = askAgent } = {}) {
  const instructions = "You are a scribe agent. Summarize the verdict array in at most 5 sentences. Use ONLY numbers present in the input verdicts JSON or verdicts.length.";
  const input = JSON.stringify(verdicts);
  const raw = await ask("Scribe", instructions, input);
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return "";

  for (const v of verdicts) {
    if (v && v.decision === "rejected" && typeof v.file === "string" && v.file.length > 0) {
      if (!text.includes(v.file)) {
        return "";
      }
    }
  }

  // Extract all numbers and English number words from text ("one" is ordinary prose, so it is not checked)
  const numberRegex = /-?\d+(?:\.\d+)?/g;
  const wordToNum = {
    zero: 0,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
    twenty: 20
  };
  const wordRegex = /\b(?:zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/gi;

  const matches = text.match(numberRegex) || [];
  const wordMatches = text.match(wordRegex) || [];
  for (const w of wordMatches) {
    const lower = w.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(wordToNum, lower)) {
      matches.push(String(wordToNum[lower]));
    }
  }

  if (matches.length === 0) return text; // no numbers or number words in text, safe

  // Build set of allowed numbers from verdicts JSON and verdicts.length
  const allowed = new Set();
  allowed.add(verdicts.length);

  function collectNumbers(obj) {
    if (obj === null || obj === undefined) return;
    if (typeof obj === "number") {
      allowed.add(obj);
      return;
    }
    if (typeof obj === "string") {
      // also match numbers inside strings if any
      const m = obj.match(numberRegex);
      if (m) {
        for (const mi of m) {
          allowed.add(Number(mi));
        }
      }
      return;
    }
    if (Array.isArray(obj)) {
      for (const item of obj) {
        collectNumbers(item);
      }
      return;
    }
    if (typeof obj === "object") {
      for (const key of Object.keys(obj)) {
        collectNumbers(obj[key]);
        const mk = key.match(numberRegex);
        if (mk) {
          for (const mi of mk) allowed.add(Number(mi));
        }
      }
    }
  }

  collectNumbers(verdicts);

  for (const m of matches) {
    const num = Number(m);
    if (!allowed.has(num)) {
      return "";
    }
  }

  return text;
}
