(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  let previewMedia = new Map();

  function element(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  }

  function urlFor(value, protocols = ["https:", "http:"]) {
    if (!value?.trim()) return null;
    try {
      const url = new URL(value, document.baseURI);
      return protocols.includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }

  function image(source, alt, className) {
    const img = element("img", "", className);
    img.alt = alt || "";
    const url = assetFor(source);
    if (url) img.src = url;
    return img;
  }

  function assetFor(source) {
    return previewMedia.get(source) || urlFor(source);
  }

  const projects = $("#projects");
  const filters = $("#filters");
  const projectDialog = $("#project-dialog");
  const cvDialog = $("#cv-dialog");
  let content;
  let selected = "";

  function openProject(project) {
    const details = $("#project-detail");
    const title = element("h2", project.title);
    title.id = "project-title";
    const status = [project.discipline || project.category, project.study ? "Sample study" : ""].filter(Boolean).join(" · ");
    const copy = element("div", "", "detail-copy");
    copy.append(element("p", status, "eyebrow"), title, element("p", project.description));
    const link = urlFor(project.link);
    if (link) {
      const anchor = element("a", project.linkLabel || "View project ↗", "text-button");
      anchor.href = link;
      copy.append(anchor);
    }
    details.replaceChildren();
    if (urlFor(project.cover)) details.append(image(project.cover, project.alt, "detail-cover"));
    details.append(copy);
    const gallery = element("div", "", "detail-media");
    for (const item of project.media || []) {
      const source = assetFor(item.src);
      if (!source) continue;
      const figure = element("figure");
      if (item.type === "video") {
        const video = element("video");
        video.controls = true;
        video.playsInline = true;
        video.preload = "metadata";
        video.src = source;
        video.setAttribute("aria-label", item.alt || project.title);
        if (assetFor(item.captions)) {
          const track = element("track");
          track.kind = "captions";
          track.label = "English";
          track.srclang = "en";
          track.src = assetFor(item.captions);
          video.append(track);
        }
        figure.append(video);
        if (item.alt) figure.append(element("figcaption", item.alt));
      } else {
        const photo = image(item.src, item.alt);
        photo.loading = "lazy";
        figure.append(photo);
      }
      gallery.append(figure);
    }
    if (gallery.childElementCount) details.append(gallery);
    projectDialog.showModal();
  }

  function renderProjects() {
    const categories = ["", ...new Set(content.projects.map((project) => project.category).filter(Boolean))];
    if (!categories.includes(selected)) selected = "";
    filters.replaceChildren(...categories.map((category) => {
      const button = element("button", category || "All work", "filter");
      button.type = "button";
      button.setAttribute("aria-pressed", String(category === selected));
      button.addEventListener("click", () => {
        selected = category;
        renderProjects();
        filters.querySelector('[aria-pressed="true"]').focus();
      });
      return button;
    }));
    filters.hidden = categories.length < 2;
    const visible = content.projects.filter((project) => !selected || project.category === selected);
    projects.replaceChildren(...visible.map((project) => {
      const card = element("article", "", "card");
      const button = element("button");
      button.type = "button";
      button.setAttribute("aria-label", `View ${project.title}${project.study ? ", sample study" : ""}`);
      button.addEventListener("click", () => openProject(project));
      const media = element("div", "", "card-image");
      const cover = image(project.cover, project.alt);
      cover.decoding = "async";
      if (urlFor(project.cover)) media.append(cover);
      if (project.study) media.append(element("span", "Sample study", "study"));
      const caption = element("div", "", "card-text");
      const text = element("div");
      text.append(element("h3", project.title), element("p", project.discipline || project.category, "card-meta"));
      const arrow = element("span", "↗", "card-arrow");
      arrow.setAttribute("aria-hidden", "true");
      caption.append(text, arrow);
      button.append(media, caption);
      card.append(button);
      return card;
    }));
    if (!visible.length) projects.append(element("p", "Projects will appear here."));
  }

  function emailFor(value) {
    return /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(value || "") ? `mailto:${value}` : null;
  }

  function cvData() {
    const { profile, cv } = content;
    const entry = (item) => ({ title: item.title, org: item.organization, when: item.period, text: item.description, bullets: [], tags: [] });
    const email = emailFor(profile.email);
    const portfolio = new URL("./", location.href);
    const name = cv.name || profile.name;
    return {
      name,
      headline: cv.headline || profile.kicker,
      fileName: `${name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").trim() || "Portfolio"}-${cv.name ? "CV" : "Profile"}`,
      contacts: [
        ...(email ? [{ text: profile.email, url: email }] : []),
        ...(portfolio.hostname.endsWith(".github.io") ? [{ text: portfolio.hostname + portfolio.pathname, url: portfolio.href }] : []),
      ],
      sections: [
        profile.bio && { id: "summary", title: "Profile", paras: [profile.bio] },
        cv.experience.length && { id: "experience", title: "Experience", entries: cv.experience.map(entry) },
        profile.skills.length && { id: "skills", title: "Tools & disciplines", lines: [{ label: "Creative practice", text: profile.skills.join(", ") }] },
        cv.education.length && { id: "education", title: "Education", entries: cv.education.map(entry) },
        cv.languages?.length && { id: "languages", title: "Languages", paras: [cv.languages.join(" · ")] },
        content.projects.some((project) => !project.study) && { id: "projects", title: "Selected work", entries: content.projects.filter((project) => !project.study).map((project) => ({ ...entry(project), sub: project.discipline, url: urlFor(project.link) })) },
      ].filter(Boolean),
    };
  }

  function configureCV() {
    const data = cvData();
    const file = assetFor(content.cv.file);
    const sectionList = $("#cv-sections");
    $("#official-cv").hidden = !file;
    if (file) $("#official-cv a").href = file;
    $("#cv-description").textContent = content.cv.name || file
      ? "Choose a format and the sections you want to include."
      : "The full CV is pending. You can download a short profile based on the information on this site.";
    sectionList.replaceChildren(...data.sections.map(({ id, title }) => {
      const label = element("label");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.name = "section";
      checkbox.value = id;
      checkbox.checked = true;
      label.append(checkbox, ` ${title}`);
      return label;
    }));
    $("#cv-form").hidden = !data.sections.length;
    $("#cv-form").onsubmit = (event) => {
      event.preventDefault();
      const options = new FormData(event.currentTarget);
      const checked = options.getAll("section");
      if (!checked.length) {
        $("#cv-status").textContent = "Choose at least one section.";
        return;
      }
      PortfolioCV.download({ ...data, sections: data.sections.filter(({ id }) => checked.includes(id)) }, options.get("format"));
      $("#cv-status").textContent = "Download requested.";
    };
  }

  function render(data) {
    content = data;
    const { profile } = data;
    document.title = `${profile.name} — Design & Image`;
    document.querySelectorAll("[data-profile]").forEach((node) => {
      node.textContent = profile[node.dataset.profile];
    });
    $(".mast .brand").setAttribute("aria-label", `${profile.name} home`);
    $("#skills").replaceChildren(...profile.skills.map((skill) => element("li", skill)));
    const anchor = $("#contact-link");
    const email = emailFor(profile.email);
    const external = urlFor(profile.contactUrl);
    const link = email || external;
    anchor.hidden = !link;
    if (link) {
      anchor.href = link;
      const symbol = element("span", "↗");
      symbol.setAttribute("aria-hidden", "true");
      anchor.replaceChildren(email ? "Email me " : `${profile.contactLabel || "Get in touch"} `, symbol);
    }
    const workLink = $("#work-link");
    workLink.hidden = !email || !external;
    if (email && external) {
      workLink.href = external;
      workLink.textContent = `${profile.contactLabel || "More work"} ↗`;
    }
    renderProjects();
    configureCV();
  }

  for (const button of document.querySelectorAll("[data-cv]")) {
    button.addEventListener("click", () => {
      if (!content) $("#cv-description").textContent = "The portfolio data is unavailable. Reload to try again.";
      if (content) $("#cv-status").textContent = "";
      cvDialog.showModal();
    });
  }
  $("#cv-form").hidden = true;
  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", ({ target, clientX, clientY }) => {
      const bounds = dialog.getBoundingClientRect();
      if (target === dialog && (clientX < bounds.left || clientX > bounds.right || clientY < bounds.top || clientY > bounds.bottom)) dialog.close();
    });
  }
  projectDialog.addEventListener("close", () => $("#project-detail").replaceChildren());

  if (new URLSearchParams(location.search).has("preview") && window.parent !== window) {
    window.addEventListener("message", (event) => {
      if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== "portfolio-preview") return;
      previewMedia = new Map(event.data.media || []);
      render(event.data.content);
    });
    window.parent.postMessage({ type: "portfolio-ready" }, location.origin);
  } else {
    fetch("content.json", { cache: "no-cache" }).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }).then((data) => {
      render(data);
      if (location.hash === "#cv") cvDialog.showModal();
    }).catch(() => { projects.replaceChildren(element("p", "Projects could not be loaded. Please try again.")); });
  }
})();
