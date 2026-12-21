// Counts the `any` keywords in a TypeScript declaration file, using the TypeScript compiler itself
// (the target project's own copy), so comments and strings never count.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { TARGET } from "./config.js";

let ts;
const compiler = () => (ts ??= createRequire(join(TARGET, "package.json"))("typescript"));

export function countAny(text, name = "x.d.ts") {
  const t = compiler();
  const source = t.createSourceFile(name, text, t.ScriptTarget.Latest, true);
  let n = 0;
  const walk = (node) => { if (node.kind === t.SyntaxKind.AnyKeyword) n++; t.forEachChild(node, walk); };
  walk(source);
  return n;
}

export const countAnyInFile = (path) => countAny(readFileSync(path, "utf8"), path);
