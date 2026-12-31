/* ==========================================================================
   Status heat map: one pill per item (an acceptance criterion, a test, a
   requirement), grouped in rows, coloured by state, with counts per state.

   The data lives in the page, in a JSON script:

     <div class="heat" id="heat"></div>
     <script type="application/json" id="heat-data">
     {
       "rows": [
         ["01", "Requests get an answer",  {"01.1": "same", "01.2": "ok"}],
         ["02", "Errors are visible",      {"02.1": "ok",   "02.2": "partial"}]
       ]
     }
     </script>

   States: ok (green, "met"), partial (amber), gap (red, "open"),
   diverge (amber/red stripes, "diverges"), same (grey, "unchanged").

   Counts: any element with data-count="<state>" gets the number of items in
   that state, e.g. <span class="kpi__value ok" data-count="ok"></span>.
   ========================================================================== */
(function () {
  "use strict";

  const LABELS = { ok: "met", partial: "partial", gap: "open", diverge: "diverges", same: "unchanged" };

  function build(root, data) {
    const counts = { ok: 0, partial: 0, gap: 0, diverge: 0, same: 0 };
    let i = 0;
    for (const [id, title, cells] of data.rows) {
      const head = document.createElement("div");
      head.className = "heat__story";
      head.innerHTML = "<b></b> ";
      head.querySelector("b").textContent = id;
      head.append(title);
      head.title = id + " " + title;
      const row = document.createElement("div");
      row.className = "heat__cells";
      for (const [item, state] of Object.entries(cells)) {
        if (!(state in LABELS)) console.error("heat map: unknown state " + state + " for " + item);
        const cell = document.createElement("span");
        cell.className = "heat__cell";
        cell.dataset.s = state;
        cell.style.setProperty("--i", i++);
        cell.textContent = item;
        cell.title = item + ": " + (LABELS[state] || state);
        counts[state] = (counts[state] || 0) + 1;
        row.appendChild(cell);
      }
      root.append(head, row);
    }
    document.querySelectorAll("[data-count]").forEach(el => {
      el.textContent = counts[el.dataset.count] || 0;
    });
  }

  const root = document.getElementById("heat");
  const source = document.getElementById("heat-data");
  if (root && source) build(root, JSON.parse(source.textContent));
})();
