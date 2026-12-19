import type { CheckResult } from "./types.js";

// GitHub workflow commands: % and line breaks are escaped in the message, and also , and : in a property.
const escData = (s: string) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const escProp = (s: string) => escData(s).replace(/,/g, "%2C").replace(/:/g, "%3A");

// "1 fail", "2 fails": a count with its noun, singular for exactly one.
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const tally = (fails: number, warns: number) => `${count(fails, "fail")}, ${count(warns, "warning")}`;

export function format(r: CheckResult, fmt: "text" | "github" | "json"): string {
  if (fmt === "json") return JSON.stringify(r, null, 2) + "\n";
  let out = "";
  const sorted = [...r.findings].sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  for (const f of sorted) {
    if (fmt === "github") {
      const kind = f.level === "fail" ? "error" : "warning";
      out += `::${kind} file=${escProp(r.file)}${f.line ? `,line=${f.line}` : ""},title=${escProp(f.id)}::${escData(f.message)}${f.repair ? ` Repair: ${escData(f.repair)}` : ""}\n`;
    } else {
      out += `  ${f.line ?? "-"}\t${f.level}\t${f.message}  [${f.id}]\n`;
      if (f.repair) out += `\t\trepair: ${f.repair}\n`;
    }
  }
  const summary = `${r.file}: ${tally(r.fails, r.warns)}, ${count(r.ran.length, "rule")}`;
  // A blank line sets the summary apart from the findings; a clean file is the summary alone.
  out += fmt === "github" ? `::notice::readmerlin ${summary}\n` : `${sorted.length ? "\n" : ""}${summary}\n`;
  return out;
}

/** One file keeps format()'s own shape. Several files format each in turn and end with one total line; json becomes an array. */
export function formatResults(results: CheckResult[], fmt: "text" | "github" | "json"): string {
  if (results.length === 1) return format(results[0], fmt);
  if (fmt === "json") return JSON.stringify(results, null, 2) + "\n";
  const fails = results.reduce((n, r) => n + r.fails, 0);
  const warns = results.reduce((n, r) => n + r.warns, 0);
  const total = `Total: ${count(results.length, "file")}, ${tally(fails, warns)}`;
  return results.map((r) => format(r, fmt)).join("") + (fmt === "github" ? `::notice::readmerlin ${total}\n` : `\n${total}\n`);
}
