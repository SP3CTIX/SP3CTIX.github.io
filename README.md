# SP3CTIX.github.io

Portfolio of Mohamad Shbaro, graphic designer in Aley, Lebanon. Live at **https://sp3ctix.github.io**.

The page is a designer's desk: a green cutting mat with a name poster, a polaroid, a swatch fan, a sticky note, a business card and a film strip that visitors can pick up and move. Each section below is a sheet of paper labelled like a design file.

Hand-written HTML, CSS and vanilla JavaScript. No framework and no build step: GitHub Pages serves the files as they are, and the page renders itself from `content.json`.

## Editing

Open **/admin.html** on the live site and sign in with a fine-grained GitHub token that can only write to this repo (Contents: Read and write).

- **Work:** drop images or videos on "Add new work" and each file becomes a project. Images are resized to 2400 px and converted to WebP in the browser before upload; the project's shape on the grid comes from the file. Each project can have more images, MP4s and YouTube or Vimeo links that show when it's opened.
- **Placeholders:** a project without artwork shows as an empty frame saying the artwork is coming. Placeholders never go on the CV.
- **Everything else:** the desk (poster text, sticky note, polaroid, swatches, film strip photos), services, about, experience, tools, languages, contact and the CV panel.

Uploads are committed to `assets/uploads/` as soon as you add them. Your edits are kept as a draft on your device with a live preview beside the form. **Publish** commits `content.json`, and GitHub Pages updates in about a minute.

You can also edit `content.json` by hand. Text fields understand `**bold**`, `*highlight*` and `[text](url)`.

## Features

- Desk objects you can drag with a mouse, or press and hold on a phone. **Tidy the desk** puts them back.
- Justified gallery with filters, a project viewer with keyboard arrows and deep links (`/#project-<id>`).
- Quick menu: `Ctrl K`, `⌘ K` or `/`.
- Dark mode ("lights off"): the moon button in the top bar or the quick menu. It follows the system setting until a visitor picks one, then remembers it.
- CV download (the **CV** button or `/#cv`): Mohamad's own designed PDF, or a CV built from the page as an ATS-friendly PDF, a clean PDF, a desk-design PDF, Word (.docx) or text, with sections to tick and reorder. The PDF and .docx are written in the browser without libraries.
- Responsive down to small phones, keyboard accessible, honours `prefers-reduced-motion`.

## Run locally

```bash
python -m http.server 8080
```

Then open http://localhost:8080.

## Credits

The editor, CV export and quick menu are adapted from [HyperJAK.github.io](https://github.com/HyperJAK/HyperJAK.github.io). Fox photo on the polaroid by [Richard Dowling](https://unsplash.com/photos/a-close-up-of-a-red-fox-in-a-forest---T4ASspayU) on Unsplash. Fonts: Jost and Nanum Pen Script (Google Fonts).
