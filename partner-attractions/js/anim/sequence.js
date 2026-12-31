/* ==========================================================================
   Sequence diagrams: lanes with lifelines, one row per step, messages drawn
   as they happen. Each chapter is a diagram of its own.

   Deck.sequence({
     W, H,
     lanes: [{ id, label, sub, x, w }],        x is the lifeline's centre
     headerY, rowStart, rowH, subRowH,
     chapters: [{ title, call, caption, result, bad, steps: [{
       d,                                       seconds (default 1.1)
       msgs: [{ from, to, label, kind }],       kind: "call" | "reply" | "ok" | "bad" | "lost" | "data"
       notes: [{ lane, text, kind, dx }],       a pill beside a lifeline; kind: ok | bad | warn | accent | muted
       gap,                                     extra space above the row
     }] }],
     printChapter, laneState(chapterIndex, laneId) -> optional state under a lane header
   })
   ========================================================================== */

(function () {
  "use strict";

  Deck.sequence = function (spec) {
    const K = Deck.kit, C = Deck.colors, { clamp01, ease } = Deck.time;
    const W = spec.W, H = spec.H;
    const headerY = spec.headerY || 56;
    const headerH = spec.headerH || 42;
    const rowStart = spec.rowStart || headerY + headerH + 34;
    const rowH = spec.rowH || 36;
    const subRowH = spec.subRowH || 22;
    const lanes = {};
    spec.lanes.forEach(l => { lanes[l.id] = l; });

    const story = Deck.story({
      beat: 1.1,
      hold: spec.hold === undefined ? 2.6 : spec.hold,
      initial: () => ({}),
      chapters: spec.chapters.map(ch => Object.assign({}, ch, { beats: ch.steps })),
    });

    // Row positions of every step of a chapter.
    const layout = story.chapters.map(ch => {
      let y = rowStart;
      return ch.beats.map(step => {
        y += step.gap || 0;
        const n = Math.max(1, (step.msgs || []).length);
        const rows = [];
        for (let i = 0; i < n; i++) rows.push(y + i * subRowH);
        y += rowH + (n - 1) * subRowH;
        return rows;
      });
    });

    function laneHeader(g, lane, chapterIndex) {
      const w = lane.w || 120;
      K.card(g, lane.x - w / 2, headerY, w, headerH, { r: 10, fill: lane.fill || C.card, stroke: lane.stroke || C.line });
      K.text(g, lane.label, lane.x, headerY + (lane.sub ? 15 : headerH / 2), { size: 13, weight: "bold", align: "center" });
      if (lane.sub) K.text(g, lane.sub, lane.x, headerY + 31, { size: 11, color: C.inkSoft, align: "center" });
      K.line(g, lane.x, headerY + headerH, lane.x, H - 52, { color: C.line, dash: [4, 4], lw: 1.2 });
      if (spec.laneState) {
        const state = spec.laneState(chapterIndex, lane.id);
        if (state) K.stateBox(g, state.text, lane.x, headerY + headerH + 16, { w: state.w || 96, h: 22, size: 11, bad: state.bad });
      }
    }

    function message(g, msg, y, k) {
      const from = lanes[msg.from], to = lanes[msg.to];
      const kind = msg.kind || "call";
      const color = kind === "bad" || kind === "lost" ? C.bad : kind === "ok" ? C.ok : kind === "data" ? C.accent : kind === "reply" ? C.inkSoft : C.ink;
      if (msg.from === msg.to) {
        // A local step: a box on the lifeline.
        const w = K.measure(g, msg.label, 12, "bold") + 20;
        K.fade(g, clamp01(k * 2), () => {
          K.rect(g, from.x - 8, y - 11, w, 22, { r: 6, fill: kind === "bad" ? C.badSoft : C.accentSoft, stroke: kind === "bad" ? C.bad : C.accent, lw: 1.2 });
          K.text(g, msg.label, from.x + 2, y + 1, { size: 12, weight: "bold", color: kind === "bad" ? C.bad : C.accent });
        });
        return;
      }
      const dir = Math.sign(to.x - from.x);
      const x1 = from.x + dir * 3, x2 = to.x - dir * 4;
      const reach = kind === "lost" ? 0.62 : 1;
      const kk = ease(clamp01(k / 0.75)) * reach;
      K.arrow(g, x1, y, x1 + (x2 - x1) * kk, y, {
        color, lw: kind === "data" ? 2.5 : 1.6, dash: kind === "reply" ? [5, 4] : kind === "data" ? [2, 4] : null,
        head: kind !== "lost",
      });
      if (kind === "lost" && k > 0.75) K.cross(g, x1 + (x2 - x1) * reach, y, 6, C.bad);
      const mid = x1 + (x2 - x1) * (msg.at || 0.5);
      K.text(g, msg.label, mid, y - 9, {
        size: 12, weight: kind === "reply" ? "normal" : "bold", color: kind === "call" ? C.ink : color, align: "center",
        mono: msg.mono, alpha: clamp01((k - 0.15) / 0.4),
      });
    }

    function note(g, n, y, k) {
      const lane = lanes[n.lane];
      const kind = n.kind || "accent";
      const map = { ok: [C.ok, "#fff"], bad: [C.bad, "#fff"], warn: [C.warn, "#fff"], accent: [C.accent, "#fff"], muted: [C.token, C.inkSoft], dark: [C.dark, C.accentLight] };
      const [fill, color] = map[kind] || map.accent;
      const w = K.measure(g, n.text, 11, "bold", n.mono) + 18;
      const x = n.align === "left" ? lane.x - 10 - w / 2 + (n.dx || 0) : lane.x + 10 + w / 2 + (n.dx || 0);
      K.pill(g, n.text, x, y + (n.dy || 0), { fill, color, h: 20, size: 11, mono: n.mono, alpha: clamp01((k - 0.5) / 0.3) });
    }

    function render(g, t) {
      const frame = story.at(t);
      const current = frame.current;
      const ci = current ? current.chapter.index : 0;
      spec.lanes.forEach(l => laneHeader(g, l, current ? ci : -1));
      if (current) {
        const ch = current.chapter;
        ch.beats.forEach((step, i) => {
          if (t < step.begin) return;
          const k = t >= step.end ? 1 : (t - step.begin) / (step.end - step.begin);
          const rows = layout[ci][i];
          (step.msgs || []).forEach((m, j) => message(g, m, rows[j], k));
          (step.notes || []).forEach(n => note(g, n, rows[n.row || 0], k));
        });
        if (spec.extra) spec.extra(g, t, current, layout[ci]);
      }
      Deck.storyChrome(g, W, H, frame);
    }

    const printChapter = spec.printChapter === undefined ? 0 : spec.printChapter;
    return {
      width: W, height: H, duration: story.duration, marks: story.marks,
      printTime: story.chapters[printChapter].beatsEnd + 0.5, render, story,
    };
  };
})();
