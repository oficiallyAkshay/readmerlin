import { lstatSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The per-user cache folder, created with mode 700. Returns undefined when the folder is not safe to use:
 * a symlink, not a folder, owned by someone else, or open to group or others. A cache is best effort, so
 * a refused folder only costs a lookup. `uid` is a parameter so a test can play another user.
 */
export function cacheDir(uid: number | undefined = process.getuid?.()): string | undefined {
  const dir = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "readmerlin");
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const st = lstatSync(dir);
    if (!st.isDirectory() || (uid !== undefined && st.uid !== uid) || (st.mode & 0o077) !== 0) return undefined;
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
