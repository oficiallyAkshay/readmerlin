# Hero

A README hero is a screenshot of the repository's live site: its first screen, captured by `readmerlin hero` and committed under `assets/readme/`. The check keeps it current on every merge. A repository with no site gets no hero picture.

## Capture

`readmerlin hero [dir]` looks for the site at these addresses, in order, and takes the first one that answers with a page:

1. The `site` field of readmerlin.json.
2. The `homepage` field of package.json, unless it points back at the repository on github.com.
3. The GitHub Pages address of the `origin` remote: `https://<owner>.github.io/<repo>/`, or `https://<owner>.github.io/` for a repository named `<owner>.github.io`.

When none answers, it prints one line, `No live site found, so no hero was written.`, writes nothing and exits 0. It asks for no spec and draws no picture of its own.

When a site answers, it opens the site in a headless Chrome or Chromium: `CHROME_PATH` when it names a file, else the browser at its usual install path. No browser found is exit 2, with a line naming `CHROME_PATH`. The browser never shows a window.

An example: the capture of clonometer's site, made with the settings below and saved as JPEG for this page.

<img src="hero-example.jpg" alt="The first screen of clonometer's site, captured at 1280 by 800: its counter machine above a bar of clone counts." width="900">

## Capture settings

| Setting | Value |
|---|---|
| Viewport | 1280 by 800 CSS pixels |
| Scale | 1, so the picture is 1280 by 800 pixels |
| Motion | The page is told the reader prefers reduced motion |
| Settle | After the load event and the page's fonts, the page runs for 1000 ms. Then every animation and transition that ends is moved to its end, and every endless one is cancelled, so it shows its still style. The text caret is hidden and the page is scrolled to the top. Then shots are taken until two in a row are the same, at most 11 |
| Output | `assets/readme/hero.png` |

The same site gives the same bytes on the same machine. A page that changes on its own, such as one that shows the time, still gives a new picture.

## Sidecar

The capture writes `assets/readme/hero.capture.json` beside the picture:

| Field | Holds |
|---|---|
| `site` | The address that was captured. |
| `viewport` | `{ width, height }`, in CSS pixels. |
| `scale` | The device scale factor. |
| `settleMs` | The settle time, in milliseconds. |
| `date` | The day of the capture, `YYYY-MM-DD`. |
| `commit` | The repository's newest commit at the time of the capture: the commit of the site that was captured. `null` outside a git repository. |
| `commitDate` | That commit's committer date. `null` outside a git repository. |

Commit the picture and the sidecar together. Show the picture under the tagline at width 900.

## Staleness

`visuals/hero-current` reads every `*.capture.json` under `assets/readme/` and fails:

- when the picture beside it, the same name with `.png`, is missing;
- when the sidecar is not valid JSON or names no `commitDate`;
- when the sidecar's `commitDate` is more than **30 days** older than the committer date of the repository's newest commit.

Run `readmerlin hero` again to clear a stale capture. Outside a git repository there is no newest commit, so the age is not measured. The check reads the dates from the sidecar and from the newest commit only, so a shallow clone is enough.

## A repository with an older hero

A hero drawn before this change, such as an SVG with a `<name>.hero.json` beside it, passes as it is. readmerlin does not delete it and does not ask for its spec. When that spec is there, `visuals/spec-agrees` still fails a hero SVG that does not show every label it names.

This repository has no live site, so its own hero is the SVG it already has.
