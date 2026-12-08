# SP3CTIX portfolio

A one-page portfolio for graphic design, photography and motion. The site uses HTML, CSS, JavaScript and `content.json` and works on GitHub Pages without a build step.

## Publish on GitHub Pages

In the repository, open **Settings → Pages**. Set the source to **Deploy from a branch**, choose `main` and `/(root)`, and save. The site will be served at `https://sp3ctix.github.io/` after deployment. A repository owner or maintainer can configure Pages.

Run locally with `python -m http.server 8000` and open <http://localhost:8000/>.

## Update projects and CV

Open `/admin.html` to edit the profile and contact information, create and reorder projects, add image galleries or MP4s, and edit the CV’s experience and education. The dashboard previews changes and saves a draft in the browser. You can also export the draft or edit `content.json` directly in GitHub.

To publish from the dashboard, connect using a GitHub token with **Contents: Read and write** access to this repository. The token is held in memory for the active tab. Publish commits the content file to `main`. If someone changes the file in the meantime, export the draft before loading the new version and merging your changes.

Paste web URLs or repository-relative paths into media fields. The upload button creates a separate public asset commit for supported files up to 10 MB. Publish the draft to make the uploaded asset appear on the site. For large reels, use a hosted project link. Use the CV file field to attach the original PDF. The generated download offers PDF, Word and plain text with selectable sections, and leaves sample studies out of the work history.

The initial work entries are clearly labeled sample studies. The CV is generated from Mohamad Shbaro’s supplied experience, education, tools and languages. Its public contact uses the email listed on the supplied CV.

The GitHub editing workflow and document export renderers are adapted from [HyperJAK.github.io](https://github.com/HyperJAK/HyperJAK.github.io). See [image credits](credits.html) and the font license files in `assets/fonts`.
