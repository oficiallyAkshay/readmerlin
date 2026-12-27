import { chmodSync, lstatSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

/**
 * The per-user cache folder, created with mode 700. Returns undefined when the folder is not safe to use:
 * a symlink, not a folder, or owned by someone else. A folder the user owns that is open to group or others
 * is tightened to 700. XDG_CACHE_HOME counts only when absolute, as the XDG spec says. Without a uid
 * (Windows) the owner and mode tests are skipped. A cache is best effort, so a refused folder only costs a
 * lookup. `uid` is a parameter so a test can play another user.
 */
export function cacheDir(uid: number | undefined = process.getuid?.()): string | undefined {
  const xdg = process.env.XDG_CACHE_HOME;
  const dir = join(xdg && isAbsolute(xdg) ? xdg : join(homedir(), ".cache"), "readmerlin");
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const st = lstatSync(dir);
    if (!st.isDirectory() || (uid !== undefined && st.uid !== uid)) return undefined;
    if (uid !== undefined && (st.mode & 0o077) !== 0) chmodSync(dir, 0o700);
    return dir;
  } catch {
    return undefined;
  }
}

/** The path of one cache file inside the private folder, or undefined when the folder is refused. */
export function cacheFile(name: string, uid?: number): string | undefined {
  const dir = cacheDir(uid);
  return dir && join(dir, name);
}
