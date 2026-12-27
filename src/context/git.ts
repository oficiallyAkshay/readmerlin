import { execFileSync } from "node:child_process";

export function remoteOf(dir: string): { remote?: string; host?: string; owner?: string; name?: string } {
  let remote: string | undefined;
  try {
    remote = execFileSync("git", ["-C", dir, "config", "--get", "remote.origin.url"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return {};
  }
  if (!remote) return {};
  // A credential in the URL never leaves this function.
  remote = remote.replace(/\/\/[^@/]+@/, "//");
  // ssh://host:port/owner/name, git@host:owner/name, https://host/group/sub/name; the last two segments are owner and name.
  const m = /(?:@|:\/\/)([^/:]+)(?::\d+)?[/:](.+?)\/([^/]+?)(?:\.git)?\/?$/.exec(remote);
  if (!m) return { remote };
  return { remote, host: m[1], owner: m[2], name: m[3] };
}

/** Top-level names git tracks in a checkout. Undefined outside one, or when nothing is tracked. */
export function trackedRootNames(root: string): string[] | undefined {
  try {
    const out = execFileSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000, maxBuffer: 64 * 1024 * 1024 });
    const names = new Set(out.split("\0").filter(Boolean).map((f) => f.split("/")[0]));
    return names.size ? [...names] : undefined;
  } catch {
    return undefined;
  }
}

/** The repository's newest commit and its committer date, or undefined outside a git repository or before the first commit. */
export function headCommit(dir: string): { commit: string; date: string } | undefined {
  try {
    const [commit, date] = execFileSync("git", ["-C", dir, "log", "-1", "--format=%H %cI"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split(" ");
    return { commit, date };
  } catch {
    return undefined;
  }
}
