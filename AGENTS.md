# AGENTS.md

Skill path: `skills/readmerlin/SKILL.md`. Install with the skills CLI or copy the folder.

Reference: [CONTRIBUTING](.github/CONTRIBUTING.md) holds commands, settings, workflows and how the pieces fit. [docs/](docs/README.md) holds a guide per workflow and a reference page per command; open the page for the command or workflow you touch.

Order of work: follow the numbered [Steps](skills/readmerlin/SKILL.md#steps) in SKILL.md.

Rule ids read `group/name`: `hero/exists`, `shape/earned-headings`, `badges/carry-facts`, `prose/plain-punctuation`, `visuals/spec-beside`, `privacy/denylist-clear`, `links/external`. Every finding carries the id and a repair line.

The script is `skills/readmerlin/scripts/readmerlin.mjs`. Edit `src`, never the script, then run the build.

The hero is a screenshot of the repo's live site: `readmerlin hero` captures it with a headless Chrome and writes `assets/readme/hero.png` beside its sidecar, `hero.capture.json`. A repo with no site gets no hero. Archify, a peer and never a dependency, draws the diagram from `<name>.archify.json`, and `check` refuses a diagram SVG without its spec.

Scope: build no skills-directory or Marketplace listing unless the maintainer reopens that item.

Merges: the required checks are listed in [CONTRIBUTING](.github/CONTRIBUTING.md#workflows), and the ruleset allows rebase merges only, so arm auto-merge with `gh pr merge --auto --rebase`.
