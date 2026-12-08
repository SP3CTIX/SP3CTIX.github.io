/* Portfolio editor. Edits content.json and publishes it by committing through the GitHub API.
   No server: the GitHub token is the login, and GitHub decides whether it may write.
   Adapted from HyperJAK.github.io's editor, reworked for a designer: artwork uploads (images are
   converted to WebP on this device first), project galleries with video and YouTube/Vimeo links,
   drop-to-create projects, and the designed CV PDF. */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const API = "https://api.github.com";
  const DRAFT_KEY = "mo-portfolio-draft"; // read by index.html?draft for the preview
  const MEDIA_KEY = "mo-preview-media"; // path -> blob: URL, so the preview shows fresh uploads
  const TOKEN_KEY = "mo-admin-token";
  const REPO_KEY = "mo-admin-repo";
  const BRANCH_KEY = "mo-admin-branch"; // only set when you type a branch yourself
  const DRAFT_BRANCH_KEY = "mo-portfolio-draft-branch"; // which branch the saved draft belongs to
  const MAX_MB = 25;

  const ICONS = [["poster", "Poster"], ["artboard", "Artboards"], ["camera", "Camera"], ["film", "Film"], ["wand", "Magic wand"], ["pen", "Pen tool"], ["type", "Type"], ["brand", "Badge"]];
  const RATIOS = [["3:4", "Portrait 3:4"], ["4:5", "Portrait 4:5"], ["2:3", "Portrait 2:3"], ["9:16", "Story 9:16"], ["1:1", "Square 1:1"], ["4:3", "Landscape 4:3"], ["3:2", "Landscape 3:2"], ["16:9", "Wide 16:9"]];
  const NAV_TARGETS = [["work", "Work"], ["services", "Services"], ["about", "About"], ["contact", "Contact"], ["custom", "Another link"]];
  const CV_SECTIONS = [["summary", "Summary"], ["experience", "Experience"], ["education", "Education"], ["projects", "Selected work"], ["skills", "Skills"], ["languages", "Languages"]];
  const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "application/pdf": "pdf" };

  let token = null;
  let repo = null; // "owner/name"
  let branch = "main";
  let defaultBranch = "main";
  let user = null;
  let doc = null; // the content being edited
  let baseStr = ""; // JSON of the last published version
  let sha = null; // blob sha of content.json, needed to update it
  let section = "work";
  const open = new Set(); // ids of expanded items
  const mediaMap = {}; // uploads made in this tab: path -> blob URL

  /* ------------------------------------------------------------- helpers */

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }

  const toast = (msg, bad) => {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.toggle("bad", !!bad);
    el.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove("show"), bad ? 7000 : 3400);
  };

  const slug = (s) =>
    String(s || "item")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "item";
  const uid = (s) => `${slug(s).slice(0, 32)}-${Math.random().toString(36).slice(2, 6)}`;
  const fullName = (r) =>
    String(r || "")
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
      .replace(/\.git$/i, "")
      .replace(/\/+$/, "")
      .split("/")
      .slice(0, 2)
      .join("/");

  const b64bytes = (bytes) => {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const b64enc = (str) => b64bytes(new TextEncoder().encode(str));
  const b64dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

  async function api(path, opts = {}) {
    const res = await fetch(API + path, {
      ...opts,
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
      cache: "no-store",
    });
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((body && body.message) || `GitHub answered ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return body;
  }

  const isVideo = (p) => /\.(mp4|webm|mov)(\?|$)/i.test(String(p || ""));
  const isEmbed = (p) => /(youtube\.com|youtu\.be|vimeo\.com)\//i.test(String(p || ""));
  const mediaUrl = (p) => {
    const s = String(p || "").trim();
    if (!s) return "";
    if (mediaMap[s]) return mediaMap[s];
    if (/^https?:\/\//i.test(s)) return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return "";
    return s;
  };

  /* ------------------------------------------------------------- sign in */

  async function boot() {
    try {
      sessionStorage.removeItem(MEDIA_KEY); // blob URLs from an earlier visit are gone
    } catch {}
    let pub = null;
    try {
      pub = await (await fetch("content.json?v=" + Date.now(), { cache: "no-store" })).json();
    } catch {}
    const guess = pub && pub.site ? `${pub.site.github}/${pub.site.repo}` : "";
    $("#repo-input").value = localStorage.getItem(REPO_KEY) || guess;
    $("#branch-input").value = localStorage.getItem(BRANCH_KEY) || "";
    const name = (pub && pub.site && pub.site.repo) || "";
    $("#token-link").href =
      "https://github.com/settings/personal-access-tokens/new?name=" + encodeURIComponent("Portfolio editor") + "&description=" + encodeURIComponent("Edits " + name) + "&expires_in=365&contents=write";

    const saved = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
    if (saved) {
      token = saved;
      repo = fullName($("#repo-input").value);
      try {
        await signIn();
        return;
      } catch (err) {
        forget();
        showLogin(err.message);
        return;
      }
    }
    showLogin();
  }

  function showLogin(msg) {
    $("#app").hidden = true;
    $("#login").hidden = false;
    const e = $("#login-error");
    e.hidden = !msg;
    e.textContent = msg || "";
    $("#token-input").focus();
  }

  function forget() {
    token = null;
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  }

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#login-btn");
    btn.disabled = true;
    btn.textContent = "Checking with GitHub…";
    token = $("#token-input").value.trim();
    repo = fullName($("#repo-input").value);
    try {
      await signIn();
      ($("#remember").checked ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
      localStorage.setItem(REPO_KEY, repo);
      const typed = $("#branch-input").value.trim();
      typed ? localStorage.setItem(BRANCH_KEY, typed) : localStorage.removeItem(BRANCH_KEY);
      $("#token-input").value = "";
    } catch (err) {
      token = null;
      showLogin(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Sign in";
    }
  });

  async function signIn() {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Repository should look like owner/name.");
    try {
      user = await api("/user");
    } catch (err) {
      throw new Error(err.status === 401 ? "GitHub didn't accept that token." : err.message);
    }
    let r;
    try {
      r = await api(`/repos/${repo}`);
    } catch (err) {
      throw new Error(err.status === 404 ? `Can't see ${repo}. Check the name and that the token has access to it.` : err.message);
    }
    if (!r.permissions || !r.permissions.push) throw new Error(`@${user.login} can't write to ${repo}.`);
    defaultBranch = r.default_branch;
    repo = r.full_name;
    const typed = $("#branch-input").value.trim();
    branch = typed || defaultBranch;
    await loadRemote(!typed);
    const allowed = [doc.site.github, ...(doc.site.editors || [])].filter(Boolean).map((x) => String(x).toLowerCase());
    if (allowed.length && !allowed.includes(user.login.toLowerCase()))
      throw new Error(`This editor accepts ${allowed.map((x) => "@" + x).join(" and ")}. You're signed in as @${user.login}.`);
    showEditor();
  }

  // This editor's content shape. An older site (like the first SP3CTIX draft, with profile/cv)
  // can't be edited here: its fields would silently show up empty.
  const isThisSite = (c) => !!c && typeof c === "object" && !!c.hero && !!c.work && Array.isArray(c.projects) && !c.profile && !c.cv;

  async function readContent(ref) {
    try {
      const f = await api(`/repos/${repo}/contents/content.json?ref=${encodeURIComponent(ref)}`);
      return { sha: f.sha, data: JSON.parse(b64dec(f.content)) };
    } catch (err) {
      if (err.status === 404) return null;
      throw err;
    }
  }

  // With no branch typed in, use the default branch if it has this site; otherwise look for the
  // branch that does (the redesign lives on its own branch until it's merged).
  async function loadRemote(autoPick) {
    let f = await readContent(branch);
    if (!isThisSite(f && f.data)) {
      if (!autoPick) {
        throw new Error(
          f ? `content.json on “${branch}” is from an older version of the site, so this editor can't read it. Clear the Branch field, or type the branch with the new site.`
            : `${repo} has no branch “${branch}”, or it has no content.json. Check the Branch field, or leave it empty.`
        );
      }
      let found = null;
      const list = await api(`/repos/${repo}/branches?per_page=100`).catch(() => []);
      for (const b of list.map((x) => x.name).filter((n) => n !== branch).slice(0, 20)) {
        const c = await readContent(b).catch(() => null);
        if (isThisSite(c && c.data)) {
          found = { name: b, c };
          break;
        }
      }
      if (!found) throw new Error(`No branch of ${repo} has a content.json this editor can read. Type the branch with the new site in “Branch”.`);
      branch = found.name;
      f = found.c;
    }
    sha = f.sha;
    const remote = migrate(f.data);
    baseStr = JSON.stringify(remote);
    doc = remote;
  }

  $("#signout-btn").addEventListener("click", () => {
    if (isDirty() && !confirm("Sign out? Your unpublished changes stay saved as a draft on this device.")) return;
    forget();
    location.reload();
  });

  /* -------------------------------------------------------------- editor */

  function showEditor() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#me-avatar").src = user.avatar_url;
    $("#me-avatar").title = "@" + user.login;
    const chip = $("#branch-chip");
    chip.textContent = "Branch: " + branch;
    chip.classList.toggle("warn", branch !== defaultBranch);
    chip.title = branch === defaultBranch ? "Publishing updates the live site." : `The live site is built from “${defaultBranch}”. Publishing here updates “${branch}” only, until it's merged.`;
    // A draft only counts if it was made on this branch and has this site's shape.
    let draftStr = null;
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      const sameBranch = (localStorage.getItem(DRAFT_BRANCH_KEY) || branch) === branch;
      draftStr = raw && sameBranch && isThisSite(raw) ? JSON.stringify(migrate(raw)) : null;
    } catch {}
    localStorage.setItem(DRAFT_BRANCH_KEY, branch);
    if (draftStr && draftStr !== baseStr) $("#draft-banner").hidden = false;
    else localStorage.setItem(DRAFT_KEY, baseStr);
    render();
    updateStatus();
    reloadPreview();
  }

  $("#restore-btn").addEventListener("click", () => {
    doc = migrate(JSON.parse(localStorage.getItem(DRAFT_KEY)));
    $("#draft-banner").hidden = true;
    render();
    changed();
  });
  $("#drop-draft-btn").addEventListener("click", () => {
    localStorage.setItem(DRAFT_KEY, baseStr);
    $("#draft-banner").hidden = true;
    reloadPreview();
  });

  const isDirty = () => doc && JSON.stringify(doc) !== baseStr;

  function updateStatus() {
    const dirty = isDirty();
    $("#status").textContent = dirty ? "Unpublished changes, saved on this device" : "All changes published";
    $("#status").classList.toggle("dirty", dirty);
    $("#publish-btn").disabled = !dirty;
    $("#discard-btn").disabled = !dirty;
  }

  let saveT, previewT;
  function changed() {
    updateStatus();
    clearTimeout(saveT);
    saveT = setTimeout(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(doc)), 200);
    clearTimeout(previewT);
    previewT = setTimeout(reloadPreview, 700);
    renderSide();
  }

  addEventListener("beforeunload", (e) => {
    if (isDirty()) {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(doc));
      e.preventDefault();
    }
  });

  $("#discard-btn").addEventListener("click", () => {
    if (!confirm("Throw away every change since the last publish? Files you uploaded stay in the repo.")) return;
    doc = JSON.parse(baseStr);
    localStorage.setItem(DRAFT_KEY, baseStr);
    render();
    changed();
  });

  $("#publish-btn").addEventListener("click", publish);
  async function publish() {
    const problems = validate();
    if (problems.length) return toast(problems[0], true);
    const btn = $("#publish-btn");
    btn.disabled = true;
    btn.textContent = "Publishing…";
    const body = JSON.stringify(doc, null, 2) + "\n";
    try {
      const res = await api(`/repos/${repo}/contents/content.json`, {
        method: "PUT",
        body: JSON.stringify({ message: "Update portfolio content", content: b64enc(body), sha, branch }),
      });
      sha = res.content.sha;
      baseStr = JSON.stringify(doc);
      localStorage.setItem(DRAFT_KEY, baseStr);
      toast(branch === defaultBranch ? "Published. The live site updates in about a minute." : `Published to “${branch}”. The live site shows “${defaultBranch}” until this branch is merged.`);
    } catch (err) {
      if (err.status === 409 || err.status === 422)
        toast("content.json changed on GitHub since you opened the editor. Your edits are kept as a draft: reload the page and restore them.", true);
      else toast("Couldn't publish: " + err.message, true);
    } finally {
      btn.textContent = "Publish";
      updateStatus();
    }
  }

  function validate() {
    const out = [];
    const ids = new Set();
    const all = [doc.projects, doc.services.items, doc.career.items, doc.tools.items, doc.languages, doc.site.socials, doc.hero.swatches, doc.nav.items].flat();
    for (const it of all) {
      if (!it) continue;
      if (!it.id || ids.has(it.id)) it.id = uid(it.title || it.name || it.role || it.label);
      ids.add(it.id);
    }
    doc.projects.forEach((p) => {
      if (!String(p.title || "").trim()) out.push("Every project needs a title.");
      p.media = (p.media || []).filter((m) => m && String(m.src || "").trim());
    });
    doc.hero.film = (doc.hero.film || []).filter(Boolean);
    return out;
  }

  /* -------------------------------------------------------------- preview */

  const frame = $("#preview-frame");
  function reloadPreview() {
    if ($("#layout").classList.contains("no-preview")) return;
    localStorage.setItem(DRAFT_KEY, JSON.stringify(doc));
    let y = 0;
    try {
      y = frame.contentWindow.scrollY;
    } catch {}
    frame.onload = () => {
      try {
        frame.contentWindow.scrollTo({ top: y, behavior: "instant" });
      } catch {}
      setTimeout(() => focusPreview({ smooth: false, onlyIfHidden: true, flash: false }), 80);
    };
    frame.src = "index.html?draft&t=" + Date.now();
  }

  let previewTarget = { section: "work", id: null };
  const SECTION_SEL = {
    site: "#home", nav: "#bar", hero: "#home", work: "#work", services: "#services", about: "#about",
    career: "#career", tools: "#tools-wrap", contact: "#contact", export: "#bar",
  };
  function targetPreview(sectionId, itemId) {
    previewTarget = { section: sectionId, id: itemId || null };
    focusPreview({ smooth: true, flash: !!itemId });
  }
  function focusPreview({ smooth = true, onlyIfHidden = false, flash = true, tries = 8 } = {}) {
    if ($("#layout").classList.contains("no-preview")) return;
    let d;
    try {
      d = frame.contentDocument;
    } catch {
      return;
    }
    const sel = previewTarget.id ? `[data-id="${CSS.escape(previewTarget.id)}"]` : SECTION_SEL[previewTarget.section] || "#home";
    let el = d && d.querySelector(sel);
    if (el && previewTarget.id && el.closest("[hidden]")) el = null;
    if (!el && previewTarget.id) el = d && d.querySelector(SECTION_SEL[previewTarget.section] || "#home");
    if (!el) {
      if (tries > 0) setTimeout(() => focusPreview({ smooth, onlyIfHidden, flash, tries: tries - 1 }), 120);
      return;
    }
    const win = frame.contentWindow;
    const r = el.getBoundingClientRect();
    if (onlyIfHidden && r.top >= 0 && r.bottom <= win.innerHeight) return;
    if (onlyIfHidden && r.top < win.innerHeight && r.bottom > 0 && r.height > win.innerHeight * 0.6) return;
    const top = previewTarget.id ? win.scrollY + r.top - Math.max(80, (win.innerHeight - Math.min(r.height, win.innerHeight)) / 2) : win.scrollY + r.top - 70;
    win.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "instant" });
    if (flash && previewTarget.id)
      setTimeout(() => el.animate?.([{ boxShadow: "0 0 0 4px rgba(242,106,27,.95)" }, { boxShadow: "0 0 0 4px rgba(242,106,27,0)" }], { duration: 1600, easing: "ease-out" }), smooth ? 450 : 0);
  }

  // Drag the preview's left edge to resize it. Double-click the handle to reset.
  const PW_KEY = "mo-admin-preview-width";
  const layoutEl = $("#layout");
  const split = h("div", { class: "split", role: "separator", "aria-orientation": "vertical", "aria-label": "Resize preview", tabindex: "0", title: "Drag to resize. Double-click to reset." });
  $("#preview").prepend(split);
  const clampPw = (w) => {
    const total = layoutEl.getBoundingClientRect().width;
    return Math.round(Math.min(Math.max(w, 320), Math.max(320, total - 220 - 360)));
  };
  const setPw = (w, save) => {
    if (w == null) {
      layoutEl.style.removeProperty("--pw");
      localStorage.removeItem(PW_KEY);
      return;
    }
    const v = clampPw(w);
    layoutEl.style.setProperty("--pw", v + "px");
    if (save) localStorage.setItem(PW_KEY, String(v));
  };
  const savedPw = parseInt(localStorage.getItem(PW_KEY), 10);
  if (savedPw) setPw(savedPw);
  split.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    split.setPointerCapture(e.pointerId);
    layoutEl.classList.add("resizing");
    const right = layoutEl.getBoundingClientRect().right;
    const move = (ev) => setPw(right - ev.clientX);
    const up = () => {
      layoutEl.classList.remove("resizing");
      split.removeEventListener("pointermove", move);
      split.removeEventListener("pointerup", up);
      const v = parseInt(layoutEl.style.getPropertyValue("--pw"), 10);
      if (v) localStorage.setItem(PW_KEY, String(v));
    };
    split.addEventListener("pointermove", move);
    split.addEventListener("pointerup", up);
  });
  split.addEventListener("dblclick", () => setPw(null));
  split.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 80 : 24;
    const cur = $("#preview").getBoundingClientRect().width;
    if (e.key === "ArrowLeft") (e.preventDefault(), setPw(cur + step, true));
    else if (e.key === "ArrowRight") (e.preventDefault(), setPw(cur - step, true));
  });

  $$("[data-device]").forEach((b) =>
    b.addEventListener("click", () => {
      $$("[data-device]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      const d = b.dataset.device;
      $("#layout").classList.toggle("no-preview", d === "off");
      $("#preview").classList.toggle("mobile", d === "mobile");
      if (d !== "off") reloadPreview();
    })
  );

  /* ------------------------------------------------------- field builders */

  function wrap(label, control, hint) {
    return h("label", { class: "field" }, h("span", {}, label), control, hint ? h("small", { html: hint }) : null);
  }

  function text(obj, key, label, o = {}) {
    const input = o.multiline ? h("textarea", { rows: o.rows || 3 }) : h("input", { type: o.type || "text" });
    input.value = obj[key] ?? "";
    if (o.placeholder) input.placeholder = o.placeholder;
    input.spellcheck = !o.code;
    input.addEventListener("input", () => {
      obj[key] = input.value;
      o.onInput && o.onInput(input.value);
      changed();
    });
    const el = wrap(label, input, o.hint);
    if (o.max) {
      const n = h("small", { class: "count" });
      const upd = () => {
        n.textContent = `${input.value.length} / ${o.max}`;
        n.classList.toggle("over", input.value.length > o.max);
      };
      input.addEventListener("input", upd);
      upd();
      el.append(n);
    }
    return el;
  }

  function check(obj, key, label, o = {}) {
    const input = h("input", { type: "checkbox" });
    input.checked = obj[key] == null && o.def != null ? o.def : !!obj[key];
    input.addEventListener("change", () => {
      obj[key] = input.checked;
      o.onChange && o.onChange(input.checked);
      changed();
      if (o.rerender) render();
    });
    return h("label", { class: "check" }, input, h("span", {}, label));
  }

  function select(obj, key, label, options, o = {}) {
    const sel = h("select", {});
    options.forEach(([v, l]) => sel.append(h("option", { value: v }, l)));
    sel.value = obj[key] ?? options[0][0];
    sel.addEventListener("change", () => {
      obj[key] = sel.value;
      o.onChange && o.onChange(sel.value);
      changed();
      if (o.rerender) render();
    });
    return wrap(label, sel, o.hint);
  }

  function multi(obj, key, label, options, o = {}) {
    const box = h("div", { class: "pills" });
    obj[key] = obj[key] || [];
    options.forEach(([v, l]) => {
      const b = h("button", { type: "button", class: "pill", "aria-pressed": String(obj[key].includes(v)) }, l);
      b.addEventListener("click", () => {
        const on = obj[key].includes(v);
        obj[key] = on ? obj[key].filter((x) => x !== v) : [...obj[key], v];
        b.setAttribute("aria-pressed", String(!on));
        o.onChange && o.onChange();
        changed();
      });
      box.append(b);
    });
    if (!options.length && o.empty) box.append(h("small", { class: "muted" }, o.empty));
    return h("div", { class: "field" }, h("span", {}, label), box, o.hint ? h("small", { html: o.hint }) : null);
  }

  function color(obj, key, label) {
    const pick = h("input", { type: "color" });
    const hex = h("input", { type: "text", spellcheck: "false", placeholder: "#F26A1B" });
    const valid = (v) => /^#[0-9a-f]{6}$/i.test(v);
    pick.value = valid(obj[key]) ? obj[key] : "#1d2321";
    hex.value = obj[key] || "";
    pick.addEventListener("input", () => {
      obj[key] = pick.value.toUpperCase();
      hex.value = obj[key];
      changed();
    });
    hex.addEventListener("input", () => {
      obj[key] = hex.value.trim();
      if (valid(obj[key])) pick.value = obj[key];
      changed();
    });
    return h("div", { class: "field" }, h("span", {}, label), h("div", { class: "color-row" }, pick, hex));
  }

  // Editable list of short strings: chips you can add, remove and drag into order.
  function chips(obj, key, label, o = {}) {
    obj[key] = obj[key] || [];
    const arr = obj[key];
    const box = h("div", { class: "chips-edit" });
    const input = h("input", { type: "text", placeholder: o.placeholder || "Type and press Enter" });
    let dragI = null;
    const draw = () => {
      box.innerHTML = "";
      arr.forEach((v, i) => {
        const c = h("span", { class: "chip", draggable: "true", title: "Drag to reorder" }, v, h("button", { type: "button", "aria-label": `Remove ${v}`, onclick: () => (arr.splice(i, 1), draw(), changed()) }, "×"));
        c.addEventListener("dragstart", (e) => {
          dragI = i;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", v);
        });
        c.addEventListener("dragover", (e) => dragI != null && e.preventDefault());
        c.addEventListener("drop", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (dragI == null || dragI === i) return;
          const [m] = arr.splice(dragI, 1);
          arr.splice(i, 0, m);
          dragI = null;
          draw();
          changed();
        });
        c.addEventListener("dragend", () => (dragI = null));
        box.append(c);
      });
      box.append(input);
    };
    const add = (keepFocus = true) => {
      const parts = input.value.split(",").map((s) => s.trim()).filter(Boolean);
      if (!parts.length) return;
      arr.push(...parts);
      input.value = "";
      draw();
      changed();
      if (keepFocus) input.focus(); // not after a blur: that would trap Tab in the field
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") (e.preventDefault(), add());
      else if (e.key === "Backspace" && !input.value && arr.length) (arr.pop(), draw(), changed(), input.focus());
    });
    input.addEventListener("blur", () => add(false));
    draw();
    return h("div", { class: "field" }, h("span", {}, label), box, o.hint ? h("small", { html: o.hint }) : null);
  }

  // A list of longer strings (paragraphs), each its own textarea.
  function paragraphs(obj, key, label, o = {}) {
    obj[key] = obj[key] || [];
    const arr = obj[key];
    const box = h("div", { class: "paras" });
    const draw = () => {
      box.innerHTML = "";
      arr.forEach((v, i) => {
        const ta = h("textarea", { rows: o.rows || 3 });
        ta.value = v;
        ta.addEventListener("input", () => {
          arr[i] = ta.value;
          changed();
        });
        box.append(
          h("div", { class: "para" }, ta,
            h("div", { class: "para-tools" },
              h("button", { type: "button", title: "Move up", disabled: i === 0, onclick: () => (arr.splice(i - 1, 0, arr.splice(i, 1)[0]), draw(), changed()) }, "↑"),
              h("button", { type: "button", title: "Move down", disabled: i === arr.length - 1, onclick: () => (arr.splice(i + 1, 0, arr.splice(i, 1)[0]), draw(), changed()) }, "↓"),
              h("button", { type: "button", title: "Remove", class: "danger", onclick: () => (arr.splice(i, 1), draw(), changed()) }, "×")
            )
          )
        );
      });
      box.append(h("button", { type: "button", class: "add small", onclick: () => (arr.push(""), draw(), changed(), $$("textarea", box).pop().focus()) }, "+ " + (o.add || "Add")));
    };
    draw();
    return h("div", { class: "field" }, h("span", {}, label), box, o.hint ? h("small", { html: o.hint }) : null);
  }

  const MD_HINT = "Formatting: <code>**bold**</code>, <code>*highlight*</code>, <code>[text](https://…)</code>";

  /* --------------------------------------------------------------- uploads */

  // Big photos are scaled down and saved as WebP on this device before upload.
  async function optimizeImage(file, maxSide = 2400, quality = 0.86) {
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * scale);
      const hh = Math.round(bmp.height * scale);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = hh;
      c.getContext("2d").drawImage(bmp, 0, 0, w, hh);
      const blob = await new Promise((r) => c.toBlob(r, "image/webp", quality));
      return blob && blob.type === "image/webp" ? { blob, w, h: hh } : { blob: null, w: bmp.width, h: bmp.height };
    } catch {
      return { blob: null, w: 0, h: 0 };
    }
  }
  const videoSize = (url) =>
    new Promise((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.onloadedmetadata = () => resolve({ w: v.videoWidth, h: v.videoHeight });
      v.onerror = () => resolve({ w: 0, h: 0 });
      v.src = url;
    });

  // Commits the file to the repo right away and returns its path. The preview shows the local copy
  // until GitHub Pages has deployed it.
  async function uploadFile(file, { folder = "assets/uploads", optimize = true, kinds = ["image", "video"] } = {}) {
    let ext = TYPES[file.type] || "";
    const kind = file.type.split("/")[0] === "application" ? "pdf" : file.type.split("/")[0];
    if (!ext || !kinds.includes(kind)) throw new Error(`“${file.name}” isn't a file this field takes (${kinds.join(", ")}).`);
    let blob = file;
    let w = 0;
    let hh = 0;
    if (kind === "image" && file.type !== "image/gif") {
      const o = await optimizeImage(file, optimize ? 2400 : 100000);
      w = o.w;
      hh = o.h;
      if (optimize && o.blob && o.blob.size < file.size) {
        blob = o.blob;
        ext = "webp";
      }
    }
    if (blob.size > MAX_MB * 1048576)
      throw new Error(`“${file.name}” is ${(blob.size / 1048576).toFixed(1)} MB. Keep uploads under ${MAX_MB} MB${kind === "video" ? ", or put the video on YouTube or Vimeo and paste its link" : ""}.`);
    const base = slug(file.name.replace(/\.[^.]+$/, "")).slice(0, 48) || kind;
    const path = `${folder}/${base}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await api(`/repos/${repo}/contents/${path}`, {
      method: "PUT",
      body: JSON.stringify({ message: `Upload ${path.split("/").pop()}`, content: b64bytes(bytes), branch }),
    });
    const url = URL.createObjectURL(blob);
    mediaMap[path] = url;
    try {
      sessionStorage.setItem(MEDIA_KEY, JSON.stringify(mediaMap));
    } catch {}
    if (kind === "video") ({ w, h: hh } = await videoSize(url));
    return { path, url, w, h: hh, kind };
  }

  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  // "1080 × 1350" -> "4:5". Sizes close to a common ratio snap to it.
  function ratioOf(w, hh) {
    if (!w || !hh) return "";
    const r = w / hh;
    const near = RATIOS.find(([k]) => {
      const [a, b] = k.split(":").map(Number);
      return Math.abs(a / b - r) / r < 0.015;
    });
    if (near) return near[0];
    const g = gcd(w, hh);
    return w / g <= 50 ? `${w / g}:${hh / g}` : r.toFixed(3);
  }

  function thumbOf(path, small) {
    const t = h("div", { class: "thumb" + (path ? " has" : "") });
    const u = mediaUrl(path);
    if (!path) return t;
    if (isEmbed(path)) t.append(h("span", { class: "kind" }, /vimeo/i.test(path) ? "Vimeo" : "YouTube"));
    else if (/\.pdf(\?|$)/i.test(path)) t.append(h("span", { class: "kind" }, "PDF"));
    else if (isVideo(path)) t.append(h("video", { src: u, muted: true, preload: "metadata" }), h("span", { class: "kind" }, "Video"));
    else if (u) t.append(h("img", { src: u, alt: "", loading: "lazy" }));
    if (small) t.classList.add("small");
    return t;
  }

  // A path or URL with an Upload button, a thumbnail and drop-a-file-here.
  function mediaField(obj, key, label, o = {}) {
    const kinds = o.kinds || ["image"];
    const accept = o.accept || kinds.map((k) => ({ image: "image/jpeg,image/png,image/webp,image/gif,image/avif", video: "video/mp4,video/webm,video/quicktime", pdf: "application/pdf" })[k]).join(",");
    const input = h("input", { type: "text", placeholder: o.placeholder || "Upload a file, or paste a path or https:// link", spellcheck: "false" });
    input.value = obj[key] || "";
    const picker = h("input", { type: "file", accept, hidden: true });
    const note = h("span", { class: "note" });
    const prog = h("div", { class: "progress", hidden: true }, h("i"));
    const thumbBox = h("div", {});
    const clear = h("button", { type: "button", class: "btn line small", onclick: () => set("") }, "Remove");
    const draw = () => {
      thumbBox.replaceChildren(thumbOf(obj[key]));
      clear.hidden = !obj[key];
    };
    const set = (v, meta) => {
      obj[key] = v;
      input.value = v;
      draw();
      o.onSet && o.onSet(v, meta);
      changed();
    };
    input.addEventListener("input", () => {
      obj[key] = input.value.trim();
      draw();
      o.onSet && o.onSet(obj[key]);
      changed();
    });
    const upload = async (file) => {
      prog.hidden = false;
      note.textContent = "Uploading…";
      try {
        const r = await uploadFile(file, { folder: o.folder, optimize: o.optimize !== false, kinds });
        set(r.path, r);
        note.textContent = "Uploaded. Publish to put it on the live site.";
      } catch (err) {
        note.textContent = "";
        toast(err.message, true);
      } finally {
        prog.hidden = true;
      }
    };
    picker.addEventListener("change", () => picker.files[0] && upload(picker.files[0]));
    const box = h("div", { class: "media drop-target" }, thumbBox,
      h("div", { class: "media-side" }, input, h("div", { class: "media-actions" }, h("button", { type: "button", class: "btn dark small", onclick: () => picker.click() }, "Upload…"), clear, note), prog, picker)
    );
    box.addEventListener("dragover", (e) => {
      if (![...e.dataTransfer.types].includes("Files")) return;
      e.preventDefault();
      box.classList.add("over");
    });
    box.addEventListener("dragleave", () => box.classList.remove("over"));
    box.addEventListener("drop", (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      box.classList.remove("over");
      upload(e.dataTransfer.files[0]);
    });
    draw();
    return h("div", { class: "field" }, h("span", {}, label), box, o.hint ? h("small", { html: o.hint }) : null);
  }

  /* ------------------------------------------------- sortable item lists */

  let drag = null; // { arr, index, group }

  function itemList(cfg) {
    // cfg: { arr, group, title(it), meta(it), thumb(it), tag(it), body(it, refresh), make(), addLabel }
    const list = h("div", { class: "items", "data-group": cfg.group });
    cfg.arr.forEach((it, i) => list.append(itemCard(cfg, it, i)));
    if (!cfg.arr.length) list.append(h("p", { class: "empty" }, cfg.empty || "Nothing here yet."));
    list.addEventListener("dragover", (e) => {
      if (!drag || drag.group !== cfg.group) return;
      e.preventDefault();
      list.classList.add("drop-end");
    });
    list.addEventListener("dragleave", (e) => !list.contains(e.relatedTarget) && list.classList.remove("drop-end"));
    list.addEventListener("drop", (e) => {
      list.classList.remove("drop-end");
      if (!drag || drag.group !== cfg.group) return;
      e.preventDefault();
      moveItem(drag.arr, drag.index, cfg.arr, cfg.arr.length);
    });
    const add = !cfg.make
      ? null
      : h("button", {
          type: "button",
          class: "add",
          onclick: () => {
            const it = cfg.make();
            cfg.addFirst ? cfg.arr.unshift(it) : cfg.arr.push(it);
            open.add(it.id);
            changed();
            render();
            requestAnimationFrame(() => $(`.item[data-id="${CSS.escape(it.id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
          },
        }, "+ " + cfg.addLabel);
    return h("div", { class: "item-list" }, cfg.addFirst ? add : null, list, cfg.addFirst ? null : add);
  }

  function itemCard(cfg, it, i) {
    if (!it.id) it.id = uid(cfg.title(it));
    const isOpen = open.has(it.id);
    const titleEl = h("b", {}, cfg.title(it) || "Untitled");
    const metaEl = h("span", { class: "meta" }, cfg.meta ? cfg.meta(it) : "");
    const tagEl = h("span", { class: "tag" });
    const thumbEl = cfg.thumb ? h("img", { class: "item-thumb", alt: "" }) : null;
    const refresh = () => {
      titleEl.textContent = cfg.title(it) || "Untitled";
      metaEl.textContent = cfg.meta ? cfg.meta(it) : "";
      const tag = cfg.tag ? cfg.tag(it) : "";
      tagEl.textContent = tag;
      tagEl.hidden = !tag;
      if (thumbEl) {
        const p = cfg.thumb(it);
        const u = p && !isVideo(p) && !isEmbed(p) ? mediaUrl(p) : "";
        thumbEl.hidden = !u;
        if (u) thumbEl.src = u;
      }
    };
    refresh();
    const handle = h("span", { class: "handle", title: "Drag to move", "aria-hidden": "true" }, "⋮⋮");
    const arr = cfg.arr;
    const card = h("div", { class: "item" + (isOpen ? " open" : ""), "data-id": it.id },
      h("div", { class: "item-head" },
        handle,
        thumbEl,
        h("button", { type: "button", class: "item-title", "aria-expanded": String(isOpen), onclick: () => {
          const opening = !open.has(it.id);
          opening ? open.add(it.id) : open.delete(it.id);
          render();
          if (opening) targetPreview(section, it.id);
        } }, titleEl, metaEl),
        tagEl,
        h("button", { type: "button", class: "tool", title: "Move up", disabled: i === 0, onclick: () => moveItem(arr, i, arr, i - 1) }, "↑"),
        h("button", { type: "button", class: "tool", title: "Move down", disabled: i === arr.length - 1, onclick: () => moveItem(arr, i, arr, i + 2) }, "↓"),
        h("button", { type: "button", class: "tool danger", title: "Delete", onclick: () => {
          if (!confirm(`Delete “${cfg.title(it) || "this item"}”?`)) return;
          arr.splice(i, 1);
          changed();
          render();
        } }, "×")
      ),
      isOpen ? h("div", { class: "item-body" }, cfg.body(it, refresh)) : null
    );
    // Drag only from the handle, so text in inputs can still be selected.
    handle.addEventListener("mousedown", () => (card.draggable = true));
    card.addEventListener("dragstart", (e) => {
      if (!card.draggable) return e.preventDefault();
      drag = { arr, index: i, group: cfg.group };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", it.id);
      requestAnimationFrame(() => card.classList.add("dragging"));
    });
    card.addEventListener("dragend", () => {
      card.draggable = false;
      card.classList.remove("dragging");
      drag = null;
      $$(".drop-before, .drop-after, .drop-end").forEach((el) => el.classList.remove("drop-before", "drop-after", "drop-end"));
    });
    card.addEventListener("dragover", (e) => {
      if (!drag || drag.group !== cfg.group) return;
      e.preventDefault();
      e.stopPropagation();
      const r = card.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      card.classList.toggle("drop-after", after);
      card.classList.toggle("drop-before", !after);
    });
    card.addEventListener("dragleave", () => card.classList.remove("drop-before", "drop-after"));
    card.addEventListener("drop", (e) => {
      if (!drag || drag.group !== cfg.group) return;
      e.preventDefault();
      e.stopPropagation();
      const after = card.classList.contains("drop-after");
      card.classList.remove("drop-before", "drop-after");
      moveItem(drag.arr, drag.index, arr, i + (after ? 1 : 0));
    });
    return card;
  }

  function moveItem(fromArr, fromI, toArr, toI) {
    if (toI < 0) return;
    if (fromArr === toArr && (toI === fromI || toI === fromI + 1)) return;
    const [it] = fromArr.splice(fromI, 1);
    if (fromArr === toArr && fromI < toI) toI--;
    toArr.splice(Math.min(toI, toArr.length), 0, it);
    changed();
    render();
  }

  /* ---------------------------------------------------------- sections */

  const SECTIONS = [
    { id: "work", label: "Work", items: () => doc.projects.map((p) => [p.id, p.title]) },
    { id: "hero", label: "The desk (top)" },
    { id: "services", label: "Services", items: () => doc.services.items.map((s) => [s.id, s.title]) },
    { id: "about", label: "About" },
    { id: "career", label: "Experience", items: () => doc.career.items.map((x) => [x.id, x.role]) },
    { id: "tools", label: "Tools", items: () => doc.tools.items.map((x) => [x.id, x.name]) },
    { id: "contact", label: "Contact" },
    { id: "export", label: "CV download" },
    { id: "site", label: "Site and links", items: () => doc.site.socials.map((s) => [s.id, s.handle || s.label]) },
    { id: "nav", label: "Top bar" },
  ];

  // Fill in anything older content files don't have, so every field has a home in the editor.
  function migrate(d) {
    d.site = Object.assign({ name: "", brand: "", github: "", editors: [], repo: "", email: "", location: "", description: "", socials: [], credit: "" }, d.site);
    d.nav = d.nav && Array.isArray(d.nav.items) ? d.nav : { items: [["work", "Work"], ["services", "Services"], ["about", "About"], ["contact", "Contact"]].map(([t, l]) => ({ id: "nav-" + t, label: l, target: t })) };
    d.hero = Object.assign({ first: "", last: "", role: "", line: "", since: "", sticky: "", showSticky: true, polaroid: "", polaroidAlt: "", polaroidCaption: "", hint: "", swatches: [], film: [] }, d.hero);
    d.work = Object.assign({ show: true, file: "selected-work.ai", title: "Selected work", intro: "", filters: [] }, d.work);
    d.projects = (d.projects || []).map((p) => Object.assign({ title: "", cats: [], year: "", client: "", tools: [], ratio: "4:5", cover: "", alt: "", desc: "", media: [], link: "", linkLabel: "", placeholder: false }, p));
    d.services = Object.assign({ show: true, file: "what-i-make.indd", title: "What I make", intro: "", items: [] }, d.services);
    d.about = Object.assign({ show: true, file: "about-me.psd", title: "", paragraphs: [], photo: "", photoAlt: "", careerTitle: "Experience and education", toolsTitle: "Tools I use", languagesTitle: "Languages" }, d.about);
    d.career = Object.assign({ items: [] }, d.career);
    d.tools = Object.assign({ show: true, items: [] }, d.tools);
    d.languages = d.languages || [];
    d.contact = Object.assign({ show: true, file: "contact.pdf", title: "", lede: "", postmark: "" }, d.contact);
    d.export = Object.assign(
      { show: true, label: "CV", title: "Download my CV", intro: "", original: "", originalLabel: "My designed CV", headline: "", location: "", phone: "", website: "", summary: "", fileName: "", style: "pro", page: "a4", sections: ["summary", "experience", "education", "skills", "languages"], projects: [] },
      d.export
    );
    // Every list item needs an id: the editor and the preview find items by it.
    const seen = new Set();
    [d.projects, d.services.items, d.career.items, d.tools.items, d.languages, d.site.socials, d.hero.swatches, d.nav.items].forEach((arr) =>
      (arr || []).forEach((it) => {
        if (!it || typeof it !== "object") return;
        if (!it.id || seen.has(it.id)) it.id = uid(it.title || it.name || it.role || it.label || it.handle);
        seen.add(it.id);
      })
    );
    return d;
  }

  function renderSide() {
    const side = $("#side");
    side.innerHTML = "";
    SECTIONS.forEach((s) => {
      side.append(h("button", { type: "button", class: "side-sec" + (section === s.id ? " active" : ""), onclick: () => go(s.id) }, s.label));
      if (s.items && section === s.id) {
        const ul = h("div", { class: "side-items" });
        s.items().forEach(([id, label]) => ul.append(h("button", { type: "button", class: "side-item" + (open.has(id) ? " active" : ""), onclick: () => go(s.id, id) }, label || "Untitled")));
        side.append(ul);
      }
    });
    side.append(
      h("div", { class: "side-foot" },
        h("a", { href: `https://github.com/${repo}/commits/${branch}`, target: "_blank", rel: "noopener" }, "History of published edits ↗"),
        h("a", { href: "./", target: "_blank", rel: "noopener" }, "Open the live site ↗")
      )
    );
  }

  $("#editor").addEventListener("click", (e) => {
    const a = e.target.closest("[data-go]");
    if (!a) return;
    e.preventDefault();
    go(a.dataset.go);
  });

  function go(id, itemId) {
    section = id;
    if (itemId) open.add(itemId);
    render();
    const target = itemId ? $(`.item[data-id="${CSS.escape(itemId)}"]`) : $("#editor h2");
    target?.scrollIntoView({ block: itemId ? "center" : "start", behavior: "smooth" });
    targetPreview(id, itemId);
  }

  function render() {
    renderSide();
    const ed = $("#editor");
    const y = ed.scrollTop;
    ed.innerHTML = "";
    const R = { site: sSite, nav: sNav, hero: sHero, work: sWork, services: sServices, about: sAbout, career: sCareer, tools: sTools, contact: sContact, export: sExport }[section];
    ed.append(...[R()].flat(Infinity).filter(Boolean));
    ed.scrollTop = y;
  }

  const head = (title, sub) => [h("h2", {}, title), sub ? h("p", { class: "muted lead", html: sub }) : null];
  const group = (title, ...kids) => h("fieldset", { class: "group" }, h("legend", {}, title), ...kids);
  const row = (...kids) => h("div", { class: "row" }, ...kids);
  const showToggle = (obj, what) => check(obj, "show", `Show ${what} on the site`, { def: true });

  /* ----------------------------------------------------------------- work */

  const filterOptions = () => doc.work.filters.map((f) => [f.id, f.label || f.id]);
  const catLabels = (p) => (p.cats || []).map((c) => (doc.work.filters.find((f) => f.id === c) || {}).label || c).join(", ");

  function newProject(title, extra = {}) {
    return Object.assign({ id: uid(title || "project"), title: title || "New project", cats: [], year: String(new Date().getFullYear()), client: "", tools: [], ratio: "4:5", cover: "", alt: "", desc: "", media: [], link: "", linkLabel: "", placeholder: false }, extra);
  }

  // Drop artwork here and each file becomes a project with that cover.
  function quickAdd() {
    const picker = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm", multiple: true, hidden: true });
    const note = h("small", {}, "Each file becomes a new project at the top of the list, with its proportions set from the file. Big photos are converted to WebP first.");
    const prog = h("div", { class: "progress", hidden: true }, h("i"));
    const run = async (files) => {
      files = [...files];
      if (!files.length) return;
      prog.hidden = false;
      let done = 0;
      for (const f of files) {
        note.textContent = `Uploading ${done + 1} of ${files.length}: ${f.name}`;
        try {
          const r = await uploadFile(f, { kinds: ["image", "video"] });
          const title = f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());
          const p = newProject(title, { cover: r.path, ratio: ratioOf(r.w, r.h) || "4:5" });
          doc.projects.unshift(p);
          open.add(p.id);
          done++;
        } catch (err) {
          toast(err.message, true);
        }
      }
      prog.hidden = true;
      note.textContent = done ? `Added ${done} project${done > 1 ? "s" : ""}. Give ${done > 1 ? "them titles" : "it a title"} and a type below, then publish.` : "Nothing was added.";
      changed();
      render();
    };
    picker.addEventListener("change", () => run(picker.files));
    const zone = h("div", { class: "group drop-target", style: "text-align:center;justify-items:center;padding:26px" },
      h("b", {}, "Add new work"),
      h("span", { class: "muted small" }, "Drop images or videos here, or"),
      h("button", { type: "button", class: "btn dark small", onclick: () => picker.click() }, "Choose files…"),
      note, prog, picker
    );
    zone.addEventListener("dragover", (e) => {
      if (![...e.dataTransfer.types].includes("Files")) return;
      e.preventDefault();
      zone.classList.add("over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("over"));
    zone.addEventListener("drop", (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      zone.classList.remove("over");
      run(e.dataTransfer.files);
    });
    return zone;
  }

  function galleryEditor(p, refreshAll) {
    p.media = p.media || [];
    const box = h("div", { class: "gallery-edit" });
    const picker = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime", multiple: true, hidden: true });
    const prog = h("div", { class: "progress", hidden: true }, h("i"));
    const draw = () => {
      box.innerHTML = "";
      p.media.forEach((m, i) => {
        const srcIn = h("input", { type: "text", value: m.src || "", placeholder: "Path, or a YouTube / Vimeo / https link", spellcheck: "false" });
        const altIn = h("input", { type: "text", value: m.alt || "", placeholder: "Describe it for people who can't see it" });
        const t = h("div", {}, thumbOf(m.src));
        srcIn.addEventListener("input", () => {
          m.src = srcIn.value.trim();
          m.type = isEmbed(m.src) ? "embed" : isVideo(m.src) ? "video" : "image";
          t.replaceChildren(thumbOf(m.src));
          changed();
        });
        altIn.addEventListener("input", () => ((m.alt = altIn.value), changed()));
        box.append(
          h("div", { class: "gallery-row" }, t, h("div", { class: "fields" }, srcIn, altIn),
            h("div", { class: "tools" },
              h("button", { type: "button", class: "tool", title: "Move up", disabled: i === 0, onclick: () => (p.media.splice(i - 1, 0, p.media.splice(i, 1)[0]), draw(), changed()) }, "↑"),
              h("button", { type: "button", class: "tool", title: "Move down", disabled: i === p.media.length - 1, onclick: () => (p.media.splice(i + 1, 0, p.media.splice(i, 1)[0]), draw(), changed()) }, "↓"),
              h("button", { type: "button", class: "tool danger", title: "Remove", onclick: () => (p.media.splice(i, 1), draw(), changed()) }, "×")
            )
          )
        );
      });
      box.append(
        h("div", { class: "media-actions" },
          h("button", { type: "button", class: "btn dark small", onclick: () => picker.click() }, "Upload images or videos…"),
          h("button", { type: "button", class: "add small", onclick: () => (p.media.push({ type: "embed", src: "", alt: "" }), draw(), changed(), $$("input", box).slice(-2)[0]?.focus()) }, "+ Add a YouTube or Vimeo link")
        ),
        prog
      );
    };
    picker.addEventListener("change", async () => {
      prog.hidden = false;
      for (const f of [...picker.files]) {
        try {
          const r = await uploadFile(f, { kinds: ["image", "video"] });
          p.media.push({ type: r.kind === "video" ? "video" : "image", src: r.path, alt: "" });
          draw();
          changed();
        } catch (err) {
          toast(err.message, true);
        }
      }
      prog.hidden = true;
      picker.value = "";
    });
    draw();
    return h("div", { class: "field" }, h("span", {}, "More images and videos (shown when the project is opened)"), box, picker);
  }

  function projectBody(p, refresh) {
    const ratioSel = select(p, "ratio", "Shape on the grid", [...RATIOS, ...(RATIOS.some(([k]) => k === p.ratio) ? [] : [[p.ratio, `From the file (${p.ratio})`]])], {
      hint: "Set automatically when you upload a cover.",
    });
    return [
      row(text(p, "title", "Title", { onInput: refresh }), text(p, "year", "Year", { placeholder: "2026", onInput: refresh })),
      multi(p, "cats", "Type (for the filters)", filterOptions(), { onChange: refresh, empty: "Add types under “Filters” above.", hint: "Pick one or more." }),
      mediaField(p, "cover", "Cover", {
        kinds: ["image", "video"],
        hint: "JPG, PNG, WebP, GIF or a short MP4 (it plays muted on the grid). Images are converted to WebP and resized to 2400 px.",
        onSet: (v, meta) => {
          if (meta && meta.w) p.ratio = ratioOf(meta.w, meta.h) || p.ratio;
          if (v) p.placeholder = false;
          refresh();
          if (meta) render();
        },
      }),
      row(ratioSel, text(p, "alt", "Cover description", { placeholder: "What the image shows" })),
      text(p, "desc", "About this project", { multiline: true, rows: 4, hint: MD_HINT }),
      row(text(p, "client", "Client", { placeholder: "Leave empty for personal work" })),
      chips(p, "tools", "Tools", { placeholder: "Photoshop, Illustrator…" }),
      galleryEditor(p, refresh),
      row(text(p, "link", "Link", { code: true, placeholder: "https://behance.net/… (optional)" }), text(p, "linkLabel", "Link text", { placeholder: "See the project" })),
      check(p, "placeholder", "Placeholder (shows an empty frame saying the artwork is coming, and stays off the CV)", { onChange: refresh }),
      check(p, "hidden", "Hide from the site for now", { onChange: refresh }),
    ];
  }

  function filtersEditor() {
    const w = doc.work;
    const box = h("div", { class: "gallery-edit" });
    const draw = () => {
      box.innerHTML = "";
      w.filters.forEach((f, i) => {
        const used = doc.projects.filter((p) => (p.cats || []).includes(f.id)).length;
        const lab = h("input", { type: "text", value: f.label || "" });
        lab.addEventListener("input", () => ((f.label = lab.value), changed()));
        box.append(
          h("div", { class: "gallery-row", style: "grid-template-columns:minmax(0,1fr) auto auto" }, lab, h("span", { class: "muted small" }, `${used} project${used === 1 ? "" : "s"}`),
            h("div", { class: "tools" },
              h("button", { type: "button", class: "tool", disabled: i === 0, title: "Move up", onclick: () => (w.filters.splice(i - 1, 0, w.filters.splice(i, 1)[0]), draw(), changed()) }, "↑"),
              h("button", { type: "button", class: "tool danger", title: "Delete", onclick: () => {
                if (used && !confirm(`${used} project${used > 1 ? "s use" : " uses"} “${f.label}”. Delete it anyway?`)) return;
                w.filters.splice(i, 1);
                doc.projects.forEach((p) => (p.cats = (p.cats || []).filter((c) => c !== f.id)));
                draw();
                changed();
              } }, "×")
            )
          )
        );
      });
      const input = h("input", { type: "text", placeholder: "New type, e.g. Branding" });
      const add = () => {
        const label = input.value.trim();
        if (!label) return;
        let id = slug(label);
        while (w.filters.some((f) => f.id === id)) id += "-2";
        w.filters.push({ id, label });
        draw();
        changed();
        render();
      };
      input.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), add()));
      box.append(h("div", { class: "gallery-row", style: "grid-template-columns:minmax(0,1fr) auto" }, input, h("button", { type: "button", class: "btn dark small", onclick: add }, "Add")));
    };
    draw();
    return box;
  }

  function sWork() {
    const w = doc.work;
    return [
      ...head("Work", "Your projects, in the order they appear. Drag the ⋮⋮ handle to reorder. Uploads are saved to the repo straight away; <b>Publish</b> puts your changes on the live site."),
      quickAdd(),
      itemList({
        arr: doc.projects,
        group: "projects",
        title: (p) => p.title,
        meta: (p) => [catLabels(p), p.year].filter(Boolean).join(", "),
        thumb: (p) => p.cover,
        tag: (p) => (p.hidden ? "Hidden" : p.placeholder || !p.cover ? "Placeholder" : ""),
        body: projectBody,
        make: () => newProject("New project"),
        addLabel: "Add a project without a file",
      }),
      group("Filters", h("small", { class: "muted" }, "The buttons above the grid. A type with no projects doesn't show."), filtersEditor()),
      group("Section", showToggle(w, "this section"), row(text(w, "title", "Heading"), text(w, "file", "File name above the sheet", { code: true })), text(w, "intro", "Text beside the heading", { multiline: true, rows: 2, hint: MD_HINT })),
    ];
  }

  /* ----------------------------------------------------------------- hero */

  function sHero() {
    const H = doc.hero;
    return [
      ...head("The desk", "The top of the page. The poster holds your name; the other things on the desk can be moved around by visitors."),
      group("Poster", row(text(H, "first", "First name"), text(H, "last", "Last name")), row(text(H, "role", "Role"), text(H, "since", "Bottom line")), text(H, "line", "Description", { multiline: true, rows: 2 })),
      group("Sticky note", check(H, "showSticky", "Show the sticky note", { def: true }), text(H, "sticky", "Note", { multiline: true, rows: 4, hint: "New lines break the note. Keep it to five short lines." })),
      group("Polaroid", mediaField(H, "polaroid", "Photo", { hint: "Shown square, so the centre of the photo matters most." }), row(text(H, "polaroidCaption", "Handwritten caption"), text(H, "polaroidAlt", "Photo description"))),
      group(
        "Colour swatches",
        h("small", { class: "muted" }, "Up to four strips in the fan deck."),
        itemList({
          arr: H.swatches,
          group: "swatches",
          title: (s) => s.name,
          meta: (s) => s.hex,
          body: (s, refresh) => [row(text(s, "name", "Name", { onInput: refresh }), color(s, "hex", "Colour"))],
          make: () => ({ id: uid("swatch"), name: "New colour", hex: "#F26A1B" }),
          addLabel: "Add a swatch",
        })
      ),
      group(
        "Film strip",
        h("small", { class: "muted" }, "Up to four of your photos print on the strip as colour negatives. Leave empty for plain frames."),
        ...[0, 1, 2, 3].map((i) => mediaField(H.film, i, `Frame ${i + 1}`))
      ),
      group("Hint", text(H, "hint", "Handwritten hint at the top")),
    ];
  }

  /* ------------------------------------------------------------- services */

  function sServices() {
    const S = doc.services;
    return [
      ...head("Services", "What clients can hire you for."),
      group("Section", showToggle(S, "this section"), row(text(S, "title", "Heading"), text(S, "file", "File name above the sheet", { code: true })), text(S, "intro", "Text beside the heading", { multiline: true, rows: 2, hint: MD_HINT })),
      itemList({
        arr: S.items,
        group: "services",
        title: (s) => s.title,
        meta: (s) => (s.tools || []).join(", "),
        body: (s, refresh) => [row(text(s, "title", "Title", { onInput: refresh }), select(s, "icon", "Icon", ICONS)), text(s, "desc", "Description", { multiline: true, rows: 3, hint: MD_HINT }), chips(s, "tools", "Tools")],
        make: () => ({ id: uid("svc"), icon: "pen", title: "New service", desc: "", tools: [] }),
        addLabel: "Add a service",
      }),
    ];
  }

  /* ---------------------------------------------------------------- about */

  function sAbout() {
    const A = doc.about;
    return [
      ...head("About", "Your story, languages and the headings in this section."),
      group("Section", showToggle(A, "this section"), row(text(A, "title", "Heading"), text(A, "file", "File name above the sheet", { code: true }))),
      paragraphs(A, "paragraphs", "Paragraphs", { add: "Add a paragraph", rows: 4, hint: MD_HINT }),
      group("Photo of you (optional)", mediaField(A, "photo", "Photo", { hint: "Shows as a print beside your text. Leave empty for none." }), text(A, "photoAlt", "Photo description")),
      group("Headings", row(text(A, "careerTitle", "Experience list"), text(A, "toolsTitle", "Tools"), text(A, "languagesTitle", "Languages"))),
      h("h3", {}, "Languages"),
      itemList({
        arr: doc.languages,
        group: "languages",
        title: (l) => l.name,
        meta: (l) => l.level,
        body: (l, refresh) => [row(text(l, "name", "Language", { onInput: refresh }), text(l, "level", "Level", { onInput: refresh, placeholder: "Native, Proficient, Basics…" }))],
        make: () => ({ id: uid("lang"), name: "New language", level: "" }),
        addLabel: "Add a language",
      }),
    ];
  }

  function sCareer() {
    return [
      ...head("Experience", "Jobs, internships and education, newest first. Drag to reorder. Education entries go under Education on the site and in the CV."),
      itemList({
        arr: doc.career.items,
        group: "career",
        title: (x) => [x.role, x.org].filter(Boolean).join(", "),
        meta: (x) => x.when,
        tag: (x) => (x.education ? "Education" : ""),
        body: (x, refresh) => [
          row(text(x, "role", "Role or course", { onInput: refresh }), text(x, "org", "Company or school", { onInput: refresh })),
          row(text(x, "when", "Dates", { placeholder: "e.g. May – Jul 2022", onInput: refresh }), h("div", { class: "field end" }, check(x, "current", "Current (orange dot)"))),
          check(x, "education", "This is education", { onChange: refresh }),
          text(x, "desc", "What I did (optional)", { multiline: true, rows: 3, hint: MD_HINT }),
        ],
        make: () => ({ id: uid("job"), role: "New role", org: "", when: "", current: false, education: false, desc: "" }),
        addLabel: "Add an entry",
      }),
    ];
  }

  function sTools() {
    const T = doc.tools;
    return [
      ...head("Tools", "The swatch chips in About. Each has a short code, a name and a colour. They also make the Tools line of the CV."),
      showToggle(T, "the tools"),
      itemList({
        arr: T.items,
        group: "tools",
        title: (t) => t.name,
        meta: (t) => t.code,
        body: (t, refresh) => [row(text(t, "code", "Code (2 letters)", { onInput: refresh, max: 3 }), text(t, "name", "Name", { onInput: refresh })), color(t, "color", "Chip colour")],
        make: () => ({ id: uid("tool"), code: "Ab", name: "New tool", color: "#1D2321" }),
        addLabel: "Add a tool",
      }),
    ];
  }

  /* -------------------------------------------------------------- contact */

  function sContact() {
    const c = doc.contact;
    return [
      ...head("Contact", "The postcard at the end. The email and Instagram links come from <a href='#' data-go='site'>Site and links</a>."),
      group("Section", showToggle(c, "this section"), row(text(c, "title", "Heading"), text(c, "file", "File name above the sheet", { code: true })), text(c, "lede", "Text", { multiline: true, rows: 3, hint: MD_HINT }), text(c, "postmark", "Postmark text", { hint: "Runs around the circle, so keep it short." })),
    ];
  }

  /* ----------------------------------------------------------------- site */

  function sSite() {
    const s = doc.site;
    return [
      ...head("Site and links", "Your name, contact details and the facts the rest of the page uses."),
      group("Identity", row(text(s, "name", "Full name"), text(s, "brand", "Brand name (logo and card)")), row(text(s, "email", "Email", { type: "email" }), text(s, "location", "Location")), text(s, "description", "Description for search engines", { multiline: true, rows: 2, max: 160 })),
      group("Social links", itemList({
        arr: s.socials,
        group: "socials",
        title: (x) => x.handle || x.label,
        meta: (x) => x.label,
        body: (x, refresh) => [row(text(x, "label", "Site", { onInput: refresh, placeholder: "Instagram, Behance…" }), text(x, "handle", "Handle or text", { onInput: refresh, placeholder: "@name" })), text(x, "url", "Link", { code: true, placeholder: "https://…" })],
        make: () => ({ id: uid("social"), label: "Instagram", handle: "@", url: "https://www.instagram.com/" }),
        addLabel: "Add a link",
      })),
      group("Footer", text(s, "credit", "Credit line", { hint: MD_HINT })),
      group("Editing", row(text(s, "github", "GitHub account", { code: true }), text(s, "repo", "Repository", { code: true })), chips(s, "editors", "Other accounts that may edit", { hint: "Besides the account above. GitHub still has to give them write access to the repo." })),
    ];
  }

  function sNav() {
    return [
      ...head("Top bar", "The section links in the top bar and the quick menu (Ctrl K)."),
      itemList({
        arr: doc.nav.items,
        group: "nav",
        title: (x) => x.label,
        meta: (x) => (x.target === "custom" ? x.url : "#" + x.target),
        body: (x, refresh) => [row(text(x, "label", "Text", { onInput: refresh }), select(x, "target", "Goes to", NAV_TARGETS, { onChange: refresh, rerender: true })), x.target === "custom" ? text(x, "url", "Link", { code: true, placeholder: "https://…", onInput: refresh }) : null],
        make: () => ({ id: uid("nav"), label: "New link", target: "custom", url: "https://" }),
        addLabel: "Add a link",
      }),
    ];
  }

  /* ------------------------------------------------------------------- CV */

  function sExport() {
    const e = doc.export;
    return [
      ...head("CV download", "The <b>CV</b> button opens a panel. Visitors can take the PDF you designed, or a CV made from this page: an ATS-friendly PDF, a clean PDF, Word or text, with the sections they pick."),
      showToggle(e, "the CV button"),
      group("Your designed CV", mediaField(e, "original", "PDF", { kinds: ["pdf"], folder: "assets/cv", optimize: false, hint: "Upload a new version whenever you update it. Leave empty to offer only the generated CV." }), text(e, "originalLabel", "Button text")),
      group("Button and panel", row(text(e, "label", "Button text"), text(e, "title", "Panel heading")), text(e, "intro", "Line under the heading")),
      group(
        "On the generated CV",
        text(e, "headline", "Headline under your name", { placeholder: doc.hero.role || "" }),
        row(text(e, "location", "Location"), text(e, "phone", "Phone", { type: "tel" })),
        text(e, "website", "Website", { code: true, placeholder: "https://…", hint: "Empty uses this site's address." }),
        text(e, "summary", "Summary", { multiline: true, rows: 4, hint: "Empty uses your About paragraphs." }),
        h("small", { class: "muted", html: "Email and social links come from <a href='#' data-go='site'>Site and links</a>; experience and education from <a href='#' data-go='career'>Experience</a>; skills from Tools and Services. Placeholder projects never go on the CV." })
      ),
      group(
        "Defaults",
        text(e, "fileName", "File name", { code: true, hint: "Without the extension." }),
        row(select(e, "style", "Style for the Customize view", [["pro", "Clean"], ["ats", "ATS-friendly"], ["site", "Desk (site design)"]]), select(e, "page", "Paper", [["a4", "A4"], ["letter", "US Letter"]])),
        multi(e, "sections", "Sections ticked by default", CV_SECTIONS),
        multi(e, "projects", "Work ticked by default (none picked = all)", doc.projects.filter((p) => !p.placeholder && p.cover).map((p) => [p.id, p.title || "Untitled"]), { empty: "Projects show here once they have artwork." })
      ),
    ];
  }

  boot();
})();
