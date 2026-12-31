/* ==========================================================================
   Matrix: a table of entities (rows) against the parts that hold something
   for them (columns), with chips that move between cells as a story plays.
   An optional actor card on the left holds the thing in progress (a request,
   a transaction) and can be a chip's source or target.

   Deck.matrix({
     W, H,                                  canvas size (default 736 x 460)
     actor: "Client" | null,                title of the left card; null for none
     rowLabel: "Replica",                   header of the row-name column
     rows: ["A", "B", "C"],                 up to 4 rows fit
     columns: [{
       id, title, sub,                      header lines
       kind: "chip" | "state",              chip: a pill; state: the dark state box
       chip: "permit" | "channel" | "loading" | "failed" | "tx",   chip style (default "channel")
       chipFor(value) -> style,             optional: pick the style per value
       text,                                label shown when a cell holds true
     }],
     legend: [{ kind: "chip", chip, text, label } | { kind: "state", text, label }],
     initial: () => ({ cells: { A: { colId: value } }, actor: { pill, caption } | null }),
     chapters: [{ title, call, caption, result, bad, hold, enter(s), exit(s), beats: [{
       d,                                   seconds (default 0.95)
       col,                                 the column the beat acts on (highlighted)
       rows,                                the cells it acts on (outlined)
       failed,                              rows outlined in red
       note,                                text under the table
       moves: [[row, fromCol | "actor", toCol | "actor", label]],
       enter(s), exit(s),                   state changes at the beat's start and end
       bar: [from, to],                     moves the actor's progress bar (0..1)
     }] }],
     barLabel: "deadline",                  label of the actor's progress bar
     printChapter, hold,
   })

   A cell value: false/null (empty), true (the column's text), or a string (shown as the label).
   ========================================================================== */

(function () {
  "use strict";

  Deck.matrix = function (spec) {
    const K = Deck.kit, C = Deck.colors, { prog, pulse } = Deck.time;
    const W = spec.W || 736, H = spec.H || 460;
    const hasActor = spec.actor !== null && spec.actor !== undefined;
    const ACTOR = { x: 0, y: 62, w: 110, h: 272 };
    const TABLE = { x: hasActor ? 124 : 0, y: 62, w: W - (hasActor ? 124 : 0), h: 272 };
    const ROW_LABEL_W = 84;
    const columns = spec.columns;
    const colW = (TABLE.w - ROW_LABEL_W - 16) / columns.length;
    const COLS = {};
    columns.forEach((c, i) => { COLS[c.id] = Object.assign({}, c, { x: TABLE.x + ROW_LABEL_W + colW * (i + 0.5) }); });
    const HEADER_Y = 92;
    const names = spec.rows;
    const rowGap = names.length > 3 ? 48 : 62;
    const ROWS = {};
    names.forEach((n, i) => { ROWS[n] = 158 + i * rowGap; });

    const story = Deck.story({ beat: spec.beat || 0.95, hold: spec.hold || 2.4, initial: spec.initial, chapters: spec.chapters });

    function drawChip(g, style, x, y, label) {
      const fn = K.chip[style] || K.chip.channel;
      fn(g, x, y, label);
    }

    function cell(g, colId, row, value) {
      if (value === false || value === null || value === undefined) return;
      const col = COLS[colId], x = col.x, y = ROWS[row];
      const label = value === true ? (col.text || col.title) : String(value);
      if (col.kind === "state") {
        K.stateBox(g, label, x, y, { w: Math.min(colW - 16, 110), h: 32 });
        return;
      }
      drawChip(g, col.chipFor ? col.chipFor(value) : (col.chip || "channel"), x, y, label);
    }

    function legend(g) {
      let x = 0;
      const y = 372;
      for (const item of spec.legend || []) {
        const text = item.text || "";
        if (item.kind === "state") {
          const w = Math.max(70, K.measure(g, text, 12, "bold", true) + 20);
          K.stateBox(g, text, x + w / 2, y, { w, h: 26, size: 12 });
          x += w + 8;
        } else {
          const w = K.measure(g, text, 12, "bold") + 24;
          drawChip(g, item.chip || "channel", x + w / 2, y, text);
          x += w + 8;
        }
        K.text(g, item.label || "", x, y + 1, { size: 12, color: C.inkSoft });
        x += K.measure(g, item.label || "", 12) + 22;
      }
    }

    function render(g, t) {
      const frame = story.at(t);
      const { s, current } = frame;
      const beat = current ? current.beat : null;
      const local = current ? current.k : 0;
      const p = beat ? pulse(Math.min(1, local * 1.2)) : 0;
      const middle = ROWS[names[Math.floor((names.length - 1) / 2)]];

      if (hasActor) {
        K.card(g, ACTOR.x, ACTOR.y, ACTOR.w, ACTOR.h, { fill: C.canvas, title: spec.actor, align: "center", titleY: 26 });
        if (s.actor) {
          K.chip.tx(g, ACTOR.x + ACTOR.w / 2, middle, s.actor.pill);
          if (s.actor.caption) K.text(g, s.actor.caption, ACTOR.x + ACTOR.w / 2, middle + 28, { size: 11, color: C.inkSoft, align: "center" });
        }
        const bar = story.value(t, "bar", -1);
        if (bar >= 0) {
          K.text(g, spec.barLabel || "deadline", ACTOR.x + 12, ACTOR.y + ACTOR.h - 34, { size: 11, color: C.inkSoft });
          K.bar(g, ACTOR.x + 12, ACTOR.y + ACTOR.h - 22, ACTOR.w - 24, 6, bar, { color: bar >= 1 ? C.bad : C.warn });
        }
      }

      K.card(g, TABLE.x, TABLE.y, TABLE.w, TABLE.h, { r: 16 });
      for (const col of Object.values(COLS)) {
        const active = beat && beat.col === col.id;
        if (active) K.rect(g, col.x - colW / 2 + 2, TABLE.y + 8, colW - 4, TABLE.h - 16, { r: 12, fill: `rgba(26, 115, 232, ${0.08 * p})` });
        K.text(g, col.title, col.x, HEADER_Y - 8, { size: 12, weight: "bold", color: active ? C.accent : C.ink, align: "center" });
        if (col.sub) K.text(g, col.sub, col.x, HEADER_Y + 9, { size: 11, color: C.inkMuted, align: "center" });
      }
      K.text(g, spec.rowLabel || "", TABLE.x + 16, HEADER_Y - 8, { size: 12, weight: "bold" });
      for (const name of names) {
        const y = ROWS[name], row = (s.cells && s.cells[name]) || {};
        const bad = Object.values(row).some(v => typeof v === "string" && /^Gone|^Failed|^Down/.test(v));
        K.text(g, name, TABLE.x + 16, y + 1, { size: 15, weight: "bold", color: bad ? C.bad : C.ink });
        K.line(g, TABLE.x + 12, y + rowGap / 2, TABLE.x + TABLE.w - 12, y + rowGap / 2, { color: "#eceff1", lw: 1 });
        for (const colId of Object.keys(COLS)) cell(g, colId, name, row[colId]);
      }

      if (beat && beat.col) {
        const col = COLS[beat.col];
        K.fade(g, p, () => {
          const note = beat.note || "";
          const noteW = K.measure(g, note, 13, "bold");
          const noteX = Math.max(TABLE.x + noteW / 2 + 8, Math.min(col.x, TABLE.x + TABLE.w - noteW / 2 - 8));
          K.text(g, note, noteX, TABLE.y + TABLE.h + 16, { size: 13, weight: "bold", color: beat.failed ? C.bad : C.accent, align: "center" });
          for (const row of beat.rows || []) {
            const failed = beat.failed && beat.failed.includes(row);
            K.rect(g, col.x - colW / 2 + 6, ROWS[row] - 24, colW - 12, 48, { r: 10, stroke: failed ? C.bad : C.accent, lw: 2.5 });
          }
        });
      }
      if (beat && beat.moves) {
        const colX = id => (id === "actor" ? ACTOR.x + ACTOR.w / 2 : COLS[id].x);
        for (const [row, from, to, label] of beat.moves) {
          K.packet(g, label, colX(from), ROWS[row], colX(to), ROWS[row], prog(local, 0.1, 0.9), { stroke: C.accent, h: 26 });
        }
      }

      legend(g);
      Deck.storyChrome(g, W, H, frame);
    }

    const pc = spec.printChapter === undefined ? 0 : spec.printChapter;
    return { width: W, height: H, duration: story.duration, marks: story.marks, printTime: story.chapters[pc].beatsEnd + 0.6, render };
  };

  // Applies fn(rowCells, rowName, state) to each named row: a helper for beat enter/exit functions.
  Deck.matrix.each = (names, fn) => s => names.forEach(n => { s.cells[n] = s.cells[n] || {}; fn(s.cells[n], n, s); });
})();
