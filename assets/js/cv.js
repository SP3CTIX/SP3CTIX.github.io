/* CV download. Offers the CV Mohamad designed himself (a PDF in the repo), and builds one from
   content.json as an ATS-friendly PDF, a designed PDF, Word (.docx) or plain text.
   No libraries: the ATS PDF and the .docx are written byte by byte below (adapted from
   HyperJAK.github.io), the designed PDFs go through the browser's own "Save as PDF".
   main.js calls CVExport.init() once the page has rendered. A visitor's choices are
   remembered in localStorage (mo-cv-export). */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // content.json copy understands **bold**, *accent* and [text](url); a CV wants the plain words.
  const plain = (s) =>
    String(s ?? "")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/\s*\n\s*/g, " ")
      .trim();
  const shortUrl = (u) => String(u || "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  const httpUrl = (u) => (/^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "");

  /* ------------------------------------------------------------ options */

  const SECTION_NAMES = {
    summary: "Summary",
    experience: "Experience",
    education: "Education",
    projects: "Selected work",
    skills: "Skills",
    languages: "Languages",
  };
  const ALL_SECTIONS = Object.keys(SECTION_NAMES);
  const STYLES = {
    ats: { label: "ATS-friendly", desc: "Plain single column that hiring systems read reliably" },
    pro: { label: "Clean", desc: "White page with fox-orange accents, for people to read" },
    site: { label: "Desk", desc: "Cutting-mat green, like this site. PDF only" },
  };
  const FORMATS = { pdf: "PDF", docx: "Word (.docx)", txt: "Text (.txt)" };
  const STORE = "mo-cv-export";

  let api = null; // { C, src, toast, shown, filterLabel }
  let opt = null;

  function defaults() {
    const E = api.C.export || {};
    const want = Array.isArray(E.sections) && E.sections.length ? E.sections.filter((s) => SECTION_NAMES[s]) : ["summary", "experience", "education", "skills", "languages"];
    return {
      style: STYLES[E.style] ? E.style : "pro",
      format: "pdf",
      page: E.page === "letter" ? "letter" : "a4",
      order: [...want, ...ALL_SECTIONS.filter((s) => !want.includes(s))],
      on: Object.fromEntries(ALL_SECTIONS.map((s) => [s, want.includes(s)])),
      // export.projects lists the pieces ticked by default; empty means all of them.
      projectsOff: Array.isArray(E.projects) && E.projects.length ? (api.C.projects || []).map((p) => p.id).filter((id) => !E.projects.includes(id)) : [],
      tags: true,
      links: true,
    };
  }
  function loadOpt() {
    const d = defaults();
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || "null");
      if (s && typeof s === "object") {
        const o = { ...d, ...s };
        o.order = [...new Set([...(Array.isArray(s.order) ? s.order : []).filter((x) => SECTION_NAMES[x]), ...d.order])];
        o.on = { ...d.on, ...(s.on || {}) };
        if (!STYLES[o.style]) o.style = d.style;
        if (!FORMATS[o.format]) o.format = d.format;
        if (!Array.isArray(o.projectsOff)) o.projectsOff = [];
        return fixCombo(o);
      }
    } catch {}
    return d;
  }
  const saveOpt = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(opt));
    } catch {}
  };
  // The desk design needs the browser's print engine, so it can't go to Word.
  const fixCombo = (o) => {
    if (o.style === "site" && o.format === "docx") o.format = "pdf";
    return o;
  };

  /* -------------------------------------------------------------- model */

  // What each section can hold right now. Placeholder projects (no artwork yet) never go on a CV.
  function sourceOf() {
    const { C, shown } = api;
    const E = C.export || {};
    const career = (C.career && C.career.items) || [];
    const lines = [];
    const tools = ((C.tools && C.tools.show !== false && C.tools.items) || []).map((t) => plain(t.name)).filter(Boolean);
    if (tools.length) lines.push({ label: "Tools", text: tools.join(", ") });
    const svc = (shown("services") ? (C.services && C.services.items) || [] : []).map((s) => plain(s.title)).filter(Boolean);
    if (svc.length) lines.push({ label: "Disciplines", text: svc.join(", ") });
    return {
      summary: E.summary ? [E.summary] : shown("about") ? ((C.about && C.about.paragraphs) || []).filter((p) => String(p).trim()) : [],
      experience: career.filter((x) => !x.education),
      education: career.filter((x) => x.education),
      projects: shown("work") ? (C.projects || []).filter((p) => p && !p.placeholder && !p.hidden) : [],
      skills: lines,
      languages: (C.languages || []).filter((l) => l && l.name),
    };
  }

  function siteUrl() {
    const E = api.C.export || {};
    if (E.website) return E.website;
    const repo = String((api.C.site && api.C.site.repo) || "").toLowerCase();
    if (repo.endsWith(".github.io")) return "https://" + repo;
    return /^https?:/.test(location.origin) && !/localhost|127\.0\.0\.1/.test(location.hostname) ? location.origin : "";
  }

  // The CV as plain data. Every renderer (HTML, PDF, Word, text) reads this one shape.
  function buildCV(o) {
    const { C, filterLabel } = api;
    const S = C.site || {};
    const H = C.hero || {};
    const E = C.export || {};
    const src = sourceOf();
    const contacts = [];
    if (E.location || S.location) contacts.push({ text: E.location || S.location });
    if (E.phone) contacts.push({ text: E.phone, url: "tel:" + E.phone.replace(/[^\d+]/g, "") });
    if (S.email) contacts.push({ text: S.email, url: "mailto:" + S.email });
    (S.socials || []).forEach((s) => httpUrl(s.url) && contacts.push({ text: s.handle || shortUrl(s.url), url: s.url }));
    const web = siteUrl();
    if (web) contacts.push({ text: shortUrl(web), url: web });

    const job = (x) => ({
      title: plain(x.role),
      org: plain(x.org),
      when: plain(x.when),
      text: plain(x.desc),
      bullets: [],
      tags: [],
    });

    const sections = [];
    o.order.forEach((id) => {
      if (!o.on[id]) return;
      const title = SECTION_NAMES[id];
      if (id === "summary") {
        const paras = src.summary.map(plain).filter(Boolean);
        if (paras.length) sections.push({ id, title, paras });
      } else if (id === "experience" || id === "education") {
        const entries = src[id].map(job);
        if (entries.length) sections.push({ id, title, entries });
      } else if (id === "projects") {
        const entries = src.projects
          .filter((p) => !o.projectsOff.includes(p.id))
          .map((p) => ({
            title: plain(p.title),
            sub: [(p.cats || []).map(filterLabel).join(", "), plain(p.client), plain(p.year)].filter(Boolean).join(" · "),
            url: o.links ? httpUrl(p.link) : "",
            text: plain(p.desc),
            bullets: [],
            tags: o.tags ? (p.tools || []).map(plain).filter(Boolean) : [],
          }));
        if (entries.length) sections.push({ id, title, entries });
      } else if (id === "skills") {
        if (src.skills.length) sections.push({ id, title, lines: src.skills });
      } else if (id === "languages") {
        const lines = src.languages.map((l) => ({ label: plain(l.name), text: plain(l.level) }));
        if (lines.length) sections.push({ id, title, lines });
      }
    });

    const name = plain(S.name || [H.first, H.last].filter(Boolean).join(" "));
    return {
      name,
      first: plain(H.first),
      last: plain(H.last),
      headline: plain(E.headline || H.role || ""),
      contacts,
      sections,
      fileName: (E.fileName || name.replace(/\s+/g, "-") + "-CV").replace(/[\\/:*?"<>|]+/g, "-"),
    };
  }

  /* ---------------------------------------------------------------- HTML */

  const FONTS =
    '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@300..800&display=swap">';
  const FOX =
    '<svg class="fox" viewBox="0 0 64 64" aria-hidden="true"><path fill="#F26A1B" d="M5 3 24 17l8-2 8 2L59 3l-3 28-24 30L8 31Z"/><path fill="#C9500F" d="m24 17 8-2 8 2-8 21Z"/><path fill="#1D2321" d="m10 9 11 9-10 6Zm44 0-11 9 10 6Z"/><path fill="#FCFCF9" d="m8 31 18 7 6 23Zm48 0-18 7-6 23Z"/><path fill="#1D2321" d="M28 56h8l-4 5Zm-9-27 8 3-6 1Zm26 0-8 3 6 1Z"/></svg>';

  const CSS_BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-size:10pt;line-height:1.42}
a{color:inherit;text-decoration:none}
ul{list-style:none}
.entry,.compact li,.skills li{break-inside:avoid}
h2{break-after:avoid}
.head-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.ci{white-space:nowrap}
.when{flex:none;white-space:nowrap}
.fox{display:none}
`;
  const CSS = {
    ats: `
body{font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff}
header{margin-bottom:10pt}
h1{font-size:20pt;font-weight:700;line-height:1.15}
.headline{font-size:11.5pt;margin-top:2pt}
.contact{font-size:9.5pt;margin-top:4pt}
.contact .sep{padding:0 5pt}
h2{font-size:11pt;font-weight:700;text-transform:uppercase;letter-spacing:.04em;border-bottom:.75pt solid #000;padding-bottom:2pt;margin:12pt 0 6pt}
.entry{margin-bottom:7pt}
h3{font-size:10.5pt;font-weight:700}
.sub,.url{font-size:9.5pt}
.entry p{margin-top:2pt}
.entry ul{margin:2pt 0 0 14pt;list-style:disc}
.tech{font-size:9.5pt;margin-top:2pt}
.compact li{margin-bottom:3pt}
.skills li{margin-bottom:2pt}
section>p{margin-bottom:4pt}
`,
    pro: `
body{font-family:Jost,"Century Gothic","Segoe UI",Arial,sans-serif;color:#1d2321;background:#fff;font-size:10pt}
header{display:grid;grid-template-columns:1fr auto;align-items:end;column-gap:18pt;padding-bottom:12pt;margin-bottom:6pt;border-bottom:2.2pt solid #1d2321;position:relative}
header::after{content:"";position:absolute;left:0;bottom:-2.2pt;width:96pt;height:2.2pt;background:#f26a1b}
.fox{display:block;width:44pt;height:44pt;grid-row:1/span 3;grid-column:2}
h1{font-size:30pt;font-weight:700;letter-spacing:-.03em;line-height:1}
.headline{font-size:12pt;color:#c9500f;margin-top:4pt;font-weight:500}
.contact{font-size:8.8pt;color:#4f5954;margin-top:7pt}
.contact .sep{padding:0 5pt;color:#c8c6bd}
h2{font-size:12pt;font-weight:700;letter-spacing:-.01em;color:#1d2321;margin:16pt 0 7pt;display:flex;align-items:center;gap:9pt}
h2::before{content:"";width:9pt;height:9pt;background:#f26a1b;flex:none}
.entry{margin-bottom:8pt}
h3{font-size:10.6pt;font-weight:600}
h3 .org{font-weight:400;color:#4f5954}
.when{font-size:9pt;color:#7f8884}
.sub{font-size:9pt;color:#7f8884;margin-top:1pt}
.url{font-size:9pt;color:#c9500f}
.entry p{margin-top:2.5pt;color:#333b38}
.tech{margin-top:4pt;display:flex;flex-wrap:wrap;gap:3pt}
.tech span{font-size:8pt;padding:1pt 6pt;border:.6pt solid #e3e1d9;color:#4f5954}
.tech b{display:none}
.compact li{margin-bottom:3.5pt}
.skills li{margin-bottom:3pt}
.skills b{font-weight:600}
section>p{margin-bottom:5pt;color:#333b38}
`,
    site: `
html,body{background:#1e4a3f}
body{font-family:Jost,"Century Gothic","Segoe UI",sans-serif;color:#fcfcf9;font-size:10pt}
.sheet{padding:15mm 16mm;-webkit-box-decoration-break:clone;box-decoration-break:clone;background-color:#1e4a3f;background-image:linear-gradient(rgba(205,232,220,.16) .6pt,transparent .6pt),linear-gradient(90deg,rgba(205,232,220,.16) .6pt,transparent .6pt),linear-gradient(rgba(205,232,220,.07) .5pt,transparent .5pt),linear-gradient(90deg,rgba(205,232,220,.07) .5pt,transparent .5pt);background-size:50mm 50mm,50mm 50mm,10mm 10mm,10mm 10mm}
header{display:grid;grid-template-columns:auto 1fr;align-items:center;column-gap:16pt;margin-bottom:8pt;padding:14pt 16pt;background:#f26a1b;color:#1d2321}
.fox{display:block;width:52pt;height:52pt;grid-row:1/span 3}
.fox path:nth-child(1){fill:#1d2321}.fox path:nth-child(2){fill:#2b3431}.fox path:nth-child(3),.fox path:nth-child(5){fill:#f26a1b}
h1{font-size:30pt;font-weight:800;letter-spacing:-.04em;line-height:.95}
.headline{font-size:12pt;font-weight:600;margin-top:3pt}
.contact{font-size:8.8pt;margin-top:6pt;color:#1d2321}
.contact .sep{padding:0 5pt;opacity:.5}
h2{font-size:12pt;font-weight:700;color:#ffb27a;margin:16pt 0 8pt;display:flex;align-items:center;gap:8pt}
h2::after{content:"";flex:1;height:.6pt;background:rgba(214,236,226,.3)}
.entry{margin-bottom:7pt;padding:9pt 12pt;background:#fcfcf9;color:#1d2321}
h3{font-size:10.6pt;font-weight:600}
h3 .org{color:#4f5954;font-weight:400}
.when{font-size:9pt;color:#7f8884}
.sub{font-size:9pt;color:#7f8884;margin-top:1pt}
.url{font-size:9pt;color:#c9500f}
.entry p{margin-top:3pt;color:#333b38}
.tech{margin-top:4pt;display:flex;flex-wrap:wrap;gap:3pt}
.tech span{font-size:8pt;padding:1pt 6pt;border:.6pt solid #e3e1d9;color:#4f5954}
.tech b{display:none}
.compact li,.skills li{margin-bottom:4pt;color:#e6f0ec}
.compact b,.skills b{color:#fff;font-weight:600}
section>p{margin-bottom:5pt;color:#e6f0ec}
`,
  };
  const PAGE = { a4: { css: "A4", w: 595.28, h: 841.89, px: 794 }, letter: { css: "letter", w: 612, h: 792, px: 816 } };

  function toHTML(cv, style, page) {
    const pg = PAGE[page] || PAGE.a4;
    const link = (url, text) => (url ? `<a href="${esc(url)}">${esc(text)}</a>` : esc(text));
    const tech = (tags) => (tags && tags.length ? `<p class="tech"><b>Tools: </b>${tags.map((t, i) => `<span>${esc(t)}${style === "ats" && i < tags.length - 1 ? ", " : ""}</span>`).join("")}</p>` : "");
    const entry = (e) => `
<div class="entry">
  <div class="head-row"><h3>${esc(e.title)}${e.org ? `<span class="org">${style === "ats" ? ", " : " · "}${esc(e.org)}</span>` : ""}</h3>${e.when ? `<span class="when">${esc(e.when)}</span>` : ""}</div>
  ${e.sub ? `<p class="sub">${esc(e.sub)}</p>` : ""}
  ${e.url ? `<p class="url">${link(e.url, shortUrl(e.url))}</p>` : ""}
  ${e.text ? `<p>${esc(e.text)}</p>` : ""}
  ${e.bullets && e.bullets.length ? `<ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
  ${tech(e.tags)}
</div>`;
    const body = cv.sections
      .map((s) => {
        const h = `<h2>${esc(s.title)}</h2>`;
        if (s.paras) return `<section>${h}${s.paras.map((p) => `<p>${esc(p)}</p>`).join("")}</section>`;
        if (s.entries) return `<section>${h}${s.entries.map(entry).join("")}</section>`;
        if (s.lines) return `<section>${h}<ul class="skills">${s.lines.map((l) => `<li><b>${esc(l.label)}:</b> ${esc(l.text)}</li>`).join("")}</ul></section>`;
        return "";
      })
      .join("");
    const contact = cv.contacts.map((c) => `<span class="ci">${link(c.url, c.text)}</span>`).join(' <span class="sep">|</span> ');
    // The desk design paints the whole sheet, so it has no page margin; its padding repeats on
    // every page instead (box-decoration-break: clone).
    const margin = style === "site" ? "0" : style === "ats" ? "0.75in" : "15mm 16mm";
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(cv.fileName)}</title>
${style === "ats" ? "" : FONTS}
<style>@page{size:${pg.css};margin:${margin}}${CSS_BASE}${CSS[style] || CSS.ats}
@media screen{body{width:${pg.px}px}.sheet{padding:${style === "site" ? "15mm 16mm" : style === "ats" ? "0.75in" : "15mm 16mm"}}}</style></head>
<body><div class="sheet">
<header>${style === "ats" ? "" : FOX}<h1>${esc(cv.name)}</h1>${cv.headline ? `<p class="headline">${esc(cv.headline)}</p>` : ""}${contact ? `<p class="contact">${contact}</p>` : ""}</header>
${body}
</div></body></html>`;
  }

  /* ---------------------------------------------------------------- text */

  function toText(cv) {
    const out = [cv.name.toUpperCase()];
    if (cv.headline) out.push(cv.headline);
    if (cv.contacts.length) out.push(cv.contacts.map((c) => c.text).join(" | "));
    cv.sections.forEach((s) => {
      out.push("", s.title.toUpperCase(), "-".repeat(s.title.length));
      if (s.paras) s.paras.forEach((p, i) => out.push((i ? "\n" : "") + p));
      if (s.entries)
        s.entries.forEach((e, i) => {
          if (i) out.push("");
          out.push([e.title + (e.org ? ", " + e.org : ""), e.when].filter(Boolean).join(" | "));
          if (e.sub) out.push(e.sub);
          if (e.url) out.push(e.url);
          if (e.text) out.push(e.text);
          e.bullets.forEach((b) => out.push("- " + b));
          if (e.tags.length) out.push("Tools: " + e.tags.join(", "));
        });
      if (s.lines) s.lines.forEach((l) => out.push(`${l.label}: ${l.text}`));
    });
    return out.join("\n") + "\n";
  }

  /* ----------------------------------------------------------------- PDF */

  // A small PDF writer for the ATS CV: real text in Helvetica (a font every PDF reader has),
  // one column, no images, so applicant tracking systems read it in order.
  // Glyph widths (per 1000 units) for characters 32–126, from the standard Helvetica metrics.
  const HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const HELV_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  // WinAnsiEncoding codes for the non-ASCII characters the copy uses, with [regular, bold] widths.
  const WIN = { "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "…": 0x85, "€": 0x80, "™": 0x99 };
  const WIN_W = { 0x91: [222, 278], 0x92: [222, 278], 0x93: [333, 500], 0x94: [333, 500], 0x95: [350, 350], 0x96: [556, 556], 0x97: [1000, 1000], 0x85: [1000, 1000], 0x80: [556, 556], 0x99: [1000, 1000], 0xb7: [278, 278], 0xd7: [584, 584], 0xa9: [737, 737], 0xb0: [400, 400] };
  const SUBST = { "→": "->", "←": "<-", "↗": "", "≈": "~", "✓": "", "−": "-", " ": " ", " ": " ", " ": " " };

  function winBytes(str) {
    const out = [];
    for (const ch of String(str)) {
      const c = ch.codePointAt(0);
      if (c >= 32 && c < 127) out.push(c);
      else if (WIN[ch]) out.push(WIN[ch]);
      else if (SUBST[ch] != null) for (const s of SUBST[ch]) out.push(s.charCodeAt(0));
      else if (c >= 0xa1 && c <= 0xff) out.push(c);
      else {
        const base = ch.normalize("NFD")[0];
        const b = base && base.charCodeAt(0);
        out.push(b >= 32 && b < 127 ? b : 63);
      }
    }
    return out;
  }
  function glyphW(b, bold) {
    if (b >= 32 && b < 127) return (bold ? HELV_B : HELV)[b - 32];
    if (WIN_W[b]) return WIN_W[b][bold ? 1 : 0];
    if (b >= 0xc0) {
      const base = String.fromCharCode(b).normalize("NFD")[0].charCodeAt(0);
      if (base >= 32 && base < 127) return (bold ? HELV_B : HELV)[base - 32];
    }
    return 556;
  }
  const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  // Strings for the document info: UTF-16 with a byte-order mark, so any name survives.
  const pdfUtf16 = (s) => "<FEFF" + Array.from(String(s), (ch) => {
    const c = ch.codePointAt(0);
    if (c <= 0xffff) return c.toString(16).padStart(4, "0");
    const v = c - 0x10000;
    return ((0xd800 | (v >> 10)).toString(16) + (0xdc00 | (v & 0x3ff)).toString(16));
  }).join("") + ">";
  const pdfAscii = (s) => "(" + String(s).replace(/[^\x20-\x7e]/g, (c) => encodeURIComponent(c)).replace(/[\\()]/g, "\\$&") + ")";

  function toPDF(cv, page) {
    const pg = PAGE[page] || PAGE.a4;
    const W = pg.w;
    const H = pg.h;
    const M = 54; // 0.75 inch margins
    const X0 = M;
    const X1 = W - M;
    const TW = X1 - X0;
    const pages = [];
    let cur;
    let y;
    const newPage = () => {
      cur = { ops: [], annots: [] };
      pages.push(cur);
      y = H - M;
    };
    newPage();
    const ensure = (h) => {
      if (y - h < M) newPage();
    };
    const width = (bytes, bold, size) => (bytes.reduce((n, b) => n + glyphW(b, bold), 0) * size) / 1000;
    const draw = (x, yy, bytes, bold, size) =>
      bytes.length && cur.ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td <${hex(bytes)}> Tj ET`);
    const linkBox = (x, yy, w, size, url) => url && cur.annots.push({ rect: [x, yy - size * 0.25, x + w, yy + size * 0.85], url });

    // Greedy word wrap on spaces; a word longer than the line is cut.
    function wrap(str, bold, size, maxW) {
      const words = winBytes(str).reduce((acc, b) => {
        if (b === 32) acc.push([]);
        else acc[acc.length - 1].push(b);
        return acc;
      }, [[]]).filter((w) => w.length);
      const space = glyphW(32, bold) * size / 1000;
      const lines = [];
      let line = [];
      let lw = 0;
      words.forEach((wd) => {
        let ww = width(wd, bold, size);
        while (ww > maxW && wd.length > 1) {
          // Hard-break a very long word (a URL, say).
          let cut = wd.length - 1;
          while (cut > 1 && width(wd.slice(0, cut), bold, size) > maxW) cut--;
          if (line.length) lines.push(line), (line = []), (lw = 0);
          lines.push(wd.slice(0, cut));
          wd = wd.slice(cut);
          ww = width(wd, bold, size);
        }
        if (line.length && lw + space + ww > maxW) {
          lines.push(line);
          line = [];
          lw = 0;
        }
        if (line.length) line.push(32), (lw += space);
        line.push(...wd);
        lw += ww;
      });
      if (line.length) lines.push(line);
      return lines;
    }
    function para(str, { bold = false, size = 10, lead = size * 1.36, indent = 0, bullet = false, url = "" } = {}) {
      const lines = wrap(str, bold, size, TW - indent);
      lines.forEach((ln, i) => {
        ensure(lead);
        y -= lead;
        if (bullet && i === 0) draw(X0 + indent - 9, y, [0x95], false, size);
        draw(X0 + indent, y, ln, bold, size);
        if (url) linkBox(X0 + indent, y, width(ln, bold, size), size, url);
      });
    }
    const gap = (n) => (y -= n);

    // Header: name, headline, contact line (each contact is its own link).
    para(cv.name, { bold: true, size: 20, lead: 22 });
    if (cv.headline) (gap(2), para(cv.headline, { size: 11.5, lead: 15 }));
    if (cv.contacts.length) {
      const size = 9.5;
      const lead = 13;
      const sep = winBytes("  |  ");
      const sepW = width(sep, false, size);
      gap(3);
      ensure(lead);
      y -= lead;
      let x = X0;
      cv.contacts.forEach((c, i) => {
        const b = winBytes(c.text);
        const w = width(b, false, size);
        if (i && x + sepW + w > X1) {
          ensure(lead);
          y -= lead;
          x = X0;
        } else if (i) {
          draw(x, y, sep, false, size);
          x += sepW;
        }
        draw(x, y, b, false, size);
        linkBox(x, y, w, size, c.url);
        x += w;
      });
    }

    cv.sections.forEach((s) => {
      // Keep a heading with at least a few lines of what follows it.
      gap(12);
      ensure(16 + 3 * 13.6);
      y -= 12;
      draw(X0, y, winBytes(s.title.toUpperCase()), true, 11);
      y -= 4;
      cur.ops.push(`0.6 w ${X0} ${y.toFixed(2)} m ${X1} ${y.toFixed(2)} l S`);
      gap(2);

      if (s.paras) s.paras.forEach((p, i) => (i && gap(4), para(p)));
      if (s.lines) s.lines.forEach((l) => para(`${l.label}: ${l.text}`, { lead: 13.6 }));
      if (s.items) s.items.forEach((a) => para(`${a.title}${a.text ? " – " + a.text : ""}${a.meta ? ` (${a.meta})` : ""}`, { indent: 10, bullet: true, url: a.url }));
      if (s.entries)
        s.entries.forEach((e, i) => {
          if (i) gap(6);
          const size = 10.5;
          const lead = 14;
          const when = winBytes(e.when || "");
          const whenW = width(when, false, 10);
          const title = e.title + (e.org ? ", " + e.org : "");
          const lines = wrap(title, true, size, TW - (whenW ? whenW + 14 : 0));
          ensure(lead * (lines.length + 1));
          lines.forEach((ln, j) => {
            y -= lead;
            draw(X0, y, ln, true, size);
            if (j === 0 && whenW) draw(X1 - whenW, y, when, false, 10);
          });
          if (e.sub) para(e.sub, { size: 9.5, lead: 12.5 });
          if (e.url) para(shortUrl(e.url), { size: 9.5, lead: 12.5, url: e.url });
          if (e.text) para(e.text);
          e.bullets.forEach((b) => para(b, { indent: 12, bullet: true }));
          if (e.tags.length) para("Tools: " + e.tags.join(", "), { size: 9.5, lead: 13 });
        });
    });

    // Assemble the file: catalog, page tree, two standard fonts, info, then each page.
    const objs = [null, null, null, null, null];
    const kids = [];
    pages.forEach((p) => {
      const content = p.ops.join("\n");
      objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      const cNum = objs.length;
      const aNums = p.annots.map((a) => {
        objs.push(`<< /Type /Annot /Subtype /Link /Rect [${a.rect.map((n) => n.toFixed(2)).join(" ")}] /Border [0 0 0] /A << /S /URI /URI ${pdfAscii(a.url)} >> >>`);
        return objs.length;
      });
      objs.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cNum} 0 R${aNums.length ? ` /Annots [${aNums.map((n) => n + " 0 R").join(" ")}]` : ""} >>`
      );
      kids.push(objs.length);
    });
    objs[0] = "<< /Type /Catalog /Pages 2 0 R /Lang (en) >>";
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
    objs[2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objs[4] = `<< /Title ${pdfUtf16(cv.name + " - CV")} /Author ${pdfUtf16(cv.name)} /Subject ${pdfUtf16(cv.headline || "CV")} /Creator (Portfolio CV export) >>`;

    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
    const offsets = [];
    objs.forEach((o, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Blob([Uint8Array.from(out, (c) => c.charCodeAt(0))], { type: "application/pdf" });
  }

  /* ---------------------------------------------------------------- DOCX */

  // A .docx is a zip of XML files. This writes the zip with no compression ("stored"),
  // which every Word, Google Docs and LibreOffice opens.
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = (u8) => {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  function zip(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(({ name, data }) => {
      const nm = enc.encode(name);
      const body = typeof data === "string" ? enc.encode(data) : data;
      const crc = crc32(body);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true);
      lh.setUint16(10, time, true);
      lh.setUint16(12, date, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, body.length, true);
      lh.setUint32(22, body.length, true);
      lh.setUint16(26, nm.length, true);
      lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), nm, body);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, time, true);
      ch.setUint16(14, date, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, body.length, true);
      ch.setUint32(24, body.length, true);
      ch.setUint16(28, nm.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), nm);
      offset += 30 + nm.length + body.length;
    });
    const cdSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  }

  function toDOCX(cv, style, page) {
    const pro = style !== "ats";
    const x = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
    const ACCENT = "C9500F";
    const MUTED = pro ? "5A5A6E" : "000000";
    const LINK = pro ? ACCENT : "000000";
    const font = pro ? "Calibri" : "Arial";
    const [pw, ph] = page === "letter" ? [12240, 15840] : [11906, 16838];
    const margin = 1080;
    const right = pw - margin * 2;
    const rels = [];
    // Word is strict about the order of these elements (b, i, caps, color, spacing, sz, u).
    const rPr = (o = {}) =>
      `<w:rPr>${o.b ? "<w:b/>" : o.b === false ? '<w:b w:val="0"/>' : ""}${o.i ? "<w:i/>" : ""}${o.caps ? "<w:caps/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}${o.spacing ? `<w:spacing w:val="${o.spacing}"/>` : ""}${o.size ? `<w:sz w:val="${Math.round(o.size * 2)}"/><w:szCs w:val="${Math.round(o.size * 2)}"/>` : ""}${o.u ? '<w:u w:val="single"/>' : ""}</w:rPr>`;
    const run = (t, o) => (t ? `<w:r>${rPr(o)}<w:t xml:space="preserve">${x(t)}</w:t></w:r>` : "");
    const tab = "<w:r><w:tab/></w:r>";
    const link = (url, t, o = {}) => {
      if (!url) return run(t, o);
      rels.push(url);
      return `<w:hyperlink r:id="rIdL${rels.length}" w:history="1">${run(t, { ...o, color: LINK, u: true })}</w:hyperlink>`;
    };
    const p = (runs, o = {}) =>
      `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ""}${o.keep ? "<w:keepNext/>" : ""}${o.tabs ? `<w:tabs><w:tab w:val="right" w:pos="${right}"/></w:tabs>` : ""}<w:spacing w:before="${o.before || 0}" w:after="${o.after ?? 40}"/>${o.ind ? `<w:ind w:left="${o.ind}" w:hanging="${o.hang || 0}"/>` : ""}</w:pPr>${runs}</w:p>`;

    const body = [];
    body.push(p(run(cv.name, { b: true, size: pro ? 24 : 20, color: pro ? "1D2321" : null }), { style: "Title", after: 40 }));
    if (cv.headline) body.push(p(run(cv.headline, { size: 11.5, color: pro ? ACCENT : null }), { after: 60 }));
    if (cv.contacts.length)
      body.push(p(cv.contacts.map((c, i) => (i ? run("  |  ", { size: 9.5, color: MUTED }) : "") + link(c.url, c.text, { size: 9.5, color: MUTED })).join(""), { after: 120 }));

    cv.sections.forEach((s) => {
      body.push(p(run(s.title.toUpperCase(), { b: true, size: pro ? 10 : 11, color: pro ? ACCENT : null, spacing: pro ? 30 : 0 }), { style: "Heading1", keep: true, before: 220, after: 80 }));
      if (s.paras) s.paras.forEach((t) => body.push(p(run(t), { after: 80 })));
      if (s.lines) s.lines.forEach((l) => body.push(p(run(l.label + ": ", { b: true }) + run(l.text), { after: 40 })));
      if (s.items)
        s.items.forEach((a) =>
          body.push(p(run("•\t") + link(a.url, a.title, { b: true }) + run(a.text ? " – " + a.text : "") + run(a.meta ? ` (${a.meta})` : "", { color: MUTED }), { ind: 360, hang: 360, after: 30 }))
        );
      if (s.entries)
        s.entries.forEach((e, i) => {
          body.push(
            p(run(e.title, { b: true, size: 10.5 }) + run(e.org ? ", " + e.org : "", { b: !pro, size: 10.5, color: pro ? MUTED : null }) + (e.when ? tab + run(e.when, { b: false, size: 9.5, color: MUTED }) : ""), {
              style: "Heading2",
              keep: true,
              tabs: true,
              before: i ? 140 : 40,
              after: 20,
            })
          );
          if (e.sub) body.push(p(run(e.sub, { size: 9.5, color: MUTED }), { after: 20, keep: true }));
          if (e.url) body.push(p(link(e.url, shortUrl(e.url), { size: 9.5 }), { after: 20 }));
          if (e.text) body.push(p(run(e.text), { after: 40 }));
          e.bullets.forEach((b) => body.push(p(run("•\t") + run(b), { ind: 360, hang: 360, after: 20 })));
          if (e.tags.length) body.push(p(run("Tools: ", { b: true, size: 9.5 }) + run(e.tags.join(", "), { size: 9.5, color: MUTED }), { before: 20, after: 40 }));
        });
    });

    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const document = `${XML}<w:document ${W_NS}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="${pw}" w:h="${ph}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const styles = `${XML}<w:styles ${W_NS}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="${pro ? 4 : 6}" w:space="1" w:color="${pro ? "E3E1D9" : "000000"}"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
</w:styles>`;
    const docRels = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels
      .map((u, i) => `<Relationship Id="rIdL${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(u)}" TargetMode="External"/>`)
      .join("")}</Relationships>`;
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    return zip([
      {
        name: "[Content_Types].xml",
        data: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
      },
      {
        name: "_rels/.rels",
        data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
      },
      { name: "word/document.xml", data: document },
      { name: "word/styles.xml", data: styles },
      { name: "word/_rels/document.xml.rels", data: docRels },
      {
        name: "docProps/core.xml",
        data: `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(cv.name)} - CV</dc:title><dc:creator>${x(cv.name)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
      },
    ]);
  }

  /* ------------------------------------------------------------ download */

  function save(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // Designed PDFs go through the browser's print dialog ("Save as PDF"), which keeps the
  // fonts and colours and produces real, selectable text.
  function printHTML(html, title) {
    return new Promise((resolve) => {
      const f = document.createElement("iframe");
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
      document.body.appendChild(f);
      f.onload = async () => {
        const w = f.contentWindow;
        try {
          await Promise.race([w.document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
        } catch {}
        const old = document.title;
        document.title = title; // Chrome and Edge name the PDF after the page title
        const done = () => {
          document.title = old;
          setTimeout(() => f.remove(), 500);
          resolve();
        };
        w.addEventListener("afterprint", done, { once: true });
        try {
          w.focus();
          w.print();
        } catch {
          done();
        }
        // Some mobile browsers never fire afterprint.
        setTimeout(() => document.title !== old && done(), 60000);
      };
      f.srcdoc = html;
    });
  }

  async function exportCV(o) {
    o = fixCombo({ ...o });
    const cv = buildCV(o);
    if (!cv.sections.length) {
      api.toast("Pick at least one section with something in it");
      return false;
    }
    const base = cv.fileName + (o.style === "ats" ? "" : o.style === "site" ? "-desk" : "-clean");
    if (o.format === "txt") save(new Blob([toText(cv)], { type: "text/plain;charset=utf-8" }), cv.fileName + ".txt");
    else if (o.format === "docx") save(toDOCX(cv, o.style, o.page), base + ".docx");
    else if (o.style === "ats") save(toPDF(cv, o.page), base + ".pdf");
    else {
      api.toast("Choose “Save as PDF” in the print window");
      await printHTML(toHTML(cv, o.style, o.page), base);
      return true;
    }
    api.toast("CV downloaded");
    return true;
  }

  /* --------------------------------------------------------------- panel */

  const ICON = {
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
    pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    nib: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 6 13l6 8.5 6-8.5z"/><circle cx="12" cy="12.5" r="1.7"/><path d="M12 2.5v8.3"/></svg>',
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
  };

  let panel;
  let lastFocus = null;
  let previewTimer = 0;

  function build() {
    const E = api.C.export || {};
    const original = E.original ? api.src(E.original) : "";
    const origName = (E.fileName || "CV") + ".pdf";
    panel = document.createElement("div");
    panel.className = "cvx";
    panel.id = "cvx";
    panel.hidden = true;
    panel.innerHTML = `
<div class="cvx-box" role="dialog" aria-modal="true" aria-labelledby="cvx-title">
  <div class="cvx-head">
    <div>
      <h2 id="cvx-title">${esc(E.title || "Download my CV")}</h2>
      <p class="cvx-intro">${esc(E.intro || "")}</p>
    </div>
    <button class="cvx-x" type="button" data-cvx-close aria-label="Close">${ICON.x}</button>
  </div>
  <div class="cvx-quick">
    ${original ? `<a class="cvx-q main" href="${esc(original)}" download="${esc(origName)}" data-original>${ICON.nib}<span><b>${esc(E.originalLabel || "My designed CV")}</b><small>The PDF I designed myself. Downloads right away.</small></span></a>` : ""}
    <button class="cvx-q${original ? "" : " main"}" type="button" data-quick="ats">${ICON.down}<span><b>ATS-friendly PDF</b><small>Plain layout that hiring systems read. Downloads right away.</small></span></button>
    <button class="cvx-q" type="button" data-quick="pro">${ICON.spark}<span><b>Clean PDF</b><small>Made from this page. Opens your browser's Save as PDF.</small></span></button>
    <button class="cvx-q" type="button" data-quick="docx">${ICON.doc}<span><b>Word document</b><small>Editable .docx, also ATS-friendly.</small></span></button>
  </div>
  <button class="cvx-more" type="button" aria-expanded="false" aria-controls="cvx-adv">${ICON.pen}<span>Choose sections, style and format</span>${ICON.chev}</button>
  <div class="cvx-adv" id="cvx-adv" hidden>
    <div class="cvx-opts">
      <fieldset class="cvx-f" data-f="style"><legend>Style</legend>
        <div class="cvx-cards">${Object.entries(STYLES)
          .map(([k, s]) => `<label class="cvx-card"><input type="radio" name="cvx-style" value="${k}"><span><b>${s.label}</b><small>${s.desc}</small></span></label>`)
          .join("")}</div>
      </fieldset>
      <fieldset class="cvx-f" data-f="format"><legend>Format</legend>
        <div class="cvx-seg">${Object.entries(FORMATS).map(([k, l]) => `<label><input type="radio" name="cvx-format" value="${k}"><span>${l}</span></label>`).join("")}</div>
        <p class="cvx-note" data-note="format"></p>
      </fieldset>
      <fieldset class="cvx-f" data-f="page"><legend>Paper</legend>
        <div class="cvx-seg"><label><input type="radio" name="cvx-page" value="a4"><span>A4</span></label><label><input type="radio" name="cvx-page" value="letter"><span>US Letter</span></label></div>
      </fieldset>
      <fieldset class="cvx-f"><legend>Sections <small>tick to include, arrows to reorder</small></legend>
        <ol class="cvx-secs"></ol>
      </fieldset>
      <fieldset class="cvx-f" data-f="projects"><legend>Work <span class="cvx-links"><button type="button" data-all="1">All</button><button type="button" data-all="0">None</button></span></legend>
        <div class="cvx-projs"></div>
      </fieldset>
      <fieldset class="cvx-f"><legend>Details</legend>
        <label class="cvx-check"><input type="checkbox" data-opt="tags"><span>Tools used on each piece of work</span></label>
        <label class="cvx-check"><input type="checkbox" data-opt="links"><span>Links to the work</span></label>
      </fieldset>
    </div>
    <div class="cvx-side">
      <div class="cvx-prev" aria-label="Preview"><iframe title="Preview of the CV" tabindex="-1"></iframe></div>
      <p class="cvx-sum" aria-live="polite"></p>
      <div class="cvx-actions">
        <button class="cvx-btn ghost" type="button" data-reset>Reset</button>
        <button class="cvx-btn primary" type="button" data-go>${ICON.down}<span>Download</span></button>
      </div>
    </div>
  </div>
</div>`;
    document.body.appendChild(panel);

    panel.addEventListener("click", (e) => {
      if (e.target === panel || e.target.closest("[data-cvx-close]")) return close();
      if (e.target.closest("[data-original]")) {
        api.toast("Downloading my CV");
        return;
      }
      const q = e.target.closest("[data-quick]");
      if (q) {
        const k = q.dataset.quick;
        const o = { ...opt, style: k === "docx" ? "ats" : k, format: k === "docx" ? "docx" : "pdf" };
        exportCV(o).then((ok) => ok && k !== "pro" && close());
        return;
      }
      if (e.target.closest(".cvx-more")) return toggleAdvanced();
      const mv = e.target.closest("[data-move]");
      if (mv) {
        const id = mv.closest("li").dataset.sec;
        const visible = opt.order.filter((s) => $(`li[data-sec="${s}"]`, panel));
        const i = visible.indexOf(id);
        const j = i + (mv.dataset.move === "up" ? -1 : 1);
        if (j < 0 || j >= visible.length) return;
        const a = opt.order.indexOf(visible[i]);
        const b = opt.order.indexOf(visible[j]);
        [opt.order[a], opt.order[b]] = [opt.order[b], opt.order[a]];
        changed();
        renderSections();
        $(`li[data-sec="${id}"] [data-move="${mv.dataset.move}"]`, panel)?.focus();
        return;
      }
      const all = e.target.closest("[data-all]");
      if (all) {
        opt.projectsOff = all.dataset.all === "1" ? [] : sourceOf().projects.map((p) => p.id);
        syncControls();
        changed();
        return;
      }
      if (e.target.closest("[data-reset]")) {
        opt = defaults();
        syncControls();
        changed();
        return;
      }
      if (e.target.closest("[data-go]")) exportCV(opt).then((ok) => ok && opt.format !== "pdf" && close());
    });

    panel.addEventListener("change", (e) => {
      const t = e.target;
      if (t.name === "cvx-style") opt.style = t.value;
      else if (t.name === "cvx-format") opt.format = t.value;
      else if (t.name === "cvx-page") opt.page = t.value;
      else if (t.dataset.sec) opt.on[t.dataset.sec] = t.checked;
      else if (t.dataset.proj) {
        opt.projectsOff = opt.projectsOff.filter((x) => x !== t.dataset.proj);
        if (!t.checked) opt.projectsOff.push(t.dataset.proj);
      } else if (t.dataset.opt) opt[t.dataset.opt] = t.checked;
      else return;
      fixCombo(opt);
      // Ticking a box only updates state, so the list isn't rebuilt under the keyboard focus.
      syncControls(!(t.dataset.sec || t.dataset.proj));
      changed();
    });

    panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      } else if (e.key === "Tab") {
        const f = $$("a[href], button, input, [tabindex]:not([tabindex='-1'])", panel).filter((el) => !el.disabled && el.offsetParent !== null);
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
      }
    });
  }

  function toggleAdvanced(force) {
    const btn = $(".cvx-more", panel);
    const adv = $("#cvx-adv", panel);
    const open = force ?? adv.hidden;
    adv.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    panel.classList.toggle("wide", open);
    try {
      localStorage.setItem(STORE + "-open", open ? "1" : "");
    } catch {}
    if (open) {
      syncControls();
      schedulePreview(0);
    }
  }

  function renderSections() {
    const src = sourceOf();
    const n = (k, one, many) => (src[k].length ? `${src[k].length} ${src[k].length > 1 ? many : one}` : "");
    const off = src.projects.filter((p) => opt.projectsOff.includes(p.id)).length;
    const count = {
      summary: n("summary", "paragraph", "paragraphs"),
      experience: n("experience", "role", "roles"),
      education: n("education", "entry", "entries"),
      projects: src.projects.length ? `${src.projects.length - off} of ${src.projects.length}` : "",
      skills: n("skills", "group", "groups"),
      languages: n("languages", "language", "languages"),
    };
    const list = opt.order.filter((id) => count[id]);
    $(".cvx-secs", panel).innerHTML = list
      .map(
        (id, i) => `<li data-sec="${id}">
  <label class="cvx-check"><input type="checkbox" data-sec="${id}"${opt.on[id] ? " checked" : ""}><span>${SECTION_NAMES[id]}</span></label>
  <span class="cvx-count">${count[id]}</span>
  <button type="button" class="cvx-mv" data-move="up" aria-label="Move ${SECTION_NAMES[id]} up"${i === 0 ? " disabled" : ""}>${ICON.up}</button>
  <button type="button" class="cvx-mv" data-move="down" aria-label="Move ${SECTION_NAMES[id]} down"${i === list.length - 1 ? " disabled" : ""}>${ICON.chev}</button>
</li>`
      )
      .join("");
  }

  function renderProjects() {
    const src = sourceOf();
    $(".cvx-projs", panel).innerHTML = src.projects
      .map((p) => `<label class="cvx-check"><input type="checkbox" data-proj="${esc(p.id)}"${opt.projectsOff.includes(p.id) ? "" : " checked"}><span>${esc(plain(p.title))}</span></label>`)
      .join("");
    $('[data-f="projects"]', panel).hidden = !src.projects.length;
  }

  function syncControls(rebuild = true) {
    $$('input[name="cvx-style"]', panel).forEach((r) => (r.checked = r.value === opt.style));
    $$('input[name="cvx-format"]', panel).forEach((r) => {
      r.checked = r.value === opt.format;
      r.disabled = r.value === "docx" && opt.style === "site";
      r.closest("label").title = r.disabled ? "The desk design needs a browser to draw it, so it's PDF only" : "";
    });
    $$('input[name="cvx-page"]', panel).forEach((r) => (r.checked = r.value === opt.page));
    $$("input[data-opt]", panel).forEach((c) => (c.checked = !!opt[c.dataset.opt]));
    const styleSet = $('[data-f="style"]', panel);
    styleSet.disabled = opt.format === "txt";
    styleSet.classList.toggle("off", opt.format === "txt");
    $('[data-note="format"]', panel).textContent = {
      pdf: opt.style === "ats" ? "Downloads straight away: real text in a standard font, one column." : "Opens your browser's print window: pick “Save as PDF” as the printer.",
      docx: "Opens in Word, Google Docs and LibreOffice. Real headings, so ATS can read it.",
      txt: "Plain text for pasting into application forms. Style doesn't apply.",
    }[opt.format];
    $('[data-f="projects"]', panel).classList.toggle("off", !opt.on.projects);
    if (rebuild) {
      renderSections();
      renderProjects();
    } else {
      const all = sourceOf().projects;
      const c = $('li[data-sec="projects"] .cvx-count', panel);
      if (c) c.textContent = `${all.filter((p) => !opt.projectsOff.includes(p.id)).length} of ${all.length}`;
    }
  }

  function changed() {
    saveOpt();
    const go = panel && $("[data-go]", panel);
    if (go) go.disabled = !buildCV(opt).sections.length;
    schedulePreview();
  }

  function schedulePreview(ms = 180) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, ms);
  }

  function renderPreview() {
    if (!panel || panel.hidden || $("#cvx-adv", panel).hidden) return;
    const cv = buildCV(opt);
    const sum = $(".cvx-sum", panel);
    const go = $("[data-go]", panel);
    go.disabled = !cv.sections.length;
    const stamp = String(Date.now() + Math.random());
    sum.dataset.for = stamp;
    if (!cv.sections.length) {
      sum.textContent = "Nothing to export: tick at least one section.";
      sum.classList.add("warn");
    } else {
      sum.classList.remove("warn");
      const style = opt.format === "txt" ? "" : STYLES[opt.style].label + ", ";
      sum.textContent = `${style}${FORMATS[opt.format]}: ${cv.sections.map((s) => s.title).join(", ")}`;
      // The ATS PDF is laid out here, so its page count is exact; the others are estimated.
      if (opt.format === "pdf" && opt.style === "ats") {
        toPDF(cv, opt.page)
          .text()
          .then((t) => {
            const n = (t.match(/\/Type \/Page \//g) || []).length;
            if (sum.dataset.for === stamp) sum.textContent += `. ${n} page${n > 1 ? "s" : ""}`;
          });
      }
    }
    $("span", go).textContent = opt.format === "pdf" && opt.style !== "ats" ? "Save as PDF" : `Download ${opt.format === "docx" ? ".docx" : "." + opt.format}`;

    const frame = $(".cvx-prev iframe", panel);
    const pg = PAGE[opt.page] || PAGE.a4;
    const html =
      opt.format === "txt"
        ? `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:48px;width:${pg.px}px;font:13px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;color:#111;background:#fff}</style><body>${esc(toText(cv))}`
        : toHTML(cv, opt.format === "docx" && opt.style === "site" ? "pro" : opt.style, opt.page);
    frame.onload = () => {
      const box = frame.parentElement;
      const scale = box.clientWidth / pg.px;
      let h = pg.px * (pg.h / pg.w);
      try {
        h = Math.max(h, frame.contentDocument.documentElement.scrollHeight);
      } catch {}
      frame.style.width = pg.px + "px";
      frame.style.height = h + "px";
      frame.style.transform = `scale(${scale})`;
      box.style.setProperty("--h", h * scale + "px");
      if (cv.sections.length && opt.format !== "txt" && !(opt.format === "pdf" && opt.style === "ats") && sum.dataset.for === stamp) {
        const n = Math.max(1, Math.ceil(h / (pg.px * (pg.h / pg.w)) - 0.04));
        sum.textContent += `. About ${n} page${n > 1 ? "s" : ""}`;
      }
    };
    frame.srcdoc = html;
  }

  function open() {
    if (!panel) build();
    if (!panel.hidden) return;
    lastFocus = document.activeElement;
    panel.hidden = false;
    document.documentElement.style.overflow = "hidden";
    let adv = false;
    try {
      adv = !!localStorage.getItem(STORE + "-open");
    } catch {}
    toggleAdvanced(adv);
    syncControls();
    $(".cvx-q.main", panel).focus();
  }
  function close() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    document.documentElement.style.overflow = "";
    if (location.hash === "#cv") history.replaceState(null, "", location.pathname + location.search);
    lastFocus?.focus?.({ preventScroll: true });
  }

  window.CVExport = {
    init(a) {
      api = a;
      opt = loadOpt();
      // Any link to #cv opens the panel, and so does visiting /#cv.
      document.addEventListener("click", (e) => {
        const l = e.target.closest('a[href="#cv"], [data-open-cv]');
        if (!l) return;
        e.preventDefault();
        open();
      });
      window.addEventListener("hashchange", () => location.hash === "#cv" && open());
      window.addEventListener("resize", () => panel && !panel.hidden && schedulePreview(120));
      if (location.hash === "#cv") open();
    },
    open,
    close,
    // For tests and the console: CVExport.build({...}) returns the CV data.
    build: (o) => buildCV({ ...(opt || defaults()), ...(o || {}) }),
    export: (o) => exportCV({ ...(opt || defaults()), ...(o || {}) }),
    render: { html: toHTML, pdf: toPDF, docx: toDOCX, text: toText },
  };
})();
