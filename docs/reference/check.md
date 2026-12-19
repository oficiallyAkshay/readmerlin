# check

Reads one or more markdown pages and reports every rule finding against each one. A page other than the README is judged only on the rules that opt into running on pages: links, badges, privacy, plain punctuation and three image rules, never the README's section shape.

## Arguments

`file...`, one or more paths. When none are given and the pages flag is absent, it checks `README.md` alone.

## Flags

`--format text|github|json`, default `text`. `--config <file>`, the path to a readmerlin.json, default `readmerlin.json` at the repo root. `--pages`, checks `README.md` in any letter case, `AGENTS.md` when the repo has one, whichever of `.github/CONTRIBUTING.md` or `CONTRIBUTING.md` exists, and every markdown file under `docs`, in place of any given files. `--no-links`, skips every external link and badge logo request. `--exec`, runs the count-source commands from readmerlin.json; without it none runs, since they are shell commands from the checked repo. `--no-exec`, still accepted, keeps them off and wins over `--exec`.

An external link that answers 401, 403, 405, 429 or 999 gets a warning, not a fail: the host refused the automated HEAD/GET request rather than saying the link is dead, as npmjs.com's 403 to a bot does. A 404, a 410, or a network error still fails.

## Exit codes

0 when every checked page is clean or carries only warnings. 1 when any page has a fail, or when `--pages` finds no page to check. 2 when the command line itself is wrong, such as an unknown flag or an unrecognised `--format` value.

## Output formats

`text` prints each finding's line number, level, message and rule id, its repair line when it has one, and a summary line per file that counts in the singular for one (`1 fail, 1 warning`); several files end with one total line of the file count and the summed fails and warnings. In text format with links on, however many files are checked, a line about a newer readmerlin version is appended if one is out. `github` prints the same findings as `::error` or `::warning` workflow commands, one per finding, plus a `::notice` summary (and a `::notice` total for several files), so a pull request shows them as inline annotations. `json` prints the full result object for one file, or an array of them for several.

## Example

```
readmerlin check --pages --no-links --no-exec
```
