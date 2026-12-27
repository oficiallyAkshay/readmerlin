# Contributing to readmerlin

Everything the README leaves out lives here: commands, settings, workflows, badge recipes and how the pieces fit. [AGENTS.md](../AGENTS.md) at the repo root holds the block an agent reads first.

## How it ships

readmerlin is an agent skill, not a package. The writing needs the user's agent, and an agent finds a skill in its skills folder, so the skill folder is the whole product. The rules that thinking cannot settle, such as whether a link answers, run from one script inside that folder: `skills/readmerlin/scripts/readmerlin.mjs`, built from `src`, committed, and held to the source by a rebuild test. The hero graphic is a screenshot of the repo's live site, which `readmerlin hero` captures with the Chrome already on the machine, so the script stays free of dependencies. A release is a merge to main with the version bumped in `package.json` and in SKILL.md together. The update notice reads the version from `package.json` on main, and a test holds the two files and the script to the same number. Nothing is published to npm.

```text
npx skills add oficiallyAkshay/readmerlin -g
npx skills update readmerlin
```

Installs are clones of this repository, so clonometer keeps the count. The script tells the user when a newer version is out and never updates anything itself.

## Commands

With `readmerlin` standing for `node skills/readmerlin/scripts/readmerlin.mjs`, see [the docs index](../docs/README.md) for `context`, `rules`, `check` and `init-workflow`: their arguments, flags and defaults, their exit codes, and their output formats, each with one example command line.

## Settings

All in `readmerlin.json`, described by `readmerlin.schema.json`. See [the settings reference](../docs/reference/settings.md) for every key and its default, and [Keep it true](../docs/guides/keep-it-true.md) for what the check sends over the network, what the action runs on the runner, and the guard for each.

## Workflows

`init-workflow` writes `.github/workflows/readme-check.yml`, which runs the rules on every push to main, every pull request and once a week through the action. The action runs the script the skill carries from its own checkout, so the commit a workflow pins is exactly the code that runs. Pin a commit of this repository's latest release, with a `# vX.Y.Z` comment naming that release so the pin is verifiable; `init-workflow` resolves and fills in the current one. It only checks; the writing is the agent's job.

For a repo with no registry package, clones are the only count there is. `init-workflow --clones` also writes `.github/workflows/clonometer.yml`, the consumer workflow of [clonometer](https://github.com/oficiallyAkshay/clonometer) pinned the same way, to the commit of its own latest release. It needs a `TRAFFIC_TOKEN` secret: a fine-grained token scoped to the one repository, with Contents write and Administration read. A private repository needs clonometer's gist storage instead, set by hand from its README, since the branch's numbers file is not public.

This repo's own `.github/workflows/ci.yml` runs a `checks` job that scans the commits of the event (the pull request's or the push's) for secrets with gitleaks; a `hook-cache` job, on pushes to main only, that builds zizmor and actionlint from `.pre-commit-config.yaml` and saves them under the `hook-tools` cache key that `repo-checks` restores; a `pins` job that verifies every `uses:` is pinned to the SHA its version comment names with `pinact-action`; a `test` job on a Node 20 and Node 22 matrix, where Node 22 runs typecheck and the test suite (which fails when the committed script differs from a fresh build), and Node 20 runs only the self check on the committed script, since the locked tsup and vitest support only Node 22 and newer; and a `ci` gate job that needs all three and only passes when every job it needs succeeded. The main ruleset requires the `ci` check and the `repo-checks` check, and allows rebase merges only.

`.github/workflows/repo-checks.yml` runs one job, `repo-checks`, on every pull request, with one step for each tool: `zizmor` and `actionlint` (the hook revs in `.pre-commit-config.yaml`), `spillproof` (the public rules only), `osv-scanner` (fails only for a vulnerability the pull request adds; the image version is in `.github/tools/osv-scanner/Dockerfile`), `lychee` (broken links between this repo's own files, offline), `knip` (unused files, exports and dependencies; its false alarms are listed with reasons in `knip.jsonc`), and three that only warn: `lychee-outside` for links to other sites, `jscpd` for copied code and `agnix` for agent-file findings, listed in the run summary. Each step runs even when an earlier one failed. Two more workflows run outside the gate, so a finding in either is triaged, not a merge blocker. `.github/workflows/audit.yml` runs `npm audit --audit-level=low` weekly and on any pull request that touches `package-lock.json`. `.github/workflows/dependabot-auto-merge.yml` arms auto-merge on every Dependabot pull request, since coverage is enforced at 100 percent and every action is SHA-pinned; the required checks still have to pass before GitHub merges anything.

Dependabot, configured in `.github/dependabot.yml`, opens weekly pull requests for GitHub Actions and for npm dependencies so the workflow pins and dev tooling do not go stale; it also raises the pre-commit hook revs and the osv-scanner image version. `.github/workflows/rebuild-script.yml` rebuilds the script the skill carries on each Dependabot pull request that touches `package.json` or `package-lock.json`: a `build` job with read-only access runs npm and hands on only the built script, and a `commit` job, which runs no npm or node, commits it to the Dependabot branch when it differs. GitHub holds the pull request runs that push starts at `action_required`, and nothing approves them: a bump that changes the shipped script waits for the owner, while a bump that leaves it unchanged pushes nothing and merges on its own.

## Badge recipes

After the first clonometer run, the numbers sit on the `badges` branch. Replace owner and repo, then add the scheme:

```text
https://img.shields.io/badge/dynamic/json?url=https://raw.githubusercontent.com/<owner>/<repo>/badges/clones.json&query=$.badge&label=clones&logo=github&logoColor=white
https://img.shields.io/badge/dynamic/json?url=https://raw.githubusercontent.com/<owner>/<repo>/badges/views.json&query=$.badge&label=views&logo=github&logoColor=white
```

A count badge such as `downloads-1.2k` needs a source in `readmerlin.json` under `counts`, keyed by the badge label, holding a command that prints the number.

## How it fits together

<p align="center">
  <img alt="Your repo and your agent feed context and rules into the agent's writing step; Archify, a peer skill, draws the diagram; the README goes through check until clean, and the CI action runs the same check on every push" src="../assets/diagram/architecture.svg" width="900">
</p>

Code gathers and checks. The agent writes. The diagram is rebuilt with [Archify](https://github.com/tt-a1i/archify) at commit `1a55ac681464610c85fa416beb6d458ac9e802d8` (2026-09-19; newer commits refuse this layout): check that commit out, then run `node scripts/archify-svg.mjs <archify checkout>/archify assets/diagram/architecture.archify.json assets/diagram/architecture.svg` from the repo root. The script raises every label to the size that reads 12 px at the 900 px the page shows, and sets a system monospace font, since a page font never reaches an SVG shown through an image tag.

## The hero

How `readmerlin hero` finds the site and captures it is in [Capture](../docs/reference/hero-spec.md#capture), and what `visuals/hero-current` holds the picture to is in [Staleness](../docs/reference/hero-spec.md#staleness). What `visuals/spec-beside` accepts next to an SVG is in [Specs the check accepts beside an SVG](../src/rules/RULES.md#specs-the-check-accepts-beside-an-svg) in RULES.md.

## Working on the code

```bash
npm ci
npm run typecheck
npm run build
npm test
npm run check
```

`npm run --silent test:order` runs the suite in a shuffled order and prints one JSON report on stdout, for a reader that parses it. Vitest 5 writes `--reporter=json` to `.vitest/json/output.json` and prints a line about it, so that flag cannot feed such a reader. Run it with `--silent` (or `-s`) so npm adds no banner line to stdout.

Rules live in `src/check/rules`, a few groups per file; the id prefix names the group. A rule has an id of the form `group/name`, a default level, a one-line description and a `run` that returns findings with a repair line. Add a test beside the others in `test`, building its sample repository with the shared helpers in `test/repo.ts`, update the rule count in `test/skill-script.test.ts` and commit the rebuilt script: `npm run build` writes it, and the tests fail while it is stale.

Things learned the hard way:

- `process.exit()` after a large stdout write truncates piped output at 64 KB. Set `process.exitCode` and let stdout drain.
- tsup `noExternal: [/.*/]` overrides `external`. The bundle is one file with everything inlined so the installed skill runs with Node alone.
- Archify delivers HTML with the stylesheet in the page head. The SVG needs that CSS inlined inside CDATA or it renders black. Boundaries accept only `region` and `security-group`, and labels on short edges overlap, so they are dropped.
- shields has no logo for cursor or openai. A label-only host badge is allowed.
- A composite action does not see a secret unless the step sets it. `npx -y pkg` never installs optional peers.
- An adversarial review before each release has found defects that every test passed. Fan reviewers out by area and have judges confirm each finding before fixing it.

## What the shape learned

- A README is judged by a person in a minute and read in full by an agent. The person gets the README; the agent gets CONTRIBUTING and docs, kept true together on every merge.
- Value stated as a mechanism is not value. A bare rule count says nothing until it says "read in a minute".
- Scope, proof and limits are each worth their own section: Fit for who it is for, In action for a real result, Security and limits for the credential, the checklist and the defaults together.
- A hero is designed before it is diagrammed: a headline that states the value earns more attention than a bigger picture.
- Badges earn their place by adoption and licence. A language version or a rule count is not a fact a reader acts on.

## Scorecard decisions

The solo-owner review gap is chosen (ruling of 2026-11-03): this repository has one owner, so no second person can approve a pull request. The `main` ruleset also requires a pull request and linear history.

| Scorecard alert | Decision | Reason |
| --- | --- | --- |
| Branch-Protection | Accepted | One owner, so no second approver exists. |
| Code-Review | Accepted | One owner, so no second reviewer exists. |
| Maintained | Accepted | The score rises by itself when the repository is 90 days old. |
| Fuzzing | Accepted | No fuzz harness exists. This is a cost choice, not a claim that no hostile input is read. |
| SAST | Undecided | The alert is read first, then ruled on. |
