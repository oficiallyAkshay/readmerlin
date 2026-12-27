import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Each test file gets its own cache home, so no test reads or writes the real one or another file's.
process.env.XDG_CACHE_HOME = mkdtempSync(join(tmpdir(), "rm-xdg-"));
