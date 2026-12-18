import { readFileSync } from "node:fs";
import path from "node:path";

export function fixture<T = unknown>(name: string): T {
  const raw = readFileSync(path.join(__dirname, name), "utf8");
  return JSON.parse(raw.replace('"FULLTEXT_PLACEHOLDER"', JSON.stringify("Body text of the article. ".repeat(200)))) as T;
}
