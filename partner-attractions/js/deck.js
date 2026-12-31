/* ==========================================================================
   Deck controller

   Without JS the slides are plain sections. This layers on: scaling the
   1280 x 720 stage to the window, keyboard paging, hash deep links, the
   footer of every slide, a table of contents, speaker notes, and playing the
   animations of the current slide only. "?print" (or printing) lays every
   slide out as a page with its animation frozen at its print frame.

   Configured from <body>:
     data-deck-title   appended to every slide's title in the browser tab
     data-footer       the footer text of every slide, e.g.
                       "Your Name | December 2026"
     data-logo         the footer logo, e.g. images/logo.svg
                       (none by default)
   ========================================================================== */

window.Deck = window.Deck || {};

(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  const printMode = params.has("print");
  const stage = document.querySelector(".stage");
  const slides = Array.from(stage.querySelectorAll(":scope > .slide"));
  const progress = document.querySelector(".progress");
  const toc = document.getElementById("toc");
  const tocList = document.getElementById("toc-list");
  const notes = document.getElementById("notes");
  const notesBody = document.getElementById("notes-body");
  const help = document.getElementById("help");
  const announcer = document.getElementById("announcer");
  const prevBtn = document.getElementById("nav-prev");
  const nextBtn = document.getElementById("nav-next");

  const DECK_TITLE = document.body.dataset.deckTitle || document.title;
  const FOOTER = document.body.dataset.footer || "";
  const LOGO = document.body.dataset.logo || "";
  let current = -1;
  // Phones: the slides are one scrolling page (the same condition is in css/deck.css).
  const scrolling = window.matchMedia("(max-width: 900px), (max-height: 500px)");

  // ---- Icons: an inline sprite, so <svg><use href="#i-name"/></svg> works from file:// ----
  // Only the icons the page names are added: every href="#i-..." and every data-icon.
  function injectIcons() {
    const data = Deck.iconData || {};
    const aliases = Deck.iconAliases || {};
    const wanted = new Set();
    document.querySelectorAll("use").forEach(use => {
      const href = use.getAttribute("href") || use.getAttribute("xlink:href") || "";
      if (href.startsWith("#i-")) wanted.add(href.slice(3));
    });
    const ns = "http://www.w3.org/2000/svg";
    const sprite = document.createElementNS(ns, "svg");
    sprite.setAttribute("aria-hidden", "true");
    sprite.style.display = "none";
    for (const name of wanted) {
      const icon = data[aliases[name] || name];
      if (!icon) {
        console.error("unknown icon " + name + " (see presentation-kit/icons.html)");
        continue;
      }
      const symbol = document.createElementNS(ns, "symbol");
      symbol.id = "i-" + name;
      symbol.setAttribute("viewBox", "0 0 256 256");
      for (const d of icon.paths) {
        const path = document.createElementNS(ns, "path");
        path.setAttribute("d", d);
        path.setAttribute("fill", "currentColor");
        path.setAttribute("fill-rule", icon.rule || "nonzero");
        symbol.appendChild(path);
      }
      sprite.appendChild(symbol);
    }
    document.body.prepend(sprite);
  }

  // ---- Footers ----
  function addFooters() {
    slides.forEach((slide, i) => {
      const foot = document.createElement("footer");
      foot.className = "slide__foot";
      foot.innerHTML = `<span class="page">Page ${i + 1}</span><span>${FOOTER}</span>` +
        (!LOGO || LOGO === "none" ? "" : `<img class="logo" src="${LOGO}" alt="">`);
      slide.appendChild(foot);
    });
  }

  // ---- Table of contents ----
  function buildToc() {
    let section = null;
    slides.forEach((slide, i) => {
      if (slide.dataset.section && slide.dataset.section !== section) {
        section = slide.dataset.section;
        const head = document.createElement("li");
        head.className = "sec";
        head.textContent = section;
        tocList.appendChild(head);
      }
      const li = document.createElement("li");
      li.innerHTML = `<a href="#${slide.id}"><span class="n">${i + 1}</span><span>${slide.dataset.title || slide.id}</span></a>`;
      li.querySelector("a").addEventListener("click", e => {
        e.preventDefault();
        closeOverlays();
        goTo(i);
      });
      tocList.appendChild(li);
    });
  }

  // ---- Scaling ----
  function fit() {
    const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    Deck.scale = scale;
    stage.style.setProperty("--scale", scale);
    Deck.players.forEach(p => p.resize(scale));
  }

  // ---- Paging ----
  function playersOf(slide) {
    return Deck.players.filter(p => slide.contains(p.figure));
  }

  function goTo(index, { replace = true } = {}) {
    index = Math.max(0, Math.min(slides.length - 1, index));
    if (scrolling.matches && (current >= 0 || index > 0)) slides[index].scrollIntoView();
    if (index === current) return;
    if (current >= 0) {
      slides[current].classList.remove("is-active");
      playersOf(slides[current]).forEach(p => p.pause());
    }
    current = index;
    const slide = slides[index];
    slide.classList.add("is-active");
    playersOf(slide).forEach(p => p.restart());
    progress.style.width = ((index + 1) / slides.length * 100) + "%";
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === slides.length - 1;
    document.title = (slide.dataset.title || "") + " \u00b7 " + DECK_TITLE;
    if (replace) history.replaceState(null, "", "#" + slide.id);
    announcer.textContent = `Slide ${index + 1} of ${slides.length}: ${slide.dataset.title || ""}`;
    const aside = slide.querySelector("aside.notes");
    notesBody.innerHTML = aside ? aside.innerHTML : '<p class="muted">No notes for this slide.</p>';
  }

  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    const index = slides.findIndex(s => s.id === id);
    return index >= 0 ? index : 0;
  }

  function closeOverlays() {
    toc.classList.remove("is-open");
    help.classList.remove("is-open");
  }

  function currentPlayers() {
    return current >= 0 ? playersOf(slides[current]) : [];
  }

  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (k === "Escape") { closeOverlays(); return; }
    if (scrolling.matches) return;
    if (toc.classList.contains("is-open") || help.classList.contains("is-open")) {
      if (k === "t" || k === "T" || k === "?") closeOverlays();
      return;
    }
    if (k === "ArrowRight" || k === "PageDown" || k === " " || k === "ArrowDown") { e.preventDefault(); goTo(current + 1); }
    else if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace" || k === "ArrowUp") { e.preventDefault(); goTo(current - 1); }
    else if (k === "Home") goTo(0);
    else if (k === "End") goTo(slides.length - 1);
    else if (k === "t" || k === "T") toc.classList.add("is-open");
    else if (k === "n" || k === "N") notes.classList.toggle("is-open");
    else if (k === "?") help.classList.add("is-open");
    else if (k === "p" || k === "P") currentPlayers().forEach(p => p.toggle());
    else if (k === ",") currentPlayers().forEach(p => p.step(-1));
    else if (k === ".") currentPlayers().forEach(p => p.step(1));
    else if (k === "r" || k === "R") currentPlayers().forEach(p => p.restart());
    else if (k === "f" || k === "F") {
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  // ---- Print: every slide a page, every animation at its print frame ----
  function enterPrint() {
    document.documentElement.classList.add("is-print");
    Deck.players.forEach(p => { p.resize(1.5); p.freeze(); });
  }

  function init() {
    injectIcons();
    addFooters();
    Deck.mountAnimations(stage);
    if (printMode) {
      enterPrint();
      Deck.ready = true;
      return;
    }
    buildToc();
    fit();
    window.addEventListener("resize", fit);
    scrolling.addEventListener("change", () => { if (scrolling.matches) slides[current].scrollIntoView(); else window.scrollTo(0, 0); });
    document.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", () => goTo(fromHash(), { replace: false }));
    window.addEventListener("beforeprint", enterPrint);
    prevBtn.addEventListener("click", () => goTo(current - 1));
    nextBtn.addEventListener("click", () => goTo(current + 1));
    document.getElementById("toc-open").addEventListener("click", () => toc.classList.add("is-open"));
    document.getElementById("notes-open").addEventListener("click", () => notes.classList.toggle("is-open"));
    document.getElementById("help-open").addEventListener("click", () => help.classList.add("is-open"));
    document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", closeOverlays));
    goTo(fromHash());
    Deck.ready = true;
  }

  Deck.goTo = goTo;
  Deck.slides = slides;

  // Canvas text does not trigger font loading: load the faces before the first frame.
  function start() {
    const faces = ['400 16px "IBM Plex Sans"', '700 16px "IBM Plex Sans"', '400 16px "IBM Plex Mono"', '700 16px "IBM Plex Mono"'];
    const loaded = document.fonts ? Promise.all(faces.map(f => document.fonts.load(f))) : Promise.resolve();
    const timeout = new Promise(resolve => setTimeout(resolve, 1500));
    Promise.race([loaded, timeout]).catch(() => {}).then(init);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
