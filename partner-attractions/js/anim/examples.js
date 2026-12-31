/* ==========================================================================
   Example animations, one per pattern. Copy one into a file of your own,
   rename it (Deck.defineAnimation id), and replace the content.

     example-setting    a static diagram (static: true): no player bar
     example-sequence   Deck.sequence: lanes, messages, notes, per chapter
     example-matrix     Deck.matrix: entities against parts, chips that move
     example-story      Deck.story with free drawing: anything else

   The example domain is deliberately generic: a client, a service, a cache
   and a database with two replicas.
   ========================================================================== */

/* ---- A static diagram ---------------------------------------------------- */
Deck.defineAnimation("example-setting", () => {
  const K = Deck.kit, C = Deck.colors;
  const W = 736, H = 460;

  function render(g) {
    K.node(g, 0, 40, 200, 70, { icon: "laptop", title: "Client", sub: "sends requests" });
    K.node(g, 0, 180, 200, 110, { icon: "hard-drives", title: "Service", sub: "the part we change" });
    K.rect(g, 14, 240, 172, 36, { r: 8, fill: C.canvas, stroke: C.line });
    K.text(g, "Cache", 100, 259, { size: 12, weight: "bold", align: "center" });
    K.arrow(g, 100, 110, 100, 180, { color: C.ink, lw: 1.6 });
    K.pill(g, "request", 100, 145, { fill: C.canvas, stroke: C.lineStrong, size: 12, h: 24 });

    const RY = [20, 170, 320];
    const NAMES = ["Database", "Replica 1", "Replica 2"];
    RY.forEach((y, i) => {
      K.node(g, 500, y, 236, 90, { icon: "database", title: NAMES[i], sub: i === 0 ? "takes writes" : "follows the database" });
      K.slots(g, 600, y + 62, ["load", "idle", null, null], { size: 14 });
    });
    RY.forEach((y, i) => K.path(g, [[200, 235], [380, 235], [380, y + 34], [500, y + 34]], { color: i === 0 ? C.ink : C.lineStrong, lw: 1.6, dash: i === 0 ? null : [4, 4] }));
    K.pill(g, "queries", 380, 136, { fill: C.canvas, stroke: C.ink, size: 12, h: 24 });

    K.line(g, 0, 420, 34, 420, { color: C.ink, lw: 1.6 });
    K.text(g, "reads and writes", 44, 420, { size: 12, color: C.inkSoft });
    K.line(g, 0, 444, 34, 444, { color: C.lineStrong, lw: 1.6, dash: [4, 4] });
    K.text(g, "reads only", 44, 444, { size: 12, color: C.inkSoft });
    K.slotLegend(g, 300, 444, { labels: { load: "connection busy", idle: "connection idle", free: "free" } });
  }

  return { width: W, height: H, duration: 1, marks: [], static: true, printTime: 0, render };
});

/* ---- A sequence diagram -------------------------------------------------- */
Deck.defineAnimation("example-sequence", () => Deck.sequence({
  W: 736, H: 460,
  lanes: [
    { id: "client", label: "Client", sub: "caller", x: 70, w: 120 },
    { id: "svc", label: "Service", sub: "handler", x: 260, w: 120 },
    { id: "cache", label: "Cache", sub: "in memory", x: 450, w: 120 },
    { id: "db", label: "Database", sub: "primary", x: 650, w: 120 },
  ],
  rowStart: 128, rowH: 38,
  printChapter: 1,
  chapters: [
    {
      title: "1. A cache hit", call: "GET /item/42", result: "-> 200 from the cache",
      caption: "Each step is one row; messages draw from sender to receiver as the chapter plays.",
      steps: [
        { msgs: [{ from: "client", to: "svc", label: "GET /item/42" }] },
        { msgs: [{ from: "svc", to: "cache", label: "lookup 42" }] },
        { msgs: [{ from: "cache", to: "svc", label: "hit", kind: "reply" }] },
        { msgs: [{ from: "svc", to: "client", label: "200", kind: "ok" }] },
      ],
    },
    {
      title: "2. A miss", call: "GET /item/7", result: "-> 200 from the database",
      caption: "Several messages in one step draw together (parallel calls); a self message is a local step.",
      steps: [
        { msgs: [{ from: "client", to: "svc", label: "GET /item/7" }] },
        { msgs: [{ from: "svc", to: "cache", label: "lookup 7" }] },
        { msgs: [{ from: "cache", to: "svc", label: "miss", kind: "reply" }] },
        { msgs: [{ from: "svc", to: "db", label: "SELECT ... WHERE id = 7", at: 0.5 }] },
        { msgs: [{ from: "db", to: "svc", label: "row", kind: "reply", at: 0.5 }] },
        { msgs: [{ from: "svc", to: "svc", label: "fill the cache" }] },
        { msgs: [{ from: "svc", to: "client", label: "200", kind: "ok" }] },
      ],
    },
    {
      title: "3. The database times out", call: "GET /item/9", result: "-> 503 after the timeout", bad: true,
      caption: "kind 'lost' draws a crossed-out message; notes are pills beside a lifeline; 'bad' turns the header red.",
      steps: [
        { msgs: [{ from: "client", to: "svc", label: "GET /item/9" }] },
        { msgs: [{ from: "svc", to: "db", label: "SELECT ... WHERE id = 9", kind: "lost", at: 0.5 }], notes: [{ lane: "db", text: "no answer", kind: "warn", align: "left" }] },
        { msgs: [{ from: "svc", to: "svc", label: "timeout after 5 s", kind: "bad" }] },
        { msgs: [{ from: "svc", to: "client", label: "503", kind: "bad" }] },
      ],
    },
  ],
}));

/* ---- A matrix ------------------------------------------------------------ */
Deck.defineAnimation("example-matrix", () => {
  const each = Deck.matrix.each, ALL = ["A", "B", "C"];
  return Deck.matrix({
    actor: "Scheduler",
    rowLabel: "Worker",
    rows: ALL,
    barLabel: "deadline",
    columns: [
      { id: "token", title: "RateLimiter", sub: "tokens", kind: "chip", chip: "permit", text: "token" },
      { id: "queue", title: "Queue", sub: "waiting jobs", kind: "chip", chip: "channel", text: "job" },
      { id: "run", title: "Runner", sub: "running jobs", kind: "chip", chipFor: v => (v === "running" ? "loading" : "channel") },
      { id: "health", title: "Worker", sub: "health", kind: "state" },
    ],
    legend: [
      { kind: "chip", chip: "permit", text: "token", label: "may start a job" },
      { kind: "chip", chip: "channel", text: "job", label: "assigned, waiting" },
      { kind: "chip", chip: "loading", text: "running", label: "running" },
      { kind: "state", text: "Up", label: "worker health" },
    ],
    initial: () => ({
      cells: { A: { health: "Up" }, B: { health: "Up" }, C: { health: "Up" } },
      actor: null,
    }),
    chapters: [
      {
        title: "1. Dispatch a batch", call: "scheduler.dispatch(batch 7)", result: "-> running on A, B, C",
        caption: "A beat highlights a column and outlines the cells it acts on; 'moves' slide chips between columns.",
        beats: [
          { col: "token", note: "one token per worker, all at once", rows: ALL, bar: [0, 0.05],
            enter: s => { s.actor = { pill: "batch 7", caption: "3 jobs" }; }, exit: each(ALL, r => { r.token = true; }) },
          { col: "queue", note: "assign a job to each worker", rows: ALL, bar: [0.05, 0.1],
            moves: ALL.map(n => [n, "actor", "queue", "job"]), exit: each(ALL, r => { r.queue = true; }) },
          { col: "run", note: "start them in parallel", rows: ALL, bar: [0.1, 0.15],
            moves: ALL.map(n => [n, "queue", "run", "job"]), enter: each(ALL, r => { r.queue = false; }), exit: each(ALL, r => { r.run = "running"; }) },
        ],
      },
      {
        title: "2. A worker fails", call: "heartbeat lost: B", result: "-> B Down; its job requeued", bad: true,
        caption: "'failed' outlines a cell in red; a state cell starting with Down, Gone or Failed turns the row name red.",
        beats: [
          { col: "health", note: "B misses its heartbeat", rows: ["B"], failed: ["B"], exit: s => { s.cells.B.health = "Down"; } },
          { col: "run", note: "B's job goes back to the queue", rows: ["B"], moves: [["B", "run", "queue", "job"]],
            enter: s => { s.cells.B.run = false; }, exit: s => { s.cells.B.queue = true; } },
          { col: "token", note: "B's token is returned", rows: ["B"], exit: s => { s.cells.B.token = false; } },
        ],
      },
    ],
  });
});

/* ---- Free drawing with Deck.story ---------------------------------------- */
Deck.defineAnimation("example-story", () => {
  const K = Deck.kit, C = Deck.colors, { prog, pulse } = Deck.time;
  const W = 736, H = 460;
  const POOL = { x: 300, y: 70, w: 200, h: 250 };
  const REQ_Y = { r1: 110, r2: 170, r3: 230, r4: 290 };

  // The state is rebuilt from initial() on every frame by replaying beats up to t, so enter/exit only mutate it.
  const story = Deck.story({
    beat: 1.0,
    hold: 2.4,
    initial: () => ({ slots: [null, null, null], who: {}, waiting: null, failed: null }),
    chapters: [
      {
        title: "1. Requests take connections", call: "pool.acquire()", result: "-> 3 of 3 in use",
        caption: "A chapter is a list of beats; each beat animates for d seconds, then the chapter holds.",
        beats: [
          { req: "r1", exit: s => { s.slots[0] = "load"; s.who.r1 = 0; } },
          { req: "r2", exit: s => { s.slots[1] = "load"; s.who.r2 = 1; } },
          { req: "r3", exit: s => { s.slots[2] = "load"; s.who.r3 = 2; } },
        ],
      },
      {
        title: "2. The fourth one waits", call: "pool.acquire(timeout 2 s)", result: "-> times out", bad: true,
        caption: "story.value(t, key) moves a number linearly over the beats that carry [from, to] under that key.",
        beats: [
          { enter: s => { s.waiting = "r4"; }, d: 2.4, wait: [0, 1] },
          { exit: s => { s.failed = "r4"; s.waiting = null; } },
        ],
      },
      {
        title: "3. Released connections are reused", call: "pool.release()", result: "-> 1 free",
        caption: "Draw anything with the kit: nodes, slots, packets, bars, pills, arrows, halos.",
        hold: 3,
        beats: [{ release: "r2", exit: s => { s.slots[1] = null; delete s.who.r2; } }],
      },
    ],
  });

  function render(g, t) {
    const frame = story.at(t);
    const { s, current } = frame;
    const beat = current && current.beat;
    const k = current ? current.k : 0;

    K.card(g, POOL.x, POOL.y, POOL.w, POOL.h, { title: "Connection pool", sub: "3 connections", align: "center" });
    K.slots(g, POOL.x + 58, POOL.y + 110, s.slots, { size: 22, gap: 8 });
    K.node(g, 556, 150, 180, 80, { icon: "database", title: "Database" });
    K.slotLegend(g, 0, 380, { labels: { load: "connection in use", idle: "idle", free: "free" } });

    for (const [name, y] of Object.entries(REQ_Y)) {
      const shown = name in s.who || s.waiting === name || s.failed === name || (beat && beat.req === name) || (beat && beat.release === name);
      if (!shown) continue;
      K.fade(g, s.failed === name ? 0.6 : 1, () => K.chip.tx(g, 60, y, name));
      if (s.failed === name) K.text(g, "timed out", 100, y + 1, { size: 12, weight: "bold", color: C.bad });
    }
    if (beat && beat.req) K.packet(g, "acquire", 90, REQ_Y[beat.req], POOL.x, POOL.y + 121, prog(k, 0.05, 0.9));
    if (beat && beat.release) K.packet(g, "release", POOL.x, POOL.y + 121, 90, REQ_Y[beat.release], prog(k, 0.05, 0.9));
    if (s.waiting) {
      const v = story.value(t, "wait", 0);
      K.text(g, "waiting", 100, REQ_Y.r4 - 4, { size: 12, color: C.warn, weight: "bold" });
      K.bar(g, 100, REQ_Y.r4 + 8, 150, 6, v, { color: v >= 1 ? C.bad : C.warn });
      K.halo(g, POOL.x, POOL.y, POOL.w, POOL.h, pulse((t * 0.8) % 1) * 0.6, C.warn, 14);
    }

    Deck.storyChrome(g, W, H, frame);
  }

  return { width: W, height: H, duration: story.duration, marks: story.marks, printTime: story.chapters[1].beatsEnd + 0.5, render };
});
