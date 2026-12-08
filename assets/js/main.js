/* Mohamad Shbaro portfolio. Renders the page from content.json and runs the desk.
   content.json is the only source of copy. The editor (admin.html) writes a draft to
   localStorage and previews it with index.html?draft. */
(async () => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DRAFT_KEY = "mo-portfolio-draft";
  const MEDIA_KEY = "mo-preview-media"; // blob: URLs of files uploaded in this browser session
  const isDraft = new URLSearchParams(location.search).has("draft");

  // Only http(s), mailto, tel, in-page and repo-relative links get through.
  const safeUrl = (u) => {
    const s = String(u || "").trim();
    if (!s) return "";
    if (/^(https?:|mailto:|tel:|#)/i.test(s)) return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return "";
    return s;
  };
  // **bold**, *accent* and [text](url) in content.json copy.
  const md = (s) =>
    esc(s)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => {
        const href = safeUrl(u.replace(/&amp;/g, "&"));
        return href ? `<a href="${esc(href)}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : ""}>${t}</a>` : t;
      })
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");

  /* --------------------------------------------------------------- content */

  let C = null;
  if (isDraft) {
    try {
      C = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    } catch {}
  }
  if (!C) {
    try {
      const v = Math.floor(Date.now() / 60000); // cache-bust once a minute
      C = await (await fetch(`content.json?v=${v}`, { cache: "no-cache" })).json();
    } catch (err) {
      console.error("Couldn't load content.json", err);
      return;
    }
  }
  let previewMedia = {};
  if (isDraft) {
    try {
      previewMedia = JSON.parse(sessionStorage.getItem(MEDIA_KEY) || localStorage.getItem(MEDIA_KEY) || "{}");
    } catch {}
  }
  // A file uploaded a moment ago isn't on GitHub Pages yet: the editor's preview shows the local copy.
  const src = (p) => {
    const s = String(p || "").trim();
    if (!s) return "";
    if (previewMedia[s]) return previewMedia[s];
    return safeUrl(s);
  };

  const S = C.site || {};
  const H = C.hero || {};
  const shown = (k) => !C[k] || C[k].show !== false;
  const isVideo = (p) => /\.(mp4|webm|mov)(\?|$)/i.test(String(p || ""));
  const embedOf = (u) => {
    const s = String(u || "");
    let m = s.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/i);
    if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0`;
    m = s.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    if (m) return `https://player.vimeo.com/video/${m[1]}`;
    return "";
  };
  const ratio = (r) => {
    const m = String(r || "").match(/^\s*(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)\s*$/);
    if (m && +m[2]) return +m[1] / +m[2];
    const n = parseFloat(r);
    return n > 0 ? n : 1;
  };
  const filterLabel = (id) => ((C.work && C.work.filters) || []).find((f) => f.id === id)?.label || id;

  const I = {
    hash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/></svg>',
    image: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
    out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>',
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    tidy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/></svg>',
    insta: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.6"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  };
  const SVC = {
    poster: '<rect x="5" y="2.5" width="14" height="19" rx="1"/><circle cx="12" cy="9" r="3"/><path d="M8 15.5h8M8 18.2h5"/>',
    artboard: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
    camera: '<path d="M3.5 8h3.5l2-3h6l2 3h3.5v11.5h-17z"/><circle cx="12" cy="13.2" r="3.6"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M7 4v16M17 4v16M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
    wand: '<path d="M4 20 14.5 9.5M13 8l3 3M18 3v4M16 5h4M20 11v2M19 12h2M10 3v2M9 4h2"/>',
    pen: '<path d="M12 2.5 6 13l6 8.5 6-8.5z"/><circle cx="12" cy="12.5" r="1.7"/><path d="M12 2.5v8.3"/>',
    type: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    brand: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5 11 15l4.5-5.5"/>',
  };
  const SVC_KEYS = Object.keys(SVC);

  /* ----------------------------------------------------------------- text */

  const setText = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v ?? "";
  };
  const fullName = S.name || [H.first, H.last].filter(Boolean).join(" ");
  if (S.description) $('meta[name="description"]').setAttribute("content", S.description);
  if (!isDraft) document.title = `${fullName} · ${H.role || "Graphic designer"}`;

  setText("brand-name", S.brand || fullName);
  setText("hero-role", H.role);
  setText("hero-place", S.location);
  setText("hero-first", H.first);
  setText("hero-last", H.last);
  setText("hero-line", H.line);
  setText("hero-since", H.since);
  setText("hero-sticky", H.sticky);
  $(".sticky").hidden = H.showSticky === false;
  setText("hero-hint", H.hint);
  setText("hero-polaroid-cap", H.polaroidCaption);
  if (H.polaroid) {
    const img = $("#hero-polaroid");
    img.src = src(H.polaroid);
    img.alt = H.polaroidAlt || "";
  }
  setText("card-brand", S.brand);
  setText("card-name", fullName);
  setText("card-role", H.role);
  setText("card-mail", S.email);
  setText("card-place", S.location);

  // Swatch fan deck
  const sw = (H.swatches || []).slice(0, 4);
  const angles = { 1: [0], 2: [-14, 6], 3: [-22, -7, 8], 4: [-26, -13, 0, 13] }[sw.length] || [];
  $("#hero-swatches").innerHTML =
    sw.map((s, i) => `<div class="strip" style="--c:${esc(/^#[0-9a-f]{3,8}$/i.test(s.hex) ? s.hex : "#999")};--a:${angles[i]}deg" data-id="${esc(s.id)}"><i></i><i></i><i></i><i></i><b>${esc(s.name)}</b><small>${esc(String(s.hex || "").toUpperCase())}</small></div>`).join("") +
    (sw.length ? '<span class="rivet"></span>' : "");
  if (!sw.length) $("#hero-swatches").hidden = true;

  // Film strip: real photos print as negatives (inverted); without any, abstract frames.
  const film = (H.film || []).filter(Boolean).slice(0, 4);
  if (film.length) {
    const frames = $("#hero-film");
    frames.classList.add("photos");
    $$("i", frames).forEach((f, i) => {
      const p = film[i % film.length];
      f.style.backgroundImage = `url("${src(p).replace(/"/g, "%22")}")`;
    });
  }

  /* ------------------------------------------------------------------ nav */

  const SECTION_IDS = ["work", "services", "about", "contact"];
  SECTION_IDS.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = !shown(id);
  });
  const navItems = ((C.nav && C.nav.items) || []).filter((it) => it.target !== "custom" ? shown(it.target) && document.getElementById(it.target) : safeUrl(it.url));
  $("#bar-nav").innerHTML = navItems
    .map((it) =>
      it.target === "custom"
        ? `<a href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener" data-id="${esc(it.id)}">${esc(it.label)}</a>`
        : `<a href="#${esc(it.target)}" data-target="${esc(it.target)}" data-id="${esc(it.id)}">${esc(it.label)}</a>`
    )
    .join("");

  const E = C.export || {};
  const cvOn = E.show !== false && !!window.CVExport;
  $("#bar-cv").hidden = !cvOn;
  setText("bar-cv-label", E.label || "CV");
  if (!cvOn) $$('a[href="#cv"]').forEach((a) => (a.hidden = true));

  const bar = $("#bar");
  const onScroll = () => bar.classList.toggle("scrolled", scrollY > 12);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Underline the section you're reading.
  const navLinks = $$("#bar-nav a[data-target]");
  if (navLinks.length && "IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          navLinks.forEach((a) => a.setAttribute("aria-current", String(a.dataset.target === en.target.id)));
        }),
      { rootMargin: "-45% 0px -50% 0px" }
    );
    ["home", ...SECTION_IDS].forEach((id) => {
      const el = document.getElementById(id);
      if (el && !el.hidden) io.observe(el);
    });
  }

  /* ----------------------------------------------------------------- work */

  const W = C.work || {};
  setText("work-file", W.file);
  setText("work-title", W.title);
  $("#work-intro").innerHTML = md(W.intro);
  const projects = (C.projects || []).filter((p) => p && p.hidden !== true);
  let filter = "all";

  function frameHTML(p, { big = false } = {}) {
    const ar = ratio(p.ratio);
    const cover = src(p.cover);
    const hasVideo = isVideo(p.cover) || (p.media || []).some((m) => m.type === "video" || m.type === "embed");
    if (!cover)
      return `<div class="frame empty" style="--ar:${ar}"><span class="soon">${big ? "Artwork on its way" : "Artwork coming soon"}</span></div>`;
    const media = isVideo(cover)
      ? `<video src="${esc(cover)}" muted loop playsinline ${reduce ? "" : "autoplay"} preload="metadata" aria-hidden="true"></video>`
      : `<img src="${esc(cover)}" alt="${esc(p.alt || "")}" loading="lazy" decoding="async">`;
    return `<div class="frame" style="--ar:${ar}">${media}${hasVideo && !big ? `<span class="play" aria-hidden="true">${I.play}</span>` : ""}</div>`;
  }

  function renderFilters() {
    const counts = {};
    projects.forEach((p) => (p.cats || []).forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
    const list = [{ id: "all", label: "All", n: projects.length }, ...(W.filters || []).filter((f) => counts[f.id]).map((f) => ({ ...f, n: counts[f.id] }))];
    if (!list.some((f) => f.id === filter)) filter = "all";
    $("#filters").innerHTML = list.length > 2 ? list.map((f) => `<button type="button" data-filter="${esc(f.id)}" aria-pressed="${f.id === filter}">${esc(f.label)}<sup>${f.n}</sup></button>`).join("") : "";
  }

  function visibleProjects() {
    return projects.filter((p) => filter === "all" || (p.cats || []).includes(filter));
  }

  function renderGallery() {
    const list = visibleProjects();
    $("#gallery").innerHTML = list.length
      ? list
          .map((p) => {
            const ar = ratio(p.ratio);
            const meta = [(p.cats || []).map(filterLabel).join(", "), p.year].filter(Boolean).join(", ");
            return `<div class="piece" style="--ar:${ar}" data-id="${esc(p.id)}">
  <button type="button" class="piece-btn" data-open="${esc(p.id)}" aria-label="Open ${esc(p.title)}">
    ${frameHTML(p)}
    <span class="piece-cap"><b>${esc(p.title)}</b><span>${esc(meta)}</span></span>
  </button>
</div>`;
          })
          .join("")
      : `<p class="gallery-empty">Nothing here yet.</p>`;
  }

  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-filter]");
    if (!b) return;
    filter = b.dataset.filter;
    $$("#filters button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    renderGallery();
  });
  renderFilters();
  renderGallery();

  /* ------------------------------------------------------------- services */

  const SV = C.services || {};
  setText("services-file", SV.file);
  setText("services-title", SV.title);
  $("#services-intro").innerHTML = md(SV.intro);
  $("#services-list").innerHTML = (SV.items || [])
    .map(
      (s) => `<li data-id="${esc(s.id)}">
  <svg viewBox="0 0 24 24" aria-hidden="true">${SVC[s.icon] || SVC.pen}</svg>
  <h3>${esc(s.title)}</h3>
  <p>${md(s.desc)}</p>
  ${(s.tools || []).length ? `<p class="uses">${esc(s.tools.join(", "))}</p>` : ""}
</li>`
    )
    .join("");

  /* ---------------------------------------------------------------- about */

  const A = C.about || {};
  setText("about-file", A.file);
  setText("about-title", A.title);
  $("#about-text").innerHTML = (A.paragraphs || []).filter((p) => String(p).trim()).map((p) => `<p>${md(p)}</p>`).join("");
  if (A.photo) {
    $("#about-photo").hidden = false;
    $("#about-img").src = src(A.photo);
    $("#about-img").alt = A.photoAlt || "";
  }
  setText("career-title", A.careerTitle);
  setText("tools-title", A.toolsTitle);
  setText("lang-title", A.languagesTitle);

  const career = (C.career && C.career.items) || [];
  const row = (x) => `<li data-id="${esc(x.id)}">
  <span class="when${x.current ? " now" : ""}">${esc(x.when)}</span>
  <div><b>${esc(x.role)}</b>${x.org ? `<span class="org">${esc(x.org)}</span>` : ""}${x.desc ? `<p class="desc">${md(x.desc)}</p>` : ""}</div>
</li>`;
  const jobs = career.filter((x) => !x.education);
  const school = career.filter((x) => x.education);
  $("#career").innerHTML =
    (jobs.length ? `<li class="group" aria-hidden="true">Work</li>${jobs.map(row).join("")}` : "") +
    (school.length ? `<li class="group" aria-hidden="true">Education</li>${school.map(row).join("")}` : "");
  $("#career-title").hidden = !career.length;

  const tools = (C.tools && C.tools.show !== false && C.tools.items) || [];
  $("#tools").innerHTML = tools
    .map((t) => `<li data-id="${esc(t.id)}" style="--c:${esc(/^#[0-9a-f]{3,8}$/i.test(t.color) ? t.color : "#1D2321")}"><i aria-hidden="true">${esc(t.code)}</i><b>${esc(t.name)}</b></li>`)
    .join("");
  $("#tools-wrap").hidden = !tools.length;

  const langs = C.languages || [];
  $("#langs").innerHTML = langs.map((l) => `<li data-id="${esc(l.id)}"><b>${esc(l.name)}</b><span>${esc(l.level)}</span></li>`).join("");
  $("#lang-title").hidden = !langs.length;

  /* -------------------------------------------------------------- contact */

  const CT = C.contact || {};
  setText("contact-file", CT.file);
  setText("contact-title", CT.title);
  $("#contact-lede").innerHTML = md(CT.lede);
  setText("postmark-text", CT.postmark || (S.location || "").toUpperCase());
  setText("postmark-year", String(new Date().getFullYear()));
  setText("pc-name", fullName);
  setText("pc-mail", S.email);
  setText("pc-place", S.location);
  const mailBtn = $("#mail-btn");
  if (S.email) mailBtn.href = "mailto:" + S.email;
  else mailBtn.hidden = $("#copy-btn").hidden = true;
  const socials = (S.socials || []).filter((s) => safeUrl(s.url));
  $("#socials").innerHTML = socials
    .map((s) => `<li data-id="${esc(s.id)}"><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${/instagram/i.test(s.url) ? I.insta : I.link}<span>${esc(s.handle || s.label)}</span></a></li>`)
    .join("");

  const toast = (msg) => {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove("show"), 2600);
  };
  const copy = async (text, msg) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast(text);
    }
  };
  $("#copy-btn").addEventListener("click", () => copy(S.email, "Email address copied"));

  /* --------------------------------------------------------------- footer */

  setText("foot-copy", `© ${new Date().getFullYear()} ${fullName}`);
  $("#foot-credit").innerHTML = md(S.credit);

  /* ---------------------------------------------------------------- theme */

  // Light or dark. index.html already applied the saved choice (or the system's) before paint;
  // this keeps the button, the browser colour and the system setting in step.
  const THEME_KEY = "mo-theme";
  const root = document.documentElement;
  const themeBtn = $("#theme-btn");
  const metaTheme = $('meta[name="theme-color"]');
  const sysDark = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => root.getAttribute("data-theme") === "dark";
  function applyTheme(t, { save = false, fade = false } = {}) {
    if (fade && !reduce) {
      root.classList.add("theme-fade");
      clearTimeout(applyTheme.t);
      applyTheme.t = setTimeout(() => root.classList.remove("theme-fade"), 450);
    }
    root.setAttribute("data-theme", t);
    themeBtn.setAttribute("aria-pressed", String(t === "dark"));
    themeBtn.title = t === "dark" ? "Turn the lights on" : "Turn the lights off";
    metaTheme.setAttribute("content", t === "dark" ? "#11281F" : "#1E4A3F");
    if (save)
      try {
        localStorage.setItem(THEME_KEY, t);
      } catch {}
  }
  const toggleTheme = () => applyTheme(isDark() ? "light" : "dark", { save: true, fade: true });
  applyTheme(isDark() ? "dark" : "light");
  themeBtn.addEventListener("click", toggleTheme);
  // Follow the system until the visitor picks a side.
  sysDark.addEventListener?.("change", (e) => {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {}
    if (saved !== "dark" && saved !== "light") applyTheme(e.matches ? "dark" : "light", { fade: true });
  });

  /* ----------------------------------------------------------------- desk */

  const desk = $("#home");
  const items = $$(".item", desk).filter((el) => !el.hidden);
  const tidyBtn = $("#tidy");
  let topZ = 10;

  // The ruler printed along the top of the mat: one number per 40px "centimetre".
  const ruler = $(".desk-ruler");
  const drawRuler = () => {
    const n = Math.ceil(ruler.clientWidth / 40);
    ruler.innerHTML = Array.from({ length: n }, (_, i) => (i ? `<span style="left:${i * 40}px">${i}</span>` : "")).join("");
  };
  drawRuler();
  addEventListener("resize", drawRuler);

  if (!reduce) {
    desk.classList.add("dropping");
    setTimeout(() => desk.classList.remove("dropping"), 2000);
  }

  const st = new Map(); // element -> { dx, dy }
  const setPos = (el, dx, dy, tilt = 0) => {
    el.style.setProperty("--dx", dx.toFixed(1) + "px");
    el.style.setProperty("--dy", dy.toFixed(1) + "px");
    el.style.setProperty("--tilt", tilt.toFixed(2) + "deg");
  };
  // Keep each object's centre on the mat.
  const clamp = (el, dx, dy) => {
    const W = desk.clientWidth;
    const Hh = desk.clientHeight;
    const cx = el.offsetLeft + el.offsetWidth / 2;
    const cy = el.offsetTop + el.offsetHeight / 2;
    const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")) || 68;
    return [Math.min(Math.max(dx, 24 - cx), W - 24 - cx), Math.min(Math.max(dy, top + 16 - cy), Hh - 24 - cy)];
  };

  let justDragged = false;
  function grab(el, x0, y0) {
    const s = st.get(el) || { dx: 0, dy: 0 };
    const start = { x0, y0, dx0: s.dx, dy0: s.dy, lastX: x0, tilt: 0, moved: false };
    el.style.zIndex = String(++topZ);
    el.classList.add("lifted");
    return {
      move(x, y) {
        if (!start.moved && Math.hypot(x - x0, y - y0) > 4) start.moved = true;
        const [dx, dy] = clamp(el, start.dx0 + x - x0, start.dy0 + y - y0);
        // Swing a little in the direction of travel, like paper does.
        start.tilt = start.tilt * 0.75 + Math.max(-7, Math.min(7, (x - start.lastX) * 0.5)) * 0.25;
        start.lastX = x;
        st.set(el, { dx, dy });
        setPos(el, dx, dy, start.tilt);
      },
      drop() {
        el.classList.remove("lifted");
        const s2 = st.get(el) || { dx: 0, dy: 0 };
        setPos(el, s2.dx, s2.dy, 0);
        if (start.moved) {
          justDragged = true;
          setTimeout(() => (justDragged = false), 60);
          tidyBtn.hidden = false;
        }
        return start.moved;
      },
    };
  }

  // Mouse and pen: pick up straight away.
  items.forEach((el) => {
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      e.preventDefault();
      const g = grab(el, e.clientX, e.clientY);
      el.setPointerCapture(e.pointerId);
      const mv = (ev) => g.move(ev.clientX, ev.clientY);
      const up = () => {
        g.drop();
        el.removeEventListener("pointermove", mv);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
      el.addEventListener("pointermove", mv);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
  });
  desk.classList.add("can-drag-mouse");

  // Touch: press and hold to pick something up, so swiping still scrolls the page.
  items.forEach((el) => {
    let timer = 0;
    let g = null;
    let t0 = null;
    el.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        t0 = { x: t.clientX, y: t.clientY };
        timer = setTimeout(() => {
          g = grab(el, t0.x, t0.y);
          navigator.vibrate?.(8);
        }, 280);
      },
      { passive: true }
    );
    el.addEventListener(
      "touchmove",
      (e) => {
        const t = e.touches[0];
        if (g) {
          e.preventDefault();
          g.move(t.clientX, t.clientY);
        } else if (t0 && Math.hypot(t.clientX - t0.x, t.clientY - t0.y) > 10) clearTimeout(timer);
      },
      { passive: false }
    );
    const end = (e) => {
      clearTimeout(timer);
      if (g) {
        if (g.drop() && e.cancelable) e.preventDefault();
        g = null;
      }
    };
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  });

  // The business card turns over on a click (but not at the end of a drag). The listener sits on
  // the card itself: with pointer capture, a mouse click is delivered to the capturing element.
  const card = $(".card");
  card.addEventListener("click", () => {
    if (justDragged) return;
    card.classList.toggle("flipped");
  });

  function tidy() {
    items.forEach((el) => {
      st.set(el, { dx: 0, dy: 0 });
      setPos(el, 0, 0, 0);
      el.style.zIndex = "";
    });
    card.classList.remove("flipped");
    tidyBtn.hidden = true;
  }
  tidyBtn.addEventListener("click", tidy);
  // Objects you moved stay on the mat when the window changes size.
  addEventListener("resize", () =>
    items.forEach((el) => {
      const s = st.get(el);
      if (!s) return;
      const [dx, dy] = clamp(el, s.dx, s.dy);
      st.set(el, { dx, dy });
      setPos(el, dx, dy, 0);
    })
  );

  /* --------------------------------------------------------------- viewer */

  const viewer = $("#viewer");
  let vIndex = -1;
  let vList = [];
  let vLastFocus = null;

  function mediaHTML(p) {
    const out = [];
    const cover = src(p.cover);
    const media = (p.media || []).filter((m) => m && m.src);
    if (cover && !media.some((m) => m.src === p.cover)) out.push(isVideo(cover) ? `<video src="${esc(cover)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(cover)}" alt="${esc(p.alt || "")}">`);
    media.forEach((m) => {
      const u = src(m.src);
      if (m.type === "embed" || embedOf(m.src)) {
        const e = embedOf(m.src);
        if (e) out.push(`<iframe src="${esc(e)}" title="${esc(m.alt || p.title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`);
      } else if (m.type === "video" || isVideo(u)) out.push(`<video src="${esc(u)}" controls playsinline preload="metadata"${m.alt ? ` aria-label="${esc(m.alt)}"` : ""}></video>`);
      else out.push(`<img src="${esc(u)}" alt="${esc(m.alt || "")}" loading="lazy">`);
    });
    return out.length ? out.join("") : frameHTML(p, { big: true });
  }

  function infoHTML(p) {
    const rows = [
      ["Client", p.client],
      ["Year", p.year],
      ["Tools", (p.tools || []).join(", ")],
    ].filter(([, v]) => v);
    const link = safeUrl(p.link);
    return `<p class="cats">${esc((p.cats || []).map(filterLabel).join(", "))}</p>
<h2 id="viewer-title">${esc(p.title)}</h2>
${p.desc ? `<p>${md(p.desc)}</p>` : ""}
${rows.length ? `<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
${link ? `<p><a class="btn btn-line" href="${esc(link)}" target="_blank" rel="noopener">${I.out}<span>${esc(p.linkLabel || "See the project")}</span></a></p>` : ""}`;
  }

  function openViewer(id) {
    vList = visibleProjects();
    if (!vList.some((p) => p.id === id)) vList = projects;
    vIndex = vList.findIndex((p) => p.id === id);
    if (vIndex < 0) return;
    if (viewer.hidden) vLastFocus = document.activeElement;
    const p = vList[vIndex];
    $("#viewer-media").innerHTML = mediaHTML(p);
    $("#viewer-info").innerHTML = infoHTML(p);
    $("#viewer-media").scrollTop = 0;
    $("#viewer-info").scrollTop = 0;
    $(".viewer-nav").hidden = vList.length < 2;
    viewer.hidden = false;
    document.documentElement.style.overflow = "hidden";
    history.replaceState(null, "", "#project-" + p.id);
    $(".viewer-x").focus({ preventScroll: true });
  }
  function closeViewer() {
    if (viewer.hidden) return;
    viewer.hidden = true;
    $("#viewer-media").innerHTML = ""; // stops any video
    document.documentElement.style.overflow = "";
    history.replaceState(null, "", location.pathname + location.search);
    vLastFocus?.focus?.({ preventScroll: true });
  }
  const step = (d) => vList.length && openViewer(vList[(vIndex + d + vList.length) % vList.length].id);

  $("#gallery").addEventListener("click", (e) => {
    const b = e.target.closest("[data-open]");
    if (b) openViewer(b.dataset.open);
  });
  viewer.addEventListener("click", (e) => {
    if (e.target === viewer || e.target.closest("[data-close]")) closeViewer();
    const s = e.target.closest("[data-step]");
    if (s) step(+s.dataset.step);
  });
  viewer.addEventListener("keydown", (e) => {
    if (e.key === "Escape") (e.stopPropagation(), closeViewer());
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "Tab") {
      const f = $$("button, a[href], video, iframe", viewer).filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) (e.preventDefault(), f[f.length - 1].focus());
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) (e.preventDefault(), f[0].focus());
    }
  });
  const fromHash = () => {
    const m = location.hash.match(/^#project-(.+)$/);
    if (m) openViewer(decodeURIComponent(m[1]));
  };
  addEventListener("hashchange", fromHash);
  fromHash();

  /* ----------------------------------------------------------- quick menu */

  const palette = $("#palette");
  const pInput = $("#palette-input");
  const pList = $("#palette-list");
  let pItems = [];
  let sel = 0;
  let pLastFocus = null;

  const goTo = (hash) => {
    closePalette();
    const t = document.querySelector(hash);
    if (t) t.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  };
  const openUrl = (url) => {
    closePalette();
    window.open(url, "_blank", "noopener");
  };

  const commands = () => [
    ...navItems.filter((it) => it.target !== "custom").map((it) => ({ group: "Go to", title: it.label, icon: I.hash, run: () => goTo("#" + it.target) })),
    { group: "Go to", title: "Back to the desk", icon: I.hash, run: () => goTo("#home") },
    ...(shown("work") ? projects.map((p) => ({ group: "Work", title: p.title, hint: (p.cats || []).map(filterLabel).join(", "), icon: I.image, run: () => (closePalette(), openViewer(p.id)) })) : []),
    ...(cvOn ? [{ group: "Actions", title: E.title || "Download my CV", hint: "PDF, Word", icon: I.down, run: () => (closePalette(), window.CVExport.open()) }] : []),
    ...(S.email ? [
      { group: "Actions", title: "Email me", hint: S.email, icon: I.mail, run: () => (closePalette(), (location.href = "mailto:" + S.email)) },
      { group: "Actions", title: "Copy my email address", icon: I.copy, run: () => (closePalette(), copy(S.email, "Email address copied")) },
    ] : []),
    { group: "Actions", title: isDark() ? "Turn the lights on" : "Turn the lights off", hint: isDark() ? "Light mode" : "Dark mode", icon: isDark() ? I.sun : I.moon, run: () => (closePalette(), toggleTheme()) },
    { group: "Actions", title: "Tidy the desk", icon: I.tidy, run: () => (tidy(), goTo("#home")) },
    { group: "Actions", title: "Copy a link to this site", icon: I.link, run: () => (closePalette(), copy(location.origin + location.pathname, "Link copied")) },
    ...socials.map((s) => ({ group: "Links", title: s.handle || s.label, hint: s.label, icon: I.insta, run: () => openUrl(safeUrl(s.url)) })),
    { group: "Links", title: "Edit this site", hint: "admin", icon: I.pen, run: () => (closePalette(), (location.href = "admin.html")) },
  ];
  let CMDS = commands();

  const score = (q, text) => {
    const t = text.toLowerCase();
    if (!q) return 1;
    const i = t.indexOf(q);
    if (i > -1) return 100 - i;
    let k = 0;
    for (const ch of t) if (ch === q[k] && ++k === q.length) return 1;
    return 0;
  };
  function renderPalette() {
    const q = pInput.value.trim().toLowerCase();
    pItems = CMDS.map((c) => ({ c, s: Math.max(score(q, c.title), q && `${c.group} ${c.hint || ""}`.toLowerCase().includes(q) ? 0.5 : 0) }))
      .filter((x) => x.s > 0);
    if (q) pItems.sort((a, b) => b.s - a.s);
    pItems = pItems.map((x) => x.c);
    sel = Math.min(sel, Math.max(0, pItems.length - 1));
    if (!pItems.length) {
      pList.innerHTML = `<div class="palette-empty">Nothing matches “${esc(pInput.value)}”</div>`;
      pInput.removeAttribute("aria-activedescendant");
      return;
    }
    let html = "";
    let group = "";
    pItems.forEach((c, i) => {
      if (!q && c.group !== group) {
        group = c.group;
        html += `<div class="palette-group" role="presentation">${esc(group)}</div>`;
      }
      html += `<div class="palette-item" role="option" id="pi-${i}" data-i="${i}" aria-selected="${i === sel}">${c.icon}<span>${esc(c.title)}</span>${c.hint ? `<span class="hint">${esc(c.hint)}</span>` : ""}</div>`;
    });
    pList.innerHTML = html;
    pInput.setAttribute("aria-activedescendant", `pi-${sel}`);
  }
  function choose(i) {
    if (!pItems.length) return;
    sel = (i + pItems.length) % pItems.length;
    $$(".palette-item", pList).forEach((el) => el.setAttribute("aria-selected", String(+el.dataset.i === sel)));
    pInput.setAttribute("aria-activedescendant", `pi-${sel}`);
    $(`#pi-${sel}`)?.scrollIntoView({ block: "nearest" });
  }
  function openPalette() {
    if (!palette.hidden) return;
    pLastFocus = document.activeElement;
    CMDS = commands();
    palette.hidden = false;
    pInput.value = "";
    sel = 0;
    renderPalette();
    pInput.focus();
    document.documentElement.style.overflow = "hidden";
  }
  function closePalette() {
    if (palette.hidden) return;
    palette.hidden = true;
    document.documentElement.style.overflow = "";
    pLastFocus?.focus?.({ preventScroll: true });
  }
  pInput.addEventListener("input", () => ((sel = 0), renderPalette()));
  pInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") (e.preventDefault(), choose(sel + 1));
    else if (e.key === "ArrowUp") (e.preventDefault(), choose(sel - 1));
    else if (e.key === "Enter") (e.preventDefault(), pItems[sel]?.run());
    else if (e.key === "Tab") e.preventDefault();
  });
  pList.addEventListener("click", (e) => {
    const it = e.target.closest(".palette-item");
    if (it) pItems[+it.dataset.i]?.run();
  });
  pList.addEventListener("pointermove", (e) => {
    const it = e.target.closest(".palette-item");
    if (it && +it.dataset.i !== sel) choose(+it.dataset.i);
  });
  palette.addEventListener("click", (e) => e.target === palette && closePalette());
  $$("[data-open-palette]").forEach((b) => b.addEventListener("click", openPalette));
  document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      palette.hidden ? openPalette() : closePalette();
    } else if (e.key === "/" && !typing && palette.hidden && viewer.hidden && !$("#cvx:not([hidden])")) {
      e.preventDefault();
      openPalette();
    } else if (e.key === "Escape" && !palette.hidden) closePalette();
    else if (e.key === "Escape" && !viewer.hidden) closeViewer();
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) $$("kbd").forEach((k) => (k.textContent = k.textContent.replace("Ctrl K", "⌘ K")));

  /* ------------------------------------------------------------ CV panel */

  if (cvOn) window.CVExport.init({ C, src, toast, shown, filterLabel });
  else document.addEventListener("click", (e) => e.target.closest('a[href="#cv"]') && e.preventDefault());

  /* --------------------------------------------------------- edit button */

  let signedIn = false;
  try {
    signedIn = !!(localStorage.getItem("mo-admin-token") || sessionStorage.getItem("mo-admin-token"));
  } catch {}
  if (signedIn && window.top === window.self) {
    const a = document.createElement("a");
    a.className = "edit-fab";
    a.href = "admin.html";
    a.innerHTML = `${I.pen}<span>Edit site</span>`;
    a.title = "Open the editor (only you see this button)";
    document.body.appendChild(a);
  }
})();
