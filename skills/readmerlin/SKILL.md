---
name: readmerlin
description: Write or rewrite a repo's README, CONTRIBUTING and docs so the README leads with the value to the reader, shows instead of narrates, and passes an honesty check, while CONTRIBUTING and docs carry what the agent needs. Use when the user asks for a README, a repo landing page, a rewrite of an existing README, or says a README is too long, too code-centric or unclear. Also use to check a README against the rules.
license: MIT
metadata:
  version: "1.2.0"
  peers: archify for the architecture diagram in CONTRIBUTING
---

# readmerlin

Write or check a repo's README, CONTRIBUTING and docs. The wording of every writing rule lives in the rules command, and only there.

## The script

Everything below runs one script that sits beside this file, at `scripts/readmerlin.mjs` in this skill's folder. It needs Node 20 or newer and nothing else. Run it with the repo root as the working directory, and give Node the script's full path. The steps write it as `readmerlin`.

## Steps

Each step is an action and a command. For how to write the result, run `readmerlin rules` and follow it.

1. Gather. Run `readmerlin context --format md` and read what it prints.
2. Read the rules. Run `readmerlin rules` and read all of it.
3. Scope. Write the Fit part from the rules.
4. Show it. Find one real result the product produced and commit its file for In action.
5. Capture the hero. Run `readmerlin hero`. When it says the repo has no site, write no hero picture and tell the user so.
6. Write the parts in the order the rules give.
7. Compare. Read each compared repo's README online and verify every cell before it ships.
8. Move the rest to `.github/CONTRIBUTING.md` and `AGENTS.md`, as the rules say. Draw the diagram with Archify.
9. Write the docs under `docs/`: a guide per workflow the context found and a reference page per command, read from the command file the context lists.
10. Check. Run `readmerlin check --pages` and fix every fail until clean. Mention each warning to the user.
11. Count. For a repo with no registry package, offer `readmerlin init-workflow --clones`. Tell the user it needs a TRAFFIC_TOKEN secret, a fine-grained token on that repository with Contents write and Administration read.

## Staying current

When `check` ends with a line saying a newer readmerlin is out, tell the user and offer to run `npx skills update readmerlin`. Run it only when they agree. Never update on your own.
