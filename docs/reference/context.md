# context

Gathers what a repo offers before an agent drafts anything: its git remote, its licence, every skill, plugin manifest, marketplace entry, MCP server, command, agent, hook and workflow file it can find, the names of the files and folders at its root, most dotfiles left out, whether it already has an AGENTS.md, and, when one already exists, the current README's title, tagline, word count, badge count, image list and headings.

## Arguments

`[dir]`, the repo to read. Default the current working directory.

## Flags

`--format json|md`, default `json`.

## Exit codes

0 when the repo is read. An empty or minimal repo simply prints empty or short sections rather than failing. 2 when the repo's readmerlin.json is not valid JSON, the same error check gives, or when the command line itself is wrong, such as an unknown flag or an unrecognised `--format` value.

## Output formats

`json` prints the full structured result, one field per thing gathered. `md` prints the same information as short, readable sections meant to be read directly, with any secret-shaped value inside an MCP server's command or URL replaced with `<hidden>`.

## Example

```
readmerlin context . --format md
```
