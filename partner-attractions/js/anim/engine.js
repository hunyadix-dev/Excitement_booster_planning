/* ==========================================================================
   Animation engine

   Every animation is a pure function of time: render(g, t) draws the frame at
   t seconds. That keeps them steppable and scrubbable, and lets print and the
   PDF build freeze each one at a chosen frame. The look: light rounded cards,
   blue pills, the dark state box, red for failures (tokens in css/tokens.css).

   Reference: presentation-kit/README.md, "Animations".

   Deck.defineAnimation(id, factory)  factory() -> {
       width, height,        logical canvas size in stage pixels
       duration,             seconds; the player loops
       marks: [{t, label}],  chapter starts, for stepping and the scrubber
       printTime,            the frame printed
       render(g, t)
   }
   ========================================================================== */

window.Deck = window.Deck || {};

(function () {
  "use strict";

  // ---- Timing --------------------------------------------------------------
  const clamp01 = x => (x <= 0 ? 0 : x >= 1 ? 1 : x);
  const ease = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const prog = (t, from, to) => ease((t - from) / (to - from));
  const lerp = (a, b, k) => a + (b - a) * k;
  const pulse = k => Math.sin(Math.PI * clamp01(k));
  Deck.time = { clamp01, ease, prog, lerp, pulse };

  // ---- Palette (from tokens.css) -------------------------------------------
  const C = {};
  Deck.colors = C;
  const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  Object.assign(C, {
    canvas: css("--color-canvas", "#ffffff"),
    card: css("--color-card", "#f8f9fa"),
    cardStrong: css("--color-card-strong", "#f1f3f4"),
    token: css("--color-token", "#e8eaed"),
    line: css("--color-line", "#dadce0"),
    lineStrong: css("--color-line-strong", "#bdc1c6"),
    dark: css("--color-dark", "#3c4043"),
    ink: css("--color-ink", "#202124"),
    inkSoft: css("--color-ink-soft", "#5f6368"),
    inkMuted: css("--color-ink-muted", "#9aa0a6"),
    accent: css("--color-accent", "#1a73e8"),
    accentSoft: css("--color-accent-soft", "#e8f0fe"),
    accentLight: css("--color-accent-light", "#8ab4f8"),
    ok: css("--color-ok", "#188038"),
    okSoft: css("--color-ok-soft", "#e6f4ea"),
    warn: css("--color-warn", "#b06000"),
    warnSoft: css("--color-warn-soft", "#fef7e0"),
    bad: css("--color-bad", "#d93025"),
    badSoft: css("--color-bad-soft", "#fce8e6"),
    badLight: css("--color-bad-light", "#f28b82"),
  });

  const FONT = '"IBM Plex Sans", Arial, Helvetica, sans-serif';
  const MONO = '"IBM Plex Mono", Consolas, "DejaVu Sans Mono", monospace';

  // ---- Drawing kit -----------------------------------------------------------
  const K = {
    FONT, MONO,

    font(g, size, weight = "normal", mono = false) {
      g.font = `${weight} ${size}px ${mono ? MONO : FONT}`;
    },

    text(g, value, x, y, o = {}) {
      K.font(g, o.size || 14, o.weight || "normal", o.mono);
      g.fillStyle = o.color || C.ink;
      g.textAlign = o.align || "left";
      g.textBaseline = o.baseline || "middle";
      if (o.alpha !== undefined) {
        g.save();
        g.globalAlpha *= o.alpha;
        g.fillText(value, x, y);
        g.restore();
      } else {
        g.fillText(value, x, y);
      }
    },

    measure(g, value, size = 14, weight = "normal", mono = false) {
      K.font(g, size, weight, mono);
      return g.measureText(value).width;
    },

    // Wraps value into lines no wider than width, from top y; returns the height used.
    wrap(g, value, x, y, width, o = {}) {
      const size = o.size || 14;
      const lineHeight = o.lineHeight || Math.round(size * 1.35);
      K.font(g, size, o.weight || "normal", o.mono);
      const lines = [];
      let line = "";
      for (const word of String(value).split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (g.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
      }
      if (line) lines.push(line);
      lines.forEach((l, i) => K.text(g, l, x, y + i * lineHeight + lineHeight / 2, o));
      return lines.length * lineHeight;
    },

    rect(g, x, y, w, h, o = {}) {
      g.beginPath();
      if (o.r) g.roundRect(x, y, w, h, o.r); else g.rect(x, y, w, h);
      if (o.fill) { g.fillStyle = o.fill; g.fill(); }
      if (o.stroke) {
        g.strokeStyle = o.stroke;
        g.lineWidth = o.lw || 1.5;
        g.setLineDash(o.dash || []);
        g.stroke();
        g.setLineDash([]);
      }
    },

    // A rounded card: light fill, thin grey border, optional bold title and grey subtitle.
    card(g, x, y, w, h, o = {}) {
      K.rect(g, x, y, w, h, { r: o.r || 14, fill: o.fill || C.card, stroke: o.stroke || C.line, lw: o.lw || 1.5, dash: o.dash });
      const align = o.align || "left";
      const tx = align === "center" ? x + w / 2 : x + (o.pad || 14);
      if (o.title) K.text(g, o.title, tx, y + (o.titleY || 22), { size: o.titleSize || 15, weight: "bold", color: o.titleColor || C.ink, align });
      if (o.sub) K.text(g, o.sub, tx, y + (o.titleY || 22) + 19, { size: o.subSize || 12, color: o.subColor || C.inkSoft, align });
    },

    pill(g, label, cx, cy, o = {}) {
      const size = o.size || 13;
      const h = o.h || 28;
      const w = o.w || Math.max(h, K.measure(g, label, size, "bold", o.mono) + 24);
      g.save();
      if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
      K.rect(g, cx - w / 2, cy - h / 2, w, h, { r: h / 2, fill: o.fill || C.canvas, stroke: o.stroke, lw: o.lw || 1.5, dash: o.dash });
      K.text(g, label, cx, cy + 1, { size, weight: "bold", color: o.color || C.ink, align: "center", mono: o.mono });
      g.restore();
      return w;
    },

    // Chips: small pills for the things that move between parts.
    chip: {
      permit: (g, x, y, label = "permit") => K.pill(g, label, x, y, { fill: C.canvas, stroke: C.accent, color: C.accent, size: 12, h: 26 }),
      channel: (g, x, y, label = "channel") => K.pill(g, label, x, y, { fill: C.canvas, stroke: C.lineStrong, color: C.ink, size: 12, h: 26 }),
      loading: (g, x, y, label = "loading") => K.pill(g, label, x, y, { fill: C.accent, color: "#ffffff", size: 12, h: 26 }),
      tx: (g, x, y, label) => K.pill(g, label, x, y, { fill: C.accent, color: "#ffffff", size: 13, h: 28 }),
      failed: (g, x, y, label) => K.pill(g, label, x, y, { fill: C.bad, color: "#ffffff", size: 12, h: 26 }),
    },

    // The dark box for a connection or machine state.
    stateBox(g, value, cx, cy, o = {}) {
      const w = o.w || 112, h = o.h || 34;
      K.rect(g, cx - w / 2, cy - h / 2, w, h, { r: 9, fill: C.dark });
      const bad = o.bad !== undefined ? o.bad : /^Gone|Removed|Stale/.test(value);
      K.text(g, value, cx, cy + 1, { size: o.size || 13, weight: "bold", color: bad ? C.badLight : C.accentLight, align: "center", mono: true });
    },

    badge(g, label, cx, cy, kind) {
      const map = {
        accent: [C.accent, "#ffffff"], ok: [C.ok, "#ffffff"], bad: [C.bad, "#ffffff"], warn: [C.warn, "#ffffff"],
        muted: [C.token, C.inkSoft], outline: [C.canvas, C.accent],
      };
      const [fill, color] = map[kind] || map.muted;
      return K.pill(g, label, cx, cy, { fill, color, h: 22, size: 11, stroke: kind === "outline" ? C.accent : null });
    },

    line(g, x1, y1, x2, y2, o = {}) {
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.strokeStyle = o.color || C.lineStrong;
      g.lineWidth = o.lw || 1.5;
      g.setLineDash(o.dash || []);
      g.stroke();
      g.setLineDash([]);
    },

    // An arrow drawn up to fraction k of its length.
    arrow(g, x1, y1, x2, y2, o = {}) {
      const k = o.k === undefined ? 1 : clamp01(o.k);
      if (k <= 0) return;
      const x = lerp(x1, x2, k), y = lerp(y1, y2, k);
      const color = o.color || C.lineStrong;
      g.save();
      if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
      K.line(g, x1, y1, x, y, { color, lw: o.lw || 1.5, dash: o.dash });
      if (o.head !== false) {
        const a = Math.atan2(y2 - y1, x2 - x1), s = o.headSize || 7;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - s * Math.cos(a - 0.45), y - s * Math.sin(a - 0.45));
        g.lineTo(x - s * Math.cos(a + 0.45), y - s * Math.sin(a + 0.45));
        g.closePath();
        g.fillStyle = color;
        g.fill();
      }
      g.restore();
    },

    // An orthogonal connector through the given points, with an arrow head at the end.
    path(g, points, o = {}) {
      g.save();
      if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
      g.beginPath();
      g.moveTo(points[0][0], points[0][1]);
      for (const [x, y] of points.slice(1)) g.lineTo(x, y);
      g.strokeStyle = o.color || C.lineStrong;
      g.lineWidth = o.lw || 1.5;
      g.setLineDash(o.dash || []);
      g.stroke();
      g.setLineDash([]);
      const [x1, y1] = points[points.length - 2], [x2, y2] = points[points.length - 1];
      if (o.head !== false) K.arrow(g, x1, y1, x2, y2, { color: o.color || C.lineStrong, lw: 0.01, headSize: 7 });
      g.restore();
    },

    // A labelled packet travelling from (x1, y1) to (x2, y2) at fraction k.
    packet(g, label, x1, y1, x2, y2, k, o = {}) {
      const kk = ease(k);
      K.pill(g, label, lerp(x1, x2, kk), lerp(y1, y2, kk), Object.assign({ fill: C.canvas, stroke: C.accent, color: C.ink, size: 12, h: 24 }, o));
    },

    // An icon by name or alias (see presentation-kit/icons.html), its top left corner at (x, y).
    icon(g, name, x, y, size, color) {
      const aliases = Deck.iconAliases || {};
      const data = Deck.iconData && Deck.iconData[aliases[name] || name];
      if (!data) return;
      if (!data.compiled) data.compiled = data.paths.map(d => new Path2D(d));
      g.save();
      g.translate(x, y);
      g.scale(size / 256, size / 256);
      g.fillStyle = color || C.accent;
      data.compiled.forEach(p => g.fill(p, data.rule || "nonzero"));
      g.restore();
    },

    // A server, service or actor: a card with an optional icon, a bold title and a grey subtitle.
    node(g, x, y, w, h, o = {}) {
      K.card(g, x, y, w, h, { stroke: o.stroke || C.line, lw: o.lw || 1.5, fill: o.fill });
      const iconSize = o.iconSize || 26;
      if (o.icon) K.icon(g, o.icon, x + 12, y + 12, iconSize, o.iconColor || C.accent);
      const tx = x + (o.icon ? 20 + iconSize : 14);
      if (o.title) K.text(g, o.title, tx, y + 24, { size: o.titleSize || 15, weight: "bold", color: o.titleColor || C.ink });
      if (o.sub) K.text(g, o.sub, tx, y + 43, { size: 12, color: o.subColor || C.inkSoft });
    },

    // A row of capacity units (slots, permits, connections...). states: an array of
    //   "load" (in use, filled accent) | "idle" (reserved but unused, accent ring) | "orphan" (leaked, red) | null (free)
    slots(g, x, y, states, o = {}) {
      const s = o.size || 16, gap = o.gap || 5;
      states.forEach((state, i) => {
        const sx = x + i * (s + gap);
        if (state === "load") K.rect(g, sx, y, s, s, { r: 3, fill: C.accent });
        else if (state === "idle") {
          K.rect(g, sx + 1, y + 1, s - 2, s - 2, { r: 3, fill: C.canvas, stroke: C.accent, lw: 2 });
          K.rect(g, sx + s / 2 - 2.5, y + s / 2 - 2.5, 5, 5, { r: 1, fill: C.accent });
        } else if (state === "orphan") K.rect(g, sx, y, s, s, { r: 3, fill: C.bad });
        else K.rect(g, sx + 0.5, y + 0.5, s - 1, s - 1, { r: 3, fill: C.canvas, stroke: C.lineStrong, lw: 1.2 });
      });
    },

    // The legend of slots(), on one line from (x, y). o.labels renames the states; o.orphan adds the leaked state.
    slotLegend(g, x, y, o = {}) {
      const L = Object.assign({ load: "in use", idle: "reserved, unused", free: "free", orphan: "leaked" }, o.labels || {});
      const items = [["load", L.load], ["idle", L.idle], [null, L.free]];
      if (o.orphan) items.push(["orphan", L.orphan]);
      let cx = x;
      for (const [state, label] of items) {
        K.slots(g, cx, y - 6, [state], { size: 12 });
        K.text(g, label, cx + 18, y, { size: 12, color: C.inkSoft });
        cx += 32 + K.measure(g, label, 12);
      }
    },

    bar(g, x, y, w, h, k, o = {}) {
      K.rect(g, x, y, w, h, { r: h / 2, fill: o.track || C.cardStrong });
      if (k > 0) K.rect(g, x, y, Math.max(h, w * clamp01(k)), h, { r: h / 2, fill: o.color || C.accent });
    },

    // The header line of an animation: the call on the left (monospace), the chapter on the right (accent).
    header(g, W, call, chapter, o = {}) {
      if (call) K.text(g, call, 0, 14, { size: 14, mono: true, color: C.ink });
      if (chapter) K.text(g, chapter, W, 14, { size: 14, weight: "bold", color: o.color || C.accent, align: "right" });
    },

    // The result shown under the header once a chapter's beats are done.
    result(g, W, value, alpha, bad) {
      K.text(g, value, W, 38, { size: 13, weight: "bold", mono: true, color: bad ? C.bad : C.accent, align: "right", alpha });
    },

    // The caption at the bottom of an animation.
    caption(g, W, H, value, o = {}) {
      K.line(g, 0, H - 44, W, H - 44, { color: C.line, lw: 1 });
      K.wrap(g, value, 0, H - 38, W, { size: 14, color: o.color || C.ink, lineHeight: 18 });
    },

    fade(g, k, draw) {
      if (k <= 0) return;
      g.save();
      g.globalAlpha *= clamp01(k);
      draw();
      g.restore();
    },

    // A highlight around a box, to mark what a beat acts on.
    halo(g, x, y, w, h, k, color, r) {
      if (k <= 0) return;
      g.save();
      g.globalAlpha *= clamp01(k);
      K.rect(g, x, y, w, h, { r: r || 12, stroke: color || C.accent, lw: 2.5 });
      g.restore();
    },

    cross(g, x, y, s, color) {
      K.line(g, x - s, y - s, x + s, y + s, { color: color || C.bad, lw: 3 });
      K.line(g, x - s, y + s, x + s, y - s, { color: color || C.bad, lw: 3 });
    },

    tick(g, x, y, s, color) {
      g.beginPath();
      g.moveTo(x - s, y);
      g.lineTo(x - s / 3, y + s * 0.7);
      g.lineTo(x + s, y - s * 0.7);
      g.strokeStyle = color || C.ok;
      g.lineWidth = 3;
      g.stroke();
    },
  };
  Deck.kit = K;

  // ---- Story: chapters of beats ---------------------------------------------
  // spec: { lead, beat, hold, tail, initial() -> state,
  //         chapters: [{ title, call, caption, result, hold, beats: [{ d, enter(s), exit(s), ... }] }] }
  // at(t) replays every beat up to t on a fresh state, so a frame depends on t only.
  Deck.story = function (spec) {
    const lead = spec.lead === undefined ? 0.5 : spec.lead;
    const beatLen = spec.beat || 1.0;
    const hold = spec.hold === undefined ? 2.4 : spec.hold;
    const tail = spec.tail === undefined ? 0.6 : spec.tail;
    let t0 = lead;
    const chapters = spec.chapters.map((chapter, index) => {
      const start = t0;
      let b = start;
      const beats = chapter.beats.map((beat, i) => {
        const d = beat.d || beatLen;
        const entry = Object.assign({}, beat, { begin: b, end: b + d, index: i });
        b += d;
        return entry;
      });
      const end = b + (chapter.hold === undefined ? hold : chapter.hold);
      t0 = end;
      return Object.assign({}, chapter, { start, beatsEnd: b, end, beats, index });
    });
    const duration = t0 + tail;
    const marks = chapters.map(c => ({ t: c.start, label: c.title }));

    function at(t) {
      const s = spec.initial();
      let current = null;
      for (const chapter of chapters) {
        if (t < chapter.start) break;
        if (chapter.enter) chapter.enter(s);
        for (const beat of chapter.beats) {
          if (t >= beat.begin && beat.enter) beat.enter(s);
          if (t >= beat.end && beat.exit) beat.exit(s);
        }
        if (t < chapter.end) {
          const beat = chapter.beats.find(x => t >= x.begin && t < x.end) || null;
          current = {
            chapter, beat,
            k: beat ? (t - beat.begin) / (beat.end - beat.begin) : 1,
            done: t >= chapter.beatsEnd,
            since: t - chapter.start,
            sinceDone: t - chapter.beatsEnd,
          };
        } else if (chapter.exit) {
          chapter.exit(s);
        }
      }
      if (!current && chapters.length && t >= chapters[chapters.length - 1].end) {
        const last = chapters[chapters.length - 1];
        current = { chapter: last, beat: null, k: 1, done: true, since: t - last.start, sinceDone: t - last.beatsEnd };
      }
      return { s, current, t };
    }

    // A number beats move linearly: a beat with [key]: [from, to] takes it from -> to over the beat.
    function value(t, key, initial) {
      let v = initial;
      for (const chapter of chapters) {
        for (const beat of chapter.beats) {
          const range = beat[key];
          if (!range) continue;
          if (t >= beat.end) v = range[1];
          else if (t >= beat.begin) v = lerp(range[0], range[1], (t - beat.begin) / (beat.end - beat.begin));
        }
      }
      return v;
    }
    return { duration, marks, chapters, at, value };
  };

  // Draws the header (call, chapter title), result and caption of the current chapter.
  Deck.storyChrome = function (g, W, H, frame, o = {}) {
    const current = frame.current;
    if (!current) return;
    const ch = current.chapter;
    const a = Math.min(1, current.since / 0.3);
    K.fade(g, a, () => {
      K.header(g, W, ch.call || "", ch.title, { color: ch.bad ? C.bad : C.accent });
      if (ch.caption && o.caption !== false) K.caption(g, W, H, ch.caption);
    });
    if (ch.result && current.done) K.result(g, W, ch.result, Math.min(1, current.sinceDone / 0.3), ch.bad);
  };

  // ---- Registry and player ---------------------------------------------------
  const factories = {};
  Deck.defineAnimation = (id, factory) => { factories[id] = factory; };
  Deck.players = [];

  class Player {
    constructor(figure) {
      this.figure = figure;
      this.id = figure.dataset.anim;
      const factory = factories[this.id];
      if (!factory) throw new Error("Unknown animation " + this.id);
      this.anim = factory();
      this.canvas = figure.querySelector("canvas") || figure.insertBefore(document.createElement("canvas"), figure.firstChild);
      this.canvas.setAttribute("role", "img");
      this.canvas.setAttribute("aria-label", figure.dataset.label || this.id);
      this.g = this.canvas.getContext("2d");
      this.t = 0;
      this.playing = false;
      this.last = 0;
      this.raf = 0;
      this.resolution = 0;
      this.static = !!this.anim.static;
      if (this.static) {
        this.fill = { style: {} };
        this.label = {};
        this.markEls = [];
        this.toggleBtn = {};
      } else {
        this.buildBar();
      }
      this.resize();
      this.draw();
    }

    buildBar() {
      const bar = document.createElement("div");
      bar.className = "anim__bar";
      bar.innerHTML =
        '<button class="anim__btn" data-act="prev" title="Previous step ( , )" aria-label="Previous step">&#9664;&#9664;</button>' +
        '<button class="anim__btn" data-act="toggle" title="Play or pause ( P )" aria-label="Play or pause">&#10073;&#10073;</button>' +
        '<button class="anim__btn" data-act="next" title="Next step ( . )" aria-label="Next step">&#9654;&#9654;</button>' +
        '<div class="anim__track" title="Scrub"><div class="anim__fill"></div></div>' +
        '<span class="anim__label"></span>';
      this.figure.appendChild(bar);
      this.fill = bar.querySelector(".anim__fill");
      this.label = bar.querySelector(".anim__label");
      this.toggleBtn = bar.querySelector('[data-act="toggle"]');
      const track = bar.querySelector(".anim__track");
      this.markEls = (this.anim.marks || []).map(m => {
        const el = document.createElement("div");
        el.className = "anim__mark";
        el.style.left = (100 * m.t / this.anim.duration) + "%";
        el.title = m.label;
        track.appendChild(el);
        return el;
      });
      bar.addEventListener("click", e => {
        const act = e.target.closest("[data-act]");
        if (!act) return;
        e.stopPropagation();
        if (act.dataset.act === "toggle") this.toggle();
        if (act.dataset.act === "prev") this.step(-1);
        if (act.dataset.act === "next") this.step(1);
      });
      const scrub = e => {
        const r = track.getBoundingClientRect();
        this.seek(this.anim.duration * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
      };
      track.addEventListener("pointerdown", e => {
        e.stopPropagation();
        this.pause();
        scrub(e);
        const move = ev => scrub(ev);
        const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      });
    }

    resize(scale) {
      const stageScale = scale || Deck.scale || 1;
      const res = Math.min(3, Math.max(2, (window.devicePixelRatio || 1) * stageScale));
      if (Math.abs(res - this.resolution) < 0.05) return;
      this.resolution = res;
      this.canvas.width = Math.round(this.anim.width * res);
      this.canvas.height = Math.round(this.anim.height * res);
      this.canvas.style.aspectRatio = `${this.anim.width} / ${this.anim.height}`;
      this.draw();
    }

    draw() {
      const g = this.g;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      g.setTransform(this.resolution, 0, 0, this.resolution, 0, 0);
      this.anim.render(g, this.t);
      this.fill.style.width = (100 * this.t / this.anim.duration) + "%";
      const marks = this.anim.marks || [];
      let current = -1;
      marks.forEach((m, i) => { if (this.t >= m.t - 1e-6) current = i; });
      this.markEls.forEach((el, i) => el.classList.toggle("is-past", i <= current));
      this.label.textContent = current >= 0 ? marks[current].label : "";
    }

    frame(now) {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.t += dt;
      if (this.t >= this.anim.duration) this.t = 0;
      this.draw();
      this.raf = requestAnimationFrame(n => this.frame(n));
    }

    play() {
      if (this.playing || this.static) return;
      this.playing = true;
      this.toggleBtn.innerHTML = "&#10073;&#10073;";
      this.last = performance.now();
      this.raf = requestAnimationFrame(n => this.frame(n));
    }

    pause() {
      this.playing = false;
      this.toggleBtn.innerHTML = "&#9654;";
      cancelAnimationFrame(this.raf);
    }

    toggle() { if (this.playing) this.pause(); else this.play(); }

    seek(t) { this.t = Math.max(0, Math.min(this.anim.duration - 1e-3, t)); this.draw(); }

    // Jumps to the previous or next chapter start, and plays from there.
    step(dir) {
      const marks = (this.anim.marks || []).map(m => m.t);
      if (!marks.length) return;
      let target;
      if (dir > 0) target = marks.find(m => m > this.t + 0.05);
      else {
        const before = marks.filter(m => m < this.t - 0.6);
        target = before.length ? before[before.length - 1] : marks[0];
      }
      if (target === undefined) target = marks[0];
      this.seek(target);
      this.play();
    }

    restart() { this.seek(0); this.play(); }

    freeze() {
      this.pause();
      this.seek(this.anim.printTime !== undefined ? this.anim.printTime : this.anim.duration * 0.6);
    }
  }

  Deck.mountAnimations = function (root) {
    root.querySelectorAll("figure[data-anim]").forEach(figure => {
      try {
        const player = new Player(figure);
        figure._player = player;
        Deck.players.push(player);
      } catch (e) {
        console.error("animation " + figure.dataset.anim + ": " + e.message);
      }
    });
  };
})();
