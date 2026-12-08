# CLAUDE.md

Portfolio of Mohamad Shbaro (GitHub `SP3CTIX`), freelance graphic designer in Aley, Lebanon, live at https://sp3ctix.github.io.
GitHub Pages builds it from `main` with its default Jekyll step, which only copies the files: no front matter, no Liquid, no Actions workflow.
All copy lives in `content.json`; `index.html` is a skeleton that `main.js` fills in. The owner edits content in `/admin.html`, which commits `content.json` and uploads through the GitHub API with a fine-grained token.

## Hard rules

- **No build step.** Plain HTML, CSS and vanilla JS. No frameworks, npm or bundlers. The only external resource is Google Fonts (Jost, Nanum Pen Script).
- **Keep the concept.** The page is a designer's desk: green self-healing cutting mat (`--mat`), fox orange (`--fox`), paper sheets with crop marks, things you can pick up. Mohamad likes orange foxes; the fox mark is the `#fox` symbol in `index.html`, recoloured with `--f1`–`--f4`.
- **Content goes in content.json, not in HTML or JS.** Anything the owner might change must be a field in content.json and editable in admin.js (with a `migrate()` default).
- **Don't invent facts or work.** Roles, dates and bio come from Mohamad's CV (`assets/cv/Mohamad-Shbaro-CV.pdf`) or from him. Projects without real artwork stay `placeholder: true` and render as InDesign-style empty frames; never fill them with stock images presented as his work.

## Where things live

| Path | What |
| --- | --- |
| `content.json` | site, nav, hero (desk objects), work + projects, services, about, career, tools, languages, contact, export (CV) |
| `index.html` | Skeleton with ids, the `#fox` symbol, meta tags |
| `assets/js/main.js` | Rendering, desk drag (mouse: pointer events; touch: press and hold 280 ms), gallery + filters, project viewer (`#project-<id>`), quick menu (Ctrl/⌘ K or `/`), edit button |
| `assets/js/cv.js` | CV panel and exporters. `buildCV()` → `{ name, headline, contacts, sections }`, read by `toHTML` (styles `ats`, `pro` "Clean", `site` "Desk"), `toPDF` (hand-written PDF, Helvetica, WinAnsi), `toDOCX` (stored zip), `toText`. The PDF/DOCX writers come from HyperJAK.github.io; keep Word's element order in `rPr()`/`p()` |
| `assets/js/admin.js` | The editor: token sign-in (`site.github` plus `site.editors`, and GitHub must grant push), forms, drag to reorder, live preview via `index.html?draft` (localStorage `mo-portfolio-draft`), uploads, publish via the Contents API |
| `assets/css/style.css` | All site styles; tokens at the top |
| `assets/css/admin.css` | Editor styles |
| `404.html` | Self-contained not-found page (absolute `/assets/...` paths: this is a user site served at the root) |

## Branches

The editor works on one branch: the one typed in the sign-in form's Branch field, or, when that's empty, the default branch if its `content.json` has this site's shape (`isThisSite()`: `hero`, `work`, `projects`, no old `profile`/`cv`), otherwise the first branch that has it. A yellow "Branch:" chip in the top bar shows when it isn't the default branch. Uploads and Publish go to that branch. A saved draft only counts on the branch it was made on (`mo-portfolio-draft-branch`).

## Dark mode

`data-theme="dark"|"light"` on `<html>`, set by an inline script in `index.html`'s head before paint (localStorage `mo-theme`, else `prefers-color-scheme`); main.js runs the button, the quick-menu command and the `theme-color` meta. The dark theme darkens the mat, adds a lamp glow on the desk, and redefines the sheet tokens (`--paper`, `--ink*`, `--rule`, `--card`, `--empty`, `--postcard`, `--hand-line`, `--media-bg`, `--pen`) only inside sheets, the viewer, the quick menu and the CV panel. Desk objects (poster, card, sticky note, tool chips, stamp) keep their own colours in both themes, so give anything physical an explicit colour instead of `var(--ink)`.

## Uploads

`uploadFile()` in admin.js commits a file to `assets/uploads/` (CV PDFs to `assets/cv/`) right away through the Contents API. JPG/PNG/WebP are resized to 2400 px and converted to WebP when that's smaller; GIFs are kept as they are; SVG is refused. Limit 25 MB per file: long videos belong on YouTube or Vimeo (the viewer embeds both). Until Pages deploys, the preview shows the local copy: admin.js keeps `path → blob:` URLs in sessionStorage `mo-preview-media`, and main.js reads it in `?draft` mode. A cover upload sets the project's `ratio` from the file.

## Gotchas

- Desk objects are positioned with `--x`/`--y` (percent of the desk) per breakpoint in CSS; dragging only changes `--dx`/`--dy`/`--tilt`. The poster's type uses container query units (`cqi`), so it scales with the poster.
- Nothing may stick out past the screen edge on phones: the desk is `overflow: clip`.
- The justified gallery needs `--ar` (width / height) on each `.piece`; `ratio` in content.json is `"w:h"` or a decimal.
- The fox symbol's colours are CSS custom properties, so `<use href="#fox">` can be recoloured per place.

## Preview, check, deploy

1. `python -m http.server 8080` from the repo root, then http://localhost:8080.
2. Check 375, 768 and 1440 widths: no horizontal scroll, no console errors, drag, filters, viewer, quick menu and CV panel work.
3. Push to `main`. GitHub Pages is live within about a minute.
4. To test admin.html locally without a token, stub `window.fetch` for api.github.com (user, repo with `permissions.push`, contents) in the console and submit the sign-in form. Clear localStorage afterwards.

## Copy style

Short, plain and in Mohamad's first person. No hype words.
