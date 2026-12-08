/* Text, PDF and DOCX renderers adapted from HyperJAK/HyperJAK.github.io. */
(() => {
  "use strict";

  const PAGE = { a4: { w: 595.28, h: 841.89 }, letter: { w: 612, h: 792 } };
  const shortUrl = (url) => String(url || "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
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
      if (s.items) s.items.forEach((a) => out.push(`- ${a.title}${a.text ? ": " + a.text : ""}${a.meta ? ` (${a.meta})` : ""}${a.url ? " " + a.url : ""}`));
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
    const ACCENT = "A8381D";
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
    body.push(p(run(cv.name, { b: true, size: pro ? 24 : 20, color: pro ? "111116" : null }), { style: "Title", after: 40 }));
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
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="${pro ? 4 : 6}" w:space="1" w:color="${pro ? "DCDCE8" : "000000"}"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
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

  window.PortfolioCV = {
    download(cv, format) {
      const exporters = {
        pdf: () => toPDF(cv, "a4"),
        docx: () => toDOCX(cv, "pro", "a4"),
        txt: () => new Blob([toText(cv)], { type: "text/plain;charset=utf-8" }),
      };
      save(exporters[format](), cv.fileName + "." + format);
    },
  };
})();
