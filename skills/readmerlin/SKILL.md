---
name: readmerlin
description: Write or rewrite a repo's README, CONTRIBUTING and docs so the README leads with the value to the reader, shows instead of narrates, and passes an honesty check, while CONTRIBUTING and docs carry what the agent needs. Use when the user asks for a README, a repo landing page, a rewrite of an existing README, or says a README is too long, too code-centric or unclear. Also use to check a README against the rules.
license: MIT
metadata:
  version: "1.2.0"
  peers: archify for the architecture diagram in CONTRIBUTING
---

# readmerlin

Write or check a repo's README, CONTRIBUTING and docs. Every writing rule lives in `readmerlin rules`, and only there.

## The script

Everything below runs one script that sits beside this file, at `scripts/readmerlin.mjs` in this skill's folder. It needs Node 20 or newer and nothing else. Run it with the repo root as the working directory, and give Node the script's full path. The steps write it as `readmerlin`.

## Steps

Each step is an action and a command. The wording of each rule the steps follow is in `readmerlin rules`.

1. Gather. Run `readmerlin context --format md` and read what it prints. When it says this is the product's own page, follow that. Do not walk the source tree.
2. Read the rules. Run `readmerlin rules` and read all of it.
3. Scope. Write the Fit part.
4. Show it. Find the result for In action and commit its file.
5. Capture the hero. Run `readmerlin hero`. When it says the repo has no site, write no hero picture and tell the user so. How the capture works is in [the hero reference](https://github.com/oficiallyAkshay/readmerlin/blob/main/docs/reference/hero-spec.md).
6. Write the parts.
7. Compare. Read each compared repo's README online and fill the table.
8. Move the rest to `.github/CONTRIBUTING.md` and `AGENTS.md`. Draw the architecture diagram with Archify.
9. Write the docs under `docs/`, one page each. Read each command's page from the command file the context lists, and link each page back to the README.
10. Check. Run `readmerlin check --pages` and fix every fail. Repeat until clean, and show the user only a page that checks clean. Warnings are judgment calls; mention them, do not silently accept them.
11. Count. For a repo with no registry package, offer `readmerlin init-workflow --clones`: it writes the clonometer workflow pinned to a commit and prints the badge recipes. Tell the user it needs a TRAFFIC_TOKEN secret, a fine-grained token on that repository with Contents write and Administration read.

## Staying current

When `check` ends with a line saying a newer readmerlin is out, tell the user and offer to run `npx skills update readmerlin`. Run it only when they agree. Never update on your own.
