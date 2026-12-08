/* The draft, preview and GitHub Contents publishing flow adapts HyperJAK/HyperJAK.github.io. */
(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const repository = "SP3CTIX/SP3CTIX.github.io";
  const branch = "main";
  const filePath = `/repos/${repository}/contents/content.json`;
  const draftKey = "sp3ctix-studio-draft-v1";
  const editor = $("#editor");
  const frame = $("#preview");
  let data;
  let baseline;
  let sha;
  let token = "";
  let account = "";
  let busy = false;
  let ready = false;
  const previewMedia = new Map();

  function node(tag, text = "", css = "") {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = css;
    return el;
  }

  function button(label, action) {
    const el = node("button", label, "admin-button");
    el.type = "button";
    el.addEventListener("click", action);
    return el;
  }

  function status(message, isError = false) {
    $("#status").textContent = message;
    $("#status").toggleAttribute("data-error", isError);
  }

  const changed = () => data && JSON.stringify(data) !== JSON.stringify(baseline);

  function controls() {
    editor.disabled = busy || !data;
    $("#publish").disabled = busy || !token || !sha || !changed();
    $("#reset").disabled = busy || !changed();
    $("#export").disabled = busy || !data;
    $("#disconnect").disabled = busy;
    $("#connect button").disabled = busy;
  }

  function preview() {
    if (ready && data) frame.contentWindow.postMessage({ type: "portfolio-preview", content: data, media: [...previewMedia] }, location.origin);
  }

  function sync(message = "Draft saved on this device.") {
    try {
      if (changed()) localStorage.setItem(draftKey, JSON.stringify({ data, baseline }));
      else localStorage.removeItem(draftKey);
      status(changed() ? message : "Draft matches the loaded portfolio.");
    } catch {
      status("This browser could not save the draft. Export it before leaving the page.", true);
    }
    preview();
    controls();
  }

  function encode(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  function decode(base64) {
    return new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, "")), (character) => character.charCodeAt(0)));
  }

  async function api(path, auth = token, payload) {
    const response = await fetch(`https://api.github.com${path}`, {
      method: payload ? "PUT" : "GET",
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: `Bearer ${auth}`, ...(payload && { "Content-Type": "application/json" }) },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(body?.message || `GitHub returned ${response.status}`), { status: response.status });
    return body;
  }

  function input(label, object, key, options = {}) {
    const group = node("label", label);
    const control = node(options.multiline ? "textarea" : "input");
    if (!options.multiline) control.type = options.type || "text";
    control.value = options.list ? object[key].join("\n") : object[key] || "";
    control.checked = Boolean(object[key]);
    control.addEventListener("input", () => {
      object[key] = options.type === "checkbox" ? control.checked : options.list ? control.value.split("\n").map((line) => line.trim()).filter(Boolean) : control.value;
      options.onChange?.();
      sync();
    });
    group.append(control);
    return group;
  }

  const fileTypes = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif",
    "video/mp4": "mp4", "application/pdf": "pdf", "text/vtt": "vtt",
  };

  function asset(label, object, key, kind) {
    const field = node("div", "", "fields");
    const path = input(label, object, key);
    const line = node("div", "", "upload");
    const picker = node("input");
    picker.type = "file";
    picker.accept = { image: ".jpg,.jpeg,.png,.webp,.avif,.gif", video: ".mp4", pdf: ".pdf", captions: ".vtt" }[kind];
    picker.setAttribute("aria-label", `Choose file for ${label}`);
    const upload = button("Upload & use", async () => {
      if (!token) return status("Connect to GitHub before uploading a file.", true);
      const file = picker.files[0];
      const ext = file && (fileTypes[file.type] || (kind === "captions" && /\.vtt$/i.test(file.name) ? "vtt" : ""));
      const supported = { image: ["jpg", "png", "webp", "avif", "gif"], video: ["mp4"], pdf: ["pdf"], captions: ["vtt"] };
      if (!supported[kind].includes(ext)) return status("Choose a supported file for this field.", true);
      if (file.size > 10 * 1024 * 1024) return status("Choose a file under 10 MB or paste a hosted URL.", true);
      busy = true;
      controls();
      status("Uploading file to GitHub…");
      try {
        const name = file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 56) || kind;
        const relative = `assets/uploads/${name}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
        await api(`/repos/${repository}/contents/${relative}`, token, { message: `Add portfolio asset ${name}`, content: encode(new Uint8Array(await file.arrayBuffer())), branch });
        object[key] = relative;
        path.querySelector("input").value = relative;
        picker.value = "";
        try {
          // Pages may still be building. Load the new media immediately in this tab's preview.
          previewMedia.set(relative, URL.createObjectURL(file));
        } catch { /* The committed asset will be served after deployment. */ }
        sync("File uploaded. Publish the draft to use it on the portfolio.");
      } catch (error) {
        status(`Upload failed. ${error.message}`, true);
      } finally {
        busy = false;
        controls();
      }
    });
    upload.title = "Upload a public asset to the repository, then add its path to this draft";
    line.append(picker, upload);
    field.append(path, line);
    return field;
  }

  function renderProjects(openId) {
    $("#project-fields").replaceChildren(...data.projects.map((project, index) => {
      const card = node("details", "", "project-form");
      card.open = project.id === openId;
      const title = node("summary", project.title || "Untitled project");
      const fields = node("div", "", "fields");
      fields.append(
        input("Project title", project, "title", { onChange: () => { title.textContent = project.title || "Untitled project"; } }),
        input("Filter category", project, "category"), input("Disciplines or your role", project, "discipline"),
        input("Mark as a sample study", project, "study", { type: "checkbox" }),
        input("Project description", project, "description", { multiline: true }),
        asset("Cover image path or URL", project, "cover", "image"), input("Cover image description", project, "alt"),
        input("External project URL", project, "link"), input("External link label", project, "linkLabel"),
      );
      for (const [i, media] of project.media.entries()) {
        const block = node("div", "", "fields media-fields");
        block.append(node("strong", media.type === "video" ? "Video" : "Gallery image"),
          asset("Media path or URL", media, "src", media.type), input("Image description or video transcript", media, "alt"));
        if (media.type === "video") block.append(asset("Optional English captions (.vtt)", media, "captions", "captions"));
        block.append(button("Remove media", () => {
          project.media.splice(i, 1);
          renderProjects(project.id);
          sync();
        }));
        fields.append(block);
      }
      const actions = node("div", "", "row-actions");
      for (const [label, type] of [["+ Image", "image"], ["+ Video", "video"]]) {
        actions.append(button(label, () => {
          project.media.push({ type, src: "", alt: "" });
          renderProjects(project.id);
          sync();
        }));
      }
      for (const [direction, label] of [[-1, "Move up ↑"], [1, "Move down ↓"]]) {
        const move = button(label, () => {
          const next = index + direction;
          [data.projects[index], data.projects[next]] = [data.projects[next], data.projects[index]];
          renderProjects(project.id);
          sync();
        });
        move.disabled = index + direction < 0 || index + direction >= data.projects.length;
        actions.append(move);
      }
      actions.append(button("Remove project", () => {
        if (!confirm(`Remove ${project.title || "this project"} from the draft?`)) return;
        data.projects.splice(index, 1);
        renderProjects();
        sync();
      }));
      card.append(title, fields, actions);
      return card;
    }));
  }

  function renderCareer() {
    const sections = $("#career-fields");
    sections.replaceChildren();
    for (const [key, label] of [["experience", "Experience"], ["education", "Education"]]) {
      const group = node("div", "", "fields entry-group");
      const entries = data.cv[key];
      group.append(node("strong", label));
      entries.forEach((entry, index) => {
        const entryFields = node("div", "", "fields media-fields");
        entryFields.append(input("Title", entry, "title"), input("Organization or school", entry, "organization"), input("Dates", entry, "period"), input("Details", entry, "description", { multiline: true }), button("Remove entry", () => {
          entries.splice(index, 1);
          renderCareer();
          sync();
        }));
        group.append(entryFields);
      });
      group.append(button(`+ Add ${label.toLowerCase()}`, () => {
        entries.push({ title: "", organization: "", period: "", description: "" });
        renderCareer();
        sync();
      }));
      sections.append(group);
    }
  }

  function render() {
    const profile = data.profile;
    $("#profile-fields").replaceChildren(
      ...[["name", "Public name"], ["kicker", "Role"], ["headline", "Headline"], ["accent", "Headline second line"], ["intro", "Introduction"],
        ["aboutTitle", "About heading", true], ["bio", "Bio", true], ["email", "Public contact email"], ["contactUrl", "Contact link"], ["contactLabel", "Contact link label"]]
        .map(([key, label, multiline]) => input(label, profile, key, { multiline })),
      input("Skills and tools (one per line)", profile, "skills", { list: true, multiline: true }),
    );
    data.cv.languages ||= [];
    $("#cv-fields").replaceChildren(input("Name on CV", data.cv, "name"), input("CV headline", data.cv, "headline"), asset("Original CV PDF path or URL", data.cv, "file", "pdf"), input("Languages (one per line)", data.cv, "languages", { list: true, multiline: true }));
    renderProjects();
    renderCareer();
    preview();
    controls();
  }

  function updateSession() {
    $("#connection").textContent = account ? `Connected as @${account}` : "Connect to GitHub to publish";
    $("#connect").hidden = Boolean(token);
    $("#disconnect").hidden = !token;
  }

  $("#connect").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!data) return;
    const form = event.currentTarget;
    const candidate = form.elements.token.value.trim();
    busy = true;
    controls();
    try {
      const [user, repo] = await Promise.all([api("/user", candidate), api(`/repos/${repository}`, candidate)]);
      if (!repo.permissions?.push) throw new Error(`@${user.login} has no write access to this repository.`);
      const remoteFile = await api(`${filePath}?ref=${branch}`, candidate);
      const remote = JSON.parse(decode(remoteFile.content));
      token = candidate;
      account = user.login;
      if (!changed()) {
        baseline = remote;
        data = structuredClone(remote);
        sha = remoteFile.sha;
        render();
      } else if (JSON.stringify(remote) === JSON.stringify(baseline)) {
        sha = remoteFile.sha;
      } else {
        sha = undefined;
        status("GitHub has a newer version. Export this draft, then use Reset draft to load the latest version.", true);
      }
      if (sha) status(`Connected as @${account}.`);
      updateSession();
    } catch (error) {
      status(`Connection failed. ${error.message}`, true);
    } finally {
      form.reset();
      busy = false;
      controls();
    }
  });

  $("#disconnect").onclick = () => {
    token = "";
    account = "";
    sha = undefined;
    updateSession();
    status("Disconnected. Your draft is still on this device.");
    controls();
  };

  $("#publish").onclick = async () => {
    if (!token || !sha || busy || !changed()) return;
    if (!data.profile.name.trim() || data.projects.some((project) => !project.title.trim() || !project.category.trim() || !project.cover.trim() || !project.alt.trim() || project.media.some((item) => !item.src.trim()))) {
      return status("Enter a public name and give every project a title, category, cover and cover description. Add a path for each gallery item.", true);
    }
    busy = true;
    controls();
    status("Publishing to main…");
    try {
      const body = encode(new TextEncoder().encode(JSON.stringify(data, null, 2) + "\n"));
      const result = await api(filePath, token, { message: "Update portfolio content", content: body, sha, branch });
      sha = result.content.sha;
      baseline = structuredClone(data);
      sync();
      status("Published to main. GitHub Pages will update on its next build.");
    } catch (error) {
      if (error.status === 409 || error.status === 422) {
        sha = undefined;
        status("GitHub rejected the update. Your draft is saved. Disconnect and reconnect to compare it with the latest version.", true);
      } else status(`Publish failed. ${error.message}`, true);
    } finally {
      busy = false;
      controls();
    }
  };

  $("#reset").onclick = async () => {
    if (!changed() || !confirm("Discard your local draft and load the published content?")) return;
    busy = true;
    controls();
    try {
      if (token) {
        const remote = await api(`${filePath}?ref=${branch}`);
        baseline = JSON.parse(decode(remote.content));
        sha = remote.sha;
      } else {
        const response = await fetch("content.json", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        baseline = await response.json();
      }
      data = structuredClone(baseline);
      render();
      sync();
    } catch (error) {
      status(`Could not reload content. ${error.message}`, true);
    } finally {
      busy = false;
      controls();
    }
  };

  $("#export").onclick = () => {
    const anchor = node("a");
    anchor.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    anchor.download = "content.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 5000);
  };

  $("#add-project").onclick = () => {
    const id = crypto.randomUUID();
    data.projects.push({ id, title: "", category: "", discipline: "", description: "", study: false, cover: "", alt: "", media: [], link: "" });
    renderProjects(id);
    sync();
  };

  window.addEventListener("message", ({ origin, source, data: message }) => {
    if (origin !== location.origin || source !== frame.contentWindow || message?.type !== "portfolio-ready") return;
    ready = true;
    preview();
  });
  frame.src = "index.html?preview=1";

  fetch("content.json", { cache: "no-store" }).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }).then((published) => {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(draftKey)); } catch { /* Local storage is optional. */ }
    baseline = saved?.baseline || published;
    data = saved?.data || structuredClone(published);
    render();
    status(saved ? "Local draft restored." : "Portfolio loaded. You can edit a local draft immediately.");
  }).catch((error) => status(`Could not load the portfolio. ${error.message}`, true));
})();
